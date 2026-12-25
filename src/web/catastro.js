import { CATASTRO_FORAL, fincasDeCalle, fincasDeParcela } from '../fuentes/catastro.js';
import { resolverAsincrono } from '../fuentes/consultas.js';
import { claveDeVia } from '../nucleo/calles.js';
import { estado, guardar } from './estado.js';

/**
 * Lo que la ficha pregunta al Catastro: en qué portales de la calle puede estar
 * una vivienda y, si el portal se conoce, cómo es su edificio. Las respuestas se
 * guardan en `datos.fincas`, por calle o por parcela, para no repetirlas.
 */

const claveDeCalle = (v) => claveDeVia(v.calle.clave, v.municipio || estado.zona.municipio);
const filaDeCalle = (v) => estado.datos.calles.find((c) => claveDeVia(c.clave, c.municipio || estado.zona.municipio) === claveDeCalle(v) && c.precision === 'calle' && c.nombre);
const parcelaDe = (v) => (v.punto && v.punto.exacto && v.punto.refcatastral) || null;

/** Sin red o con catastro foral solo se puede usar lo ya consultado. */
function hayCatastro(v) {
  const calle = v.calle && filaDeCalle(v);
  return Boolean(estado.anfitrion.red && !estado.zona.ficticia && calle && calle.provincia && !CATASTRO_FORAL.includes(String(calle.comunidad)));
}

async function consultar(clave, consulta) {
  const { fincas } = estado.datos;
  if (!fincas[clave]) {
    fincas[clave] = await resolverAsincrono(consulta, estado.anfitrion.pedirJson);
    guardar('fincas');
  }
  return fincas[clave];
}

export function sePuedenBuscarPortales(v) {
  return Boolean(v.calle && v.m2 && (estado.datos.fincas[claveDeCalle(v)] || hayCatastro(v)));
}

/** @returns {Promise<Record<string, object[]>>} viviendas de cada número de la calle */
export function portalesDeLaCalle(v, avisar) {
  const calle = filaDeCalle(v);
  return consultar(claveDeCalle(v), fincasDeCalle({ provincia: calle && calle.provincia, municipio: v.municipio || estado.zona.municipio, via: calle && calle.nombre }, avisar));
}

/** Viviendas del edificio, si ya se han consultado; si no, null. */
export function edificioDe(v) {
  if (!v.punto || !v.punto.exacto) return null;
  const nota = estado.datos.notas[v.clave];
  const calle = estado.datos.fincas[claveDeCalle(v)] || {};
  return calle[(nota && nota.portal) || v.calle.numero] || estado.datos.fincas[parcelaDe(v)] || null;
}

export const sePuedeBuscarEdificio = (v) => Boolean(parcelaDe(v) && hayCatastro(v));
export const buscarEdificio = (v) => consultar(parcelaDe(v), fincasDeParcela(parcelaDe(v)));

/** Año en que se construyó la mayor parte del edificio. */
export function anioDe(fincas) {
  const cuenta = {};
  for (const f of fincas || []) if (f.anio) cuenta[f.anio] = (cuenta[f.anio] || 0) + 1;
  const [anio] = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]);
  return anio ? Number(anio) : null;
}
