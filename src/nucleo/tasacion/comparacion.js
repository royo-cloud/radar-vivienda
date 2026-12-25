import { mediana, sigmaRobusta } from '../estadistica.js';
import { metrosEntre } from '../geometria.js';
import { esAtico, esObraNueva, estaPorReformar, estaReformada } from '../modelo.js';

/**
 * Método de comparación, el que usa un tasador para una vivienda: se buscan
 * testigos parecidos, se corrige el precio de cada uno por sus diferencias con
 * la vivienda (homogeneización) y se promedian dando más peso a los más afines.
 *
 * Sigue los pasos del art. 22 de la Orden ECO/805/2003, pero no es una tasación:
 * usa precios de anuncio, nadie visita el inmueble y no lo firma un tasador.
 */

/** Mínimo de comparables que exigen la Orden ECO/805/2003 (art. 21.1.c) y el RD 1492/2011 (art. 24.1). */
export const TESTIGOS_MINIMOS = 6;
export const TESTIGOS_MAXIMOS = 10;

/** Un testigo se descarta por anormal si se aleja de los demás más de este número de desviaciones. */
const LIMITE_ANORMAL = 2.5;
/** Con diez testigos muy parecidos, la desviación sale diminuta: por menos de un 17 % no se descarta a nadie. */
const DISPERSION_MINIMA = 0.07;

/**
 * Distancia entre dos viviendas, en puntos que equivalen más o menos a tanto por
 * uno de precio. Un testigo con distancia 0,10 está «a un 10 %» de ser idéntico.
 */
export const PENALIZACIONES = {
  planta: 0.1, // bajo, sótano o en altura
  ascensor: 0.1,
  exterior: 0.05,
  estado: 0.03, // por escalón: a reformar, normal, reformada
  obraNueva: 0.2,
  atico: 0.08,
  garaje: 0.05,
  habitacion: 0.02, // por habitación de diferencia
  barrio: 0.1,
  cienMetros: 0.02,
  lejaniaMaxima: 0.15,
  sinSituar: 0.08, // cuando no se sabe dónde está alguna de las dos
  mes: 0.005, // por mes desde la última señal del testigo
};

const altura = (v) => (v.planta == null || v.planta >= 1 ? 2 : v.planta >= 0 ? 1 : 0);
const estado = (v) => (estaReformada(v) ? 1 : estaPorReformar(v) ? -1 : 0);
/** Lo que se saca de los textos de una vivienda. Se guarda: en una zona grande se comparan millones de parejas. */
const perfiles = new WeakMap();
function perfilDe(v) {
  if (!perfiles.has(v)) perfiles.set(v, { altura: altura(v), estado: estado(v), obraNueva: esObraNueva(v), atico: esAtico(v) });
  return perfiles.get(v);
}

const difieren = (a, b, porDefecto) => (a == null ? porDefecto : a) !== (b == null ? porDefecto : b);

/** El tamaño cuenta por sí solo: un 10 % más de metros son 0,10 puntos. */
export function distanciaEntre(vivienda, testigo) {
  const P = PENALIZACIONES;
  const [a, b] = [perfilDe(vivienda), perfilDe(testigo)];
  let d = Math.abs(Math.log(testigo.m2 / vivienda.m2));
  if (a.altura !== b.altura) d += P.planta;
  else if (a.altura === 2 && difieren(vivienda.asc, testigo.asc, 1)) d += P.ascensor;
  if (difieren(vivienda.ext, testigo.ext, 1)) d += P.exterior;
  d += P.estado * Math.abs(a.estado - b.estado);
  if (a.obraNueva !== b.obraNueva) d += P.obraNueva;
  if (a.atico !== b.atico) d += P.atico;
  if (Boolean(vivienda.garaje) !== Boolean(testigo.garaje)) d += P.garaje;
  if (vivienda.hab != null && testigo.hab != null) d += P.habitacion * Math.abs(vivienda.hab - testigo.hab);
  if (vivienda.barrio && testigo.barrio && vivienda.barrio !== testigo.barrio) d += P.barrio;
  d += (P.mes * Math.max(0, testigo.silencio || 0)) / 30.4;
  if (vivienda.lugar && testigo.lugar) {
    d += Math.min(P.lejaniaMaxima, (metrosEntre(vivienda.lugar, testigo.lugar) / 100) * P.cienMetros);
  } else d += P.sinSituar;
  return d;
}

