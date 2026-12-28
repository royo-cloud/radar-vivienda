import { randomUUID } from 'node:crypto';
import { constants, copyFile, mkdir, open, readFile, readdir, rename, rm, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';

/**
 * La carpeta de datos del programa. El histórico es un CSV, que se abre con cualquier hoja
 * de cálculo; lo demás, JSON. Todo se escribe primero aparte y luego se cambia de nombre:
 * si se va la luz a medias, queda lo de antes entero.
 *
 * El histórico no se puede volver a pedir a nadie, así que cada día se guarda una copia.
 */

const HISTORICO = 'historico.csv';
const COPIAS = 'copias';
const COPIAS_GUARDADAS = 10;
/** Nombres que se admiten: ni rutas ni puntos. */
const NOMBRE = /^[a-z][a-z0-9-]*\.(json|csv)$/;

export class Carpeta {
  #ruta;
  #turno = Promise.resolve();

  constructor(ruta) {
    this.#ruta = ruta;
  }

  get ruta() {
    return this.#ruta;
  }

  #donde(nombre) {
    if (!NOMBRE.test(nombre)) throw new Error(`nombre no admitido: ${nombre}`);
    return join(this.#ruta, nombre);
  }

  /** @returns {Promise<string|null>} null si no existe */
  async leer(nombre) {
    try {
      return await readFile(this.#donde(nombre), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  /** Un JSON que no se entiende se aparta con otro nombre y se sigue sin él. */
  async leerJson(nombre, siFalta = null) {
    const texto = await this.leer(nombre);
    if (texto == null) return siFalta;
    try {
      return JSON.parse(texto);
    } catch (error) {
      await rename(this.#donde(nombre), join(this.#ruta, `${nombre}.${Date.now()}.estropeado`));
      return siFalta;
    }
  }

  /** Las escrituras van en fila: dos a la vez sobre el mismo archivo se pisarían. */
  escribir(nombre, texto, hoy) {
    const destino = this.#donde(nombre);
    const hacer = async () => {
      await mkdir(this.#ruta, { recursive: true });
      if (nombre === HISTORICO && hoy) await this.#copiar(hoy);
      const aparte = `${destino}.${randomUUID().slice(0, 8)}.nuevo`;
      const archivo = await open(aparte, 'w', 0o600);
      try {
        await archivo.writeFile(texto, 'utf8');
        await archivo.sync();
      } finally {
        await archivo.close();
      }
      try {
        await conPaciencia(() => rename(aparte, destino));
      } catch (error) {
        await unlink(aparte).catch(() => {});
        throw error;
      }
    };
    const esta = this.#turno.then(hacer);
    this.#turno = esta.catch(() => {});
    return esta;
  }

  escribirJson(nombre, valor) {
    return this.escribir(nombre, JSON.stringify(valor));
  }

  /** La primera escritura del día guarda antes cómo estaba el histórico. */
  async #copiar(hoy) {
    if (!/^\d{4}-\d\d-\d\d$/.test(hoy)) return;
    const carpeta = join(this.#ruta, COPIAS);
    await mkdir(carpeta, { recursive: true });
    try {
      await copyFile(join(this.#ruta, HISTORICO), join(carpeta, `historico-${hoy}.csv`), constants.COPYFILE_EXCL);
    } catch (error) {
      return; // ya está hecha, o es el primer día
    }
    const copias = (await readdir(carpeta)).filter((f) => /^historico-\d{4}-\d\d-\d\d\.csv$/.test(f)).sort();
    for (const vieja of copias.slice(0, -COPIAS_GUARDADAS)) await unlink(join(carpeta, vieja));
  }

  /** Lo borra todo, también las copias. Solo lo que es suyo: la ruta la pone el programa. */
  async vaciar() {
    await this.#turno;
    if (basename(this.#ruta) !== 'datos') throw new Error('esa no es la carpeta de datos');
    await rm(this.#ruta, { recursive: true, force: true });
  }
}

/** En Windows, un antivirus puede tener el archivo cogido un instante. */
async function conPaciencia(hacer) {
  for (let intento = 0; ; intento++) {
    try {
      return await hacer();
    } catch (error) {
      if (intento === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await new Promise((r) => setTimeout(r, 40 * 2 ** intento));
    }
  }
}
