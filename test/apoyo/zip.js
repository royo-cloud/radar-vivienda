import { crc32, deflateRawSync } from 'node:zlib';

/** Un .zip como el de Google Takeout: comprimido y con los tamaños solo en el índice del final. */
export function hacerZip(archivos, { comprimir = true, comentario = '' } = {}) {
  const partes = [];
  const indice = [];
  let donde = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const bytes = Buffer.from(contenido, 'utf8');
    const datos = comprimir ? deflateRawSync(bytes) : bytes;
    const titulo = Buffer.from(nombre, 'utf8');
    const cabecera = Buffer.alloc(30);
    cabecera.writeUInt32LE(0x04034b50, 0);
    cabecera.writeUInt16LE(0x0808, 6); // tamaños detrás de los datos, nombre en UTF-8
    cabecera.writeUInt16LE(comprimir ? 8 : 0, 8);
    cabecera.writeUInt16LE(titulo.length, 26);
    const detras = Buffer.alloc(16);
    [0x08074b50, crc32(bytes), datos.length, bytes.length].forEach((n, i) => detras.writeUInt32LE(n, i * 4));
    const entrada = Buffer.alloc(46);
    entrada.writeUInt32LE(0x02014b50, 0);
    entrada.writeUInt16LE(comprimir ? 8 : 0, 10);
    [crc32(bytes), datos.length, bytes.length].forEach((n, i) => entrada.writeUInt32LE(n, 16 + i * 4));
    entrada.writeUInt16LE(titulo.length, 28);
    entrada.writeUInt32LE(donde, 42);
    partes.push(cabecera, titulo, datos, detras);
    indice.push(entrada, titulo);
    donde += cabecera.length + titulo.length + datos.length + detras.length;
  }
  const tamano = indice.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(indice.length / 2, 10);
  fin.writeUInt32LE(tamano, 12);
  fin.writeUInt32LE(donde, 16);
  fin.writeUInt16LE(Buffer.byteLength(comentario), 20);
  return Buffer.concat([...partes, ...indice, fin, Buffer.from(comentario)]);
}
