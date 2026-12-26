import { dentroDe } from './callejero.js';
import { proyeccionLocal } from './geometria.js';
import { M2_REFERENCIA, esObraNueva, estaPorReformar } from './modelo.js';
import { identificador } from './texto.js';

/**
 * Una ciudad entera con datos abiertos, sin una sola alerta: lo que se paga en
 * cada barrio y lo que valdría un piso según cómo es.
 *
 * Se parte de un precio oficial, el que se firma ante notario, y se corrige por
 * lo que distingue a cada piso con lo que enseñan 75.000 inmuebles. De dónde sale
 * cada número y cuánto falla: docs/metodologia.md, «Madrid sin alertas».
 */

/** Tamaños con los que se ha medido el efecto de los metros. Más allá se usa el del extremo. */
const M2_MEDIDOS = [25, 300];
/** Tamaños entre los que se busca lo que da un presupuesto. */
const M2_BUSCADOS = [15, 500];

/** Los rasgos, agrupados como se cuentan. */
const PASOS = [
  { nombre: 'Tamaño', rasgos: ['tamano', 'tamano2'] },
  { nombre: 'Planta y ascensor', rasgos: ['sotano', 'bajo', 'primeraSin', 'segundaSin', 'terceraSin', 'cuartaSin', 'primera', 'quinta', 'septima'] },
  { nombre: 'Interior', rasgos: ['interior'] },
  { nombre: 'Estado', rasgos: ['reformar', 'nueva'] },
  { nombre: 'Garaje incluido', rasgos: ['garaje'] },
  { nombre: 'Urbanización con piscina', rasgos: ['piscina'] },
];

/** Decodifica los contornos y deja la ciudad lista para dibujar y consultar. */
export function prepararCiudad(datos) {
  const enGrados = (texto) =>
    texto.split(' ').map((p) => {
      const [x, y] = p.split(',').map(Number);
      return { lng: datos.origen.lng + x / 1e5, lat: datos.origen.lat + y / 1e5 };
    });
  const contornos = datos.barrios.map((b) => b.contorno.map(enGrados));
  const todos = contornos.flat(2);
  const medio = (c) => (Math.min(...todos.map((p) => p[c])) + Math.max(...todos.map((p) => p[c]))) / 2;
  const proyeccion = proyeccionLocal({ lat: medio('lat'), lng: medio('lng') });
  const barrios = datos.barrios.map((b, i) => {
    const anillos = contornos[i].map((c) => c.map(proyeccion.aMetros));
    return { ...b, id: identificador(b.nombre), nombreDeDistrito: datos.distritos[b.distrito].nombre, anillos, centro: centroDe(anillos) };
  });
  return { ...datos, proyeccion, barrios };
}

const superficie = (anillo) => anillo.reduce((s, p, i) => s + (anillo[(i + 1) % anillo.length].x - p.x) * (anillo[(i + 1) % anillo.length].y + p.y), 0) / 2;

/** Centro del trozo más grande, para el rótulo. */
function centroDe(anillos) {
  const anillo = anillos.reduce((a, b) => (Math.abs(superficie(b)) > Math.abs(superficie(a)) ? b : a));
  let [x, y, total] = [0, 0, 0];
  anillo.forEach((p, i) => {
    const q = anillo[(i + 1) % anillo.length];
    const cruz = p.x * q.y - q.x * p.y;
    x += (p.x + q.x) * cruz;
    y += (p.y + q.y) * cruz;
    total += cruz;
  });
  return { x: x / (3 * total), y: y / (3 * total) };
}

/** Barrio en el que cae un punto, en grados. */
export function barrioEnPunto(ciudad, punto) {
  const p = ciudad.proyeccion.aMetros(punto);
  return ciudad.barrios.find((b) => b.anillos.some((a) => dentroDe(p, a))) || null;
}

/** Nombres por los que se conoce un barrio: el de la lista, el del portal y los oficiales, sin el número de los que se parten. */
const nombresDe = (b) => [b.nombre, b.portal, ...b.unidades.map((u) => u.replace(/-\d$/, ''))];

/** Barrio con ese nombre, como lo escriben los portales o el INE. Un nombre a medias («Chueca») vale si solo encaja en uno. */
export function barrioPorNombre(ciudad, nombre) {
  const buscado = identificador(nombre);
  if (!buscado) return null;
  const exacto = ciudad.barrios.find((b) => nombresDe(b).slice(0, 2).some((n) => identificador(n) === buscado));
  if (exacto) return exacto;
  const parecidos = ciudad.barrios.filter((b) => nombresDe(b).some((n) => identificador(n) === buscado || n.split(/\s*-\s*/).some((t) => identificador(t) === buscado)));
  return parecidos.length === 1 ? parecidos[0] : null;
}

const cuenta = (condicion) => (condicion ? 1 : 0);

/**
 * Cuánto tiene la vivienda de cada rasgo. El piso con el que se compara tiene 75 m², va de
 * 2ª a 4ª con ascensor, es exterior, está en buen estado y no trae garaje ni piscina. Lo que
 * no se sabe se da por igual.
 */
