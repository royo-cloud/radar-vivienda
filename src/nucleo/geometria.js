const METROS_POR_GRADO = 111320;

/**
 * Proyección local: convierte grados en metros alrededor de un centro. Dentro de
 * una ciudad el error es de pocos metros, y permite medir distancias sin trigonometría.
 * El eje y crece hacia el sur, como en pantalla.
 */
export function proyeccionLocal(centro) {
  const escala = Math.cos((centro.lat * Math.PI) / 180);
  return {
    centro,
    aMetros: ({ lat, lng }) => ({
      x: (lng - centro.lng) * escala * METROS_POR_GRADO,
      y: -(lat - centro.lat) * METROS_POR_GRADO,
    }),
    aGrados: ({ x, y }) => ({
      lng: centro.lng + x / escala / METROS_POR_GRADO,
      lat: centro.lat - y / METROS_POR_GRADO,
    }),
  };
}

export function metrosEntre(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** «lng,lat lng,lat|lng,lat …» -> lista de tramos [{lng, lat}, …] */
export function leerTrazado(texto) {
  if (!texto) return [];
  return String(texto)
    .split('|')
    .map((tramo) =>
      tramo
        .trim()
        .split(/\s+/)
        .map((p) => p.split(',').map(Number))
        .filter((p) => p.length === 2 && p.every(Number.isFinite))
        .map(([lng, lat]) => ({ lng, lat })),
    )
    .filter((tramo) => tramo.length);
}

const largo = (linea) => linea.reduce((s, p, i) => (i ? s + metrosEntre(p, linea[i - 1]) : 0), 0);

/** Punto a mitad de camino del tramo más largo, medido a lo largo de la calle. */
export function puntoMedio(tramos) {
  if (!tramos.length) return null;
  const tramo = tramos.reduce((a, b) => (largo(b) > largo(a) ? b : a));
  let falta = largo(tramo) / 2;
  for (let i = 1; i < tramo.length; i++) {
    const [a, b] = [tramo[i - 1], tramo[i]];
    const d = metrosEntre(a, b);
    if (d && d >= falta) return { x: a.x + ((b.x - a.x) * falta) / d, y: a.y + ((b.y - a.y) * falta) / d };
    falta -= d;
  }
  return { x: tramo[0].x, y: tramo[0].y };
}

/** Puntos repartidos cada `paso` metros a lo largo de la calle. */
export function puntosDeLaCalle(tramos, paso = 14) {
  const puntos = [];
  for (const tramo of tramos) {
    if (tramo.length === 1) puntos.push(tramo[0]);
    for (let i = 1; i < tramo.length; i++) {
      const [a, b] = [tramo[i - 1], tramo[i]];
      const n = Math.max(1, Math.round(metrosEntre(a, b) / paso));
      for (let j = 0; j < n; j++) puntos.push({ x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n });
    }
  }
  return puntos;
}
