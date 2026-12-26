import { cuantil, media, mediana } from './estadistica.js';
import { M2_REFERENCIA, esObraNueva } from './modelo.js';
import { factorDeActualizacion } from './tasacion/prudencia.js';
import { rentabilidades } from './tasacion/renta.js';

/**
 * Métricas por metro cuadrado. Todas se calculan dentro de la zona; las que
 * necesitan un dato externo (notaría, alquiler, impuestos) valen null si falta.
 */

export const TRAMOS_DE_TAMANO = [
  { desde: 0, hasta: 50, nombre: 'Menos de 50 m²' },
  { desde: 50, hasta: 70, nombre: '50 a 69 m²' },
  { desde: 70, hasta: 90, nombre: '70 a 89 m²' },
  { desde: 90, hasta: 120, nombre: '90 a 119 m²' },
  { desde: 120, hasta: Infinity, nombre: '120 m² o más' },
];

const MINIMO_PARA_PERCENTIL = 10;

/** Piso de referencia: 75 m², 2ª planta, exterior, con ascensor y sin extras. */
const PATRON = { m2: M2_REFERENCIA, planta: 2, asc: 1, ext: 1, garaje: 0, marcas: '', clase: 'Piso', barrio: null, lugar: null };

/** Cómo cambia el €/m² con el tamaño, en logaritmos y respecto a la vivienda de referencia. */
export function efectoTamano(modelo) {
  if (!modelo) return null;
  const partes = modelo.factores
    .map((f, i) => ({ f, b: modelo.coef[i] }))
    .filter(({ f }) => f.id === 'tamano' || f.id === 'tamano2');
  return partes.length ? (m2) => partes.reduce((s, { f, b }) => s + b * f.valor({ m2 }), 0) : null;
}

/** Lleva el €/m² de una vivienda al que tendría con otro tamaño. */
export function igualarTamano(vivienda, efecto, m2 = M2_REFERENCIA) {
  return efecto ? vivienda.em2 * Math.exp(efecto(m2) - efecto(vivienda.m2)) : null;
}

/**
 * Precio escriturado de la zona: lo más comparable con un anuncio, es decir,
 * pisos de segunda mano. Si la zona ocupa varios códigos postales, se ponderan
 * por sus ventas.
 */
export function precioNotarial(notariado) {
  const validos = (notariado || []).filter((n) => Number(n.em2) > 0 && n.nivel !== 'municipio');
  if (!validos.length) return null;
  const mes = (n) => String(n.fecha).slice(0, 7);
  const ultimo = validos.map(mes).sort().pop();
  const afinidad = (n) => (/pisos/i.test(n.tipo) ? 2 : 0) + (/segunda/i.test(n.construccion) ? 1 : 0);
  const recientes = validos.filter((n) => mes(n) === ultimo).sort((a, b) => afinidad(b) - afinidad(a));
  const mejor = recientes[0];
  const vistos = new Set();
  const grupo = recientes.filter((n) => {
    if (n.tipo !== mejor.tipo || n.construccion !== mejor.construccion || vistos.has(n.ambito)) return false;
    vistos.add(n.ambito);
    return true;
  });
  const numerico = (n) => ({ ...n, em2: Number(n.em2), ventas: Number(n.ventas) || null, importe: Number(n.importe) || null, superficie: Number(n.superficie) || null });
  if (grupo.length < 2 || !grupo.every((n) => Number(n.ventas) > 0)) return numerico(mejor);
  const ventas = grupo.reduce((s, n) => s + Number(n.ventas), 0);
  // Un código postal puede venir sin superficie o sin importe: se pondera con los que lo tienen
  const ponderar = (campo) => {
    const con = grupo.filter((n) => Number(n[campo]) > 0);
    return con.length ? con.reduce((s, n) => s + Number(n[campo]) * Number(n.ventas), 0) / con.reduce((s, n) => s + Number(n.ventas), 0) : null;
  };
  const superficie = ponderar('superficie');
  return {
    ...mejor,
    ambito: grupo.map((n) => n.ambito).join(', '),
    em2: ponderar('em2'),
    importe: ponderar('importe'),
    superficie: superficie && Math.round(superficie),
    ventas,
    estimado: grupo.some((n) => n.estimado === 'sí') ? 'sí' : 'no',
  };
}

export function precioNotarialMunicipal(notariado) {
  const filas = (notariado || []).filter((n) => n.nivel === 'municipio' && /pisos/i.test(n.tipo) && /segunda/i.test(n.construccion));
  return filas.sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0] || null;
}