function rasgosDe(v) {
  const tamano = Math.log(Math.min(M2_MEDIDOS[1], Math.max(M2_MEDIDOS[0], v.m2)) / M2_REFERENCIA);
  const con = v.asc !== 0;
  const planta = v.planta == null ? (con ? 3 : 2) : v.planta;
  return {
    tamano,
    tamano2: tamano ** 2,
    sotano: cuenta(planta < 0),
    bajo: cuenta(planta === 0 || planta === 0.5),
    primeraSin: cuenta(!con && planta === 1),
    segundaSin: cuenta(!con && planta === 2),
    terceraSin: cuenta(!con && planta === 3),
    cuartaSin: cuenta(!con && planta >= 4),
    primera: cuenta(con && planta === 1),
    quinta: cuenta(con && planta >= 5 && planta < 7),
    septima: cuenta(con && planta >= 7),
    interior: cuenta(v.ext === 0),
    reformar: cuenta(estaPorReformar({ marcas: v.marcas || '' })),
    nueva: cuenta(esObraNueva({ marcas: v.marcas || '' })),
    garaje: cuenta(v.garaje),
    piscina: cuenta(v.piscina),
  };
}

/**
 * Valora una vivienda con los datos de la ciudad.
 *
 * `pagado` es lo que se acabaría firmando; `em2`, lo que se pediría por ella, que es
 * lo comparable con un anuncio. Todo en €/m² construido.
 *
 * @param {ReturnType<typeof prepararCiudad>} ciudad
 * @param {{hoy: number, encaje: number, serie: (number|null)[]}} barrio
 * @param {import('./tipos.js').Rasgos & {piscina?: number|null}} vivienda
 * @param {number} negociacion rebaja media entre lo que se pide y lo que se paga, en tanto por uno
 */
export function valorarEnCiudad(ciudad, barrio, vivienda, negociacion) {
  const rasgos = rasgosDe(vivienda);
  const oficial = barrio.serie[barrio.serie.length - 1];
  const pasos = [
    { nombre: `A precios de hoy (${ciudad.trimestre})`, factor: barrio.hoy / oficial },
    { nombre: `De la media del barrio a un piso normal de ${M2_REFERENCIA} m²`, factor: barrio.encaje },
    ...PASOS.map((p) => ({ nombre: p.nombre, factor: Math.exp(p.rasgos.reduce((s, r) => s + ciudad.coeficientes[r] * rasgos[r], 0)) })),
  ];
  const pagado = pasos.reduce((x, p) => x * p.factor, oficial);
  const em2 = pagado / (1 - negociacion);
  const { inferior, superior } = ciudad.calidad;
  return { oficial, pasos: pasos.filter((p) => Math.abs(p.factor - 1) >= 0.0005), pagado, em2, minimo: em2 * Math.exp(inferior), maximo: em2 * Math.exp(superior) };
}

const efectoDelTamano = ({ coeficientes: c }, m2) => {
  const { tamano, tamano2 } = rasgosDe({ m2 });
  return c.tamano * tamano + c.tamano2 * tamano2;
};

/**
 * Lo que se paga por un piso corriente del barrio, en euros: como el medio de los que
 * se venden allí, con su garaje si es lo normal, pero de otro tamaño.
 */
export function pagoCorriente(ciudad, barrio, m2) {
  const medio = barrio.precioMedio / barrio.serie[barrio.serie.length - 1];
  return barrio.hoy * Math.exp(efectoDelTamano(ciudad, m2) - efectoDelTamano(ciudad, medio)) * m2;
}

/** Metros que da un presupuesto en un barrio; null si no llega ni a un estudio. */
export function metrosPara(ciudad, barrio, presupuesto) {
  const pago = (m2) => pagoCorriente(ciudad, barrio, m2);
  let [bajo, alto] = M2_BUSCADOS;
  if (pago(bajo) > presupuesto) return null;
  if (pago(alto) <= presupuesto) return alto;
  while (alto - bajo > 0.1) {
    const m = (bajo + alto) / 2;
    if (pago(m) <= presupuesto) bajo = m;
    else alto = m;
  }
  return bajo;
}

/** Lo que hay que saber de un barrio para compararlo con otro. Alquiler y renta son de 2024; la rentabilidad, de ese mismo año. */
export function perfilDe({ serie, hoy, alquiler, renta, precioMedio }, anios) {
  const en = (anio) => serie[anios.indexOf(anio)] || null;
  const ultimo = anios[anios.length - 1];
  return {
    hoy,
    ultimoAnio: en(ultimo) && en(ultimo - 1) ? en(ultimo) / en(ultimo - 1) - 1 : null,
    desdeElPrincipio: serie[0] ? hoy / serie[0] - 1 : null,
    alquiler,
    rentabilidad: en(2024) ? (alquiler * 12) / en(2024) : null,
    renta,
    precioMedio,
    m2Medio: precioMedio / en(ultimo),
  };
}
