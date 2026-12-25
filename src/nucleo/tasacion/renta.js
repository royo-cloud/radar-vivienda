/** Método de actualización de rentas, en su versión directa: lo que vale una vivienda por lo que renta. */

/**
 * @param {{rentaM2: number, gastos?: number, rentabilidad: number}} datos
 *   alquiler en €/m² al mes, gastos en tanto por uno de la renta y rentabilidad exigida en tanto por uno
 * @returns {number} €/m²
 */
export function valorPorRenta({ rentaM2, gastos = 0, rentabilidad }) {
  return (rentaM2 * 12 * (1 - gastos)) / rentabilidad;
}

/** Rentabilidad bruta (sobre el precio) y neta (tras gastos y sobre el coste total de compra). */
export function rentabilidades({ em2, costeTotalM2, rentaM2, gastos = 0 }) {
  const anual = rentaM2 * 12;
  return { bruta: anual / em2, neta: (anual * (1 - gastos)) / (costeTotalM2 || em2), aniosDeAlquiler: em2 / anual };
}
