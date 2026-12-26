import { prepararCallejero, situarVivienda } from './callejero.js';
import { normalizarCalle } from './calles.js';
import { kaplanMeier, mediana } from './estadistica.js';
import { dias } from './fechas.js';
import { construirHistorico } from './historico.js';
import { contextoDeZona, metricasDeVivienda } from './metro.js';
import { MINIMO_VIVIENDAS, estimarModelo } from './modelo.js';
import { estimarPrevision } from './prevision.js';
import { calibrar } from './tasacion/valoracion.js';
import { agruparAnuncios, construirVivienda, fronteraDeIds, motivoDeExclusion } from './viviendas.js';
import { resolverLugares } from './zonas.js';

/** Un precio por debajo de esta parte de la mediana de la zona se toma por un error o un caso especial. */
const PRECIO_ANOMALO = 0.4;
/** Tan por debajo de su valor que casi siempre esconde algo: ocupación, subasta, una errata. */
const DESCUENTO_SOSPECHOSO = -0.35;
const DIAS_PARA_NEGOCIAR = 120;

/**
 * Punto de entrada del cálculo: de las filas del histórico a las viviendas
 * valoradas. No guarda nada ni accede a la red; con las mismas filas y la misma
 * fecha devuelve siempre lo mismo.
 *
 * @param {object} entrada
 * @param {import('./tipos.js').Fila[]} entrada.filas eventos de la zona
 * @param {import('./zonas.js').Zona} entrada.zona
 * @param {string} entrada.hoy fecha ISO
 * @param {import('./tipos.js').Fila[]} [entrada.calles] calles situadas de la zona
 * @param {import('./tipos.js').Contorno[]} [entrada.poligonos] contornos de barrio
 * @param {object} [entrada.referencias] datos externos de la zona (notaría, impuestos, alquiler…)
 * @param {Record<string, number>} [entrada.portales] portal confirmado por el usuario, por clave de vivienda
 * @param {Record<string, string>} [entrada.estados] estado que ha visto el usuario, por clave de vivienda: R a reformar, V reformada, N ni una cosa ni otra
 * @param {(v: import('./tipos.js').Vivienda) => import('./tipos.js').Valoracion|null} [entrada.valorDeFuera] con qué valorar
 *   mientras no haya viviendas suficientes para compararlas entre sí
 * @param {(v: import('./tipos.js').Rasgos) => number|null} [entrada.nivelDe] logaritmo del €/m² oficial del barrio de una vivienda
 */
export function analizarZona({ referencias = {}, ...entrada }) {
  return relativizar(valorarZona(entrada), referencias);
}

/**
 * La parte lenta: de las filas a las viviendas con su valor. No depende de los datos externos.
 *
 * @param {any} entrada
 */
function valorarZona({ filas, zona, hoy, calles = [], poligonos = [], portales = {}, estados = {}, valorDeFuera = null, nivelDe }) {
  const historico = construirHistorico(filas);
  resolverLugares(historico.anuncios, zona);
  // `resolverLugares` puede haber descubierto que lo que parecía un barrio era la calle
  for (const a of historico.anuncios) if (!a.calle && a.dir) a.calle = normalizarCalle(a.dir);

  const frontera = fronteraDeIds(historico.anuncios);
  const viviendas = agruparAnuncios(historico.anuncios).map((g) => construirVivienda(g, hoy, frontera));
  const callejero = prepararCallejero(calles, poligonos, zona.municipio);
  for (const v of viviendas) {
    Object.assign(v, situarVivienda(v, callejero, portales[v.clave]));
    if (estados[v.clave]) v.marcas = conEstado(v.marcas, estados[v.clave]);
  }

  const libres = viviendas.filter((v) => !motivoDeExclusion(v));
  const minimo = libres.length >= MINIMO_VIVIENDAS ? PRECIO_ANOMALO * mediana(libres.map((v) => v.em2)) : 0;
  for (const v of viviendas) v.exclusion = motivoDeExclusion(v, minimo);
  const comparables = viviendas.filter((v) => !v.exclusion);

  const modelo = estimarModelo(comparables, nivelDe);
  const calibracion = modelo ? calibrar(comparables, modelo) : null;
  for (const v of viviendas) {
    v.valor = (!v.exclusion && (calibracion ? calibracion.pruebas.get(v.clave) : valorDeFuera && valorDeFuera(v))) || null;
    v.diferencia = v.valor ? v.em2 / v.valor.em2 - 1 : null;
    v.sospechosa = v.exclusion || (v.diferencia != null && v.diferencia <= DESCUENTO_SOSPECHOSO ? 'precio sospechoso' : null);
    v.senales = senalesDeNegociacion(v);
  }
  const prevision = estimarPrevision(comparables, hoy, zona.municipio);
  return { hoy, zona, historico, viviendas, comparables, callejero, modelo, calibracion, prevision, rebaja: curvaDeRebajas(viviendas, hoy) };
}

/** Lo que el usuario ha visto en las fotos manda sobre lo que dice el anuncio. */
const conEstado = (marcas, estado) => marcas.replace(/[RV]/g, '') + (estado === 'N' ? '' : estado);

/**
 * La parte rápida: pone cada vivienda en relación con la notaría, los impuestos o
 * el alquiler. Al cambiar uno de esos datos basta con repetir esto. Modifica `metro`.
 */
export function relativizar(analisis, referencias) {
  const contexto = contextoDeZona(analisis.comparables, analisis.modelo, referencias);
  for (const v of analisis.viviendas) v.metro = v.exclusion ? null : metricasDeVivienda(v, contexto, v.valor && v.valor.em2);
  return { ...analisis, contexto };
}

/** Motivos objetivos para pensar que el vendedor puede bajar el precio. */
function senalesDeNegociacion(v) {
  const senales = [];
  if (v.dias >= DIAS_PARA_NEGOCIAR) senales.push({ tipo: 'tiempo', dias: v.dias, minimo: v.desdeMinimo, estimada: v.desde < v.inicio });
  if (v.descuento <= -0.05) senales.push({ tipo: 'rebaja', rebaja: -v.descuento });
  if (v.ids.length > 1) senales.push({ tipo: 'repetida', veces: v.ids.length });
  return senales;
}

/**
 * Parte de las viviendas que ya han bajado de precio a los t días de anunciarse.
 * Es un mínimo: la que se vende o se retira sin avisar cuenta hasta hoy como si
 * siguiera en venta y sin bajar.
 */
export function curvaDeRebajas(viviendas, hoy) {
  const observaciones = viviendas
    .filter((v) => v.eventos[0].t === 'n' && !v.exclusion)
    .map((v) => {
      const bajada = v.serie.find((s, i) => i && s.p < v.serie[i - 1].p);
      if (bajada) return { dias: Math.max(1, dias(v.inicio, bajada.f)), ocurre: true };
      return { dias: Math.max(1, dias(v.inicio, v.retirada ? v.fin : hoy)), ocurre: false };
    });
  return kaplanMeier(observaciones);
}
