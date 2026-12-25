import { sinTildes } from './texto.js';

/** Tipos de vía en las lenguas del país. «Calle» se sobrentiende: no se escribe en la clave. */
const TIPOS_DE_VIA = {
  '': ['calle', 'cl', 'c/', 'carrer', 'rua', 'kalea'],
  avenida: ['avenida', 'avda', 'av', 'avinguda', 'etorbidea'],
  plaza: ['plaza', 'pza', 'placa', 'praza', 'enparantza'],
  paseo: ['paseo', 'passeig'],
  pasaje: ['pasaje', 'passatge'],
  travesia: ['travesia', 'travessera'],
  camino: ['camino', 'cami'],
  carretera: ['carretera', 'estrada'],
  urbanizacion: ['urbanizacion', 'urb'],
  glorieta: ['glorieta'],
  ronda: ['ronda'],
};
const TIPO_DE = Object.fromEntries(Object.entries(TIPOS_DE_VIA).flatMap(([tipo, formas]) => formas.map((f) => [f, tipo])));
const PARTICULAS = 'de|del|la|las|los|el|y|els|les|dels|do|da|dos|das';

const RE_TIPO_INICIAL = new RegExp(`^(${Object.keys(TIPO_DE).join('|')})(?=\\s|$)`);
const RE_TIPO_FINAL = /\b(kalea|etorbidea|enparantza)\s*$/; // en euskera va detrás
const RE_PARTICULAS = new RegExp(`\\b(${PARTICULAS})\\b`, 'g');

/** «Plaça de l'Ermita, 9» -> { tipo: 'plaza', nombre: 'ermita', numero: 9 }; `tipo` es null si no lo dice */
function partesDeVia(direccion) {
  if (!direccion) return null;
  const s = sinTildes(direccion)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b[ld]['’´`](?=[a-z])/g, ' ') // artículo apostrofado: l'Ermita, d'Aragó
    .replace(/['’´`]/g, '')
    .replace(/\bs\/n\b/g, '');
  const numero = (s.match(/(?:,\s*|\s)(\d{1,4})\s*$/) || [])[1];
  const via = s.replace(/(?:,\s*|\s)\d{1,4}\s*$/, '').replace(/[.,-]/g, ' ').trim();
  const [forma] = via.match(RE_TIPO_INICIAL) || via.match(RE_TIPO_FINAL) || [''];
  const nombre = via.replace(RE_TIPO_INICIAL, '').replace(RE_TIPO_FINAL, '').replace(RE_PARTICULAS, ' ').replace(/\s+/g, ' ').trim();
  if (!nombre || /^barrio\b/.test(nombre)) return null;
  return { tipo: forma ? TIPO_DE[forma.trim()] : null, nombre, numero: numero ? Number(numero) : null };
}

/**
 * Reduce una dirección a una clave comparable y su número.
 * «Carrer de l'Ermita, 9» -> clave «ermita», número 9; «Plaza Mayor» -> clave «plaza mayor», sin número
 *
 * @returns {import('./tipos.js').Via|null}
 */
export function normalizarCalle(direccion) {
  const via = partesDeVia(direccion);
  return via && { clave: `${via.tipo || ''} ${via.nombre}`.trim(), nombre: via.nombre, conTipo: via.tipo != null, numero: via.numero };
}

/** ¿Pueden ser la misma? Muchos anuncios no dicen si es calle, avenida o plaza: «Mayor, 5» vale para las tres. */
export function mismaCalle(a, b) {
  return a.clave === b.clave || (a.nombre === b.nombre && !(a.conTipo && b.conTipo));
}

/** Cuánto precisa una dirección: el número vale más que saber si es calle o plaza. */
export const precisionDeCalle = (c) => (c.numero ? 2 : 0) + (c.conTipo ? 1 : 0);

/** Clave de una calle, o de un portal («mayor 5»), dentro de su municipio: casi todos tienen una calle Mayor. */
export function claveDeVia(clave, municipio) {
  return `${clave}, ${sinTildes(municipio)}`;
}

/** Quita el número final: «Calle Mayor, 5» -> «Calle Mayor». */
export function sinNumero(direccion) {
  return String(direccion)
    .replace(/(,\s*|\s)\d{1,4}\s*$/, '')
    .replace(/,?\s*s\/n\s*$/i, '');
}

/**
 * ¿La vía que devuelve un geocodificador es la que se pidió? Los servicios
 * responden con nombres parecidos («Vino» por «Pino») y hay que descartarlos.
 *
 * @returns {0 | 1 | 2 | 3} 3 si es la misma; 2 si solo cambia el tipo (los anuncios
 *   dicen «calle» de cualquier vía); 1 si la contiene entera; 0 si es otra
 */
export function mismaVia(pedida, devuelta) {
  const a = partesDeVia(pedida);
  if (!a) return 0;
  const palabras = a.nombre.split(' ');
  // Las respuestas llevan el municipio detrás y a veces dos idiomas: «CALLE / KALEA MAYOR / NAGUSIA 5, Pamplona»
  const via = String(devuelta)
    .replace(/,[^,]*$/, '')
    .replace(/^(calle\s*\/\s*kalea|kalea|calle|carrer|rua)\s+/i, 'calle ');
  /** @type {0 | 1 | 2 | 3} */
  let mejor = 0;
  for (const variante of [via, ...via.split('/')]) {
    const b = partesDeVia(variante);
    if (!b) continue;
    if (b.nombre === a.nombre) {
      if ((b.tipo || '') === (a.tipo || '')) return 3;
      mejor = 2;
    }
    const suyas = b.nombre.split(' ');
    if (!mejor && palabras.length > 1 && palabras.every((p) => suyas.includes(p))) mejor = 1;
  }
  return mejor;
}
