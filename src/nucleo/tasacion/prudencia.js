/** Lecturas prudentes de un valor: las que hace un banco o un supervisor. */

/**
 * Valor por comparación ajustado (ECO art. 23): reducción que se aplica cuando es
 * probable una caída significativa y duradera de precios. Si no hay datos para
 * calcularla, 10 %, o 15 % si los precios son muy volátiles.
 */
export function valorAjustado(valor, { volatil = false } = {}) {
  return valor * (volatil ? 0.85 : 0.9);
}

/**
 * Media de los últimos seis años en relación con el precio actual. Al revisar al
 * alza una garantía residencial, la norma europea no deja superar esa media ni el
 * valor de origen, el mayor de los dos (Reglamento (UE) 575/2013, art. 229.1).
 *
 * @param {number[]} indice índice trimestral de precios, del más antiguo al más reciente
 * @returns {{cociente: number, trimestres: number} | null} cociente < 1: hoy se paga más que la media
 */
export function mediaDeSeisAnios(indice) {
  const ultimos = (indice || []).filter((x) => x > 0).slice(-24);
  if (ultimos.length < 8) return null;
  const media6 = ultimos.reduce((s, x) => s + x, 0) / ultimos.length;
  return { cociente: media6 / ultimos[ultimos.length - 1], trimestres: ultimos.length };
}

/** Lleva un importe medio de los últimos doce meses a precios del último trimestre. */
export function factorDeActualizacion(indice) {
  const ultimos = (indice || []).filter((x) => x > 0).slice(-4);
  if (ultimos.length < 4) return null;
  return ultimos[3] / (ultimos.reduce((s, x) => s + x, 0) / 4);
}
