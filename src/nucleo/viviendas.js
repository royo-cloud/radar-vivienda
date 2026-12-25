import { comparar, dias } from './fechas.js';
import { mismoTexto } from './texto.js';

/**
 * De anuncios a viviendas. Una misma casa puede anunciarse varias veces, con
 * identificadores distintos, en uno o dos portales; aquí se reúnen para que los
 * días en venta y las rebajas sean los reales.
 */

/** Portales cuyos números de anuncio crecen con el tiempo: permiten fechar uno que no se vio nacer. */
const PORTALES_CON_ID_CRECIENTE = ['i'];
/** Portales que no dicen el barrio: el suyo es el nombre de la alerta y solo vale si no hay otro. */
const PORTALES_SIN_BARRIO = ['f'];

const CARACTERISTICAS = ['clase', 'barrio', 'municipio', 'hab', 'm2', 'planta', 'ext', 'asc', 'garaje', 'banos', 'ruta'];
const RE_CASA = /chalet|casa|casona|caser|mas[ií]a|torre|villa|cortijo|finca/i;

/** ¿Son la misma vivienda dos anuncios? Regla escrita, sin caja negra. */
export function mismaVivienda(a, b) {
  if (a.municipio && b.municipio && !mismoTexto(a.municipio, b.municipio)) return false;
  if (a.m2 == null || b.m2 == null || a.hab !== b.hab) return false;
  if (Math.abs(a.m2 - b.m2) > 1) return false;
  if (distintos(a.planta, b.planta) || distintos(a.ext, b.ext)) return false;
  // El barrio y el ascensor solo se comparan dentro del mismo portal: cada uno los describe a su manera
  if (a.portal === b.portal && (distintos(a.asc, b.asc) || distintos(a.barrio, b.barrio))) return false;
  if (RE_CASA.test(a.clase) !== RE_CASA.test(b.clase)) return false;

  const calleA = a.calle && a.calle.clave;
  const calleB = b.calle && b.calle.clave;
  if (calleA && calleB && calleA !== calleB) return false;
  if (distintos(a.calle && a.calle.numero, b.calle && b.calle.numero)) return false;

  const distancia = Math.abs(a.ultimoPrecio - b.ultimoPrecio) / Math.max(a.ultimoPrecio, b.ultimoPrecio);
  const plantasConocidas = a.planta != null && b.planta != null;
  if (calleA && calleB) return distancia <= 0.15 && (plantasConocidas || distancia <= 0.03);
  // Sin calle en alguno de los dos: misma planta conocida y precio casi idéntico
  return distancia <= 0.01 && plantasConocidas;
}

const distintos = (x, y) => x != null && y != null && x !== y;

/** Agrupa anuncios en viviendas. Cada grupo queda ordenado del anuncio más antiguo al más reciente. */
export function agruparAnuncios(anuncios) {
  const orden = anuncios
    .map((a) => {
      const ev = a.ev.slice().sort((p, q) => comparar(p.h, q.h));
      return { ...a, ev, inicio: ev[0].f, ultimoPrecio: ev[ev.length - 1].p };
    })
    .sort((a, b) => comparar(a.inicio, b.inicio) || comparar(a.id, b.id));
  const grupos = [];
  // Solo pueden encajar los de las mismas habitaciones y un metro arriba o abajo: se guardan por tamaño
  const porTamano = new Map();
  const deTamano = (hab, m2) => porTamano.get(`${hab} ${m2}`) || [];
  for (const anuncio of orden) {
    let mejor = null;
    let distancia = Infinity;
    const { hab, m2 } = anuncio;
    for (const grupo of [...deTamano(hab, m2 - 1), ...deTamano(hab, m2), ...deTamano(hab, m2 + 1)]) {
      if (!grupo.every((otro) => mismaVivienda(anuncio, otro))) continue;
      const ultimo = grupo[grupo.length - 1];
      const d = Math.abs(ultimo.ultimoPrecio - anuncio.ultimoPrecio) / anuncio.ultimoPrecio;
      if (d < distancia) {
        distancia = d;
        mejor = grupo;
      }
    }
    if (mejor) mejor.push(anuncio);
    else {
      const grupo = [anuncio];
      grupos.push(grupo);
      porTamano.set(`${hab} ${m2}`, [...deTamano(hab, m2), grupo]);
    }
  }
  return grupos;
}

/**
 * Mayor identificador visto en cada fecha de alta. Sirve para fechar anuncios
 * cuyo primer correo no fue el de alta (por ejemplo, llegó como rebaja).
 */
export function fronteraDeIds(anuncios) {
  const altas = anuncios
    .filter((a) => PORTALES_CON_ID_CRECIENTE.includes(a.portal) && /^\d+$/.test(a.id))
    .map((a) => ({ id: Number(a.id), primero: a.ev.slice().sort((p, q) => comparar(p.h, q.h))[0] }))
    .filter((x) => x.primero.t === 'n')
    .sort((x, y) => comparar(x.primero.f, y.primero.f) || x.id - y.id);
  const frontera = [];
  let maximo = 0;
  for (const { id, primero } of altas) {
    if (id <= maximo) continue;
    maximo = id;
    frontera.push({ fecha: primero.f, id });
  }
  return frontera;
}

