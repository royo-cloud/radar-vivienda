import { numero } from '../nucleo/texto.js';

/** Lo que comparten los lectores de portales: cómo se escriben en España los precios, las plantas o las calles. */

/** Un precio de venta: al menos un separador de millar, «355.000 €» o «349,000€». */
export const RE_PRECIO = /(\d{1,3}(?:[.,]\d{3})+)\s*€/;

/** Empieza como una dirección, en cualquiera de las lenguas del país. */
export const RE_VIA =
  /^(calle|c\/|cl\b|avenida|avda|av\.|plaza|pza|paseo|p\.º|glorieta|traves[ií]a|pasaje|ronda|camino|carretera|v[ií]a\b|gran v[ií]a|carrer|avinguda|pla[cç]a|passeig|passatge|rambla|travessera|cam[ií]\b|r[úu]a|praza|estrada|kalea|etorbidea|enparantza|urbanizaci[óo]n|urb\.)/i;

/** «2 hab. 60 m² 3ª planta exterior con ascensor» -> rasgos de la vivienda. */
export function leerRasgos(s) {
  const r = {};
  const entero = (re) => {
    const m = s.match(re);
    return m ? Number(m[1]) : undefined;
  };
  r.hab = entero(/(\d+) hab/);
  r.banos = entero(/(\d+) baño/);
  const metros = s.match(/([\d.]+) m²/);
  if (metros) r.m2 = numero(metros[1]);
  if (/(\d+)ª planta/.test(s)) r.planta = entero(/(\d+)ª planta/);
  else if (/\bentreplanta\b/i.test(s)) r.planta = 0.5;
  else if (/\bbajo\b/i.test(s)) r.planta = 0;
  else if (/\b(semi-?s[óo]tano|s[óo]tano)\b/i.test(s)) r.planta = -1;
  if (/\bexterior\b/i.test(s)) r.ext = 1;
  else if (/\binterior\b/i.test(s)) r.ext = 0;
  if (/sin ascensor/i.test(s)) r.asc = 0;
  else if (/con ascensor/i.test(s)) r.asc = 1;
  if (/garaje incluido/i.test(s)) r.garaje = 1;
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  return r;
}

/**
 * Avisos del anuncio que cambian cómo hay que leer su precio. Se guarda la
 * marca, nunca el texto del anuncio, que tiene autor.
 */
export const MARCAS = [
  { letra: 'R', significado: 'a reformar', re: /(?:para|a|necesita|precisa|requiere|pendiente de|con necesidad de)\s+(?:una?\s+)?(?:peque[ñn]a\s+|ligera\s+)?(?:reform(?:ar|a\b)|actualizar|rehabilitar)|estado\s+(?:original|de origen)/i },
  { letra: 'O', significado: 'ocupada', re: /okup|ocupad[oa]|sin posesi[óo]n|no se puede visitar|cesi[óo]n de remate/i },
  { letra: 'N', significado: 'nuda propiedad', re: /nuda propiedad/i },
  { letra: 'A', significado: 'alquilada', re: /alquilad[oa]|con inquilino|en rentabilidad|rentabilidad garantizada/i },
  { letra: 'S', significado: 'subasta', re: /subasta/i },
  { letra: 'C', significado: 'obra nueva o cooperativa', re: /cooperativa|proyecto de obra|obra nueva|en construcci[óo]n/i },
  { letra: 'V', significado: 'reformada', re: /reformad[oa]|a estrenar|reci[ée]n renovad[oa]|reforma\s+(?:integral\s+|total\s+)?(?:reciente|(?:de|en)\s+20\d\d)/i },
];

/**
 * Frases que llevan una de esas palabras y dicen lo contrario («desocupado», «no
 * necesita reforma») o hablan de otra cosa («portal reformado»). Se quitan antes
 * de buscar.
 */
const EN_FALSO = [
  /desocupad[oa]s?/gi,
  /(?:anti|libre|sin|no hay)[\s-]*(?:de\s+)?okup\w+/gi,
  /(?:nunca|no)\s+(?:ha\s+|est[áa]\s+)?(?:estado\s+)?(?:alquilad|ocupad)[oa]/gi,
  /no\s+(?:se\s+)?(?:necesita|requiere|precisa)\s+(?:de\s+)?(?:ninguna\s+)?reformas?/gi,
  /(?:como|similar(?:es)? a|tipo|estilo|(?:calidad(?:es)?|acabados|aspecto) de)\s+(?:una\s+|la\s+)?obra nueva/gi,
  /no\s+(?:es|hay)\s+(?:una\s+)?subasta/gi,
  /(?:portal|fachada|edificio|finca|zonas comunes|escaleras?)(?:\s+(?:y|con|de|del|la|el|portal|fachada|zonas comunes|escaleras?|reci[ée]n|totalmente|completamente|ya|est[áa]n?|ha sido))*\s+reformad[oa]s?/gi,
];

export function leerMarcas(texto) {
  const limpio = EN_FALSO.reduce((t, re) => t.replace(re, ' '), texto || '');
  return MARCAS.filter((m) => m.re.test(limpio))
    .map((m) => m.letra)
    .join('');
}

/**
 * Trocea «Calle X, 5, Barrio, Municipio». Si solo hay dos trozos y el primero no
 * parece una calle, no se sabe si es calle o barrio: queda marcado como `dudoso`.
 * Los portales recortan las cabeceras largas con puntos suspensivos (`corte`).
 */
export function leerLugar(texto) {
  const lugar = { dir: null, barrio: null, municipio: null, corte: null, dudoso: false };
  const recortado = /\.\.\.$/.test(texto);
  const trozos = (recortado ? texto : texto.replace(/\.$/, '')).split(/,\s*/).map((t) => t.trim());
  const ultimo = trozos.pop();
  if (/\.\.\.$/.test(ultimo) || ultimo === '') lugar.corte = ultimo.replace(/\.*$/, '').trim();
  else lugar.municipio = ultimo;
  if (!trozos.length) return lugar;

  const anterior = trozos[trozos.length - 1];
  if (/^(\d+\w?|s\/n)$/i.test(anterior)) lugar.dir = trozos.join(', ');
  else if (trozos.length === 1) {
    if (RE_VIA.test(anterior) || /\d|s\/n/.test(anterior)) lugar.dir = anterior;
    else {
      lugar.barrio = anterior;
      lugar.dudoso = true;
    }
  } else {
    lugar.barrio = anterior;
    lugar.dir = trozos.slice(0, -1).join(', ');
  }
  return lugar;
}
