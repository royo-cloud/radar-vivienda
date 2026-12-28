import net from 'node:net';
import tls from 'node:tls';

/**
 * Cliente IMAP con lo justo: entrar, ver las carpetas, buscar y bajar mensajes. Abre las
 * carpetas con EXAMINE, que es de solo lectura, y los mensajes con BODY.PEEK, que no los
 * marca como leídos. No sabe mandar ninguna orden que mueva, marque o borre.
 *
 * El protocolo está en la RFC 3501. Sin dependencias: quien da la contraseña de su correo
 * tiene que poder leer lo que se hace con ella.
 */

/** Cuánto se espera sin que llegue nada. */
const PLAZO = 60000;
/** Ningún correo de un portal se acerca a esto. */
const MAXIMO = 64 * 1024 * 1024;
const PUERTO_CIFRADO = 993;

/** @typedef {'conexion'|'tardanza'|'certificado'|'clave'|'servidor'|'cifrado'} Codigo */

export class ErrorDeCorreo extends Error {
  /** @param {Codigo} codigo @param {string} mensaje */
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

const DE_CERTIFICADO = /CERT|SELF_SIGNED|UNABLE_TO|ALTNAME/;
const deRed = (error) => (error instanceof ErrorDeCorreo ? error : new ErrorDeCorreo(DE_CERTIFICADO.test(error.code || '') ? 'certificado' : 'conexion', error.code || error.message));

/** Entre comillas, como pide el protocolo. Un salto de línea colaría otra orden. */
export function entreComillas(texto) {
  if (/[\r\n\0]/.test(texto)) throw new ErrorDeCorreo('servidor', 'nombre no válido');
  return `"${texto.replace(/[\\"]/g, '\\$&')}"`;
}

/** [1, 2, 3, 7] -> «1:3,7» */
export function rangos(numeros) {
  const tramos = [];
  for (const n of numeros.slice().sort((a, b) => a - b)) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && n <= ultimo[1] + 1) ultimo[1] = n;
    else tramos.push([n, n]);
  }
  return tramos.map(([a, b]) => (a === b ? a : `${a}:${b}`)).join(',');
}

/**
 * Parte lo que llega en respuestas. Una respuesta es una línea o, si trae datos en bruto,
 * varias: «{123}» al final de la línea anuncia que siguen 123 octetos.
 *
 * @param {(partes: (string|Buffer)[]) => void} alLlegar texto y datos, en orden
 */
export function separarRespuestas(alLlegar) {
  let partes = [];
  let linea = [];
  let bruto = null;
  return (trozo) => {
    let i = 0;
    while (i < trozo.length) {
      if (bruto) {
        const hasta = Math.min(trozo.length, i + bruto.faltan);
        bruto.trozos.push(trozo.subarray(i, hasta));
        bruto.faltan -= hasta - i;
        i = hasta;
        if (bruto.faltan) return;
        partes.push(Buffer.concat(bruto.trozos));
        bruto = null;
        continue;
      }
      const fin = trozo.indexOf(10, i);
      linea.push(trozo.subarray(i, fin < 0 ? trozo.length : fin));
      if (fin < 0) return;
      i = fin + 1;
      const texto = Buffer.concat(linea).toString('utf8').replace(/\r$/, '');
      linea = [];
      const anuncio = texto.match(/\{(\d+)\+?\}$/);
      if (anuncio) {
        const faltan = Number(anuncio[1]);
        if (faltan > MAXIMO) throw new ErrorDeCorreo('servidor', `un mensaje ocupa ${Math.round(faltan / 1048576)} MB`);
        partes.push(texto.slice(0, anuncio.index));
        if (faltan) bruto = { trozos: [], faltan };
        else partes.push(Buffer.alloc(0));
        continue;
      }
      partes.push(texto);
      const completa = partes;
      partes = [];
      alLlegar(completa);
    }
  };
}

/** Los certificados que trae Node y los del equipo: algunos antivirus y empresas ponen el suyo delante. */
export function autoridades() {
  try {
    return [...new Set([...tls.rootCertificates, ...tls.getCACertificates('system')])];
  } catch (error) {
    return undefined; // los de siempre
  }
}

const EN_ESTE_EQUIPO = ['localhost', '127.0.0.1', '::1'];

/**
 * Siempre cifrado, con una excepción: un servidor en el propio equipo y en un puerto que no
 * es el cifrado, como los puentes de correo locales. Eso no sale a la red.
 */
export const sinCifrar = (servidor, puerto) => EN_ESTE_EQUIPO.includes(servidor) && puerto !== PUERTO_CIFRADO;

export class Buzon {
  /** @type {net.Socket} */
  #enchufe;
  #enCurso = null;
  #cuenta = 0;
  #fallo = null;
  #capacidades = '';

