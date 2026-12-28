import { numero } from '../nucleo/texto.js';
import { leerMarcas, leerRasgos } from './comun.js';

/** Correos de alerta de Fotocasa. Ver docs/portales.md. */

/** @type {[RegExp, string][]} */
const RE_ASUNTO = [
  [/bajada de precio|ha bajado/i, 'precio'],
  [/perdiste/i, 'visto'],
  [/^nuevo/i, 'alta'],
  [/tienes \d+ anuncio/i, 'visto'],
];

const RE_RESUMEN = /Resumen de tu búsqueda\n(.+?) (Venta|Alquiler)\b/;

export const fotocasa = {
  id: 'f',
  nombre: 'Fotocasa',
  dominio: 'fotocasa.es',

  esSuyo: (de) => /@([\w-]+\.)*fotocasa\.es(?![\w.-])/i.test(de),

  /** Guarda también la ruta, porque sin ella no se puede reconstruir el enlace. */
  marcaDeEnlace(url) {
    const m = url.match(/fotocasa\.es(\/es\/comprar\/[^?"]*?\/(\d+)\/d)\b/);
    return m ? `⟦F${m[2]} ${m[1]}⟧` : null;
  },

  enlace: (id, ruta) => (ruta ? `https://www.fotocasa.es${ruta}` : null),

  gmail: {
    conAlerta: 'from:enviosfotocasa@fotocasa.es "Resumen de tu búsqueda"',
    deAlerta: (alerta) => `from:enviosfotocasa@fotocasa.es "${alerta}"`,
    sinAlerta: (alerta) => `-"${alerta}"`,
    favoritos: null,
  },

  /** El nombre de la alerta es la zona que aparece en el resumen del pie. */
  alertaDe: ({ texto }) => (texto.match(RE_RESUMEN) || [])[1] || null,

  leer({ asunto, fecha, texto }) {
    const tipo = (RE_ASUNTO.find(([re]) => re.test(asunto)) || [])[1] || 'visto';
    const [, alerta = null, operacion] = texto.match(RE_RESUMEN) || [];
    if (operacion === 'Alquiler') return [];

    const lineas = texto.split('\n');
    const limpia = (s) => (s || '').replace(/⟦[^⟧]*⟧/g, '').trim();
    const fichas = [];
    for (let i = 0; i < lineas.length; i++) {
      const linea = limpia(lineas[i]);
      // Línea de rasgos: «2 habs · 56 m² · 1 baño»; encima, el lugar; encima, el precio, y encima, a veces, «NUDA PROPIEDAD»
      if (!/^\d/.test(linea) || !/hab|m²/.test(linea) || !(linea.includes(' · ') || /^\d+ m²/.test(linea))) continue;
      const rasgos = leerRasgos(linea);
      const lineaPrecio = limpia(lineas[i - 2]);
      const precios = (lineaPrecio.match(/\d{1,3}(?:[.,]\d{3})+\s*€/g) || []).map((p) => numero(p.replace(/[^\d.,]/g, '')));
      const anterior = fichas.length ? fichas[fichas.length - 1].i : -1;
      const marcas = leerMarcas(lineas.slice(Math.max(anterior + 1, i - 4), i - 2).join(' '));
      if (precios.length && rasgos.m2 && !/€\/mes/.test(lineaPrecio)) fichas.push({ i, rasgos, precios, marcas });
    }

    const enlaces = repartirEnlaces(lineas.map((l) => l.match(/⟦F(\d+) ([^⟧]+)⟧/)), fichas.map((f) => f.i));
    return fichas.map(({ i, rasgos, precios, marcas }, k) => {
      const [, id, ruta] = enlaces[k] || [null, null, null];
      const lugar = limpia(lineas[i - 1]).match(/^([^·,]+?)\s*(?:·\s*(.*?))?\s*,\s*([^,]+)$/);
      return {
        ...rasgos,
        portal: 'f', id, ruta, fecha, tipo, alerta,
        clase: enMayuscula(lugar ? lugar[1].trim() : limpia(lineas[i - 1]) || 'piso'),
        dir: (lugar && lugar[2]) || null,
        barrio: alerta,
        municipio: lugar ? lugar[3].trim() : null,
        dudoso: false,
        precio: precios[0],
        antes: precios[1] || null,
        marcas,
        ...(rasgos.asc == null && /ascensor/.test(ruta || '') ? { asc: 1 } : {}),
      };
    });
  },
};

/**
 * El enlace de cada ficha va encima, debajo o en los dos sitios según la
 * plantilla; lo dice el primero del correo. Un número no se usa dos veces.
 *
 * @param {(RegExpMatchArray|null)[]} enlaces uno por línea
 * @param {number[]} fichas línea de rasgos de cada ficha
 */
function repartirEnlaces(enlaces, fichas) {
  const primero = enlaces.findIndex(Boolean);
  const encima = primero <= fichas[0];
  const usados = new Set();
  return fichas.map((linea, k) => {
    const [desde, hasta] = encima ? [k ? fichas[k - 1] + 1 : 0, linea + 1] : [linea, fichas[k + 1] || enlaces.length];
    const suyos = enlaces.slice(desde, hasta).filter((e) => e && !usados.has(e[1]));
    const suyo = suyos[encima ? suyos.length - 1 : 0];
    if (suyo) usados.add(suyo[1]);
    return suyo;
  });
}

const enMayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
