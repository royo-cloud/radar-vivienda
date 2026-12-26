import { MERCADO } from '../datos/mercado.js';
import { cuantil, media, poissonConPrevio, regresionRobusta } from './estadistica.js';
import { dias, sumarDias } from './fechas.js';
import { mismoTexto } from './texto.js';

/**
 * Lo que el histórico permite anticipar: qué pisos van a bajar, cuándo y cuánto; cada
 * cuánto sale uno como el que se busca, y hacia dónde va el precio.
 *
 * Las rebajas se cuentan como los siniestros en un seguro: una frecuencia, que depende de
 * los días que lleva el precio quieto y de si ya ha bajado antes, y un tamaño. Se parte de
 * lo que se publica del mercado y la historia de la zona lo va corrigiendo, con más peso
 * cuantas más rebajas ha visto. Cuánto acierta se comprueba volviendo atrás en el tiempo.
 */

/** Días que lleva quieto el precio: no se baja igual a la semana de anunciarse que a los cuatro meses. */
export const TRAMOS = [
  { id: 'reciente', desde: 0, nombre: 'Primera semana con ese precio' },
  { id: 'temprano', desde: 7, nombre: 'Segunda y tercera semana' },
  { id: 'medio', desde: 21, nombre: 'De tres semanas a tres meses' },
  { id: 'parado', desde: 90, nombre: 'Más de tres meses' },
];
/** Rebajas que ya ha hecho. */
export const PREVIAS = [
  { id: 'ninguna', nombre: 'Aún no ha bajado' },
  { id: 'una', nombre: 'Ha bajado una vez' },
  { id: 'varias', nombre: 'Ha bajado dos veces o más' },
];

/**
 * Por cuánto se multiplica la frecuencia respecto a un precio que lleva de tres semanas a
 * tres meses y no ha bajado nunca. Medido en un histórico real de ocho meses, con 140 rebajas, y redondeado.
 */
const PARTIDA = { reciente: 1.1, temprano: 1.8, parado: 0.45, una: 1.3, varias: 1.5 };
const EFECTOS = Object.keys(PARTIDA);
/** Rebajas a las que equivale lo que se sabe de antemano: de la frecuencia, de cada efecto y del tamaño. */
const PESO_FRECUENCIA = 10;
const PESO_EFECTO = 4;
const PESO_TAMANO = 10;
/** Con menos rebajas no se dan cuartiles propios. */
const MINIMO_PARA_CUARTILES = 20;
/** Una rebaja mayor es casi siempre una errata corregida. */
const REBAJA_MAXIMA = 0.4;

/** Sin señales desde hace más días, no se cuenta con que siga en venta. */
export const DIAS_CON_SENAL = 60;
export const HORIZONTE = 30;
const DIAS_POR_MES = 365.25 / 12;
const DIAS_POR_TRIMESTRE = 91;

/* ---------- Cuánto dura un anuncio ---------- */

/** Días que se tabulan: diez años. */
const TOPE = 3650;
/** Parte que sigue anunciada cada día, y su suma hasta ese día. */
const DURACION = new Float64Array(TOPE + 2);
const ACUMULADA = new Float64Array(TOPE + 3);
tabular(MERCADO.permanencia);

/** Entre dos datos publicados, la misma parte se va cada día; pasado el último, al mismo ritmo. */
function tabular(puntos) {
  let k = 0;
  for (let d = 0; d <= TOPE + 1; d++) {
    if (k < puntos.length - 2 && d > puntos[k + 1][0]) k++;
    const [[a, p], [b, q]] = [puntos[k], puntos[k + 1]];
    DURACION[d] = p * (q / p) ** ((d - a) / (b - a));
    ACUMULADA[d + 1] = ACUMULADA[d] + DURACION[d];
  }
}
const acotar = (d) => Math.max(0, Math.min(TOPE, d));

/** Probabilidad de que un anuncio siga publicado a los `edad` días de salir. */
export const permanencia = (edad) => DURACION[acotar(edad)];
/** Lo mismo, sabiendo que a los `antes` días seguía. */
const sigueDesde = (antes, ahora) => (ahora <= antes ? 1 : permanencia(ahora) / permanencia(antes));

