/**
 * Lee un .zip, como el que da Google Takeout, sin descomprimir más que lo que se
 * pide. Vale para el navegador y para Node: solo necesita un Blob.
 */

const FIN_DEL_INDICE = 0x06054b50;
const ENTRADA = 0x02014b50;
/** El índice va al final, seguido de un comentario de 64 KB como mucho. */
const COLA = 65557;
const [SIN_COMPRIMIR, DEFLATE] = [0, 8];

const leer = async (blob, desde, hasta) => new DataView(await blob.slice(desde, hasta).arrayBuffer());

/**
 * @param {Blob} zip
 * @returns {Promise<{nombre: string, abrir: () => Promise<ReadableStream<Uint8Array>>}[]>}
 */
export async function archivosDeZip(zip) {
  const cola = await leer(zip, Math.max(0, zip.size - COLA), zip.size);
  let fin = cola.byteLength - 22;
  while (fin >= 0 && cola.getUint32(fin, true) !== FIN_DEL_INDICE) fin--;
  if (fin < 0) throw new Error('el .zip está incompleto');
  const cuantos = cola.getUint16(fin + 10, true);
  const inicio = cola.getUint32(fin + 16, true);
  if (inicio === 0xffffffff) throw new Error('el .zip es demasiado grande: descomprímelo antes');
  const indice = await leer(zip, inicio, inicio + cola.getUint32(fin + 12, true));

  const archivos = [];
  let p = 0;
  for (let i = 0; i < cuantos; i++) {
    if (indice.getUint32(p, true) !== ENTRADA) throw new Error('el .zip está dañado');
    const [largoNombre, largoExtra, largoNota] = [28, 30, 32].map((d) => indice.getUint16(p + d, true));
    const entrada = { metodo: indice.getUint16(p + 10, true), tamano: indice.getUint32(p + 20, true), donde: indice.getUint32(p + 42, true) };
    const nombre = new TextDecoder().decode(new Uint8Array(indice.buffer, p + 46, largoNombre));
    archivos.push({ nombre, abrir: () => abrir(zip, entrada) });
    p += 46 + largoNombre + largoExtra + largoNota;
  }
  return archivos;
}

async function abrir(zip, { metodo, tamano, donde }) {
  if (metodo !== SIN_COMPRIMIR && metodo !== DEFLATE) throw new Error('el .zip usa una compresión rara: descomprímelo antes');
  const cabecera = await leer(zip, donde, donde + 30);
  const inicio = donde + 30 + cabecera.getUint16(26, true) + cabecera.getUint16(28, true);
  const bytes = zip.slice(inicio, inicio + tamano).stream();
  return metodo === DEFLATE ? bytes.pipeThrough(new DecompressionStream('deflate-raw')) : bytes;
}
