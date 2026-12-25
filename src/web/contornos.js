/** Contornos de barrio desde un GeoJSON: vale cualquier propiedad que parezca un nombre. */

const NOMBRES = ['barrio', 'nombre', 'name', 'NOMBRE', 'NOMBAR', 'etiqueta'];

export function leerContornos(texto) {
  const { features } = JSON.parse(texto);
  const contornos = features.flatMap(({ geometry, properties }) => {
    const barrio = NOMBRES.map((n) => (properties || {})[n]).find(Boolean);
    const { type, coordinates } = geometry || {};
    const anillos = type === 'Polygon' ? [coordinates[0]] : type === 'MultiPolygon' ? coordinates.map((c) => c[0]) : [];
    return barrio ? anillos.map((a) => ({ barrio: String(barrio), anillo: a.map(([lng, lat]) => ({ lng, lat })) })) : [];
  });
  if (!contornos.length) throw new Error('no tiene contornos con nombre');
  // Muchos ayuntamientos publican en UTM: esos metros no son grados
  if (!contornos.every((c) => c.anillo.every(({ lng, lat }) => Math.abs(lng) <= 180 && Math.abs(lat) <= 90))) {
    throw new Error('no está en longitud y latitud: pásalo a EPSG:4326');
  }
  return contornos;
}