/** Rebajas al día por anuncio que siga en venta, a partir de lo que se publica del trimestre. */
export function frecuenciaPublicada(municipio) {
  const ciudad = Object.keys(MERCADO.rebajan).find((c) => mismoTexto(c, municipio)) || 'resto';
  // En un trimestre conviven los que ya estaban y los que van saliendo: de media, cada uno está solo una parte
  const duracionMedia = ACUMULADA[TOPE];
  const expuesto = DIAS_POR_TRIMESTRE / (1 + DIAS_POR_TRIMESTRE / duracionMedia);
  return -Math.log(1 - MERCADO.rebajan[ciudad]) / expuesto;
}

/* ---------- La vida de cada vivienda, con lo que se sabía en una fecha ---------- */

function vidaDe(v, hasta) {
  const eventos = v.eventos.filter((e) => e.f <= hasta);
  if (!eventos.length) return null;
  const ultimo = eventos[eventos.length - 1];
  const inicio = eventos[0].f;
  const cambios = [];
  let precio = null;
  let desde = v.desde;
  let previas = 0;
  for (const s of v.serie) {
    if (s.f > hasta) break;
    if (precio != null) {
      const baja = s.p < precio;
      // La rebaja por la que se conoció el piso no se vio venir: cuenta como hecha, no como suceso
      cambios.push({ f: s.f, desde, previas, baja, tamano: 1 - s.p / precio, vista: s.f > inicio });
      if (baja) previas++;
      desde = s.f;
    }
    precio = s.p;
  }
  return { inicio, fin: ultimo.f, retirada: ultimo.t === 'x', anuncio: eventos.find((e) => e.id === ultimo.id).f, precio, desde, previas, cambios };
}

const grupoDePrevias = (n) => Math.min(n, PREVIAS.length - 1);
const tramoDe = (quieto) => TRAMOS.reduce((k, t, i) => (quieto >= t.desde ? i : k), 0);

/**
 * Días que las viviendas han estado a tiro de bajar y rebajas que hicieron, por tramo y
 * rebajas previas. Desde su última señal, un día cuenta lo que es probable que siga en
 * venta: la que se vende sin avisar no puede contar como si no hubiera querido bajar.
 */
export function exposicion(viviendas, hasta) {
  const celdas = TRAMOS.map(() => PREVIAS.map(() => ({ expuesto: 0, rebajas: 0 })));
  const tamanos = [];
  for (const v of viviendas) {
    const vida = vidaDe(v, hasta);
    if (!vida) continue;
    const final = vida.retirada ? vida.fin : hasta;
    const etapas = [...vida.cambios, { f: final, desde: vida.desde, previas: vida.previas, baja: false, vista: true }];
    let abierta = vida.inicio;
    for (const e of etapas) {
      const grupo = grupoDePrevias(e.previas);
      sumarDiasDeVenta(celdas, grupo, vida, e.desde, abierta, e.f);
      if (e.baja && e.vista && e.tamano <= REBAJA_MAXIMA) {
        celdas[tramoDe(dias(e.desde, e.f) - 1)][grupo].rebajas++;
        tamanos.push(e.tamano);
      }
      if (e.f > abierta) abierta = e.f;
    }
  }
  return { celdas, tamanos };
}

/** Reparte por tramos los días que van de `a` a `b` con el precio quieto desde `desde`. */
function sumarDiasDeVenta(celdas, grupo, vida, desde, a, b) {
  const [de, hasta] = [dias(desde, a), dias(desde, b)];
  const conSenal = dias(desde, vida.fin);
  const edad = dias(vida.anuncio, desde); // la del anuncio cuando se puso el precio
  TRAMOS.forEach((t, k) => {
    const [x, y] = [Math.max(de, t.desde), Math.min(hasta, k + 1 < TRAMOS.length ? TRAMOS[k + 1].desde : Infinity)];
    if (y <= x) return;
    const seguros = Math.max(0, Math.min(y, conSenal + 1) - x);
    const [p, q] = [acotar(edad + Math.max(x, conSenal + 1)), acotar(edad + y)];
    const probables = q > p ? (ACUMULADA[q] - ACUMULADA[p]) / permanencia(edad + conSenal) : 0;
    celdas[k][grupo].expuesto += seguros + probables;
  });
}

