import { PREVIOS } from '../datos/previos.js';
import { cuantil, media, mediana, regresionRobusta } from './estadistica.js';
import { metrosEntre } from './geometria.js';

/**
 * Precio esperado de una vivienda según sus características: regresión hedónica
 * robusta sobre el logaritmo del €/m², más un efecto de microzona.
 *
 * No empieza de cero. Que un bajo valga menos que un cuarto se sabe antes de ver la
 * zona, y cuánto, más o menos, también: de ahí se parte, y las viviendas de la zona
 * corrigen esa idea en la medida en que son muchas y están de acuerdo.
 */

/** Por debajo de este número de viviendas comparables no se estima nada. */
export const MINIMO_VIVIENDAS = 15;
/** Tamaño de la vivienda de referencia con la que se comparan las demás. */
export const M2_REFERENCIA = 75;

const MINIMO_POR_BARRIO = 12;
const VIVIENDAS_POR_FACTOR = 4;
/** Lo que se sabe de un rasgo antes de ver la zona pesa como este número de viviendas. */
const PESO_DEL_PREVIO = 5;
/** Lo que penaliza un factor del que no se sabe nada, para que con tres casos no se dispare. */
const PESO_SIN_PREVIO = 1;
/** Diferencia de precio oficial entre barrios a partir de la que merece la pena usarla. */
const DIFERENCIA_ENTRE_BARRIOS = 0.01;
/** Días entre los precios viejos y los nuevos (del 10 % al 90 %) para poder medir cuánto ha subido la zona. */
const DIAS_PARA_FECHAR = 240;

const RADIO_MICROZONA = 200; // metros a los que el peso de un vecino cae a 1/e
const CREDIBILIDAD_MICROZONA = 4; // vecinos que hacen falta para dar un peso del 50 % a su media
const TOPE_RESIDUO = 0.35;

const enPlantaBaja = (v) => v.planta === 0 || v.planta === 0.5;
export const esAtico = (v) => /tico|plex/i.test(v.clase || '');
export const estaReformada = (v) => /V/.test(v.marcas) && !/R/.test(v.marcas);
export const estaPorReformar = (v) => /R/.test(v.marcas);
export const esObraNueva = (v) => /C/.test(v.marcas);

const si = (condicion) => (condicion ? 1 : 0);
const logTamano = (v) => Math.log(v.m2 / M2_REFERENCIA);

const BASE = { id: 'base', nombre: 'Base', valor: () => 1 };
export const TAMANO = { id: 'tamano', nombre: 'Tamaño (log m²)', valor: logTamano };
export const CURVA = { id: 'tamano2', nombre: 'Tamaño, curvatura', valor: (v) => logTamano(v) ** 2 };
/** El precio de una vivienda es el de su última señal: si el mercado se mueve, uno de hace un año ya no dice lo mismo. */
/** @type {import('./tipos.js').Factor} */
const FECHA = { id: 'fecha', nombre: 'Precio de hace un año', valor: (v) => (v.silencio || 0) / 365 };

/**
 * Características que el modelo completo tiene en cuenta. Añadir una es añadir una línea.
 *
 * @type {import('./tipos.js').Factor[]}
 */
export const FACTORES = [
  { id: 'sotano', nombre: 'Sótano o semisótano', valor: (v) => si(v.planta != null && v.planta < 0) },
  { id: 'bajo', nombre: 'Bajo o entreplanta', valor: (v) => si(enPlantaBaja(v)) },
  { id: 'sinAscensor', nombre: 'Sin ascensor, de 1ª en adelante', valor: (v) => si(v.asc === 0 && (v.planta == null || v.planta >= 1)) },
  { id: 'alta', nombre: '5ª planta o más, con ascensor', valor: (v) => si(v.planta >= 5 && v.asc !== 0) },
  { id: 'interior', nombre: 'Interior', valor: (v) => si(v.ext === 0) },
  { id: 'reformada', nombre: 'Reformada, según el anuncio', valor: (v) => si(estaReformada(v)) },
  { id: 'porReformar', nombre: 'A reformar, según el anuncio', valor: (v) => si(estaPorReformar(v)) },
  { id: 'obraNueva', nombre: 'Obra nueva', valor: (v) => si(esObraNueva(v)) },
  { id: 'garaje', nombre: 'Garaje incluido', valor: (v) => si(v.garaje) },
  { id: 'atico', nombre: 'Ático o dúplex', valor: (v) => si(esAtico(v)) },
];

/**
 * Un factor por cada barrio con viviendas suficientes, comparado con el más
 * numeroso, y otro para todos los demás: si se quedaran en la base, los barrios
 * pequeños moverían la referencia.
 */
