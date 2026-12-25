import { identificador, mismoTexto, sinTildes } from './texto.js';

/**
 * Una zona es un mercado que se analiza por separado: un barrio, un pueblo o
 * varias alertas juntas. Nunca se mezclan los precios de dos zonas.
 *
 * @typedef {object} Zona
 * @property {string} id identificador estable, derivado del nombre
 * @property {string} nombre
 * @property {string} municipio
 * @property {string[]} alertas nombres de las alertas que la alimentan
 * @property {string[]} barrios barrios ya vistos en sus anuncios
 */

/**
 * Decide a qué zona pertenece un evento. Los avisos de una búsqueda llevan el
 * nombre de la alerta; los de favoritos no, y se asignan por municipio y barrio.
 *
 * De paso completa lo que el portal recorta en las cabeceras largas
 * («San Pascu...»), si solo hay un barrio de la zona que encaje.
 */
export function asignarZona(evento, zonas) {
  const zona = evento.alerta
    ? zonas.find((z) => z.alertas.some((a) => mismoTexto(a, evento.alerta)))
    : zonas.find((z) => encajaPorLugar(evento, z));
  if (!zona) return null;
  if (!evento.municipio) evento.municipio = zona.municipio || null;
  if (!evento.barrio && evento.corte && evento.corte.length > 3) {
    const posibles = zona.barrios.filter((b) => sinTildes(b).startsWith(sinTildes(evento.corte)));
    if (posibles.length === 1) evento.barrio = posibles[0];
  }
  return zona;
}

function encajaPorLugar(evento, zona) {
  const suyo = sinTildes(zona.municipio);
  const mismoMunicipio = evento.municipio
    ? sinTildes(evento.municipio) === suyo
    : evento.corte != null && (suyo.startsWith(sinTildes(evento.corte)) || !evento.barrio);
  return Boolean(mismoMunicipio && evento.barrio && zona.barrios.some((b) => mismoTexto(b, evento.barrio)));
}

/**
 * «Piso en X, Municipio»: X puede ser un barrio o una calle. Es barrio si se ha
 * visto como tal en otros anuncios (o si se repite); si no, se toma por calle.
 */
export function resolverLugares(anuncios, zona) {
  const esBarrio = new Set((zona.barrios || []).map(sinTildes));
  const vecesSolo = {};
  for (const a of anuncios) {
    if (!a.barrio) continue;
    const b = sinTildes(a.barrio);
    if (a.dir) esBarrio.add(b);
    else vecesSolo[b] = (vecesSolo[b] || 0) + 1;
  }
  for (const a of anuncios) {
    if (!a.barrio || a.dir) continue;
    const b = sinTildes(a.barrio);
    if (!esBarrio.has(b) && vecesSolo[b] < 3) {
      a.dir = a.barrio;
      a.barrio = null;
    }
  }
  return anuncios;
}

/** Añade o completa una zona en la lista: el mismo nombre o la misma alerta es la misma zona. */
export function sumarZona(zonas, nombre, datos) {
  const id = identificador(nombre);
  let zona = zonas.find((z) => z.id === id || (datos.alertas || []).some((a) => z.alertas.some((b) => mismoTexto(a, b))));
  if (!zona) {
    zona = { id, nombre, municipio: '', alertas: [], barrios: [], cp: [] };
    zonas.push(zona);
  }
  zona.municipio = zona.municipio || datos.municipio || '';
  for (const lista of ['alertas', 'barrios', 'cp']) {
    zona[lista] = zona[lista] || [];
    for (const x of datos[lista] || []) if (x && !zona[lista].some((y) => mismoTexto(x, y))) zona[lista].push(x);
  }
  return zona;
}

/** Zona de una fila ya guardada: por su columna «zona» y, si falta, como un evento recién leído. */
export function zonaDeFila(fila, zonas) {
  const nombre = String(fila.zona == null ? '' : fila.zona).trim();
  if (nombre) {
    const id = identificador(nombre);
    const z = zonas.find((q) => q.id === id || q.alertas.some((a) => mismoTexto(a, nombre)));
    if (z) return z;
  }
  return asignarZona({ alerta: fila.alerta || null, municipio: fila.municipio || null, barrio: fila.barrio || null }, zonas);
}

/** Las filas que no pertenecen a ninguna zona conocida crean la suya. */
export function completarZonas({ eventos, zonas }) {
  for (const f of eventos) {
    if (zonaDeFila(f, zonas)) continue;
    const nombre = String(f.zona || f.alerta || '').trim();
    if (nombre) sumarZona(zonas, nombre, { municipio: f.municipio, alertas: [f.alerta || nombre], barrios: [f.barrio] });
  }
}
