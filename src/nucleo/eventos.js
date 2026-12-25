/**
 * El evento es la unidad del histórico: «tal día, tal portal dijo que tal
 * anuncio costaba tanto». Todo lo demás (viviendas, rebajas, valoración) se
 * calcula a partir de una lista de eventos, así que se puede recalcular siempre.
 */

/** Códigos que se guardan en la columna «tipo». */
export const TIPOS_DE_EVENTO = {
  alta: 'n', // anuncio nuevo
  precio: 'p', // cambio de precio
  visto: 'v', // aparece en un correo, sin novedad
  baja: 'x', // ya no está publicado
  vuelve: 'r', // vuelve a publicarse
};

/** Columnas de la hoja «Eventos» y del CSV. Se leen y se escriben por nombre: se pueden añadir o cambiar de sitio. */
export const COLUMNAS = [
  'fecha', 'portal', 'id', 'tipo', 'precio', 'antes', 'clase', 'dir', 'barrio', 'municipio', 'hab', 'm2', 'planta',
  'ext', 'asc', 'garaje', 'banos', 'marcas', 'alerta', 'zona', 'mensaje', 'ruta',
];

/** Evento leído de un correo -> fila de la tabla, con sus columnas como claves. */
export function eventoAFila(evento, mensaje, zona) {
  const completo = { ...evento, tipo: TIPOS_DE_EVENTO[evento.tipo] || evento.tipo || 'v', zona, mensaje };
  return Object.fromEntries(COLUMNAS.map((c) => [c, completo[c] == null ? '' : sinFormula(completo[c])]));
}

/** Un texto que empiece por «=» se ejecutaría como fórmula al abrir la tabla en una hoja de cálculo. */
const sinFormula = (x) => (typeof x === 'string' ? x.replace(/^[=+@\s-]+/, '') : x);

/** Tabla con cabecera -> lista de objetos con claves = nombres de columna. */
export function tablaAObjetos(tabla) {
  if (!tabla || !tabla.length) return [];
  const cabecera = tabla[0].map((c) => String(c).trim());
  return tabla.slice(1).map((fila) => Object.fromEntries(cabecera.map((c, i) => [c, fila[i] == null ? '' : fila[i]])));
}
