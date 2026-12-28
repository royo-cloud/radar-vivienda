/** Qué ha cambiado entre dos lecturas del correo, y qué merece un aviso. */

/** Lo que tiene que estar por debajo de su valor para no dejarlo pasar. */
export const BUEN_PRECIO = -0.1;

/** ¿Piden por ella bastante menos de lo que vale, con datos fiables? @param {import('./tipos.js').Vivienda} v */
export const esBuenPrecio = (v) => Boolean(v.valor) && !v.exclusion && !v.retirada && !v.sospechosa && ['alta', 'media'].includes(v.valor.nivel) && v.diferencia <= BUEN_PRECIO;

/** Cómo está cada anuncio ahora, para comparar después. @param {import('./tipos.js').Vivienda[]} viviendas */
export const retrato = (viviendas) => new Map(viviendas.flatMap((v) => v.ids.map((id) => /** @type {const} */ ([id, { precio: v.precio, retirada: v.retirada }]))));

/**
 * @typedef {object} Cambio
 * @property {import('./tipos.js').Vivienda} v
 * @property {'sale'|'aparece'|'vuelve'|'baja'|'retirada'} que `aparece` es la que ya estaba en venta y no se había visto
 * @property {number} [antes] lo que pedían, si ha bajado
 */

/**
 * Compara por anuncio y no por vivienda: el mismo piso publicado otra vez, más barato, es
 * una rebaja, no un piso nuevo.
 *
 * @param {Map<string, {precio: number, retirada: boolean}>} antes el retrato de entonces
 * @param {import('./tipos.js').Vivienda[]} viviendas
 * @returns {Cambio[]}
 */
export function cambiosDesde(antes, viviendas) {
  /** @type {Cambio[]} */
  const cambios = [];
  for (const v of viviendas) {
    const previo = v.ids.map((id) => antes.get(id)).filter(Boolean).pop();
    if (!previo) {
      if (!v.retirada) cambios.push({ v, que: v.eventos[0].t === 'n' ? 'sale' : 'aparece' });
    } else if (v.retirada) {
      if (!previo.retirada) cambios.push({ v, que: 'retirada' });
    } else if (previo.retirada) cambios.push({ v, que: 'vuelve' });
    else if (v.precio < previo.precio) cambios.push({ v, que: 'baja', antes: previo.precio });
  }
  return cambios;
}
