/**
 * Correos inventados con la misma estructura que los de los portales. Ninguna
 * dirección, precio ni número de anuncio es real; «SECRETO» marca los parámetros
 * de seguimiento, que nunca deben aparecer en el resultado.
 */

export const IDEALISTA = 'idealista <noresponder@idealista.com>';
export const FOTOCASA = 'Fotocasa | Tu búsqueda <enviosfotocasa@fotocasa.es>';

const enlaceIdealista = (id, contenido) => `<a href="https://www.idealista.com/inmueble/${id}/?xts=SECRETO&amp;utm_medium=email">${contenido}</a>`;

/** Ficha de idealista. `lineas` son las que van debajo de la cabecera: precio, rasgos y texto. */
export function fichaIdealista({ id, cabecera, lineas }) {
  const titulo = id ? enlaceIdealista(id, cabecera) : cabecera;
  const foto = id ? `<tr><td>${enlaceIdealista(id, '<img src="https://img.example/x.jpg">')}</td></tr>` : '';
  return `<table>${foto}<tr><td>${titulo}</td></tr>${lineas.map((l) => `<tr><td>${l}</td></tr>`).join('')}</table>`;
}

export const correo = (asunto, html, { de = IDEALISTA, fecha = '2026-11-03T10:20:00+01:00' } = {}) => ({ de, asunto, fecha, html });

export const altaIdealista = correo(
  '¡Nuevo piso en tu búsqueda: Pisos Puerto Quimera!',
  `<html><head><style>p{color:red}</style></head><body><p>Hola:</p>${fichaIdealista({
    id: 900000101,
    cabecera: 'Piso en Calle de la Br&uacute;jula, 7, Ensanche del Faro, Puerto Quimera',
    lineas: ['250.000 &euro; <span>3.125 €/m²</span>', 'Garaje incluido 3 hab. 80 m&sup2; 4ª planta exterior con ascensor', 'Piso luminoso', 'Vivienda reformada con vistas al puerto'],
  })}</body></html>`,
);

export const rebajaIdealista = correo(
  '¡Bajada de precio en tu búsqueda: Pisos Puerto Quimera!',
  `<p>El precio de este anuncio ha bajado de 250.000 € a 239.900 €</p>${fichaIdealista({
    id: 900000101,
    cabecera: 'Piso en Calle de la Brújula, 7, Ensanche del Faro, Puerto Quimera',
    lineas: ['250.000€ ↓4%', '239.900 € 2.999 €/m²', '3 hab. 80 m² 4ª planta exterior con ascensor', 'Texto'],
  })}`,
  { fecha: '2026-11-20T09:00:00+01:00' },
);

/** Un favorito retirado llega sin enlace, y al pie trae anuncios ajenos. */
export const retiradaIdealista = correo(
  'Uno de tus favoritos ya no está publicado',
  `<p>Tu favorito ya no está publicado</p>${fichaIdealista({
    cabecera: 'Piso en Calle de la Brújula, 7, Ensanche del Faro, Puerto Quimera',
    lineas: ['239.900 € 2.999 €/m²', '3 hab. 80 m² 4ª planta exterior con ascensor', 'Texto'],
  })}<p>Recomendaciones de pisos similares</p>${fichaIdealista({
    id: 900000202,
    cabecera: 'Ático en Calle del Sextante, Ensanche del Faro, Puerto Quimera',
    lineas: ['310.000 € 3.875 €/m²', '2 hab. 80 m² 6ª planta exterior con ascensor', 'Otro'],
  })}`,
  { fecha: '2026-11-28T18:00:00+01:00' },
);

/** Ficha de Fotocasa: cada línea lleva el enlace, y la primera es una etiqueta («NOVEDAD», «NUDA PROPIEDAD»…). */
export const fichaFotocasa = ({ id, lineas, ruta = 'puerto-quimera/terraza-ascensor' }) =>
  [...lineas, 'Ver anuncio'].map((l) => `<p><a href="https://www.fotocasa.es/es/comprar/vivienda/${ruta}/${id}/d?token=SECRETO">${l}</a></p>`).join('\n');

export const altaFotocasa = correo(
  'Nuevo · Piso en tu búsqueda: Vivienda Venta',
  `${fichaFotocasa({ id: 900000303, lineas: ['NOVEDAD', '196.000 €', 'piso · Calle de la Quilla, Puerto Quimera', '2 habs · 56 m² · 1 baño'] })}
   <p>Resumen de tu búsqueda</p><p>Los Astilleros Venta Vivienda Hasta 300.000 € +2 habs.</p>`,
  { de: FOTOCASA },
);

export const rebajaFotocasa = correo(
  'Bajada de precio · Piso en tu búsqueda: Vivienda Venta',
  `${fichaFotocasa({ id: 900000303, lineas: ['BAJADA DE PRECIO -4%', '189.000 € 196.000 €', 'piso · Calle de la Quilla, Puerto Quimera', '2 habs · 56 m² · 1 baño'] })}
   <p>Resumen de tu búsqueda</p><p>Los Astilleros Venta Vivienda</p>`,
  { de: FOTOCASA, fecha: '2026-11-25T08:00:00+01:00' },
);

const cabeceraCodificada = (s) => `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
const imprimible = (s) =>
  [...Buffer.from(s, 'utf8')].map((b) => (b === 61 || b > 126 || (b < 32 && b !== 10) ? `=${b.toString(16).toUpperCase().padStart(2, '0')}` : String.fromCharCode(b))).join('');

/** Correo -> archivo .eml, en base64 o en «quoted-printable», como los mandan los portales. */
export function aEml({ de, asunto, fecha, html }, { base64 = false } = {}) {
  const [nombre, direccion] = [de.replace(/\s*<.*/, ''), de.match(/<(.*)>/)[1]];
  const cuerpo = base64 ? Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n') : imprimible(html).replace(/(.{70}(?<!=.?))/g, '$1=\n');
  return [
    `From: ${cabeceraCodificada(nombre)} <${direccion}>`,
    'To: alguien@example.com',
    `Subject: ${cabeceraCodificada(asunto)}`,
    `Date: ${new Date(fecha).toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="frontera"',
    '',
    '--frontera',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Versión de texto',
    '--frontera',
    'Content-Type: text/html; charset=utf-8',
    `Content-Transfer-Encoding: ${base64 ? 'base64' : 'quoted-printable'}`,
    '',
    cuerpo,
    '--frontera--',
    '',
  ].join('\r\n');
}
