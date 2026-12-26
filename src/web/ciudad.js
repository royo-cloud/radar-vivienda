import { MADRID } from '../datos/madrid.js';
import { barrioPorNombre, prepararCiudad, valorarEnCiudad } from '../nucleo/ciudad.js';
import { mismoTexto } from '../nucleo/texto.js';

/**
 * La ciudad que la aplicación lleva dentro, y lo que aporta a las zonas que están
 * en ella: el precio escriturado, el alquiler y la renta del barrio, y una primera
 * valoración mientras no haya anuncios suficientes para compararlos entre sí.
 */
export const CIUDAD = prepararCiudad(MADRID);

const conocidos = new Map();
/** Barrio oficial de una vivienda o de una zona; null si no está en la ciudad. */
export function barrioOficial(nombre, municipio) {
  if (!nombre || !mismoTexto(municipio, CIUDAD.municipio)) return null;
  if (!conocidos.has(nombre)) conocidos.set(nombre, barrioPorNombre(CIUDAD, nombre));
  return conocidos.get(nombre);
}

/** Valoración con los datos de la ciudad, con la misma forma que la que sale de comparar anuncios. */
export function valorOficial(v, municipio, negociacion) {
  const barrio = barrioOficial(v.barrio, v.municipio || municipio);
  if (!barrio || !v.m2) return null;
  const { em2, minimo, maximo } = valorarEnCiudad(CIUDAD, barrio, v, negociacion);
  return { em2, minimo, maximo, regresion: em2, comparacion: null, nivel: 'orientativa' };
}

/** Logaritmo del €/m² oficial, para un piso normal, del barrio de una vivienda; null si no está en la ciudad. */
export function nivelOficial(v, municipio) {
  const barrio = barrioOficial(v.barrio, v.municipio || municipio);
  return barrio && Math.log(barrio.hoy * barrio.encaje);
}

const media = (lista, dato) => lista.reduce((s, b) => s + dato(b), 0) / lista.length;

/** Datos de partida de una zona de la ciudad, para no tener que buscarlos. */
export function referenciasOficiales(zona) {
  const barrios = [...new Set((zona.barrios || []).map((b) => barrioOficial(b, zona.municipio)).filter(Boolean))];
  if (!barrios.length) return {};
  const [oficial, hoy] = [media(barrios, (b) => b.serie[b.serie.length - 1]), media(barrios, (b) => b.hoy)];
  const importe = media(barrios, (b) => b.precioMedio);
  const anio = CIUDAD.anios[CIUDAD.anios.length - 1];
  return {
    alquiler: Math.round(media(barrios, (b) => b.alquiler) * 10) / 10,
    renta: Math.round(media(barrios, (b) => b.renta)),
    notariado: [{
      fecha: `${anio}-12-31`, nivel: 'barrio', ambito: barrios.map((b) => b.nombre).join(', '), tipo: 'Pisos', construccion: 'Todas',
      em2: Math.round(oficial), em2Hoy: Math.round(hoy), importe: Math.round(importe), superficie: Math.round(importe / oficial), fuente: 'INE', estimado: 'no',
    }],
  };
}
