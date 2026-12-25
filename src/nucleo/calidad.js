import { media, mediana, sigmaRobusta } from './estadistica.js';

/**
 * Cómo se mide si un modelo de valoración es bueno. Son las métricas que usan
 * los supervisores y los valoradores fiscales; las fuentes y los umbrales están
 * en docs/tasacion.md.
 *
 * Aquí la referencia es el precio de anuncio, no el de escritura: miden lo bien
 * que se predice lo que se pide, no lo que se paga.
 */

const BANCO_DE_ESPANA = 'Banco de España, guía de modelos automatizados (2019), anejo 4';
const IAAO = 'IAAO, Standard on Ratio Studies (2026)';

/** Márgenes de cada métrica: los que se dan por buenos y, si la fuente lo da, los que ya no se admiten. */
export const UMBRALES = {
  mape: { bien: [0, 0.1], limite: [0, 0.13], fuente: BANCO_DE_ESPANA },
  ppe10: { bien: [0.5, 1], fuente: BANCO_DE_ESPANA },
  ratioMediana: { bien: [0.9, 1.1], limite: [0.85, 1.15], fuente: BANCO_DE_ESPANA },
  cod: { bien: [0.05, 0.15], limite: [0, 0.2], fuente: IAAO },
  prd: { bien: [0.98, 1.03], fuente: IAAO },
  prb: { bien: [-0.05, 0.05], fuente: IAAO },
  vei: { bien: [-0.1, 0.1], fuente: IAAO },
};

/** Valor crítico de los intervalos: 90 % de confianza, dos colas, el que usa la IAAO. */
const Z90 = 1.645;

/**
 * @param {{valor: number, precio: number}[]} pares valor estimado sin haber visto la vivienda y precio observado
 */
export function medirCalidad(pares) {
  const n = pares.length;
  if (!n) return null;
  const ratios = pares.map((p) => p.valor / p.precio);
  const errores = ratios.map((r) => r - 1);
  const absolutos = errores.map(Math.abs);
  const ratioMediana = mediana(ratios);
  const ratioPonderada = pares.reduce((s, p) => s + p.valor, 0) / pares.reduce((s, p) => s + p.precio, 0);
  const dentro = (margen) => absolutos.filter((e) => e <= margen).length / n;
  // Valor de mercado aproximado, para ordenar de baratos a caros: media del precio y de la estimación corregida
  const mercado = pares.map((p) => 0.5 * p.precio + (0.5 * p.valor) / ratioMediana);

  return {
    n,
    sesgo: mediana(errores), // error mediano con signo
    mdape: mediana(absolutos), // error absoluto mediano
    mape: media(absolutos),
    ppe10: dentro(0.1), // proporción de estimaciones a menos de un 10 % del precio
    ppe15: dentro(0.15),
    ppe20: dentro(0.2),
    fsd: sigmaRobusta(ratios.map(Math.log)), // desviación típica del error
    ratioMediana,
    cod: media(ratios.map((r) => Math.abs(r - ratioMediana))) / ratioMediana, // dispersión de los ratios
    prd: media(ratios) / ratioPonderada, // > 1: se infravaloran las caras
    prb: sesgoPorPrecio(mercado, ratios, ratioMediana),
    vei: equidadVertical(mercado, ratios, ratioMediana),
  };
}

/**
 * Price-Related Bias (IAAO): cuánto cambia el ratio cada vez que se duplica el
 * valor. Regresión de (ratio − mediana) / mediana sobre el logaritmo en base 2
 * del valor de mercado.
 */
function sesgoPorPrecio(mercado, ratios, ratioMediana) {
  const n = ratios.length;
  if (n < 5) return null;
  const x = mercado.map(Math.log2);
  const y = ratios.map((r) => (r - ratioMediana) / ratioMediana);
  const mx = media(x);
  const my = media(y);
  const sxx = x.reduce((s, q) => s + (q - mx) ** 2, 0);
  if (!sxx) return null;
  const pendiente = x.reduce((s, q, i) => s + (q - mx) * (y[i] - my), 0) / sxx;
  const resto = y.reduce((s, q, i) => s + (q - my - pendiente * (x[i] - mx)) ** 2, 0);
  const margen = Z90 * Math.sqrt(resto / (n - 2) / sxx);
  return { valor: pendiente, minimo: pendiente - margen, maximo: pendiente + margen };
}

/**
 * Vertical Equity Indicator (IAAO, 2026, apéndice E): ratio mediano del grupo
 * más caro menos el del más barato, entre el mediano de todos. Negativo si se
 * infravaloran las caras. Con menos de veinte viviendas no se calcula.
 */
function equidadVertical(mercado, ratios, ratioMediana) {
  const n = ratios.length;
  if (n < 20) return null;
  const grupos = n > 500 ? 10 : n > 50 ? 4 : 2;
  const orden = ratios.map((r, i) => [mercado[i], r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  const corte = (i) => Math.floor((i * (n - 1)) / grupos + 1);
  const extremos = [orden.slice(0, corte(1)), orden.slice(corte(grupos - 1))];
  const [baratas, caras] = extremos.map(mediana);
  const [e1, e2] = extremos.map((g) => mediana(g) * errorDeLaMediana(g.map(Math.log)));
  const margen = Z90 * Math.hypot(e1, e2);
  return { valor: (caras - baratas) / ratioMediana, minimo: (caras - baratas - margen) / ratioMediana, maximo: (caras - baratas + margen) / ratioMediana };
}

/** Error típico de una mediana: el de la media por √(π / 2). */
function errorDeLaMediana(valores) {
  const m = media(valores);
  const varianza = valores.reduce((s, x) => s + (x - m) ** 2, 0) / (valores.length - 1);
  return Math.sqrt((Math.PI / 2) * (varianza / valores.length));
}

/**
 * 'bien', 'regular' o 'mal' según los márgenes publicados de esa métrica. Las
 * que traen intervalo solo suspenden si todo él queda fuera: si lo roza, la
 * diferencia puede ser casual.
 *
 * @param {string} metrica
 * @param {number|{valor: number, minimo: number, maximo: number}|null} medida
 */
export function juzgar(metrica, medida) {
  const u = UMBRALES[metrica];
  if (!u || medida == null) return null;
  const { valor, minimo, maximo } = typeof medida === 'number' ? { valor: medida, minimo: medida, maximo: medida } : medida;
  const [abajo, arriba] = u.bien;
  if (valor >= abajo && valor <= arriba) return 'bien';
  if (minimo <= arriba && maximo >= abajo) return 'regular';
  return u.limite && valor >= u.limite[0] && valor <= u.limite[1] ? 'regular' : 'mal';
}
