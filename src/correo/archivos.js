import { tablaAObjetos } from '../nucleo/eventos.js';
import { completarZonas } from '../nucleo/zonas.js';
import { sumarCopia } from '../salidas/copia.js';
import { leerCsv } from '../salidas/csv.js';
import { filasDeMensajes, pareceDePortal, unirFilas } from './importar.js';
import { mensajesDeMbox } from './mensajes.js';
import { archivosDeZip } from './zip.js';

/** Lee los archivos que da una persona. Es el mismo código en la página y en la línea de comandos. */

/** Cómo empiezan los que no son texto, para explicar qué hacer con ellos. */
const FIRMAS = [
  ['\x1f\x8b', 'es un .tgz: elige «.zip» en Takeout o descomprímelo antes'],
  ['\xd0\xcf\x11\xe0', 'es un .msg de Outlook, que no se sabe leer: guárdalo como .eml'],
  ['%PDF', 'es un PDF'],
];

/** Un archivo como sucesión de textos: la copia de un buzón puede no caber en memoria. */
async function* trozos(flujo) {
  const lector = flujo.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) return;
    yield value;
  }
}

async function enteroDe(flujo) {
  let texto = '';
  for await (const t of trozos(flujo)) texto += t;
  return texto;
}

/**
 * Suma a los datos los avisos de unos archivos: copias del buzón (.mbox), correos
 * sueltos (.eml), el histórico (.csv), una copia de seguridad (.json) o un .zip que
 * los lleve dentro.
 *
 * @param {{nombre: string, blob: Blob}[]} archivos
 * @param {import('../nucleo/tipos.js').Datos} datos se modifica
 * @param {(texto: string) => void} [avisar] progreso
 */
export async function importarArchivos(archivos, datos, avisar = () => {}) {
  const r = { correos: 0, dePortales: 0, nuevos: 0, zonasNuevas: [], sinAnuncios: 0, reenviados: 0, ilegibles: 0, fallidos: [] };
  const mensajes = [];

  const leerCorreos = async (nombre, flujo) => {
    for await (const m of mensajesDeMbox(trozos(flujo))) {
      if (++r.correos % 500 === 0) avisar(`${nombre}: ${r.correos} correos leídos…`);
      if (pareceDePortal(m)) mensajes.push(m);
    }
  };
  const leerTexto = (nombre, original) => {
    const texto = original.trimStart(); // un mensaje copiado a mano suele empezar con líneas en blanco
    if (/\.csv$/i.test(nombre)) {
      const filas = tablaAObjetos(leerCsv(texto)).filter((f) => /^\d{4}-\d\d-\d\d/.test(f.fecha));
      if (!filas.length) throw new Error('no tiene avisos del Radar');
      if (!filas.some((f) => f.zona || f.alerta)) throw new Error('le falta la columna «zona»');
      r.nuevos += unirFilas(datos.eventos, filas);
    } else if (/\.json$/i.test(nombre)) {
      r.nuevos += sumarCopia(datos, texto);
    } else if (/^[\w-]+: ?\S/m.test(texto.slice(0, 5000))) {
      r.correos++;
      mensajes.push(texto);
    } else throw new Error('no parece un correo');
  };
  /** Uno que falla no impide leer los demás. */
  const intentar = async (nombre, leer) => {
    try {
      await leer();
    } catch (error) {
      r.fallidos.push(`${nombre}, ${error.message}`);
    }
  };
  const leerArchivo = async ({ nombre, blob }) => {
    const inicio = String.fromCharCode(...new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    const [, motivo] = FIRMAS.find(([firma]) => inicio.startsWith(firma)) || [];
    if (motivo) throw new Error(motivo);
    if (inicio.startsWith('PK')) {
      const dentro = (await archivosDeZip(blob)).filter((a) => /\.(mbox|eml|csv)$/i.test(a.nombre));
      if (!dentro.length) throw new Error('el .zip no lleva correos dentro');
      for (const a of dentro) {
        await intentar(a.nombre, async () => {
          if (/\.mbox$/i.test(a.nombre)) await leerCorreos(nombre, await a.abrir());
          else leerTexto(a.nombre, await enteroDe(await a.abrir()));
        });
      }
    } else if (inicio === 'From ') await leerCorreos(nombre, blob.stream()); // Apple Mail lo entrega sin extensión
    else leerTexto(nombre, await blob.text());
  };

  for (const archivo of archivos) await intentar(archivo.nombre, () => leerArchivo(archivo));
  completarZonas(datos); // antes de los correos: así caen en las zonas que traiga el histórico
  const { filas, sinZona, ...cuenta } = filasDeMensajes(mensajes, datos.zonas);
  r.dePortales = mensajes.length;
  r.nuevos += unirFilas(datos.eventos, filas);
  return { ...r, ...cuenta };
}
