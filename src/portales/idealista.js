import { numero } from '../nucleo/texto.js';
import { RE_PRECIO, leerLugar, leerMarcas, leerRasgos } from './comun.js';

/**
 * Correos de alerta de idealista: búsquedas guardadas y favoritos.
 * Ver docs/portales.md para el contrato que cumple cada portal.
 */

/** @type {[RegExp, string][]} */
const RE_ASUNTO = [
  [/ya no est[áa] publicad/i, 'baja'],
  [/vuelve a estar publicad/i, 'vuelve'],
  [/bajada de precio|cambio de precio|ha bajado/i, 'precio'],
  [/^¡?nuev[oa]s? (?!fotos)/i, 'alta'],
];

/** Primera línea de una ficha: «Piso en Calle X, 5, Barrio, Municipio». */
const RE_CABECERA =
  /^((?:Piso|Ático|Dúplex|Duplex|Estudio|Loft|Chalet|Casa|Casona|Caserón|Caserío|Masía|Torre|Villa|Cortijo|Finca|Vivienda|Planta baja|Bajo|Apartamento)[a-zé ]*?) en ([^€|]{2,130})$/i;

/** Título de los anuncios ajenos que van al pie. */
const RE_AJENOS = /recomendaciones|similares|te pueden? interesar/i;
/** Junto a una descripción hay que exigir más: «calidades similares» no es un título. */
const RE_TITULO_DE_AJENOS = /^(?:recomendaciones|(?:otros |más )?(?:anuncios|pisos|viviendas|casas|inmuebles) similares|.{0,40}te pueden? interesar)/i;

export const idealista = {
  id: 'i',
  nombre: 'idealista',
  dominio: 'idealista.com',

  /** El dominio entero: «idealista.com.example.com» no es idealista. */
  esSuyo: (de) => /@([\w-]+\.)*idealista\.com(?![\w.-])/i.test(de),

  /** Enlace -> marca que queda en el texto. */
  marcaDeEnlace(url) {
    const m = url.match(/idealista\.com\/(?:\w{2}\/)?inmueble\/(\d+)/);
    return m ? `⟦${m[1]}⟧` : null;
  },

  enlace: (id) => `https://www.idealista.com/inmueble/${id}/`,

  /** Búsquedas de Gmail con las que el recolector localiza estos correos. */
  gmail: {
    conAlerta: 'from:noresponder@idealista.com subject:"en tu búsqueda"',
    deAlerta: (alerta) => `from:noresponder@idealista.com subject:"${alerta}"`,
    sinAlerta: (alerta) => `-subject:"${alerta}"`,
    favoritos: 'from:noresponder@idealista.com subject:(favorito OR favoritos)',
  },

  alertaDe: ({ asunto }) => (asunto.match(/b[úu]squeda: (.+?)!?$/i) || [])[1] || null,

  leer({ asunto, fecha, texto }) {
    const tipo = (RE_ASUNTO.find(([re]) => re.test(asunto)) || [])[1] || null;
    const alerta = idealista.alertaDe({ asunto });
    const lineas = texto.split('\n').map((l) => ({
      texto: l.replace(/⟦[^⟧]*⟧/g, '').trim(),
      ids: l.match(/⟦(\d+)⟧/g),
    }));
    const eventos = [];
    let id = null;
    let descripcion = -1; // última línea que puede ser descripción de una ficha
    let recomendado = false;

    for (let i = 0; i < lineas.length; i++) {
      if ((i <= descripcion ? RE_TITULO_DE_AJENOS : RE_AJENOS).test(lineas[i].texto)) {
        recomendado = true;
        id = null;
      }
      if (lineas[i].ids) id = lineas[i].ids[lineas[i].ids.length - 1].slice(1, -1);
      const cabecera = lineas[i].texto.match(RE_CABECERA);
      if (!cabecera || (!cabecera[2].includes(',') && !/^[A-ZÁÉÍÓÚÑ]/.test(cabecera[2]))) continue;

      const ficha = leerFicha(lineas, i + 1);
      if (!ficha) continue;
      const lugar = leerLugar(cabecera[2]);
      const evento = {
        ...ficha.rasgos, ...lugar, portal: 'i', id, fecha,
        clase: cabecera[1].replace('Casa o chalet independiente', 'Chalet independiente').replace('Duplex', 'Dúplex'),
        precio: ficha.precio,
        antes: ficha.antes,
        marcas: leerMarcas(ficha.descripcion),
        alerta: recomendado ? null : alerta,
        tipo: recomendado || !tipo ? 'visto' : tipo,
      };
      if (evento.tipo === 'precio' && evento.antes == null) evento.antes = precioAnterior(texto, evento.precio);
      eventos.push(evento);
      i = ficha.fin;
      descripcion = ficha.fin + 1 + LINEAS_DE_DESCRIPCION;
    }
    return eventos;
  },
};

const LINEAS_DE_DESCRIPCION = 3;

/**
 * Debajo de la cabecera van el precio (a veces antes el tachado) y los rasgos.
 * Exigirlo evita confundir una ficha con una frase de la descripción.
 * Los alquileres (€/mes) se ignoran: no son comparables.
 */
function leerFicha(lineas, desde) {
  let precio = null;
  let antes = null;
  for (let j = desde; j < Math.min(desde + 5, lineas.length); j++) {
    const linea = lineas[j].texto;
    if (!linea) continue;
    if (/€\/mes/.test(linea)) return null;
    const sinUnitario = linea.replace(/[\d.,]+\s*€\/m²/g, '');
    const p = sinUnitario.match(RE_PRECIO);
    const esRasgos = / m²/.test(` ${sinUnitario}`);

    if (precio == null) {
      if (!p || esRasgos) return null;
      const dos = sinUnitario.match(/(\d{1,3}(?:[.,]\d{3})+)\s*€\s+(\d{1,3}(?:[.,]\d{3})+)\s*€\s*[↓↑]/);
      if (dos) [precio, antes] = [numero(dos[1]), numero(dos[2])]; // «295.000 € 299.900€ ↓2%»
      else if (/[↓↑]/.test(sinUnitario)) antes = numero(p[1]); // línea del precio tachado
      else precio = numero(p[1]);
      continue;
    }
    if (!esRasgos) return { precio, antes, rasgos: {}, descripcion: '', fin: j - 1 };
    const descripcion = lineas.slice(j + 1, j + 1 + LINEAS_DE_DESCRIPCION).map((l) => (l.ids ? '' : l.texto)).join(' ').trim();
    return { precio, antes, rasgos: leerRasgos(linea), descripcion, fin: j - 1 };
  }
  return precio == null ? null : { precio, antes, rasgos: {}, descripcion: '', fin: desde };
}

/** «El precio de este anuncio ha bajado de A € a B €» */
function precioAnterior(texto, precio) {
  const m = texto.match(/ha (?:bajado|subido|cambiado)(?: de precio,)? de ([\d.,]+)\s*€ a ([\d.,]+)\s*€/);
  return m && numero(m[2]) === precio ? numero(m[1]) : null;
}