/** Los factores del modelo, agrupados como los presenta un informe de tasación. */
const GRUPOS = {
  tamano: ['tamano', 'tamano2'],
  planta: ['sotano', 'bajo', 'sinAscensor', 'alta'],
  exterior: ['interior'],
  estado: ['reformada', 'porReformar', 'obraNueva'],
  extras: ['garaje', 'atico'],
  fecha: ['fecha'],
};
const grupoDe = (id) => Object.keys(GRUPOS).find((g) => GRUPOS[g].includes(id)) || 'zona';

/**
 * Coeficientes que convierten el €/m² del testigo en el que tendría si fuera la
 * vivienda. Mayor que 1: el testigo es peor. Salen de la propia zona, y cada uno
 * se aplica solo en la medida en que los datos lo respaldan (su credibilidad).
 */
export function homogeneizar(vivienda, testigo, modelo) {
  const log = { tamano: 0, planta: 0, exterior: 0, estado: 0, extras: 0, zona: 0, fecha: 0 };
  modelo.factores.forEach((f, i) => {
    if (i) log[grupoDe(f.id)] += modelo.credibilidad[i] * modelo.coef[i] * (f.valor(vivienda) - f.valor(testigo));
  });
  if (vivienda.lugar && testigo.lugar) log.zona += modelo.efectoLugar(vivienda) - modelo.efectoLugar(testigo);
  const coeficientes = Object.fromEntries(Object.entries(log).map(([k, x]) => [k, Math.exp(x)]));
  const total = Object.values(coeficientes).reduce((a, b) => a * b, 1);
  const bruto = Object.values(coeficientes).reduce((s, c) => s + Math.abs(c - 1), 0);
  return { coeficientes, total, bruto };
}

/** Las diez más próximas, de menor a mayor distancia. No ordena la lista entera: en una zona grande se nota. */
function masParecidas(vivienda, candidatas) {
  const mejores = [];
  let tope = Infinity;
  for (const v of candidatas) {
    if (v === vivienda || v.clave === vivienda.clave) continue;
    if (Math.abs(Math.log(v.m2 / vivienda.m2)) >= tope) continue; // solo por el tamaño ya está más lejos
    const distancia = distanciaEntre(vivienda, v);
    if (distancia >= tope) continue;
    const sitio = mejores.findIndex((m) => m.distancia > distancia);
    mejores.splice(sitio < 0 ? mejores.length : sitio, 0, { vivienda: v, distancia });
    if (mejores.length > TESTIGOS_MAXIMOS) mejores.pop();
    if (mejores.length === TESTIGOS_MAXIMOS) tope = mejores[TESTIGOS_MAXIMOS - 1].distancia;
  }
  return mejores;
}

/**
 * Valora una vivienda por comparación.
 *
 * @param {import('../tipos.js').Rasgos} vivienda sujeto; no hace falta que esté en la muestra
 * @param {import('../tipos.js').Vivienda[]} candidatas viviendas comparables de la zona (el sujeto se excluye solo)
 * @param {import('../tipos.js').Modelo} modelo
 * @returns {import('../tipos.js').Comparacion|null} null si no hay testigos suficientes
 */
export function valorarPorComparacion(vivienda, candidatas, modelo) {
  const cercanas = masParecidas(vivienda, candidatas);
  if (cercanas.length < TESTIGOS_MINIMOS) return null;

  const testigos = cercanas.map((t) => {
    const ajuste = homogeneizar(vivienda, t.vivienda, modelo);
    return { ...t, ...ajuste, em2: t.vivienda.em2 * ajuste.total, anormal: false, peso: 0 };
  });
  const logs = testigos.map((t) => Math.log(t.em2));
  const centro = mediana(logs);
  const sigma = Math.max(DISPERSION_MINIMA, sigmaRobusta(logs));
  testigos.forEach((t, i) => {
    t.anormal = Math.abs(logs[i] - centro) > LIMITE_ANORMAL * sigma;
  });

  const validos = testigos.filter((t) => !t.anormal);
  const total = validos.reduce((s, t) => s + 1 / (0.05 + t.distancia), 0);
  testigos.forEach((t) => {
    t.peso = t.anormal ? 0 : 1 / (0.05 + t.distancia) / total;
  });
  const logValor = validos.reduce((s, t) => s + t.peso * Math.log(t.em2), 0);
  const dispersion = Math.sqrt(validos.reduce((s, t) => s + t.peso * (Math.log(t.em2) - logValor) ** 2, 0));
  const distancia = validos.reduce((s, t) => s + t.peso * t.distancia, 0);

  return { em2: Math.exp(logValor), testigos, validos: validos.length, dispersion, distancia, incertidumbre: dispersion + distancia };
}