/** Todo lo que hace falta saber de la zona para relativizar una vivienda. */
export function contextoDeZona(comparables, modelo, referencias = {}) {
  const efecto = efectoTamano(modelo);
  const notaria = precioNotarial(referencias.notariado);
  const libres = comparables.filter((v) => !esObraNueva(v));
  const contexto = {
    referencias,
    efecto,
    notaria,
    oferta: media(libres.map((v) => v.em2)),
    patron: modelo ? modelo.predecir(PATRON) : null,
    igualados: {},
  };
  for (const v of comparables) {
    const barrio = v.barrio || '';
    (contexto.igualados[barrio] = contexto.igualados[barrio] || []).push(igualarTamano(v, efecto) || v.em2);
  }
  if (notaria && contexto.oferta) {
    // Tres diferencias explican la brecha: el tamaño de lo vendido, la fecha y lo que de verdad se negocia
    const superficie = notaria.superficie;
    contexto.ofertaIgualada = efecto && superficie ? media(libres.map((v) => igualarTamano(v, efecto, superficie))) : null;
    const factor = factorDeActualizacion(referencias.ipv);
    contexto.notariaHoy = notaria.em2Hoy || (factor ? notaria.em2 * factor : null);
    contexto.brecha = notaria.em2 / contexto.oferta - 1;
    contexto.brechaNeta = (contexto.notariaHoy || notaria.em2) / (contexto.ofertaIgualada || contexto.oferta) - 1;
  }
  return contexto;
}

/** Métricas relativas de una vivienda. `valorEm2` es su valor estimado, si lo tiene. */
export function metricasDeVivienda(v, contexto, valorEm2) {
  const { referencias: r, efecto, notaria, patron, igualados } = contexto;
  const vecinos = igualados[v.barrio || ''] || [];
  const igualado = igualarTamano(v, efecto);
  const propio = igualado || v.em2;
  const rebaja = Math.max(0, (v.precioInicial - v.precio) / v.m2);
  const conGastos = r.itp == null ? null : v.em2 * (1 + r.itp) + (r.gastos || 0) / v.m2;
  const alquiler = r.alquiler ? rentabilidades({ em2: v.em2, costeTotalM2: conGastos, rentaM2: r.alquiler, gastos: r.gastosAlquiler || 0 }) : null;
  return {
    em2: v.em2,
    em2Inicial: v.precioInicial / v.m2,
    em2Igualado: igualado,
    // Parte de las viviendas del barrio que son más baratas, a igual tamaño
    percentil: vecinos.length >= MINIMO_PARA_PERCENTIL ? vecinos.filter((x) => x < propio).length / (vecinos.length - 1) : null,
    em2Homogeneo: valorEm2 && patron ? (v.em2 / valorEm2) * patron : null,
    metrosPagados: valorEm2 ? v.precio / valorEm2 : null,
    rebajaM2: rebaja,
    rebajaM2Mes: rebaja && v.dias ? (rebaja / v.dias) * 30 : 0,
    m2PorHabitacion: v.hab ? v.m2 / v.hab : null,
    precioPorHabitacion: v.hab ? v.precio / v.hab : null,
    frenteANotaria: notaria ? v.em2 / notaria.em2 - 1 : null,
    conGastos,
    conReforma: conGastos == null || !r.reforma ? null : conGastos + r.reforma,
    alquiler,
    aniosDeRenta: r.renta ? (v.em2 * M2_REFERENCIA) / r.renta : null,
  };
}

/** Resumen de un grupo de viviendas comparables ya medidas (con `metro`). */
export function resumenDeGrupo(viviendas) {
  const igualados = viviendas.map((v) => v.metro.em2Igualado || v.em2);
  const rebajadas = viviendas.filter((v) => v.descuento < 0);
  const conDias = viviendas.filter((v) => v.dias > 0);
  const habitaciones = viviendas.filter((v) => v.hab);
  return {
    n: viviendas.length,
    em2: mediana(viviendas.map((v) => v.em2)),
    em2Igualado: mediana(igualados),
    dispersion: (cuantil(igualados, 0.75) - cuantil(igualados, 0.25)) / mediana(igualados),
    rebajadas: rebajadas.length / viviendas.length,
    rebajaM2: mediana(rebajadas.map((v) => v.metro.rebajaM2)),
    // €/m² que pierde de media cada vivienda por mes anunciada
    desgaste: conDias.length
      ? (conDias.reduce((s, v) => s + (v.precioInicial - v.precio) / v.m2, 0) / conDias.reduce((s, v) => s + v.dias, 0)) * 30
      : null,
    m2PorHabitacion: mediana(habitaciones.map((v) => v.m2 / v.hab)),
    anunciosPorVivienda: viviendas.reduce((s, v) => s + v.ids.length, 0) / viviendas.length,
  };
}

/**
 * Precio de salida por mes a igualdad de piso: si un mes se anuncian más áticos,
 * la mediana sube sin que haya subido nada. Aquí se compara cada vivienda con lo
 * que se esperaría de ella y solo cuenta la diferencia.
 */
export function indiceMensual(comparables, modelo, patron) {
  const meses = {};
  for (const v of comparables) {
    const mes = v.inicio.slice(0, 7);
    const m = (meses[mes] = meses[mes] || { mes, bruto: [], ajustado: [] });
    const inicial = v.precioInicial / v.m2;
    m.bruto.push(inicial);
    if (modelo) m.ajustado.push(Math.log((inicial * modelo.efectoFecha(v)) / modelo.predecir(v)));
  }
  return Object.values(meses)
    .sort((a, b) => (a.mes < b.mes ? -1 : 1))
    .map(({ mes, bruto, ajustado }) => ({
      mes,
      n: bruto.length,
      em2: mediana(bruto),
      ajustado: ajustado.length && patron ? patron * Math.exp(mediana(ajustado)) : null,
    }));
}
