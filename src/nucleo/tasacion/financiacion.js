/** La tasación vista desde la hipoteca: cuánto presta el banco y cuánto hay que poner. */

/** Tope habitual de financiación para vivienda habitual, sobre el menor de precio y tasación. */
export const PORCENTAJE_FINANCIABLE = 0.8;

/**
 * @param {object} d
 * @param {number} d.precio precio de compra acordado
 * @param {number} d.tasacion valor de tasación (real o supuesto)
 * @param {number} [d.porcentaje] parte del menor de los dos que presta el banco
 * @param {number} [d.gastos] notaría, registro y gestoría
 * @param {number} [d.itp] impuesto de transmisiones, en tanto por uno
 * @param {number} [d.valorReferencia] valor de referencia del Catastro: si supera al precio, se tributa por él
 */
export function financiar({ precio, tasacion, porcentaje = PORCENTAJE_FINANCIABLE, itp = 0, gastos = 0, valorReferencia = 0 }) {
  const prestamo = porcentaje * Math.min(precio, tasacion);
  const impuesto = itp * Math.max(precio, valorReferencia || 0);
  return {
    prestamo,
    entrada: precio - prestamo,
    impuesto,
    gastos,
    ahorro: precio - prestamo + impuesto + gastos,
    ltv: prestamo / tasacion,
    ltc: prestamo / precio,
  };
}

/** Cuota mensual constante (sistema francés). */
export function cuotaMensual(capital, interesAnual, anios) {
  const n = anios * 12;
  const i = interesAnual / 12;
  return i ? (capital * i) / (1 - (1 + i) ** -n) : capital / n;
}
