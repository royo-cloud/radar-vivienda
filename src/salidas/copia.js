import { unirFilas } from '../correo/importar.js';
import { claveDeVia } from '../nucleo/calles.js';
import { sumarZona } from '../nucleo/zonas.js';

/** Copia de seguridad: todo lo que guarda la aplicación, en un archivo JSON. */

const VERSION = 1;
const DE_CADA_ZONA = ['referencias', 'poligonos'];
const SUELTAS = ['notas', 'indices', 'fincas'];
/** Tablas y lo que distingue a una fila de otra. */
const TABLAS = {
  calles: (c) => `${c.zona}|${claveDeVia(c.clave, c.municipio)}`,
  notariado: (n) => [n.zona, n.fecha, n.ambito, n.tipo, n.construccion].join('|'),
};

export function escribirCopia(datos, fecha) {
  return JSON.stringify({ radar: VERSION, fecha, ...datos });
}

/**
 * Suma una copia a los datos. Lo que ya hay manda: una copia vieja no pisa una
 * nota nueva.
 *
 * @param {import('../nucleo/tipos.js').Datos} datos se modifica; solo se completan las partes que tenga
 * @param {string} texto contenido del archivo
 * @returns {number} avisos nuevos
 */
export function sumarCopia(datos, texto) {
  let copia;
  try {
    copia = JSON.parse(texto);
  } catch (error) {
    throw new Error('no se entiende', { cause: error });
  }
  if (!copia || copia.radar !== VERSION || !Array.isArray(copia.eventos)) throw new Error('no es una copia de seguridad del Radar');

  for (const z of copia.zonas) {
    const { id } = sumarZona(datos.zonas, z.nombre, z);
    for (const parte of DE_CADA_ZONA) if (datos[parte] && copia[parte] && copia[parte][z.id] && !datos[parte][id]) datos[parte][id] = copia[parte][z.id];
  }
  for (const parte of SUELTAS) if (datos[parte]) datos[parte] = { ...copia[parte], ...datos[parte] };
  for (const [parte, clave] of Object.entries(TABLAS)) {
    if (!datos[parte]) continue;
    const vistas = new Set(datos[parte].map(clave));
    datos[parte].push(...(copia[parte] || []).filter((f) => !vistas.has(clave(f))));
  }
  return unirFilas(datos.eventos, copia.eventos);
}
