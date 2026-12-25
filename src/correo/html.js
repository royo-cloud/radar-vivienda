/**
 * HTML de un correo -> texto con el que trabajan los portales.
 *
 * De los enlaces solo se conserva el identificador del anuncio: los correos
 * llevan parámetros de seguimiento que identifican a quien los recibe, y no
 * deben guardarse en ningún sitio.
 */

const VOCALES = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' };
const ENTIDADES = {
  nbsp: ' ', euro: '€', lt: '<', gt: '>', quot: '"', apos: "'", ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', ccedil: 'ç',
  Ccedil: 'Ç', agrave: 'à', egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù', iuml: 'ï', ordf: 'ª', ordm: 'º', sup2: '²',
  middot: '·', hellip: '…', darr: '↓', uarr: '↑', rsquo: '’', lsquo: '‘', iexcl: '¡', iquest: '¿',
};

const letraDeCodigo = (n) => (n <= 0x10ffff ? String.fromCodePoint(n) : '');

export function decodificarEntidades(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => letraDeCodigo(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => letraDeCodigo(Number(n)))
    .replace(/&([aeiouAEIOU])acute;/g, (_, c) => VOCALES[c])
    .replace(/&(\w+);/g, (todo, nombre) => (ENTIDADES[nombre] === undefined ? todo : ENTIDADES[nombre]))
    .replace(/&amp;/g, '&');
}

/** Gmail envuelve los enlaces en una redirección: se recupera el de verdad. */
function enlaceReal(url) {
  const envuelto = url.match(/[?&]q=(http[^&]+)/);
  if (!envuelto) return url;
  try {
    return decodeURIComponent(envuelto[1]);
  } catch (e) {
    return url;
  }
}

/**
 * @param {string} html
 * @param {(url: string) => string|null} marcaDeEnlace devuelve la marca que sustituye al enlace, p. ej. '⟦123⟧'
 */
export function htmlATexto(html, marcaDeEnlace) {
  const sinCabeceras = html.replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const conMarcas = sinCabeceras.replace(/<a\b[^>]*href=(["'])([\s\S]*?)\1[^>]*>/gi, (_, comilla, url) => {
    const marca = marcaDeEnlace(enlaceReal(decodificarEntidades(url)));
    return marca ? ` ${marca} ` : ' ';
  });
  return decodificarEntidades(
    conMarcas.replace(/<br\s*\/?>|<\/(tr|p|div|table|h\d|li)>/gi, '\n').replace(/<[^>]+>/g, ' '),
  )
    .replace(/[\u200b-\u200d\u2007\ufeff\u00ad]|\u034f/g, '') // caracteres invisibles de relleno
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/(\s*\n\s*)+/g, '\n')
    .trim();
}