/** Fecha estimada de creación de un anuncio; `anterior` si es previo a todo lo observado. */
export function fechaDeCreacion(id, frontera) {
  if (!frontera.length || !/^\d+$/.test(id)) return null;
  if (Number(id) < frontera[0].id) return { fecha: frontera[0].fecha, anterior: true };
  const punto = frontera.find((p) => p.id >= Number(id));
  return punto ? { fecha: punto.fecha, anterior: false } : null;
}

/**
 * Resume un grupo de anuncios en una vivienda, con su historia de precios y de tiempo en venta.
 *
 * @returns {import('./tipos.js').Vivienda}
 */
export function construirVivienda(grupo, hoy, frontera) {
  /** @type {any} */
  const v = { clave: grupo[0].id, ids: grupo.map((a) => a.id), portales: [...new Set(grupo.map((a) => a.portal))] };
  for (const c of CARACTERISTICAS) {
    const conDato = grupo.filter((a) => a[c] != null);
    const fiables = c === 'barrio' ? conDato.filter((a) => !PORTALES_SIN_BARRIO.includes(a.portal)) : conDato;
    const ultimo = (fiables.length ? fiables : conDato).pop();
    v[c] = ultimo ? ultimo[c] : null;
  }
  // La dirección más precisa que haya dado cualquiera de sus anuncios
  const conCalle = grupo.filter((a) => a.calle);
  const conNumero = conCalle.filter((a) => a.calle.numero);
  const mejor = conNumero.length ? conNumero[conNumero.length - 1] : conCalle[conCalle.length - 1];
  v.dir = mejor ? mejor.dir : null;
  v.calle = mejor ? mejor.calle : null;
  v.marcas = [...new Set(grupo.map((a) => a.marcas || '').join('').split(''))].join('');

  const eventos = grupo.flatMap((a) => a.ev.map((e) => ({ ...e, id: a.id, portal: a.portal })));
  const retirados = new Set(eventos.filter((e) => e.t === 'x').map((e) => `${e.id} ${e.f}`));
  // Si el mismo día se retira un anuncio y se publica otro, primero va todo lo del retirado
  const turno = (e) => (retirados.has(`${e.id} ${e.f}`) ? 0 : 1);
  v.eventos = eventos.sort((a, b) => comparar(a.f, b.f) || turno(a) - turno(b) || comparar(a.h, b.h));
  const primero = v.eventos[0];
  const ultimo = v.eventos[v.eventos.length - 1];
  v.inicio = primero.f;
  v.fin = ultimo.f;
  v.precio = ultimo.p;
  v.precioInicial = primero.a || primero.p;
  v.em2 = v.m2 ? v.precio / v.m2 : null;
  v.retirada = ultimo.t === 'x';

  v.serie = serieDePrecios(v.eventos);
  v.descuento = v.precioInicial ? (v.precio - v.precioInicial) / v.precioInicial : 0;

  fechar(v, grupo, hoy, frontera);
  return v;
}

function serieDePrecios(eventos) {
  const serie = [];
  const primero = eventos[0];
  if (primero.a && primero.a !== primero.p) serie.push({ f: primero.f, p: primero.a });
  for (const e of eventos) if (!serie.length || serie[serie.length - 1].p !== e.p) serie.push({ f: e.f, p: e.p });
  return serie;
}

function fechar(v, grupo, hoy, frontera) {
  v.desde = v.inicio;
  v.desdeMinimo = false; // «al menos» desde esa fecha
  for (const a of grupo) {
    const creacion = PORTALES_CON_ID_CRECIENTE.includes(a.portal) ? fechaDeCreacion(a.id, frontera) : null;
    const primerAviso = a.ev[0].t;
    if (!creacion || primerAviso === 'n' || primerAviso === 'r' || creacion.fecha > v.desde) continue;
    v.desde = creacion.fecha;
    v.desdeMinimo = v.desdeMinimo || creacion.anterior;
  }
  const final = v.retirada ? v.fin : hoy;
  v.dias = dias(v.desde, final);
  v.diasUltimoAnuncio = dias(grupo[grupo.length - 1].inicio, final);
  v.silencio = dias(v.fin, hoy);
}

/**
 * Motivo por el que una vivienda no entra en los cálculos, o null si es
 * comparable con un piso libre y habitable.
 *
 * @param {number} [minimoEm2] precio por m² por debajo del cual se considera un error
 */
export function motivoDeExclusion(v, minimoEm2 = 0) {
  if (RE_CASA.test(v.clase)) return 'chalet o casa';
  if (/O/.test(v.marcas)) return 'ocupada';
  if (/N/.test(v.marcas)) return 'nuda propiedad';
  if (/S/.test(v.marcas)) return 'subasta';
  if (!v.m2 || !v.precio) return 'sin datos';
  if (v.precio / v.m2 < minimoEm2) return 'precio anómalo';
  return null;
}
