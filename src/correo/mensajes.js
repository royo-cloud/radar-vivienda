/** Lectura de archivos .eml (un mensaje) y .mbox (muchos), sin dependencias. */

/**
 * @typedef {object} Mensaje
 * @property {string} de
 * @property {string} asunto
 * @property {Date|null} fecha
 * @property {string} cuerpo HTML si lo hay; si no, texto
 */

/** Cada mensaje de un .mbox empieza por una línea «From …» seguida de una cabecera. */
const SEPARACION = /^From (?=.*\r?\n[\w-]+:)/m;

/**
 * Recorre un .mbox trozo a trozo, sin cargarlo entero: la copia de un buzón
 * puede ocupar gigas. Vale para Google Takeout, Thunderbird y Apple Mail.
 *
 * @param {AsyncIterable<string>|Iterable<string>} trozos
 */
export async function* mensajesDeMbox(trozos) {
  let mensaje = '';
  let cola = '';
  for await (const trozo of trozos) {
    let [abierto, ...siguientes] = (cola + trozo).split(SEPARACION);
    for (const siguiente of siguientes) {
      if ((mensaje + abierto).trim()) yield limpiarMbox(mensaje + abierto);
      mensaje = 'From ';
      abierto = siguiente;
    }
    // Las dos últimas líneas esperan al trozo siguiente: la separación puede caer entre los dos
    const corte = abierto.lastIndexOf('\n', abierto.lastIndexOf('\n') - 1) + 1;
    mensaje += abierto.slice(0, corte);
    cola = abierto.slice(corte);
  }
  if ((mensaje + cola).trim()) yield limpiarMbox(mensaje + cola);
}

/** Quita la línea «From …» y deshace el escapado de las que empiezan igual en el cuerpo. */
const limpiarMbox = (m) => m.replace(/^From .*\r?\n/, '').replace(/^>(>*From )/gm, '$1');

/** @returns {Mensaje} */
export function leerMensaje(texto) {
  const { cabeceras } = partir(texto);
  const parte = mejorParte(texto);
  const fecha = new Date(cabeceras.date);
  return {
    de: decodificarCabecera(cabeceras.from || ''),
    asunto: decodificarCabecera(cabeceras.subject || ''),
    fecha: Number.isNaN(fecha.getTime()) ? null : fecha,
    cuerpo: parte ? parte.contenido : '',
  };
}

function partir(texto) {
  const corte = texto.search(/\r?\n\r?\n/);
  const cabecera = corte < 0 ? texto : texto.slice(0, corte);
  const cabeceras = {};
  for (const linea of cabecera.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const m = linea.match(/^([\w-]+):\s*(.*)$/);
    if (m && !cabeceras[m[1].toLowerCase()]) cabeceras[m[1].toLowerCase()] = m[2];
  }
  return { cabeceras, cuerpo: corte < 0 ? '' : texto.slice(corte).replace(/^(\r?\n){2}/, '') };
}

/** Recorre las partes MIME y se queda con el HTML; si no hay, con el texto. */
function mejorParte(texto) {
  const { cabeceras, cuerpo } = partir(texto);
  const tipo = cabeceras['content-type'] || 'text/plain';
  const frontera = (tipo.match(/boundary="?([^";]+)"?/i) || [])[1];
  if (frontera) {
    const partes = cuerpo
      .split(`--${frontera}`)
      .slice(1)
      .filter((p) => !p.startsWith('--'))
      .map((p) => mejorParte(p.replace(/^\r?\n/, '')))
      .filter(Boolean);
    return partes.find((p) => p.esHtml) || partes[0] || null;
  }
  if (!/^text\//i.test(tipo)) return null;
  const juego = (tipo.match(/charset="?([\w-]+)"?/i) || [])[1] || 'utf-8';
  return {
    esHtml: /html/i.test(tipo),
    contenido: decodificarCuerpo(cuerpo, (cabeceras['content-transfer-encoding'] || '').toLowerCase(), juego),
  };
}

function decodificarCuerpo(cuerpo, codificacion, juego) {
  if (/base64/.test(codificacion)) return aTexto(deBase64(cuerpo), juego);
  if (!/quoted/.test(codificacion)) return cuerpo;
  const suelto = deImprimible(cuerpo);
  // Si el archivo ya venía decodificado, no se vuelve a interpretar como bytes
  return /[\u0080-\uffff]/.test(cuerpo) ? suelto : aTexto(suelto, juego);
}

/** Cabeceras codificadas: «=?UTF-8?Q?=C2=A1Nuevo_piso?=» */
function decodificarCabecera(s) {
  return s
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=/gi, (_, juego, modo, valor) =>
      aTexto(/b/i.test(modo) ? deBase64(valor) : deImprimible(valor.replace(/_/g, ' ')), juego),
    );
}

/** Lo que se pueda: las listas de correo pegan su pie detrás, y `atob` no perdona ni una letra de más. */
function deBase64(s) {
  const limpio = s.replace(/\s/g, '').match(/^[A-Za-z0-9+/]*/)[0];
  return atob(limpio.slice(0, limpio.length - (limpio.length % 4 === 1 ? 1 : 0)));
}

function deImprimible(s) {
  return s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/** Cadena de bytes -> texto en su juego de caracteres. */
function aTexto(bytes, juego) {
  const datos = Uint8Array.from(bytes, (c) => c.charCodeAt(0) & 255);
  try {
    return new TextDecoder(juego).decode(datos);
  } catch (e) {
    return new TextDecoder('utf-8').decode(datos);
  }
}
