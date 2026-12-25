import { claveDeVia, mismaVia, normalizarCalle, sinNumero } from '../nucleo/calles.js';
import { sinTildes } from '../nucleo/texto.js';
import { conParametros } from './consultas.js';

/**
 * CartoCiudad, el callejero oficial del Instituto Geográfico Nacional. Cubre
 * toda España, sin clave. Licencia CC BY 4.0, «scne.es».
 */
const API = 'https://www.cartociudad.es/geocoder/api/geocoder';

export const COLUMNAS_CALLES = ['zona', 'municipio', 'clave', 'lat', 'lng', 'precision', 'refcatastral', 'geometria', 'cp', 'nombre', 'comunidad', 'provincia'];

/** Más o menos un punto cada 15 metros: suficiente para dibujar y cabe en una celda. */
const SEPARACION = 0.00018;
const MAXIMO_GEOMETRIA = 45000;

const identificar = (zona, municipio, clave) => `${zona}|${claveDeVia(clave, municipio)}`;

/**
 * Calles y portales que faltan por situar, sin repetir.
 *
 * @param {import('../nucleo/tipos.js').Fila[]} filas eventos con dir, municipio y zona
 * @param {import('../nucleo/tipos.js').Fila[]} situadas las ya consultadas, se encontraran o no
 */
export function callesPorSituar(filas, situadas) {
  const vistas = new Set(situadas.map((c) => identificar(c.zona, c.municipio, c.clave)));
  const pendientes = [];
  const apuntar = (zona, clave, dir, municipio, numero) => {
    const id = identificar(zona, municipio, clave);
    if (vistas.has(id)) return;
    vistas.add(id);
    pendientes.push({ zona, clave, dir, municipio, numero });
  };
  for (const f of filas) {
    const calle = normalizarCalle(f.dir);
    if (!calle || !f.municipio) continue;
    apuntar(f.zona, calle.clave, sinNumero(f.dir), f.municipio, null);
    if (calle.numero) apuntar(f.zona, `${calle.clave} ${calle.numero}`, String(f.dir), f.municipio, calle.numero);
  }
  return pendientes;
}

/** Sitúa una calle o un portal. Devuelve siempre una fila, aunque sea «no encontrada», para no repetir la consulta. */
export function* situarCalle({ zona, clave, dir, municipio, numero }) {
  const fila = Object.fromEntries(COLUMNAS_CALLES.map((c) => [c, '']));
  Object.assign(fila, { zona, municipio, clave, precision: 'no encontrada' });

  const respuesta = yield conParametros(`${API}/candidates`, { limit: 10, q: `${dir}, ${municipio}` });
  const candidatos = (respuesta || [])
    .filter((c) => mismoMunicipio(c.muni, municipio))
    .map((c) => ({ ...c, ajuste: mismaVia(dir, c.address) }))
    .filter((c) => c.ajuste)
    .sort((a, b) => b.ajuste - a.ajuste);
  if (!candidatos.length) return fila;
  const primero = candidatos[0];
  Object.assign(fila, {
    cp: primero.postalCode || '',
    nombre: String(primero.address || '').replace(/,[^,]*$/, '').replace(/\s\d+\w?$/, ''),
    comunidad: primero.comunidadAutonomaCode || '',
    provincia: primero.province || '',
  });

  if (numero) {
    const portal = candidatos.find((c) => c.type === 'portal' && Number(c.portalNumber) === numero);
    if (!portal) return fila;
    return { ...fila, lat: portal.lat, lng: portal.lng, precision: 'portal', refcatastral: portal.refCatastral || '', cp: portal.postalCode || fila.cp };
  }

  const via = candidatos.find((c) => c.type === 'callejero');
  if (via) {
    // «candidates» devuelve 0,0 para una calle sin número: hay que pedir su trazado
    const detalle = yield conParametros(`${API}/find`, { id: via.id, type: 'callejero' });
    if (detalle && detalle.lat && detalle.lng) {
      return { ...fila, lat: detalle.lat, lng: detalle.lng, precision: 'calle', geometria: resumirTrazado(detalle.geom) };
    }
  }
  const portal = candidatos.find((c) => c.type === 'portal');
  return portal ? { ...fila, lat: portal.lat, lng: portal.lng, precision: 'calle' } : fila;
}

/** Algunos municipios tienen dos nombres: «Pamplona/Iruña». */
function mismoMunicipio(devuelto, pedido) {
  const a = sinTildes(devuelto);
  const b = sinTildes(pedido);
  return a === b || a.split('/').includes(b) || b.split('/').includes(a);
}

/** LINESTRING o MULTILINESTRING -> «lng,lat lng,lat|…», con los puntos justos. */
export function resumirTrazado(wkt) {
  return (String(wkt || '').match(/\([^()]+\)/g) || [])
    .map((tramo) => {
      const puntos = tramo.slice(1, -1).split(',').map((p) => p.trim().split(/\s+/).map(Number));
      const elegidos = [];
      puntos.forEach((p, i) => {
        const ultimo = elegidos[elegidos.length - 1];
        const lejos = !ultimo || Math.abs(p[0] - ultimo[0]) + Math.abs(p[1] - ultimo[1]) > SEPARACION;
        if (lejos || i === puntos.length - 1) elegidos.push(p);
      });
      return elegidos.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(' ');
    })
    .join('|')
    .slice(0, MAXIMO_GEOMETRIA);
}
