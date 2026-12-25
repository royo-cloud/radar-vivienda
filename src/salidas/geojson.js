import { portalPorId } from '../portales/index.js';

/** Enlace al último anuncio de una vivienda, o cadena vacía si no se puede reconstruir. */
export function enlaceDeVivienda(vivienda) {
  const ultimo = vivienda.ids[vivienda.ids.length - 1];
  const portal = portalPorId(/^\d/.test(ultimo) ? 'i' : ultimo.charAt(0).toLowerCase());
  const id = ultimo.replace(/\D/g, '');
  return (portal && id && portal.enlace(id, vivienda.ruta)) || '';
}

const redondear = (x, decimales = 0) => (x == null ? null : Number(x.toFixed(decimales)));
const siNo = (x) => (x == null ? null : x ? 'sí' : 'no');

/** Viviendas situadas -> GeoJSON, con nombres de campo legibles para cualquier SIG. */
export function aGeoJson(analisis) {
  const { zona, viviendas, callejero } = analisis;
  return {
    type: 'FeatureCollection',
    features: viviendas
      .filter((v) => v.punto)
      .map((v) => {
        const { lng, lat } = callejero.proyeccion.aGrados(v.punto);
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [redondear(lng, 6), redondear(lat, 6)] },
          properties: {
            zona: zona.nombre, municipio: v.municipio || zona.municipio, direccion: v.dir || '', barrio: v.barrio || '',
            tipo: v.clase, precio: v.precio, precio_m2: redondear(v.em2), m2: v.m2, habitaciones: v.hab, planta: v.planta,
            ascensor: siNo(v.asc), dias_en_venta: v.dias, precio_inicial: v.precioInicial, rebaja_pct: redondear(v.descuento * 100, 1),
            anuncios: v.ids.length,
            valor_estimado: v.valor ? redondear(v.valor.em2 * v.m2, 0) : null,
            valor_minimo: v.valor ? redondear(v.valor.minimo * v.m2, 0) : null,
            valor_maximo: v.valor ? redondear(v.valor.maximo * v.m2, 0) : null,
            fiabilidad: v.valor ? v.valor.nivel : '',
            diferencia_pct: v.diferencia == null ? null : redondear(v.diferencia * 100, 1),
            aviso: v.sospechosa || '', primera_fecha: v.inicio, ultima_senal: v.fin, retirada: siNo(v.retirada),
            precio_m2_igualado: v.metro ? redondear(v.metro.em2Igualado) : null,
            ubicacion: v.punto.exacto ? 'portal' : 'aproximada (calle)',
            enlace: zona.ficticia ? '' : enlaceDeVivienda(v),
          },
        };
      }),
  };
}

/** Contornos de barrio -> GeoJSON. */
export function barriosAGeoJson({ callejero }) {
  return {
    type: 'FeatureCollection',
    features: callejero.barrios.map(({ barrio, anillo }) => ({
      type: 'Feature',
      properties: { barrio },
      geometry: {
        type: 'Polygon',
        coordinates: [anillo.map((p) => callejero.proyeccion.aGrados(p)).map(({ lng, lat }) => [redondear(lng, 6), redondear(lat, 6)])],
      },
    })),
  };
}