function factoresDeBarrio(viviendas) {
  const cuenta = {};
  for (const v of viviendas) if (v.barrio) cuenta[v.barrio] = (cuenta[v.barrio] || 0) + 1;
  const barrios = Object.keys(cuenta)
    .filter((b) => cuenta[b] >= MINIMO_POR_BARRIO)
    .sort((a, b) => cuenta[b] - cuenta[a] || (a < b ? -1 : 1));
  if (!barrios.length) return [];
  const [base, ...grandes] = barrios;
  const factores = grandes.map((b) => ({ id: `barrio:${b}`, nombre: `${b} frente a ${base}`, valor: (v) => si(v.barrio === b) }));
  const enOtro = (v) => si(!barrios.includes(v.barrio));
  if (viviendas.filter(enOtro).length >= VIVIENDAS_POR_FACTOR) factores.push({ id: 'barrio:otros', nombre: `Otros barrios frente a ${base}`, valor: enOtro });
  return factores;
}

/**
 * Lo que un barrio es más caro que otro según un precio de fuera. Con esto, uno del
 * que solo hay dos anuncios parte de su sitio y no del de los demás.
 */
function factorDeNivel(viviendas, nivelDe) {
  const niveles = viviendas.map(nivelDe).filter((x) => x != null);
  if (!niveles.length || Math.max(...niveles) - Math.min(...niveles) < DIFERENCIA_ENTRE_BARRIOS) return [];
  const centro = media(niveles);
  const valor = (v) => {
    const nivel = nivelDe(v);
    return nivel == null ? 0 : nivel - centro;
  };
  return [{ id: 'nivel', nombre: 'Precio oficial de su barrio', valor }];
}

/** Efecto que se espera de cada factor antes de mirar la zona. El precio oficial de un barrio se cree tal cual. */
const ESPERADO = { ...PREVIOS, nivel: 1 };
const seEspera = (f) => f.id in ESPERADO;
const esperado = (f) => ESPERADO[f.id] || 0;

/**
 * Estima el modelo de una zona. Prueba tres versiones, de la más simple a la más
 * completa, y se queda con la que menos falla en viviendas que no ha visto.
 *
 * @param {import('./tipos.js').Vivienda[]} viviendas comparables (sin las excluidas), con `em2` y, si se conoce, `lugar` {x, y} en metros
 * @param {(v: import('./tipos.js').Rasgos) => number|null} [nivelDe] logaritmo del €/m² del barrio de una vivienda, si se conoce por otra fuente
 * @returns {import('./tipos.js').Modelo|null} null si no hay viviendas suficientes
 */
