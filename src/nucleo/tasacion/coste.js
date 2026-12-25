/**
 * Método del coste y descomposición entre suelo y construcción. Fórmulas del
 * Reglamento de valoraciones de la Ley de Suelo (RD 1492/2011) y límites de la
 * Orden ECO/805/2003.
 */

/** Vida útil máxima de un edificio residencial, en años (ECO art. 19.2.b; RD 1492/2011, anexo III). */
export const VIDA_UTIL_RESIDENCIAL = 100;

/** Coeficiente C por estado de conservación (RD 1492/2011, anexo II). */
export const CONSERVACION = { normal: 1, regular: 0.85, deficiente: 0.5, ruinoso: 0 };

/** Gastos generales y beneficio del promotor (RD 1492/2011, art. 22.2): 1,40 en general, entre 1,20 y 1,50. */
export const K_PROMOCION = 1.4;

/**
 * Coeficiente β de depreciación por antigüedad y conservación (RD 1492/2011,
 * art. 18.4 y anexo II): 0 es nuevo, 1 es sin valor.
 *
 * β = 1 − [1 − (a + a²) / 2] · C, con a = antigüedad / vida útil.
 */
export function coeficienteDepreciacion(antiguedad, { conservacion = 'normal', vidaUtil = VIDA_UTIL_RESIDENCIAL } = {}) {
  const a = Math.min(1, Math.max(0, antiguedad / vidaUtil));
  return 1 - (1 - (a + a * a) / 2) * CONSERVACION[conservacion];
}

/**
 * Reparte un valor de venta entre suelo y construcción por el método residual
 * estático: suelo = Vv / K − construcción (RD 1492/2011, art. 22.2).
 *
 * @param {{em2: number, coste: number, antiguedad?: number, conservacion?: string, k?: number}} datos en €/m²
 */
export function descomponerValor({ em2, coste, antiguedad = 0, conservacion = 'normal', k = K_PROMOCION }) {
  const beta = coeficienteDepreciacion(antiguedad, { conservacion });
  const construccion = coste * (1 - beta);
  const suelo = em2 / k - construccion;
  return { beta, construccion, suelo, promocion: em2 - em2 / k, pesoSuelo: suelo / (suelo + construccion) };
}

/**
 * Lo que costaría volver a construir la vivienda, sin el suelo: orienta el
 * capital del seguro (ECO, disposición adicional primera).
 */
export function valorDeReconstruccion(m2, coste) {
  return m2 * coste;
}