/* ---------- El modelo ---------- */

/** Fila de la regresión: la base y qué efectos tocan. */
const filaDe = (tramo, grupo) => [1, ...EFECTOS.map((e) => (TRAMOS[tramo].id === e || PREVIAS[grupo].id === e ? 1 : 0))];

/**
 * @param {import('./tipos.js').Vivienda[]} viviendas de la zona, sin las excluidas
 * @param {string} hoy fecha ISO; lo posterior no se mira
 * @param {string} [municipio] para partir de lo que se publica de su ciudad
 * @returns {import('./tipos.js').Prevision}
 */
export function estimarPrevision(viviendas, hoy, municipio = '') {
  const { celdas, tamanos } = exposicion(viviendas, hoy);
  const filas = celdas.flatMap((deTramo, k) => deTramo.map((c, g) => ({ x: filaDe(k, g), expuesto: c.expuesto, sucesos: c.rebajas })));
  const partida = [Math.log(frecuenciaPublicada(municipio)), ...EFECTOS.map((e) => Math.log(PARTIDA[e]))];
  const { coef, error } = poissonConPrevio(filas, partida, [PESO_FRECUENCIA, ...EFECTOS.map(() => PESO_EFECTO)]);
  const suma = tamanos.reduce((s, x) => s + x, 0);
  return {
    hoy,
    celdas,
    rebajas: tamanos.length,
    expuesto: filas.reduce((s, f) => s + f.expuesto, 0),
    efectos: Object.fromEntries(EFECTOS.map((e, i) => [e, { factor: Math.exp(coef[i + 1]), partida: PARTIDA[e], error: error[i + 1] }])),
    /** Rebajas al día, según los días que lleva quieto el precio y las que ya ha hecho. */
    tasa: (quieto, previas) => Math.exp(filaDe(tramoDe(quieto), grupoDePrevias(previas)).reduce((s, x, i) => s + x * coef[i], 0)),
    tamano: {
      n: tamanos.length,
      media: (PESO_TAMANO * MERCADO.rebajaMedia + suma) / (PESO_TAMANO + tamanos.length),
      ...(tamanos.length >= MINIMO_PARA_CUARTILES ? { bajo: cuantil(tamanos, 0.25), alto: cuantil(tamanos, 0.75) } : { bajo: null, alto: null }),
    },
  };
}

/**
 * Probabilidad de que baje en los próximos `horizonte` días.
 *
 * @param {(d: number) => number} [siguiendo] cuánto cuenta cada uno; si no se dice, todos lo mismo
 */
function probabilidadDeBajar(prevision, quieto, previas, horizonte, siguiendo) {
  let acumulada = 0;
  for (let d = 0; d < horizonte; d++) acumulada += prevision.tasa(quieto + d, previas) * (siguiendo ? siguiendo(d) : 1);
  return 1 - Math.exp(-acumulada);
}

/**
 * Qué puede pasar con una vivienda en los próximos días.
 *
 * @param {import('./tipos.js').Vivienda} v
 * @param {import('./tipos.js').Prevision} prevision
 * @returns {import('./tipos.js').Pronostico|null} null si ya se ha retirado
 */
export function pronosticar(v, prevision, horizonte = HORIZONTE) {
  const { hoy, tamano } = prevision;
  const vida = vidaDe(v, hoy);
  if (!vida || vida.retirada) return null;
  const [quieto, edad] = [dias(vida.desde, hoy), dias(vida.anuncio, hoy)];
  const probabilidad = probabilidadDeBajar(prevision, quieto, vida.previas, horizonte);
  return {
    probabilidad,
    quieto,
    previas: vida.previas,
    /** Que siga en venta hoy, después de tantos días sin señales. */
    sigue: sigueDesde(dias(vida.anuncio, vida.fin), edad),
    /** Que se retire antes de que pase el plazo. */
    seVa: 1 - sigueDesde(edad, edad + horizonte),
    precio: v.precio * (1 - tamano.media),
    /** Lo que ahorra de media esperar ese tiempo, si sigue ahí. */
    ahorro: v.precio * tamano.media * probabilidad,
    ventana: mejorMomento(prevision, vida, hoy, horizonte),
  };
}

