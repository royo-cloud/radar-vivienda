import { medirCalidad } from '../calidad.js';
import { TESTIGOS_MINIMOS, valorarPorComparacion } from './comparacion.js';

/**
 * Valor de una vivienda: media geométrica de la comparación y de la regresión.
 * La fiabilidad no se opina, se comprueba: se valora cada vivienda de la zona
 * como si no se conociera su precio y se mide cuánto se falla en cada nivel.
 */

export const NIVELES = ['alta', 'media', 'baja'];

/** Límites de incertidumbre (dispersión + distancia de los testigos) de cada nivel. */
const LIMITE_ALTA = 0.25;
const LIMITE_MEDIA = 0.35;
/**
 * El rango deja fuera un 10 % por cada lado. Que acierte ocho de cada diez veces
 * no se puede comprobar con las mismas viviendas que lo fijan: hay que apartar
 * otras (docs/metodologia.md, apartado 7). Lo que informa es lo ancho que sale.
 */
export const COBERTURA = 0.8;
const MINIMO_POR_NIVEL = 20;

export function nivelDeFiabilidad(comparacion) {
  if (!comparacion || comparacion.validos < TESTIGOS_MINIMOS) return 'baja';
  if (comparacion.incertidumbre <= LIMITE_ALTA) return 'alta';
  return comparacion.incertidumbre <= LIMITE_MEDIA ? 'media' : 'baja';
}

const combinar = (a, b) => Math.exp((Math.log(a) + Math.log(b)) / 2);

/**
 * Valora todas las viviendas de la zona, cada una sin contar con ella misma, y
 * aprende de los errores el rango que corresponde a cada nivel de fiabilidad.
 *
 * @param {import('../tipos.js').Vivienda[]} viviendas
 * @param {import('../tipos.js').Modelo} modelo
 */
export function calibrar(viviendas, modelo) {
  const valoradas = viviendas.map((v, i) => {
    const comparacion = valorarPorComparacion(v, viviendas, modelo);
    const regresion = v.em2 * Math.exp(-modelo.loo[i]);
    const em2 = comparacion ? combinar(comparacion.em2, regresion) : regresion;
    return { vivienda: v, comparacion, regresion, em2, nivel: nivelDeFiabilidad(comparacion), residuo: Math.log(v.em2 / em2) };
  });
  const general = rangoConforme(valoradas.map((p) => p.residuo));
  const niveles = {};
  for (const nivel of NIVELES) {
    const suyos = valoradas.filter((p) => p.nivel === nivel).map((p) => p.residuo);
    niveles[nivel] = suyos.length >= MINIMO_POR_NIVEL ? rangoConforme(suyos) : { ...general, prestado: true };
  }
  const pruebas = valoradas.map((p) => ({ ...p, minimo: p.em2 * Math.exp(niveles[p.nivel].inferior), maximo: p.em2 * Math.exp(niveles[p.nivel].superior) }));
  const pares = (lista) => lista.map((p) => ({ valor: p.em2 * p.vivienda.m2, precio: p.vivienda.precio }));
  return {
    pruebas: new Map(pruebas.map((p) => [p.vivienda.clave, p])),
    niveles,
    calidad: medirCalidad(pares(pruebas)),
    calidadPorNivel: Object.fromEntries(NIVELES.map((k) => [k, medirCalidad(pares(pruebas.filter((p) => p.nivel === k)))])),
  };
}

/**
 * Rango con la cobertura pedida a partir de los errores «dejando una fuera».
 * Usa los rangos de orden (n + 1)·α de la predicción conforme (jackknife), que no
 * suponen que los errores sean normales.
 */
export function rangoConforme(residuos, cobertura = COBERTURA) {
  const orden = residuos.slice().sort((a, b) => a - b);
  const n = orden.length;
  const cola = (1 - cobertura) / 2;
  const holgura = 1e-9; // 100 · 0,1 da 9,999… en coma flotante
  const abajo = Math.max(1, Math.floor((n + 1) * cola + holgura));
  const arriba = Math.min(n, Math.ceil((n + 1) * (1 - cola) - holgura));
  return { n, inferior: orden[abajo - 1], superior: orden[arriba - 1], prestado: false };
}

/**
 * Valora una vivienda cualquiera, esté o no en la muestra.
 *
 * @param {import('../tipos.js').Rasgos} vivienda
 * @param {import('../tipos.js').Vivienda[]} viviendas comparables de la zona
 * @param {import('../tipos.js').Modelo|null} modelo
 * @returns {import('../tipos.js').Valoracion|null} null si la zona no tiene viviendas suficientes
 */
export function valorar(vivienda, viviendas, modelo, calibracion) {
  if (!modelo || !calibracion) return null;
  const conocida = vivienda.clave && calibracion.pruebas.get(vivienda.clave);
  if (conocida) return conocida;
  const comparacion = valorarPorComparacion(vivienda, viviendas, modelo);
  const regresion = modelo.predecir(vivienda);
  const em2 = comparacion ? combinar(comparacion.em2, regresion) : regresion;
  const nivel = nivelDeFiabilidad(comparacion);
  const rango = calibracion.niveles[nivel];
  return { comparacion, regresion, em2, nivel, minimo: em2 * Math.exp(rango.inferior), maximo: em2 * Math.exp(rango.superior) };
}
