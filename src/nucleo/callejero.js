import { claveDeVia } from './calles.js';
import { mediana } from './estadistica.js';
import { leerTrazado, proyeccionLocal, puntoMedio, puntosDeLaCalle } from './geometria.js';

const MADRID = { lat: 40.4168, lng: -3.7038 };

/**
 * Prepara las calles situadas de una zona (filas de la pestaña «Calles») para
 * dibujarlas y medir distancias, en metros alrededor de su centro.
 *
 * @param {import('./tipos.js').Fila[]} filas con clave, lat, lng, precision ('portal' o 'calle'), refcatastral y geometria
 * @param {import('./tipos.js').Contorno[]} [poligonos] contornos de barrio, opcionales
 * @param {string} [municipio] el de la zona, para las filas que no lo digan
 */
export function prepararCallejero(filas, poligonos = [], municipio = '') {
  const portales = {};
  const calles = {};
  const grados = (f) => ({ lat: Number(String(f.lat).replace(',', '.')), lng: Number(String(f.lng).replace(',', '.')) });
  const situadas = filas.filter((f) => String(f.lat == null ? '' : f.lat).trim() && grados(f).lat && grados(f).lng);
  const puntos = situadas.map(grados).concat(poligonos.flatMap((p) => p.anillo));
  const centro = puntos.length
    ? { lat: mediana(puntos.map((p) => p.lat)), lng: mediana(puntos.map((p) => p.lng)) }
    : MADRID;
  const proyeccion = proyeccionLocal(centro);

  for (const f of situadas) {
    const punto = proyeccion.aMetros(grados(f));
    const clave = claveDeVia(f.clave, f.municipio || municipio);
    // Las coordenadas de una fila «no encontrada» las ha escrito alguien a mano: son del portal si lleva número
    if (f.precision === 'portal' || (f.precision !== 'calle' && /\s\d+$/.test(f.clave))) {
      portales[clave] = { ...punto, refcatastral: String(f.refcatastral || '').trim() || null };
    } else if (!calles[clave]) {
      const tramos = leerTrazado(f.geometria).map((t) => t.map(proyeccion.aMetros));
      calles[clave] = { nombre: String(f.nombre || '').trim() || enTitulo(f.clave), municipio: f.municipio || municipio, tramos: tramos.length ? tramos : [[punto]] };
    }
  }
  return {
    municipio,
    proyeccion,
    portales,
    calles,
    barrios: poligonos.map((p) => ({ barrio: p.barrio, anillo: p.anillo.map(proyeccion.aMetros) })),
  };
}

const enTitulo = (s) => String(s).replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/**
 * Sitúa una vivienda. `lugar` es el punto con el que se miden distancias;
 * `punto`, el que se dibuja, y `via`, su calle en el callejero. Si solo se conoce la calle, se dibuja en un punto
 * cualquiera de ella (siempre el mismo), para que las vecinas no se tapen.
 *
 * @param {number|null} [portalConfirmado] número que el usuario ha comprobado
 */
export function situarVivienda(vivienda, callejero, portalConfirmado) {
  const calle = vivienda.calle;
  if (!calle) return { lugar: null, punto: null, via: null };
  const enSuMunicipio = (clave) => claveDeVia(clave, vivienda.municipio || callejero.municipio);
  const clave = enSuMunicipio(calle.clave);
  const numero = portalConfirmado || calle.numero;
  const portal = numero && callejero.portales[enSuMunicipio(`${calle.clave} ${numero}`)];
  if (portal) return { lugar: portal, punto: { x: portal.x, y: portal.y, exacto: true, refcatastral: portal.refcatastral }, via: clave };
  const via = callejero.calles[clave];
  if (!via) return { lugar: null, punto: null, via: null };

  const contorno = callejero.barrios.find((b) => b.barrio === vivienda.barrio);
  const todos = puntosDeLaCalle(via.tramos);
  const dentro = contorno ? todos.filter((p) => dentroDe(p, contorno.anillo)) : [];
  const posibles = dentro.length ? dentro : todos;
  const elegido = posibles[resumen(vivienda.clave) % posibles.length];
  return { lugar: puntoMedio(via.tramos), punto: { ...elegido, exacto: false, refcatastral: null }, via: clave };
}

/** Número estable a partir de un texto (para repartir puntos sin azar). */
function resumen(texto) {
  let h = 7;
  for (const c of String(texto)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Regla del número impar de cruces. */
export function dentroDe(p, anillo) {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [a, b] = [anillo[i], anillo[j]];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
}