export function estimarModelo(viviendas, nivelDe = () => null) {
  const n = viviendas.length;
  if (n < MINIMO_VIVIENDAS) return null;
  const y = viviendas.map((v) => Math.log(v.em2));
  const barrios = [...factorDeNivel(viviendas, nivelDe), ...factoresDeBarrio(viviendas)];
  const tamano = [TAMANO, CURVA];
  const presentes = FACTORES.filter((f) => seEspera(f) || (viviendas.some((v) => f.valor(v)) && viviendas.some((v) => !f.valor(v))));
  if (hayHistoria(viviendas)) presentes.push(FECHA);

  const versiones = [
    { tipo: 'barrio', factores: [BASE, ...barrios] },
    { tipo: 'tamaño', factores: [BASE, ...tamano, ...barrios] },
    { tipo: 'completo', factores: [BASE, ...tamano, ...presentes, ...barrios] },
  ].filter((v) => v.tipo === 'barrio' || n >= v.factores.filter((f) => !seEspera(f)).length * VIVIENDAS_POR_FACTOR);

  for (const version of versiones) {
    const X = viviendas.map((v) => version.factores.map((f) => f.valor(v)));
    // Se ajusta lo que la zona se aparta de lo esperado, y la penalización tira hacia ahí y no hacia cero
    const sinEsperado = y.map((q, l) => q - version.factores.reduce((s, f, i) => s + esperado(f) * X[l][i], 0));
    version.ajuste = regresionRobusta(X, sinEsperado, { lambda: version.factores.map((f) => (seEspera(f) ? PESO_DEL_PREVIO : PESO_SIN_PREVIO)) });
    version.error = errorMediano(version.ajuste.loo);
  }
  const elegida = versiones.reduce((a, b) => (b.error < a.error ? b : a));
  const { coef: desvio, t, residuos, loo } = elegida.ajuste;
  const coef = desvio.map((d, i) => esperado(elegida.factores[i]) + d);
  // Credibilidad de cada desvío: cerca de 1 si es concluyente, cerca de 0 si puede ser ruido
  const credibilidad = t.map((q, i) => (i ? (q * q) / (1 + q * q) : 1));
  const pendiente = coef[elegida.factores.indexOf(FECHA)] || 0;
  const microzona = efectoDeMicrozona(viviendas, residuos);
  // El de cada vivienda de la muestra se calcula una sola vez, sin contar con ella
  const propio = new Map(viviendas.map((v) => [v, microzona(v.lugar, v)]));
  const efectoLugar = (v) => (propio.has(v) ? propio.get(v) : microzona(v.lugar));

  return {
    tipo: elegida.tipo,
    n,
    factores: elegida.factores,
    coef,
    esperado: elegida.factores.map((f) => (seEspera(f) ? esperado(f) : null)),
    /** Cuántas viviendas tienen el rasgo. */
    casos: elegida.factores.map((f) => viviendas.filter((v) => f.valor(v)).length),
    t,
    credibilidad,
    /** Con lo que se corrige un testigo: lo esperado más la parte creíble del desvío. */
    aplicado: desvio.map((d, i) => esperado(elegida.factores[i]) + credibilidad[i] * d),
    loo: loo.map((e, i) => e - efectoLugar(viviendas[i])),
    errorVersiones: Object.fromEntries(versiones.map((v) => [v.tipo, v.error])),
    errorMedianaBarrio: errorMediano(residuosDeLaMediana(viviendas, y)),
    efectoLugar,
    /** Parte del precio esperado que se debe a la fecha: menos de 1 si entonces era más barato que hoy. */
    efectoFecha: (v) => Math.exp(pendiente * FECHA.valor(v)),
    /** €/m² esperado para una vivienda cualquiera, en la fecha de su última señal. */
    predecir: (v) => Math.exp(elegida.factores.reduce((s, f, i) => s + f.valor(v) * coef[i], efectoLugar(v))),
  };
}

function hayHistoria(viviendas) {
  const dias = viviendas.map((v) => v.silencio || 0);
  return cuantil(dias, 0.9) - cuantil(dias, 0.1) >= DIAS_PARA_FECHAR;
}

export function errorMediano(residuosLog) {
  return mediana(residuosLog.map((e) => Math.abs(Math.exp(-e) - 1)));
}

/** Referencia ingenua: el €/m² mediano del barrio, sin mirar nada más y sin contar la propia vivienda. */
function residuosDeLaMediana(viviendas, y) {
  const ordenar = (valores) => valores.slice().sort((a, b) => a - b);
  const todos = ordenar(y);
  const porBarrio = new Map();
  viviendas.forEach((v, i) => porBarrio.set(v.barrio, [...(porBarrio.get(v.barrio) || []), y[i]]));
  for (const [barrio, valores] of porBarrio) porBarrio.set(barrio, ordenar(valores));
  return viviendas.map((v, i) => {
    const vecinos = porBarrio.get(v.barrio);
    return y[i] - medianaSin(vecinos.length > 8 ? vecinos : todos, y[i]);
  });
}

/** Mediana de una lista ya ordenada, quitando uno de sus valores. */
function medianaSin(orden, valor) {
  const quitado = orden.indexOf(valor);
  const en = (k) => orden[k < quitado ? k : k + 1];
  const n = orden.length - 1;
  return (en((n - 1) >> 1) + en(n >> 1)) / 2;
}

/**
 * Lo que la regresión no explica y se repite entre vecinos: una plaza tranquila,
 * una avenida ruidosa. Es una media de residuos ponderada por cercanía y
 * encogida hacia cero con credibilidad Z = w / (w + k), como en tarificación:
 * con pocos vecinos apenas pesa.
 */
function efectoDeMicrozona(viviendas, residuos) {
  const puntos = viviendas
    .map((v, i) => ({ v, lugar: v.lugar, e: Math.max(-TOPE_RESIDUO, Math.min(TOPE_RESIDUO, residuos[i])) }))
    .filter((p) => p.lugar);
  return (lugar, excluir) => {
    if (!lugar) return 0;
    let suma = 0;
    let peso = 0;
    for (const p of puntos) {
      if (p.v === excluir) continue;
      const d = metrosEntre(lugar, p.lugar);
      if (d > 3 * RADIO_MICROZONA) continue;
      const w = Math.exp(-d / RADIO_MICROZONA);
      suma += w * p.e;
      peso += w;
    }
    return suma / (peso + CREDIBILIDAD_MICROZONA);
  };
}
