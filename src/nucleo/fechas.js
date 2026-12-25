const DIA_MS = 86400000;

/** Días naturales entre dos fechas ISO; admite que lleven hora. */
export function dias(desde, hasta) {
  return Math.round((Date.parse(hasta.slice(0, 10)) - Date.parse(desde.slice(0, 10))) / DIA_MS);
}

/** Suma días a una fecha ISO. */
export function sumarDias(fecha, n) {
  return new Date(Date.parse(fecha.slice(0, 10)) + n * DIA_MS).toISOString().slice(0, 10);
}

const dos = (x) => String(x).padStart(2, '0');

/** Fecha local en ISO, sin pasar por UTC (a las 0:30 en Madrid ya es mañana). */
export function fechaLocal(d) {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Con la hora, para saber qué fue antes cuando el mismo día llegan varios avisos. */
export function momentoLocal(d) {
  return `${fechaLocal(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** Lo que escribe una persona en una celda: «2026-03-01», «1/3/2026» o «1-3-26» -> ISO. null si no se entiende. */
export function fechaEscrita(s) {
  const t = String(s).trim();
  const iso = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  const espanola = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/);
  if (!iso && !espanola) return null;
  const [a, m, d] = iso ? iso.slice(1) : [espanola[3].padStart(4, '20'), espanola[2], espanola[1]];
  const fecha = `${a}-${dos(m)}-${dos(d)}`;
  return Number.isNaN(Date.parse(fecha)) ? null : fecha;
}

/** Orden de dos fechas en ISO, con hora o sin ella. */
export function comparar(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