/**
 * Los próximos días, partidos por donde cambia la frecuencia: para dibujar cuándo es más
 * fácil que baje. `peso` va de 0 a 1, y 1 es el momento en que más se baja en la zona.
 */
export function calendarioDeRebajas(v, prevision, horizonte = HORIZONTE) {
  const vida = vidaDe(v, prevision.hoy);
  const quieto = dias(vida.desde, prevision.hoy);
  const mayor = Math.max(...TRAMOS.flatMap((t) => PREVIAS.map((_, g) => prevision.tasa(t.desde, g))));
  return TRAMOS.map((t, k) => ({
    desde: Math.max(0, t.desde - quieto),
    hasta: Math.min(horizonte, (k + 1 < TRAMOS.length ? TRAMOS[k + 1].desde : Infinity) - quieto),
    peso: prevision.tasa(t.desde, vida.previas) / mayor,
  })).filter((x) => x.hasta > x.desde);
}

/** Fechas en las que es más fácil que baje, si caen dentro del plazo. */
function mejorMomento(prevision, vida, hoy, horizonte) {
  const quieto = dias(vida.desde, hoy);
  const tasas = TRAMOS.map((t) => prevision.tasa(t.desde, vida.previas));
  const mejor = tasas.indexOf(Math.max(...tasas));
  const [desde, hasta] = [TRAMOS[mejor].desde, mejor + 1 < TRAMOS.length ? TRAMOS[mejor + 1].desde : Infinity];
  if (hasta === Infinity || quieto >= hasta || desde - quieto >= horizonte) return null;
  return { desde: sumarDias(hoy, Math.max(0, desde - quieto)), hasta: sumarDias(hoy, hasta - quieto) };
}

/** Viviendas que se puede esperar que sigan en venta: con alguna señal reciente y sin retirar. */
export const enVenta = (viviendas) => viviendas.filter((v) => !v.exclusion && !v.retirada && v.silencio <= DIAS_CON_SENAL);

/**
 * Cuántas de estas viviendas bajarán en el plazo. Solo cuenta las que se verían: si se
 * vende antes, no llega ningún aviso. El margen es el del 80 %.
 */
export function rebajasEsperadas(viviendas, prevision, horizonte = HORIZONTE) {
  let esperadas = 0;
  let varianza = 0;
  for (const v of viviendas) {
    const p = observable(v, prevision, horizonte);
    if (p == null) continue;
    esperadas += p;
    varianza += p * (1 - p);
  }
  const margen = 1.28 * Math.sqrt(varianza + esperadas ** 2 / (prevision.rebajas + PESO_FRECUENCIA));
  return { esperadas, minimo: Math.max(0, esperadas - margen), maximo: esperadas + margen };
}

/** Probabilidad de que llegue el aviso de una rebaja: que siga en venta y que baje. */
function observable(v, prevision, horizonte) {
  const vida = vidaDe(v, prevision.hoy);
  if (!vida || vida.retirada || dias(vida.fin, prevision.hoy) > DIAS_CON_SENAL) return null;
  const antes = dias(vida.anuncio, vida.fin);
  const edad = dias(vida.anuncio, prevision.hoy);
  return probabilidadDeBajar(prevision, dias(vida.desde, prevision.hoy), vida.previas, horizonte, (d) => sigueDesde(antes, edad + d));
}

/* ---------- ¿Se cumple? ---------- */

const CORTES = 12;
const DIAS_PARA_APRENDER = 60;
const GRUPOS = [{ nombre: 'Con menos papeletas' }, { nombre: 'En medio' }, { nombre: 'Con más papeletas' }];

/**
 * Vuelve atrás: en varias fechas pasadas, estima con lo que se sabía ese día, pronostica
 * los 30 siguientes y mira qué pasó. Los pronósticos se reparten en tres grupos iguales.
 *
 * @returns {import('./tipos.js').Prueba|null} null si no hay historia suficiente
 */