  /** @param {{servidor: string, puerto?: number, plazo?: number, cifrado?: boolean, ca?: string[]}} donde */
  static async conectar({ servidor, puerto = PUERTO_CIFRADO, plazo = PLAZO, cifrado = !sinCifrar(servidor, puerto), ca = autoridades() }) {
    const buzon = new Buzon();
    const saludo = new Promise((bien, mal) => (buzon.#enCurso = { etiqueta: null, respuestas: [], bien, mal }));
    const enchufe = cifrado
      ? tls.connect({ host: servidor, port: puerto, servername: net.isIP(servidor) ? '' : servidor, minVersion: 'TLSv1.2', ca })
      : net.connect({ host: servidor, port: puerto });
    buzon.#enchufe = enchufe;
    const separar = separarRespuestas((partes) => buzon.#recibir(partes));
    enchufe.on('data', (trozo) => {
      try {
        separar(trozo);
      } catch (error) {
        enchufe.destroy(error);
      }
    });
    enchufe.setTimeout(plazo, () => enchufe.destroy(new ErrorDeCorreo('tardanza', 'el servidor no contesta')));
    enchufe.on('error', (error) => buzon.#romper(deRed(error)));
    enchufe.on('close', () => buzon.#romper(new ErrorDeCorreo('conexion', 'se ha cortado la conexión')));
    await saludo;
    return buzon;
  }

  #romper(error) {
    this.#fallo = this.#fallo || error;
    const { mal } = this.#enCurso || {};
    this.#enCurso = null;
    if (mal) mal(this.#fallo);
  }

  #recibir(partes) {
    const actual = this.#enCurso;
    const [primera] = partes;
    if (/^\* CAPABILITY /i.test(primera)) this.#capacidades = primera;
    if (!actual) return;
    if (actual.etiqueta === null) {
      // El saludo
      this.#enCurso = null;
      if (/^\* (OK|PREAUTH)/i.test(primera)) actual.bien();
      else actual.mal(new ErrorDeCorreo('servidor', String(primera).slice(0, 200)));
    } else if (primera.startsWith('+')) {
      if (actual.alSeguir) actual.alSeguir();
    } else if (primera.startsWith(`${actual.etiqueta} `)) {
      this.#enCurso = null;
      const [, estado, texto] = primera.slice(actual.etiqueta.length + 1).match(/^(\S+)\s*(.*)$/);
      if (/^OK$/i.test(estado)) actual.bien(actual.respuestas);
      else actual.mal(new ErrorDeCorreo('servidor', texto || estado));
    } else actual.respuestas.push(partes);
  }

  /** Manda una orden y espera a que acabe. Van de una en una. @returns {Promise<(string|Buffer)[][]>} */
  #ordenar(orden, alSeguir) {
    if (this.#fallo) return Promise.reject(this.#fallo);
    const etiqueta = `R${++this.#cuenta}`;
    return new Promise((bien, mal) => {
      this.#enCurso = { etiqueta, respuestas: [], bien, mal, alSeguir };
      this.#enchufe.write(`${etiqueta} ${orden}\r\n`);
    });
  }

  async entrar(usuario, clave) {
    await this.#ordenar('CAPABILITY');
    try {
      if (/ AUTH=PLAIN\b/i.test(this.#capacidades)) {
        // Admite cualquier letra; LOGIN, solo las de siempre
        const credencial = Buffer.from(`\0${usuario}\0${clave}`, 'utf8').toString('base64');
        await this.#ordenar('AUTHENTICATE PLAIN', () => this.#enchufe.write(`${credencial}\r\n`));
      } else await this.#ordenar(`LOGIN ${entreComillas(usuario)} ${entreComillas(clave)}`);
    } catch (error) {
      if (error.codigo === 'servidor') error.codigo = 'clave';
      throw error;
    }
  }

  /** ¿Es Gmail? Tiene su propia orden de búsqueda. */
  get esGmail() {
    return / X-GM-EXT-1\b/i.test(this.#capacidades);
  }

  /** @returns {Promise<{nombre: string, marcas: string[]}[]>} el nombre, tal como lo escribe el servidor */
  async carpetas() {
    const respuestas = await this.#ordenar('LIST "" "*"');
    const lista = [];
    for (const [linea, dato] of respuestas) {
      const m = linea.match(/^\* LIST \(([^)]*)\) (?:"(?:[^"\\]|\\.)*"|NIL) ?(.*)$/i);
      if (!m) continue;
      const nombre = dato ? dato.toString('utf8') : m[2].startsWith('"') ? m[2].slice(1, -1).replace(/\\(.)/g, '$1') : m[2];
      lista.push({ nombre, marcas: m[1].toLowerCase().split(/\s+/).filter(Boolean) });
    }
    return lista;
  }

  /**
   * Abre una carpeta sin poder cambiarla. `validez` cambia si el servidor vuelve a numerar
   * los mensajes; `siguiente` es el número que llevará el próximo.
   */
  async abrir(nombre) {
    const lineas = (await this.#ordenar(`EXAMINE ${entreComillas(nombre)}`)).map(([linea]) => linea).join('\n');
    const numero = (re) => Number((lineas.match(re) || [])[1] || 0);
    return { validez: numero(/\[UIDVALIDITY (\d+)\]/i), siguiente: numero(/\[UIDNEXT (\d+)\]/i), mensajes: numero(/^\* (\d+) EXISTS/im) };
  }

  /** @returns {Promise<number[]>} números de los mensajes que cumplen, de menor a mayor */
  async buscar(criterio) {
    const respuestas = await this.#ordenar(`UID SEARCH ${criterio}`);
    const numeros = respuestas.flatMap(([linea]) => (/^\* SEARCH\b/i.test(linea) ? linea.slice(8).trim().split(/\s+/).filter(Boolean).map(Number) : []));
    return [...new Set(numeros)].sort((a, b) => a - b);
  }

  /** @returns {Promise<string[]>} los mensajes enteros, como un archivo .eml */
  async bajar(numeros) {
    const respuestas = await this.#ordenar(`UID FETCH ${rangos(numeros)} (UID BODY.PEEK[])`);
    return respuestas.filter(([linea, cuerpo]) => /^\* \d+ FETCH /i.test(linea) && Buffer.isBuffer(cuerpo) && cuerpo.length).map(([, cuerpo]) => cuerpo.toString('utf8'));
  }

  async salir() {
    try {
      await this.#ordenar('LOGOUT');
    } catch (error) {
      // Algunos servidores cuelgan antes de despedirse
    }
    this.#fallo = this.#fallo || new ErrorDeCorreo('conexion', 'cerrado');
    this.#enchufe.destroy();
  }
}
