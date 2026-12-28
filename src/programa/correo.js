import { Buzon, entreComillas } from './imap.js';

/**
 * Qué leer del buzón y en qué orden. Primero lo que ha llegado desde la última vez; luego,
 * si aún falta, el histórico hacia atrás, de lo más reciente a lo más antiguo: así se ve
 * algo útil desde el primer minuto. Se puede cortar en cualquier momento: las tandas se
 * apuntan cuando ya están guardadas, y la siguiente vez sigue donde estaba.
 */

const EN_CADA_TANDA = 20;

/** Dónde nunca se mira. */
const FUERA = ['\\noselect', '\\nonexistent', '\\trash', '\\junk', '\\drafts', '\\sent'];
const NOMBRES_FUERA = /(^|[/.])(trash|bin|junk|spam|bulk mail|drafts?|sent|sent (items|messages)|deleted (items|messages)|papelera|(correo|e-?mail) no deseado|borradores|enviados|elementos (enviados|eliminados))$/i;

/**
 * Las carpetas donde puede haber alertas. Gmail tiene una con todo, menos la papelera y el
 * correo no deseado; en los demás se miran todas, porque mucha gente las mueve con un filtro.
 */
export function carpetasDeAlertas(carpetas) {
  const legibles = carpetas.filter((c) => !c.marcas.some((m) => FUERA.includes(m)));
  const todo = legibles.find((c) => c.marcas.includes('\\all'));
  return todo ? [todo] : legibles.filter((c) => !NOMBRES_FUERA.test(c.nombre));
}

/** «OR FROM a FROM b»: con tres o más, se anidan. */
export function deEstosRemitentes(dominios) {
  const [primero, ...resto] = dominios.map((d) => `FROM ${entreComillas(d)}`);
  return resto.reduce((todos, uno) => `OR ${uno} ${todos}`, primero);
}

/** Lo mismo, dicho como en el buscador de Gmail. */
export const deEstosEnGmail = (dominios) => `X-GM-RAW ${entreComillas(`from:(${dominios.join(' OR ')})`)}`;

const tandas = (numeros) => Array.from({ length: Math.ceil(numeros.length / EN_CADA_TANDA) }, (_, i) => numeros.slice(i * EN_CADA_TANDA, (i + 1) * EN_CADA_TANDA));

/**
 * @typedef {object} Marca lo leído de una carpeta: del `suelo` al `hasta`, los dos incluidos
 * @property {number} validez si cambia, el servidor ha vuelto a numerar y se empieza de nuevo
 * @property {number} hasta
 * @property {number} suelo 1 si ya no queda nada antiguo por leer
 */

export class Lectura {
  #buzon;
  #marcas;
  #pasos = [];
  #abierta = null;
  #sinApuntar = [];
  #hechos = 0;
  total = 0;

  /**
   * @param {{servidor: string, puerto: number, usuario: string, clave: string}} cuenta
   * @param {Record<string, Marca>} marcas lo leído hasta ahora, por carpeta
   * @param {string[]} dominios los de los portales
   */
  static async empezar(cuenta, marcas, dominios) {
    const buzon = await Buzon.conectar(cuenta);
    const lectura = new Lectura();
    lectura.#buzon = buzon;
    lectura.#marcas = structuredClone(marcas);
    try {
      await buzon.entrar(cuenta.usuario, cuenta.clave);
      await lectura.#planear(carpetasDeAlertas(await buzon.carpetas()), dominios);
    } catch (error) {
      await buzon.salir();
      throw error;
    }
    return lectura;
  }

  /** Los números de los mensajes de los portales entre `desde` y `hasta`. */
  async #buscar(desde, hasta, dominios) {
    const criterio = deEstosRemitentes(dominios);
    if (this.#buzon.esGmail) {
      // Gmail busca por palabras y no por trozos: se pide de las dos maneras y se suma
      try {
        return await this.#buzon.buscar(`UID ${desde}:${hasta} OR ${deEstosEnGmail(dominios)} ${criterio}`);
      } catch (error) {
        if (error.codigo !== 'servidor') throw error;
      }
    }
    return this.#buzon.buscar(`UID ${desde}:${hasta} ${criterio}`);
  }

  async #planear(carpetas, dominios) {
    const antiguos = [];
    for (const { nombre } of carpetas) {
      const { validez, siguiente } = await this.#buzon.abrir(nombre);
      this.#abierta = nombre;
      let marca = this.#marcas[nombre];
      const primera = !marca || marca.validez !== validez;
      const buscar = (desde, hasta) => this.#buscar(desde, hasta, dominios);
      if (primera) {
        // Un servidor que no dice qué número toca: el mayor que haya
        const techo = siguiente ? siguiente - 1 : Math.max(0, ...(await buscar(1, '*')));
        marca = { validez, hasta: techo, suelo: techo + 1 };
        this.#marcas[nombre] = marca;
      }
      const ultimo = siguiente ? siguiente - 1 : null;
      if (!primera && (ultimo == null || ultimo > marca.hasta)) {
        // «n:*» incluye siempre el último mensaje, aunque sea anterior a n
        const nuevos = (await buscar(marca.hasta + 1, '*')).filter((n) => n > marca.hasta);
        for (const t of tandas(nuevos)) this.#pasos.push({ nombre, numeros: t, alAcabar: { hasta: t[t.length - 1] } });
        const fin = Math.max(ultimo || 0, ...nuevos, marca.hasta);
        if (nuevos.length) this.#pasos[this.#pasos.length - 1].alAcabar.hasta = fin;
        else marca.hasta = fin;
      }
      if (marca.suelo > 1) {
        const viejos = (await buscar(1, marca.suelo - 1)).filter((n) => n < marca.suelo).reverse();
        const suyos = tandas(viejos).map((t) => ({ nombre, numeros: t, alAcabar: { suelo: t[t.length - 1] } }));
        if (suyos.length) suyos[suyos.length - 1].alAcabar.suelo = 1;
        else marca.suelo = 1;
        antiguos.push(...suyos);
      }
    }
    this.#pasos.push(...antiguos);
    this.total = this.#pasos.reduce((n, p) => n + p.numeros.length, 0);
  }

  /** @returns {Promise<{mensajes: string[], hechos: number, total: number}|null>} null cuando no queda nada */
  async siguiente() {
    const paso = this.#pasos.shift();
    if (!paso) return null;
    const { nombre, numeros } = paso;
    if (this.#abierta !== nombre) {
      await this.#buzon.abrir(nombre);
      this.#abierta = nombre;
    }
    const mensajes = await this.#buzon.bajar(numeros);
    this.#hechos += numeros.length;
    this.#sinApuntar.push(paso);
    return { mensajes, hechos: this.#hechos, total: this.total };
  }

  /** Todo lo entregado hasta aquí ya está guardado. @returns {Record<string, Marca>} las marcas que hay que apuntar */
  apuntar() {
    for (const { nombre, alAcabar } of this.#sinApuntar.splice(0)) Object.assign(this.#marcas[nombre], alAcabar);
    return this.marcas;
  }

  get marcas() {
    return structuredClone(this.#marcas);
  }

  async terminar() {
    await this.#buzon.salir();
  }
}

/** ¿Se llegó alguna vez al final de todo? */
export const historicoCompleto = (marcas) => Object.values(marcas).length > 0 && Object.values(marcas).every((m) => m.suelo <= 1);