export function comprobarPrevision(viviendas, hoy, municipio = '', horizonte = HORIZONTE) {
  if (!viviendas.length) return null;
  const principio = viviendas.reduce((m, v) => (v.inicio < m ? v.inicio : m), hoy);
  const recorrido = dias(principio, hoy) - DIAS_PARA_APRENDER - horizonte;
  if (recorrido < horizonte) return null;
  const pronosticos = [];
  for (let k = 0; k < CORTES; k++) {
    const corte = sumarDias(principio, DIAS_PARA_APRENDER + Math.round((recorrido * k) / (CORTES - 1)));
    const fin = sumarDias(corte, horizonte);
    const prevision = estimarPrevision(viviendas, corte, municipio);
    for (const v of viviendas) {
      const p = observable(v, prevision, horizonte);
      if (p != null) pronosticos.push({ p, baja: v.serie.some((s, i) => i && s.f > corte && s.f <= fin && s.p < v.serie[i - 1].p) });
    }
  }
  if (pronosticos.length < 10 * GRUPOS.length) return null;
  pronosticos.sort((a, b) => a.p - b.p);
  const parte = pronosticos.length / GRUPOS.length;
  const resumir = (lista) => ({ n: lista.length, previsto: media(lista.map((x) => x.p)), real: lista.filter((x) => x.baja).length / lista.length });
  return {
    fechas: CORTES,
    ...resumir(pronosticos),
    grupos: GRUPOS.map((g, i) => ({ ...g, ...resumir(pronosticos.slice(Math.round(i * parte), Math.round((i + 1) * parte))) })),
  };
}

/* ---------- Lo que está por salir ---------- */

/**
 * Cada cuánto sale una vivienda que cumple lo que se busca. Solo se cuentan las vistas desde
 * su alta. La probabilidad de ver otra tiene en cuenta que el ritmo se conoce a medias.
 *
 * @param {import('./tipos.js').Vivienda[]} viviendas
 * @param {(v: import('./tipos.js').Vivienda) => boolean} cumple
 */
export function ritmoDeAltas(viviendas, hoy, cumple, horizonte = HORIZONTE) {
  const altas = viviendas.filter((v) => v.eventos[0].t === 'n');
  if (!altas.length) return null;
  const observado = Math.max(1, dias(altas.reduce((m, v) => (v.inicio < m ? v.inicio : m), hoy), hoy));
  const suyas = altas.filter(cumple).sort((a, b) => (a.inicio < b.inicio ? 1 : -1));
  const n = suyas.length;
  return {
    n,
    observado,
    alMes: (n / observado) * DIAS_POR_MES,
    cadaCuanto: n ? observado / n : null,
    // Poisson de ritmo desconocido (previo de Jeffreys): con pocos casos, menos seguridad
    otraEnElPlazo: 1 - (observado / (observado + horizonte)) ** (n + 0.5),
    ultima: n ? suyas[0] : null,
  };
}

/** Días de historia a partir de los que merece la pena hablar de tendencia. */
const DIAS_PARA_TENDENCIA = 90;
const ALTAS_PARA_TENDENCIA = 40;

/**
 * Cuánto se mueve al mes el precio con el que salen los pisos, descontado cómo es cada uno.
 * El margen es del 90 %.
 */
export function tendenciaDeSalida(comparables, modelo) {
  const altas = modelo ? comparables.filter((v) => v.eventos[0].t === 'n') : [];
  if (altas.length < ALTAS_PARA_TENDENCIA) return null;
  const principio = altas.reduce((m, v) => (v.inicio < m ? v.inicio : m), '9999');
  const meses = altas.map((v) => dias(principio, v.inicio) / DIAS_POR_MES);
  const recorrido = Math.max(...meses);
  if (recorrido * DIAS_POR_MES < DIAS_PARA_TENDENCIA) return null;
  const y = altas.map((v) => Math.log((v.precioInicial * modelo.efectoFecha(v)) / v.m2 / modelo.predecir(v)));
  const { coef, t } = regresionRobusta(meses.map((m) => [1, m]), y, { lambda: 0 });
  const error = Math.abs(coef[1] / t[1]);
  return { n: altas.length, desde: principio, meses: recorrido, alMes: coef[1], margen: 1.645 * error };
}
