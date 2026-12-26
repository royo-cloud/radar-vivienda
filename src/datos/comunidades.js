/**
 * Datos de partida por comunidad autónoma. La clave es el código del INE, que es
 * también el que devuelve CartoCiudad.
 *
 * `itp`: tipo general del impuesto de transmisiones para vivienda usada, sin
 * bonificaciones. Donde hay tramos, es el primero y `itpDesde` indica a partir de
 * qué precio sube. `cambios` lleva los ya aprobados que empiezan más tarde. Son un
 * valor de partida que el usuario puede corregir. Fuentes en docs/fuentes.md.
 */
export const ITP_VIGENTE = 'diciembre de 2026';

export const COMUNIDADES = {
  '01': { nombre: 'Andalucía', ine: 'Andalucía', itp: 0.07, cambios: [{ desde: '2027-01-01', itp: 0.0675 }] },
  '02': { nombre: 'Aragón', ine: 'Aragón', itp: 0.08, itpDesde: 400000 },
  '03': { nombre: 'Asturias', ine: 'Asturias, Principado de', itp: 0.08, itpDesde: 300000 },
  '04': { nombre: 'Illes Balears', ine: 'Balears, Illes', itp: 0.08, itpDesde: 400000 },
  '05': { nombre: 'Canarias', ine: 'Canarias', itp: 0.065 },
  '06': { nombre: 'Cantabria', ine: 'Cantabria', itp: 0.09 },
  '07': { nombre: 'Castilla y León', ine: 'Castilla y León', itp: 0.08, itpDesde: 250000 },
  '08': { nombre: 'Castilla-La Mancha', ine: 'Castilla - La Mancha', itp: 0.09 },
  '09': { nombre: 'Cataluña', ine: 'Cataluña', itp: 0.1, itpDesde: 600000 },
  '10': { nombre: 'Comunitat Valenciana', ine: 'Comunitat Valenciana', itp: 0.09, itpDesde: 1000000 },
  '11': { nombre: 'Extremadura', ine: 'Extremadura', itp: 0.08, itpDesde: 360000 },
  '12': { nombre: 'Galicia', ine: 'Galicia', itp: 0.08 },
  '13': { nombre: 'Comunidad de Madrid', ine: 'Madrid, Comunidad de', itp: 0.06 },
  '14': { nombre: 'Región de Murcia', ine: 'Murcia, Región de', itp: 0.0775 },
  '15': { nombre: 'Navarra', ine: 'Navarra, Comunidad Foral de', itp: 0.06 },
  '16': { nombre: 'País Vasco', ine: 'País Vasco', itp: 0.04 },
  '17': { nombre: 'La Rioja', ine: 'Rioja, La', itp: 0.07 },
  '18': { nombre: 'Ceuta', ine: 'Ceuta', itp: 0.06 },
  '19': { nombre: 'Melilla', ine: 'Melilla', itp: 0.06 },
};

/** Tipo vigente en una fecha. */
const itpEn = ({ itp, cambios = [] }, hoy) => cambios.filter((c) => c.desde <= hoy).reduce((_, c) => c.itp, itp);

/** ITP general de una comunidad en una fecha, por su código del INE. */
export const itpDe = (codigo, hoy) => itpEn(COMUNIDADES[codigo], hoy);

/**
 * Comunidad de una zona, a partir de las calles ya situadas.
 *
 * @param {import('../nucleo/tipos.js').Fila[]} calles
 * @param {string} hoy fecha ISO, para saber qué tipo de ITP se aplica
 */
export function comunidadDe(calles, hoy) {
  const cuenta = {};
  for (const c of calles) if (COMUNIDADES[c.comunidad]) cuenta[c.comunidad] = (cuenta[c.comunidad] || 0) + 1;
  const codigo = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0];
  return codigo ? { codigo, ...COMUNIDADES[codigo], itp: itpEn(COMUNIDADES[codigo], hoy) } : null;
}
