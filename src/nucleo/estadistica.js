/**
 * Estadística básica y regresión robusta. Sin dependencias y sin estado: las
 * mismas funciones corren en el navegador, en Node y en Google Apps Script.
 */

const HUBER = 1.345;
const MAD_A_SIGMA = 0.6745;

export function media(valores) {
  return valores.length ? valores.reduce((suma, x) => suma + x, 0) / valores.length : null;
}

/** Cuantil con interpolación lineal (tipo 7, el de NumPy y R por defecto). */
export function cuantil(valores, q) {
  if (!valores.length) return null;
  const orden = valores.slice().sort((a, b) => a - b);
  const h = (orden.length - 1) * q;
  const i = Math.floor(h);
  const siguiente = orden[i + 1] === undefined ? orden[i] : orden[i + 1];
  return orden[i] + (h - i) * (siguiente - orden[i]);
}

export function mediana(valores) {
  return cuantil(valores, 0.5);
}

/** Desviación típica robusta a partir de la desviación absoluta mediana. */
export function sigmaRobusta(valores) {
  if (!valores.length) return null;
  const centro = mediana(valores);
  return mediana(valores.map((x) => Math.abs(x - centro))) / MAD_A_SIGMA;
}

/** Inversa por Gauss-Jordan con pivote parcial. */
export function inversa(matriz) {
  const n = matriz.length;
  const A = matriz.map((fila, i) => fila.concat(fila.map((_, j) => (i === j ? 1 : 0))));
  for (let c = 0; c < n; c++) {
    let pivote = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[pivote][c])) pivote = r;
    [A[c], A[pivote]] = [A[pivote], A[c]];
    const d = A[c][c];
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) {
      const f = r === c ? 0 : A[r][c];
      if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((fila) => fila.slice(n));
}

/**
 * Regresión lineal con penalización ridge (la primera columna, la base, no se
 * penaliza) y pesos de Huber, para que un anuncio absurdo no mueva la recta.
 * `lambda` puede ser una para todas las columnas o una por columna.
 *
 * Devuelve también el residuo «dejando uno fuera» de cada observación: el error
 * que habría tenido el modelo si no hubiera visto esa vivienda.
 *
 * @param {number[][]} X filas de variables; la primera columna debe ser 1
 * @param {number[]} y respuesta
 * @param {{lambda?: number|number[], iteraciones?: number}} [opciones]
 */
export function regresionRobusta(X, y, { lambda = 1, iteraciones = 25 } = {}) {
  const n = X.length;
  const k = X[0].length;
  const penalizacion = Array.isArray(lambda) ? lambda : new Array(k).fill(lambda);
  let pesos = y.map(() => 1);
  let coef;
  let residuos;
  let inv;

  for (let vuelta = 0; vuelta < iteraciones; vuelta++) {
    const XtX = Array.from({ length: k }, () => new Array(k).fill(0));
    const Xty = new Array(k).fill(0);
    for (let l = 0; l < n; l++) {
      for (let i = 0; i < k; i++) {
        const wx = pesos[l] * X[l][i];
        if (!wx) continue;
        Xty[i] += wx * y[l];
        for (let j = 0; j < k; j++) XtX[i][j] += wx * X[l][j];
      }
    }
    for (let i = 1; i < k; i++) XtX[i][i] += penalizacion[i];
    inv = inversa(XtX);
    coef = inv.map((fila) => fila.reduce((s, a, i) => s + a * Xty[i], 0));
    residuos = X.map((x, l) => y[l] - x.reduce((s, a, i) => s + a * coef[i], 0));
    const escala = Math.max(1e-6, mediana(residuos.map(Math.abs)) / MAD_A_SIGMA);
    pesos = residuos.map((e) => Math.min(1, (HUBER * escala) / Math.max(1e-12, Math.abs(e))));
  }

  const loo = X.map((x, l) => {
    let h = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) h += x[i] * inv[i][j] * x[j];
    return residuos[l] / Math.max(0.05, 1 - h * pesos[l]);
  });
  const sumaPesos = pesos.reduce((s, w) => s + w, 0);
  const sumaCuadrados = residuos.reduce((s, e, l) => s + pesos[l] * e * e, 0);
  const varianza = ((sumaCuadrados / sumaPesos) * n) / Math.max(1, n - k);
  const t = coef.map((b, i) => b / Math.sqrt(inv[i][i] * varianza));
  return { coef, residuos, loo, t, sigma: Math.sqrt(varianza), pesos };
}

/**
 * Regresión de Poisson para frecuencias, con lo que se sabe de antemano: cada coeficiente
 * tiene un valor esperado y un peso, en número de sucesos. Sin sucesos da lo esperado.
 *
 * @param {{x: number[], expuesto: number, sucesos: number}[]} filas
 * @param {number[]} esperado logaritmos; el primero es el de la frecuencia base
 * @param {number[]} peso
 */
export function poissonConPrevio(filas, esperado, peso) {
  const k = esperado.length;
  let coef = esperado.slice();
  let inv;
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    const informacion = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (__, j) => (i === j ? peso[i] : 0)));
    const gradiente = coef.map((b, i) => peso[i] * (esperado[i] - b));
    for (const { x, expuesto, sucesos } of filas) {
      const mu = expuesto * Math.exp(x.reduce((s, q, i) => s + q * coef[i], 0));
      for (let i = 0; i < k; i++) {
        if (!x[i]) continue;
        gradiente[i] += x[i] * (sucesos - mu);
        for (let j = 0; j < k; j++) informacion[i][j] += mu * x[i] * x[j];
      }
    }
    inv = inversa(informacion);
    // Un paso muy largo se acorta: la exponencial se desbocaría
    const paso = inv.map((fila) => fila.reduce((s, q, i) => s + q * gradiente[i], 0));
    const mayor = Math.max(...paso.map(Math.abs));
    coef = coef.map((b, i) => b + paso[i] * Math.min(1, 1 / mayor));
    if (mayor < 1e-10) break;
  }
  return { coef, error: inv.map((fila, i) => Math.sqrt(fila[i])) };
}

/**
 * Estimador de Kaplan-Meier para datos con censura: muchas viviendas siguen en
 * venta sin haber bajado de precio, y descartarlas sesgaría el resultado.
 *
 * @param {{dias: number, ocurre: boolean}[]} observaciones
 */
export function kaplanMeier(observaciones) {
  const tiempos = [...new Set(observaciones.filter((o) => o.ocurre).map((o) => o.dias))].sort((a, b) => a - b);
  const curva = [[0, 0]];
  let supervivencia = 1;
  for (const t of tiempos) {
    const expuestos = observaciones.filter((o) => o.dias >= t).length;
    const sucesos = observaciones.filter((o) => o.dias === t && o.ocurre).length;
    supervivencia *= 1 - sucesos / expuestos;
    curva.push([t, 1 - supervivencia]);
  }
  return {
    curva,
    n: observaciones.length,
    sucesos: observaciones.filter((o) => o.ocurre).length,
    en: (dias) => curva.reduce((valor, [t, p]) => (t <= dias ? p : valor), 0),
  };
}
