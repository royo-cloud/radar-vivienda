/**
 * Radar de vivienda 1.2.0 · recolector para Google Apps Script
 * https://github.com/royo-cloud/radar-vivienda · Licencia MIT
 *
 * Lee tus alertas inmobiliarias de Gmail con permiso de solo lectura y las apunta
 * en esta hoja de cálculo. No visita los portales, no puede borrar ni mandar
 * correos y no los envía a nadie. Para situar las calles manda su nombre y su
 * municipio al Instituto Geográfico Nacional; se apaga en la pestaña «Ajustes».
 * Instrucciones: docs/instalacion.md
 *
 * Archivo generado a partir de src/: no lo edites aquí.
 */

const Radar_ = (() => {
'use strict';

/* ========== src/datos/comunidades.js ========== */
const datos_comunidades = (() => {

/**
 * Datos de partida por comunidad autónoma. La clave es el código del INE, que es
 * también el que devuelve CartoCiudad.
 *
 * `itp`: tipo general del impuesto de transmisiones para vivienda usada, sin
 * bonificaciones. Donde hay tramos, es el primero y `itpDesde` indica a partir de
 * qué precio sube. `cambios` lleva los ya aprobados que empiezan más tarde. Son un
 * valor de partida que el usuario puede corregir. Fuentes en docs/fuentes.md.
 */
const ITP_VIGENTE = 'diciembre de 2026';

const COMUNIDADES = {
  '01': { nombre: 'Andalucía', ine: 'Andalucía', itp: 0.07, cambios: [{ desde: '2027-01-01', itp: 0.0675 }] },
  '02': { nombre: 'Aragón', ine: 'Aragón', itp: 0.08, itpDesde: 400000 },
  '03': { nombre: 'Asturias', ine: 'Asturias, Principado de', itp: 0.08, itpDesde: 300000 },
  '04': { nombre: 'Illes Balears', ine: 'Balears, Illes', itp: 0.08, itpDesde: 400000 },
  '05': { nombre: 'Canarias', ine: 'Canarias', itp: 0.065 },
  '06': { nombre: 'Cantabria', ine: 'Cantabria', itp: 0.09 },
  '07': { nombre: 'Castilla y León', ine: 'Castilla y León', itp: 0.08, itpDesde: 250000 },
  '08': { nombre: 'Castilla-La Mancha', ine: 'Castilla - La Mancha', itp: 0.09 },
  '09': { nombre: 'Cataluña', ine: 'Cataluña', itp: 0.1, itpDesde: 600000 },
  '10': { nombre: 'Comunitat Valenciana', ine: 'Comunitat Valenciana', itp: 0.09, itpDesde: 1000000 },
  '11': { nombre: 'Extremadura', ine: 'Extremadura', itp: 0.08, itpDesde: 360000 },
  '12': { nombre: 'Galicia', ine: 'Galicia', itp: 0.08 },
  '13': { nombre: 'Comunidad de Madrid', ine: 'Madrid, Comunidad de', itp: 0.06 },
  '14': { nombre: 'Región de Murcia', ine: 'Murcia, Región de', itp: 0.0775 },
  '15': { nombre: 'Navarra', ine: 'Navarra, Comunidad Foral de', itp: 0.06 },
  '16': { nombre: 'País Vasco', ine: 'País Vasco', itp: 0.04 },
  '17': { nombre: 'La Rioja', ine: 'Rioja, La', itp: 0.07 },
  '18': { nombre: 'Ceuta', ine: 'Ceuta', itp: 0.06 },
  '19': { nombre: 'Melilla', ine: 'Melilla', itp: 0.06 },
};

/** Tipo vigente en una fecha. */
const itpEn = ({ itp, cambios = [] }, hoy) => cambios.filter((c) => c.desde <= hoy).reduce((_, c) => c.itp, itp);

/** ITP general de una comunidad en una fecha, por su código del INE. */
const itpDe = (codigo, hoy) => itpEn(COMUNIDADES[codigo], hoy);

/**
 * Comunidad de una zona, a partir de las calles ya situadas.
 *
 * @param {import('../nucleo/tipos.js').Fila[]} calles
 * @param {string} hoy fecha ISO, para saber qué tipo de ITP se aplica
 */
function comunidadDe(calles, hoy) {
  const cuenta = {};
  for (const c of calles) if (COMUNIDADES[c.comunidad]) cuenta[c.comunidad] = (cuenta[c.comunidad] || 0) + 1;
  const codigo = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0];
  return codigo ? { codigo, ...COMUNIDADES[codigo], itp: itpEn(COMUNIDADES[codigo], hoy) } : null;
}

return { ITP_VIGENTE, COMUNIDADES, itpDe, comunidadDe };
})();

/* ========== src/nucleo/texto.js ========== */
const nucleo_texto = (() => {

/** Utilidades de texto y números tal como los escriben los portales. */

function sinTildes(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Los correos mezclan «355.000 €» y «349,000€»: ambos separadores son de millar. */
function numero(s) {
  if (s == null) return null;
  return Number(
    String(s)
      .replace(/[.,](?=\d{3}(\D|$))/g, '')
      .replace(',', '.'),
  );
}

const sinUnidades = (s) => String(s == null ? '' : s).replace(/[\s€%]|m²/g, '');
const numeroONulo = (t) => (t === '' || Number.isNaN(Number(t)) ? null : Number(t));

/** Lo que escribe una persona en un formulario: «4.852», «4852,5 €», «250.000». */
function numeroEscrito(s) {
  const t = sinUnidades(s);
  return numeroONulo(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[.,](?=\d{3}(\D|$))/g, ''));
}

/** Un porcentaje no lleva millares: «3,125 %» son tres y pico, no tres mil. */
function porcentajeEscrito(s) {
  return numeroONulo(sinUnidades(s).replace(',', '.'));
}

/** «L'Eixample, Barcelona» -> «l-eixample-barcelona» */
function identificador(s) {
  return sinTildes(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function mismoTexto(a, b) {
  return sinTildes(a) === sinTildes(b);
}

/** «sí», una casilla marcada o su texto en una hoja en español. */
function esSi(x) {
  return x === true || /^(s[ií]?|true|verdadero|x|1)$/i.test(String(x == null ? '' : x).trim());
}

function escaparHtml(s) {
  const mapa = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => mapa[c]);
}

return { sinTildes, numero, numeroEscrito, porcentajeEscrito, identificador, mismoTexto, esSi, escaparHtml };
})();

/* ========== src/nucleo/calles.js ========== */
const nucleo_calles = (() => {
const { sinTildes } = nucleo_texto;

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
function normalizarCalle(direccion) {
  const via = partesDeVia(direccion);
  return via && { clave: `${via.tipo || ''} ${via.nombre}`.trim(), nombre: via.nombre, conTipo: via.tipo != null, numero: via.numero };
}

/** ¿Pueden ser la misma? Muchos anuncios no dicen si es calle, avenida o plaza: «Mayor, 5» vale para las tres. */
function mismaCalle(a, b) {
  return a.clave === b.clave || (a.nombre === b.nombre && !(a.conTipo && b.conTipo));
}

/** Cuánto precisa una dirección: el número vale más que saber si es calle o plaza. */
const precisionDeCalle = (c) => (c.numero ? 2 : 0) + (c.conTipo ? 1 : 0);

/** Clave de una calle, o de un portal («mayor 5»), dentro de su municipio: casi todos tienen una calle Mayor. */
function claveDeVia(clave, municipio) {
  return `${clave}, ${sinTildes(municipio)}`;
}

/** Quita el número final: «Calle Mayor, 5» -> «Calle Mayor». */
function sinNumero(direccion) {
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
function mismaVia(pedida, devuelta) {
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

return { normalizarCalle, mismaCalle, precisionDeCalle, claveDeVia, sinNumero, mismaVia };
})();

/* ========== src/fuentes/consultas.js ========== */
const fuentes_consultas = (() => {

/**
 * Las fuentes externas se escriben como generadores: ceden una dirección y
 * reciben su JSON. Así la misma lógica corre en Google Apps Script, donde las
 * peticiones son síncronas, y en el navegador o Node, donde no lo son. Y se
 * prueban sin red.
 */

/**
 * @template T
 * @param {Generator<any, T, any>} consulta
 * @param {(url: string) => any} pedir
 * @returns {T}
 */
function resolver(consulta, pedir) {
  let paso = consulta.next();
  while (!paso.done) {
    let respuesta;
    try {
      respuesta = pedir(paso.value);
    } catch (error) {
      paso = consulta.throw(error);
      continue;
    }
    paso = consulta.next(respuesta);
  }
  return paso.value;
}

/**
 * Igual que `resolver`, con peticiones asíncronas.
 *
 * @template T
 * @param {Generator<any, T, any>} consulta
 * @param {(url: string) => Promise<any>} pedir
 * @returns {Promise<T>}
 */
async function resolverAsincrono(consulta, pedir) {
  let paso = consulta.next();
  while (!paso.done) {
    let respuesta;
    try {
      respuesta = await pedir(paso.value);
    } catch (error) {
      paso = consulta.throw(error);
      continue;
    }
    paso = consulta.next(respuesta);
  }
  return paso.value;
}

/** «https://…» + {a: 1} -> «https://…?a=1». Sin URL ni URLSearchParams, que no existen en Apps Script. */
function conParametros(base, parametros) {
  const pares = Object.keys(parametros).map((k) => `${k}=${encodeURIComponent(parametros[k])}`);
  return `${base}?${pares.join('&')}`;
}

return { resolver, resolverAsincrono, conParametros };
})();

/* ========== src/fuentes/cartociudad.js ========== */
const fuentes_cartociudad = (() => {
const { claveDeVia, mismaVia, normalizarCalle, sinNumero } = nucleo_calles;
const { sinTildes } = nucleo_texto;
const { conParametros } = fuentes_consultas;

/**
 * CartoCiudad, el callejero oficial del Instituto Geográfico Nacional. Cubre
 * toda España, sin clave. Licencia CC BY 4.0, «scne.es».
 */
const API = 'https://www.cartociudad.es/geocoder/api/geocoder';

const COLUMNAS_CALLES = ['zona', 'municipio', 'clave', 'lat', 'lng', 'precision', 'refcatastral', 'geometria', 'cp', 'nombre', 'comunidad', 'provincia'];

/** Más o menos un punto cada 15 metros: suficiente para dibujar y cabe en una celda. */
const SEPARACION = 0.00018;
const MAXIMO_GEOMETRIA = 45000;

const identificar = (zona, municipio, clave) => `${zona}|${claveDeVia(clave, municipio)}`;

/**
 * Calles y portales que faltan por situar, sin repetir.
 *
 * @param {import('../nucleo/tipos.js').Fila[]} filas eventos con dir, municipio y zona
 * @param {import('../nucleo/tipos.js').Fila[]} situadas las ya consultadas, se encontraran o no
 */
function callesPorSituar(filas, situadas) {
  const vistas = new Set(situadas.map((c) => identificar(c.zona, c.municipio, c.clave)));
  const pendientes = [];
  const apuntar = (zona, clave, dir, municipio, numero) => {
    const id = identificar(zona, municipio, clave);
    if (vistas.has(id)) return;
    vistas.add(id);
    pendientes.push({ zona, clave, dir, municipio, numero });
  };
  for (const f of filas) {
    const calle = normalizarCalle(f.dir);
    if (!calle || !f.municipio) continue;
    apuntar(f.zona, calle.clave, sinNumero(f.dir), f.municipio, null);
    if (calle.numero) apuntar(f.zona, `${calle.clave} ${calle.numero}`, String(f.dir), f.municipio, calle.numero);
  }
  return pendientes;
}

/** Sitúa una calle o un portal. Devuelve siempre una fila, aunque sea «no encontrada», para no repetir la consulta. */
function* situarCalle({ zona, clave, dir, municipio, numero }) {
  const fila = Object.fromEntries(COLUMNAS_CALLES.map((c) => [c, '']));
  Object.assign(fila, { zona, municipio, clave, precision: 'no encontrada' });

  const respuesta = yield conParametros(`${API}/candidates`, { limit: 10, q: `${dir}, ${municipio}` });
  const candidatos = (respuesta || [])
    .filter((c) => mismoMunicipio(c.muni, municipio))
    .map((c) => ({ ...c, ajuste: mismaVia(dir, c.address) }))
    .filter((c) => c.ajuste)
    .sort((a, b) => b.ajuste - a.ajuste);
  if (!candidatos.length) return fila;
  const primero = candidatos[0];
  Object.assign(fila, {
    cp: primero.postalCode || '',
    nombre: String(primero.address || '').replace(/,[^,]*$/, '').replace(/\s\d+\w?$/, ''),
    comunidad: primero.comunidadAutonomaCode || '',
    provincia: primero.province || '',
  });

  if (numero) {
    const portal = candidatos.find((c) => c.type === 'portal' && Number(c.portalNumber) === numero);
    if (!portal) return fila;
    return { ...fila, lat: portal.lat, lng: portal.lng, precision: 'portal', refcatastral: portal.refCatastral || '', cp: portal.postalCode || fila.cp };
  }

  const via = candidatos.find((c) => c.type === 'callejero');
  if (via) {
    // «candidates» devuelve 0,0 para una calle sin número: hay que pedir su trazado
    const detalle = yield conParametros(`${API}/find`, { id: via.id, type: 'callejero' });
    if (detalle && detalle.lat && detalle.lng) {
      return { ...fila, lat: detalle.lat, lng: detalle.lng, precision: 'calle', geometria: resumirTrazado(detalle.geom) };
    }
  }
  const portal = candidatos.find((c) => c.type === 'portal');
  return portal ? { ...fila, lat: portal.lat, lng: portal.lng, precision: 'calle' } : fila;
}

/** Algunos municipios tienen dos nombres: «Pamplona/Iruña». */
function mismoMunicipio(devuelto, pedido) {
  const a = sinTildes(devuelto);
  const b = sinTildes(pedido);
  return a === b || a.split('/').includes(b) || b.split('/').includes(a);
}

/** LINESTRING o MULTILINESTRING -> «lng,lat lng,lat|…», con los puntos justos. */
function resumirTrazado(wkt) {
  return (String(wkt || '').match(/\([^()]+\)/g) || [])
    .map((tramo) => {
      const puntos = tramo.slice(1, -1).split(',').map((p) => p.trim().split(/\s+/).map(Number));
      const elegidos = [];
      puntos.forEach((p, i) => {
        const ultimo = elegidos[elegidos.length - 1];
        const lejos = !ultimo || Math.abs(p[0] - ultimo[0]) + Math.abs(p[1] - ultimo[1]) > SEPARACION;
        if (lejos || i === puntos.length - 1) elegidos.push(p);
      });
      return elegidos.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(' ');
    })
    .join('|')
    .slice(0, MAXIMO_GEOMETRIA);
}

return { COLUMNAS_CALLES, callesPorSituar, situarCalle, resumirTrazado };
})();

/* ========== src/fuentes/ine.js ========== */
const fuentes_ine = (() => {
const { sinTildes } = nucleo_texto;
const { conParametros } = fuentes_consultas;

/**
 * Índice de Precios de Vivienda del INE (tabla 80270), por comunidad autónoma.
 * Reutilización libre citando la fuente.
 */
const TABLA = 'https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/80270';

/** Índice trimestral de la vivienda de segunda mano, del más antiguo al más reciente. */
function* indiceDePrecios(nombreIne, trimestres = 24) {
  const series = yield conParametros(TABLA, { nult: trimestres });
  const buscado = sinTildes(`${nombreIne}. Vivienda segunda mano. Índice.`);
  const serie = (series || []).find((s) => sinTildes(s.Nombre).trim() === buscado);
  if (!serie) return [];
  return serie.Data.filter((d) => d.Valor != null)
    .sort((a, b) => a.Anyo - b.Anyo || a.FK_Periodo - b.FK_Periodo)
    .map((d) => d.Valor);
}

return { indiceDePrecios };
})();

/* ========== src/fuentes/notariado.js ========== */
const fuentes_notariado = (() => {
const { conParametros } = fuentes_consultas;

/**
 * Precios escriturados del Portal Estadístico del Notariado, por código postal.
 *
 * Es la misma capa pública que usa el mapa del portal. Sus condiciones permiten
 * el uso personal y no comercial, y no la reproducción ni la difusión: por eso
 * viene desactivado, hay que aceptarlo, y los datos no salen de tu hoja o de tu
 * navegador. https://penotariado.com/inmobiliario/legal
 */
const CAPAS = 'https://services-eu1.arcgis.com/UpPGybwp9RK4YtZj/arcgis/rest/services/PRO_Inmuebles_Datos/FeatureServer';
const CAPA_MUNICIPIO = 3;
const CAPA_CODIGO_POSTAL = 4;

const CONSTRUCCION = { 99: 'Todas', 7: 'Vivienda nueva', 9: 'Segunda mano' };
const TIPO = { 99: 'Todos', 14: 'Pisos', 15: 'Casas' };

const COLUMNAS_NOTARIADO = [
  'fecha', 'zona', 'nivel', 'ambito', 'tipo', 'construccion', 'em2', 'ventas', 'informadas', 'importe', 'superficie', 'estimado',
];

/**
 * @param {{zona: string, cps: string[], municipio?: string, hoy: string}} peticion
 * @returns {Generator<string, object[], any>} filas de la pestaña «Notariado»
 */
function* preciosEscriturados({ zona, cps, municipio, hoy }) {
  const comunes = { fecha: hoy, zona };
  const lista = cps.filter((c) => /^\d{5}$/.test(c)).map((c) => `'${c}'`);
  const porCp = lista.length ? yield* consultarCapa(CAPA_CODIGO_POSTAL, `cp IN (${lista.join(',')})`) : [];
  const filas = porCp.map((a) => aFila(a, { ...comunes, nivel: 'cp', ambito: `CP ${a.cp}` }));
  if (!municipio) return filas;

  try {
    const nombre = municipio.replace(/'/g, "''");
    const suyos = yield* consultarCapa(CAPA_MUNICIPIO, `name_muni = '${nombre}' AND clase_finca_urbana_id = 14`);
    // Si hay dos municipios con el mismo nombre no se sabe cuál es: se omite
    const distintos = new Set(suyos.map((a) => `${a.cod_prov}-${a.cod_muni}`));
    if (distintos.size === 1) filas.push(...suyos.map((a) => aFila(a, { ...comunes, nivel: 'municipio', ambito: municipio })));
  } catch (error) {
    // El municipio solo es contexto: si falla, se sigue con los códigos postales
  }
  return filas;
}

function* consultarCapa(capa, donde) {
  const r = yield conParametros(`${CAPAS}/${capa}/query`, { f: 'json', returnGeometry: false, outFields: '*', where: donde });
  if (r.error) throw new Error(r.error.message);
  return r.features
    .map((f) => f.attributes)
    .filter((a) => a.precio_m2 > 0 && TIPO[a.clase_finca_urbana_id] && CONSTRUCCION[a.tipo_construccion_id]);
}

function aFila(a, comunes) {
  return {
    ...comunes,
    tipo: TIPO[a.clase_finca_urbana_id],
    construccion: CONSTRUCCION[a.tipo_construccion_id],
    em2: Math.round(a.precio_m2),
    ventas: a.total || '',
    informadas: a.total_informados || '',
    importe: Math.round(a.precio_medio),
    superficie: Math.round(a.superficie_media),
    estimado: a.es_estimado ? 'sí' : 'no',
  };
}

/** Los que reúnen la mayoría de las calles: una calle del borde no debe arrastrar otro barrio. */
function codigosPostales(calles) {
  const cuenta = {};
  let total = 0;
  for (const c of calles) {
    const suyos = String(c.cp || '').match(/\b\d{5}\b/g) || [];
    for (const cp of suyos) {
      cuenta[cp] = (cuenta[cp] || 0) + 1 / suyos.length;
      total += 1 / suyos.length;
    }
  }
  return Object.keys(cuenta).filter((cp) => cuenta[cp] / total >= 0.15).sort((a, b) => cuenta[b] - cuenta[a]).slice(0, 5);
}

return { COLUMNAS_NOTARIADO, preciosEscriturados, codigosPostales };
})();

/* ========== src/nucleo/eventos.js ========== */
const nucleo_eventos = (() => {

/**
 * El evento es la unidad del histórico: «tal día, tal portal dijo que tal
 * anuncio costaba tanto». Todo lo demás (viviendas, rebajas, valoración) se
 * calcula a partir de una lista de eventos, así que se puede recalcular siempre.
 */

/** Códigos que se guardan en la columna «tipo». */
const TIPOS_DE_EVENTO = {
  alta: 'n', // anuncio nuevo
  precio: 'p', // cambio de precio
  visto: 'v', // aparece en un correo, sin novedad
  baja: 'x', // ya no está publicado
  vuelve: 'r', // vuelve a publicarse
};

/** Columnas de la hoja «Eventos» y del CSV. Se leen y se escriben por nombre: se pueden añadir o cambiar de sitio. */
const COLUMNAS = [
  'fecha', 'portal', 'id', 'tipo', 'precio', 'antes', 'clase', 'dir', 'barrio', 'municipio', 'hab', 'm2', 'planta',
  'ext', 'asc', 'garaje', 'banos', 'marcas', 'alerta', 'zona', 'mensaje', 'ruta',
];

/** Evento leído de un correo -> fila de la tabla, con sus columnas como claves. */
function eventoAFila(evento, mensaje, zona) {
  const completo = { ...evento, tipo: TIPOS_DE_EVENTO[evento.tipo] || evento.tipo || 'v', zona, mensaje };
  return Object.fromEntries(COLUMNAS.map((c) => [c, completo[c] == null ? '' : sinFormula(completo[c])]));
}

/** Un texto que empiece por «=» se ejecutaría como fórmula al abrir la tabla en una hoja de cálculo. */
const sinFormula = (x) => (typeof x === 'string' ? x.replace(/^[=+@\s-]+/, '') : x);

/** Tabla con cabecera -> lista de objetos con claves = nombres de columna. */
function tablaAObjetos(tabla) {
  if (!tabla || !tabla.length) return [];
  const cabecera = tabla[0].map((c) => String(c).trim());
  return tabla.slice(1).map((fila) => Object.fromEntries(cabecera.map((c, i) => [c, fila[i] == null ? '' : fila[i]])));
}

return { TIPOS_DE_EVENTO, COLUMNAS, eventoAFila, tablaAObjetos };
})();

/* ========== src/nucleo/fechas.js ========== */
const nucleo_fechas = (() => {

const DIA_MS = 86400000;

/** Días naturales entre dos fechas ISO; admite que lleven hora. */
function dias(desde, hasta) {
  return Math.round((Date.parse(hasta.slice(0, 10)) - Date.parse(desde.slice(0, 10))) / DIA_MS);
}

/** Suma días a una fecha ISO. */
function sumarDias(fecha, n) {
  return new Date(Date.parse(fecha.slice(0, 10)) + n * DIA_MS).toISOString().slice(0, 10);
}

const dos = (x) => String(x).padStart(2, '0');

/** Fecha local en ISO, sin pasar por UTC (a las 0:30 en Madrid ya es mañana). */
function fechaLocal(d) {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Con la hora, para saber qué fue antes cuando el mismo día llegan varios avisos. */
function momentoLocal(d) {
  return `${fechaLocal(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** Lo que escribe una persona en una celda: «2026-03-01», «1/3/2026» o «1-3-26» -> ISO. null si no se entiende. */
function fechaEscrita(s) {
  const t = String(s).trim();
  const iso = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  const espanola = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/);
  if (!iso && !espanola) return null;
  const [a, m, d] = iso ? iso.slice(1) : [espanola[3].padStart(4, '20'), espanola[2], espanola[1]];
  const fecha = `${a}-${dos(m)}-${dos(d)}`;
  return Number.isNaN(Date.parse(fecha)) ? null : fecha;
}

/** Orden de dos fechas en ISO, con hora o sin ella. */
function comparar(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

return { dias, sumarDias, fechaLocal, momentoLocal, fechaEscrita, comparar };
})();

/* ========== src/nucleo/zonas.js ========== */
const nucleo_zonas = (() => {
const { identificador, mismoTexto, sinTildes } = nucleo_texto;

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
function asignarZona(evento, zonas) {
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
function resolverLugares(anuncios, zona) {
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
function sumarZona(zonas, nombre, datos) {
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
function zonaDeFila(fila, zonas) {
  const nombre = String(fila.zona == null ? '' : fila.zona).trim();
  if (nombre) {
    const id = identificador(nombre);
    const z = zonas.find((q) => q.id === id || q.alertas.some((a) => mismoTexto(a, nombre)));
    if (z) return z;
  }
  return asignarZona({ alerta: fila.alerta || null, municipio: fila.municipio || null, barrio: fila.barrio || null }, zonas);
}

/** Las filas que no pertenecen a ninguna zona conocida crean la suya. */
function completarZonas({ eventos, zonas }) {
  for (const f of eventos) {
    if (zonaDeFila(f, zonas)) continue;
    const nombre = String(f.zona || f.alerta || '').trim();
    if (nombre) sumarZona(zonas, nombre, { municipio: f.municipio, alertas: [f.alerta || nombre], barrios: [f.barrio] });
  }
}

return { asignarZona, resolverLugares, sumarZona, zonaDeFila, completarZonas };
})();

/* ========== src/correo/html.js ========== */
const correo_html = (() => {

/**
 * HTML de un correo -> texto con el que trabajan los portales.
 *
 * De los enlaces solo se conserva el identificador del anuncio: los correos
 * llevan parámetros de seguimiento que identifican a quien los recibe, y no
 * deben guardarse en ningún sitio.
 */

const VOCALES = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' };
const ENTIDADES = {
  nbsp: ' ', euro: '€', lt: '<', gt: '>', quot: '"', apos: "'", ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', ccedil: 'ç',
  Ccedil: 'Ç', agrave: 'à', egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù', iuml: 'ï', ordf: 'ª', ordm: 'º', sup2: '²',
  middot: '·', hellip: '…', darr: '↓', uarr: '↑', rsquo: '’', lsquo: '‘', iexcl: '¡', iquest: '¿',
};

const letraDeCodigo = (n) => (n <= 0x10ffff ? String.fromCodePoint(n) : '');

function decodificarEntidades(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => letraDeCodigo(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => letraDeCodigo(Number(n)))
    .replace(/&([aeiouAEIOU])acute;/g, (_, c) => VOCALES[c])
    .replace(/&(\w+);/g, (todo, nombre) => (ENTIDADES[nombre] === undefined ? todo : ENTIDADES[nombre]))
    .replace(/&amp;/g, '&');
}

/** Gmail envuelve los enlaces en una redirección: se recupera el de verdad. */
function enlaceReal(url) {
  const envuelto = url.match(/[?&]q=(http[^&]+)/);
  if (!envuelto) return url;
  try {
    return decodeURIComponent(envuelto[1]);
  } catch (e) {
    return url;
  }
}

/**
 * @param {string} html
 * @param {(url: string) => string|null} marcaDeEnlace devuelve la marca que sustituye al enlace, p. ej. '⟦123⟧'
 */
function htmlATexto(html, marcaDeEnlace) {
  const sinCabeceras = html.replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const conMarcas = sinCabeceras.replace(/<a\b[^>]*href=(["'])([\s\S]*?)\1[^>]*>/gi, (_, comilla, url) => {
    const marca = marcaDeEnlace(enlaceReal(decodificarEntidades(url)));
    return marca ? ` ${marca} ` : ' ';
  });
  return decodificarEntidades(
    conMarcas.replace(/<br\s*\/?>|<\/(tr|p|div|table|h\d|li)>/gi, '\n').replace(/<[^>]+>/g, ' '),
  )
    .replace(/[\u200b-\u200d\u2007\ufeff\u00ad]|\u034f/g, '') // caracteres invisibles de relleno
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/(\s*\n\s*)+/g, '\n')
    .trim();
}

return { decodificarEntidades, htmlATexto };
})();

/* ========== src/portales/comun.js ========== */
const portales_comun = (() => {
const { numero } = nucleo_texto;

/** Lo que comparten los lectores de portales: cómo se escriben en España los precios, las plantas o las calles. */

/** Un precio de venta: al menos un separador de millar, «355.000 €» o «349,000€». */
const RE_PRECIO = /(\d{1,3}(?:[.,]\d{3})+)\s*€/;

/** Empieza como una dirección, en cualquiera de las lenguas del país. */
const RE_VIA =
  /^(calle|c\/|cl\b|avenida|avda|av\.|plaza|pza|paseo|p\.º|glorieta|traves[ií]a|pasaje|ronda|camino|carretera|v[ií]a\b|gran v[ií]a|carrer|avinguda|pla[cç]a|passeig|passatge|rambla|travessera|cam[ií]\b|r[úu]a|praza|estrada|kalea|etorbidea|enparantza|urbanizaci[óo]n|urb\.)/i;

/** «2 hab. 60 m² 3ª planta exterior con ascensor» -> rasgos de la vivienda. */
function leerRasgos(s) {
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
const MARCAS = [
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

function leerMarcas(texto) {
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
function leerLugar(texto) {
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

return { RE_PRECIO, RE_VIA, leerRasgos, MARCAS, leerMarcas, leerLugar };
})();

/* ========== src/portales/fotocasa.js ========== */
const portales_fotocasa = (() => {
const { numero } = nucleo_texto;
const { leerMarcas, leerRasgos } = portales_comun;

/** Correos de alerta de Fotocasa. Ver docs/portales.md. */

/** @type {[RegExp, string][]} */
const RE_ASUNTO = [
  [/bajada de precio|ha bajado/i, 'precio'],
  [/perdiste/i, 'visto'],
  [/^nuevo/i, 'alta'],
  [/tienes \d+ anuncio/i, 'visto'],
];

const RE_RESUMEN = /Resumen de tu búsqueda\n(.+?) (Venta|Alquiler)\b/;

const fotocasa = {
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

return { fotocasa };
})();

/* ========== src/portales/idealista.js ========== */
const portales_idealista = (() => {
const { numero } = nucleo_texto;
const { RE_PRECIO, leerLugar, leerMarcas, leerRasgos } = portales_comun;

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

const idealista = {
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

return { idealista };
})();

/* ========== src/portales/index.js ========== */
const portales_index = (() => {
const { htmlATexto } = correo_html;
const { fotocasa } = portales_fotocasa;
const { idealista } = portales_idealista;

/**
 * Portales que se saben leer. Para añadir uno: escribe su módulo con el mismo
 * contrato, ponlo en esta lista y añade una prueba con un correo inventado.
 * Guía paso a paso en docs/portales.md.
 */
const PORTALES = [idealista, fotocasa];

function portalPorId(id) {
  return PORTALES.find((p) => p.id === id) || null;
}

/** HTML -> texto, con las marcas de enlace de todos los portales. */
function textoDeCorreo(html) {
  return htmlATexto(html, (url) => {
    for (const p of PORTALES) {
      const marca = p.marcaDeEnlace(url);
      if (marca) return marca;
    }
    return null;
  });
}

const portalDe = (remitente) => PORTALES.find((p) => p.esSuyo(remitente));

/** Búsqueda guardada de la que viene un correo, aunque sea de alquiler y no traiga ningún aviso. */
function alertaDeCorreo({ de, asunto, cuerpo }) {
  const portal = portalDe(de);
  return portal ? portal.alertaDe({ asunto, texto: textoDeCorreo(cuerpo) }) : null;
}

/**
 * Avisos que contiene un correo; lista vacía si no es de un portal conocido.
 *
 * @param {{de: string, asunto: string, fecha: string, cuerpo: string}} correo `cuerpo` es su HTML
 * @returns {import('../nucleo/tipos.js').Aviso[]}
 */
function leerCorreo({ de, asunto, fecha, cuerpo }) {
  const portal = portalDe(de);
  if (!portal) return [];
  const leer = (html) => portal.leer({ asunto, fecha, texto: textoDeCorreo(html) });
  const avisos = leer(cuerpo);
  // Un salto en el código HTML puede separar dos líneas o partir una: vale la lectura que entienda más fichas
  const seguido = leer(cuerpo.replace(/\s*\n\s*/g, ' '));
  return seguido.length > avisos.length ? seguido : avisos;
}

return { PORTALES, portalPorId, textoDeCorreo, alertaDeCorreo, leerCorreo };
})();

/* ========== src/apps-script/hoja.js ========== */
const apps_script_hoja = (() => {
const { COLUMNAS_CALLES } = fuentes_cartociudad;
const { COLUMNAS_NOTARIADO } = fuentes_notariado;
const { COLUMNAS } = nucleo_eventos;
const { esSi, numeroEscrito } = nucleo_texto;
const { sumarZona } = nucleo_zonas;

/**
 * La hoja de cálculo es la base de datos: cada pestaña es una tabla con cabecera
 * y el usuario puede leerla, filtrarla o corregirla. Las columnas se buscan por
 * nombre, así que se pueden mover.
 */

const PESTANAS = {
  Zonas: ['zona', 'portal', 'alerta', 'activa', 'municipio', 'barrios', 'desde', 'cp'],
  Eventos: COLUMNAS,
  Calles: COLUMNAS_CALLES,
  Notariado: COLUMNAS_NOTARIADO,
  Indices: ['fecha', 'comunidad', 'valores'],
  Notas: ['clave', 'estado', 'portal', 'texto'],
  Referencias: ['zona', 'datos'],
  Ajustes: ['ajuste', 'valor', 'para qué sirve'],
  Leidos: ['mensaje', 'para'],
};

const AJUSTES = [
  ['correos por pasada', '60', 'Cuántos correos lee como mucho cada hora. Más deprisa, Google puede bloquear la cuenta un rato'],
  ['pausa entre correos', '400', 'Milisegundos de espera entre un correo y el siguiente'],
  ['situar calles', 'sí', 'Pregunta a CartoCiudad (IGN) dónde está cada calle. Solo envía el nombre de la calle y el municipio'],
  ['índice del INE', 'sí', 'Trae cada mes el índice de precios de vivienda de tu comunidad'],
  ['precios del Notariado', 'no', 'Con «sí» aceptas sus condiciones: uso personal, no comercial y sin difundir los datos'],
];

/** Hoja a la que está unido el script. Como aplicación web no hay hoja activa y se abre por su identificador. */
function hoja() {
  const activa = SpreadsheetApp.getActiveSpreadsheet();
  if (activa) return activa;
  const id = PropertiesService.getScriptProperties().getProperty('HOJA');
  if (!id) throw new Error('Este código tiene que estar dentro de una hoja de cálculo: Extensiones, Apps Script.');
  return SpreadsheetApp.openById(id);
}

/** Crea las pestañas que falten y añade las columnas nuevas de una versión posterior. */
function prepararHoja() {
  const libro = hoja();
  PropertiesService.getScriptProperties().setProperty('HOJA', libro.getId());
  for (const nombre of Object.keys(PESTANAS)) {
    const columnas = PESTANAS[nombre];
    let pestana = libro.getSheetByName(nombre);
    if (!pestana) {
      pestana = libro.insertSheet(nombre);
      pestana.appendRow(columnas);
      pestana.setFrozenRows(1);
      if (nombre === 'Ajustes') anadirFilas(pestana, AJUSTES);
      if (nombre === 'Leidos') pestana.hideSheet();
      continue;
    }
    const actuales = cabecera(pestana);
    const faltan = columnas.filter((c) => !actuales.includes(c));
    if (faltan.length) rango(pestana, 1, actuales.length + 1, 1, faltan.length).setValues([faltan]);
  }
  return libro;
}

function cabecera(pestana) {
  const n = pestana.getLastColumn();
  return n ? pestana.getRange(1, 1, 1, n).getValues()[0].map((c) => String(c).trim()) : [];
}

/** Contenido de una pestaña como tabla, con todo en texto y las fechas en ISO. */
function leerTabla(pestana) {
  const filas = pestana.getLastRow();
  if (!filas) return [];
  return pestana.getRange(1, 1, filas, pestana.getLastColumn()).getValues().map((f) => f.map(enTexto));
}

function enTexto(x) {
  if (x && typeof x.getTime === 'function') return Utilities.formatDate(x, 'Europe/Madrid', 'yyyy-MM-dd'); // celda con formato de fecha
  return typeof x === 'boolean' ? x : String(x);
}

/** Igual que `leerTabla`, pero como objetos con su número de fila en `_fila`. */
function leerObjetos(pestana) {
  const [columnas, ...filas] = leerTabla(pestana);
  return filas.map((f, i) => {
    const o = { _fila: i + 2 };
    columnas.forEach((c, j) => {
      o[c] = f[j];
    });
    return o;
  });
}

/** Añade filas al final. El formato de texto evita que la hoja reinterprete fechas, códigos postales o decimales. */
function anadirFilas(pestana, filas) {
  if (!filas.length) return;
  rango(pestana, pestana.getLastRow() + 1, 1, filas.length, filas[0].length).setNumberFormat('@').setValues(filas);
}

/** Objetos -> filas en el orden que tengan hoy las columnas de la pestaña. */
function anadirObjetos(pestana, objetos) {
  const columnas = cabecera(pestana);
  anadirFilas(pestana, objetos.map((o) => columnas.map((c) => (o[c] == null ? '' : String(o[c])))));
}

/** Una pestaña nueva tiene 1.000 filas y no crece sola al escribir en un rango: se amplía antes. */
function rango(pestana, fila, columna, filas, columnas) {
  const faltan = fila + filas - 1 - pestana.getMaxRows();
  if (faltan > 0) pestana.insertRowsAfter(pestana.getMaxRows(), faltan);
  const sobran = columna + columnas - 1 - pestana.getMaxColumns();
  if (sobran > 0) pestana.insertColumnsAfter(pestana.getMaxColumns(), sobran);
  return pestana.getRange(fila, columna, filas, columnas);
}

function leerAjustes(libro) {
  const valores = {};
  for (const r of leerObjetos(libro.getSheetByName('Ajustes'))) valores[r.ajuste] = r.valor;
  return {
    correosPorPasada: numeroEscrito(valores['correos por pasada']) || 60,
    pausa: numeroEscrito(valores['pausa entre correos']) || 400,
    situarCalles: esSi(valores['situar calles']),
    indiceIne: esSi(valores['índice del INE']),
    notariado: esSi(valores['precios del Notariado']),
  };
}

/** Zonas activas. Las alertas con el mismo nombre de zona se juntan. `filas` guarda de qué filas sale cada una. */
function zonasActivas(libro) {
  const zonas = [];
  for (const r of leerObjetos(libro.getSheetByName('Zonas'))) {
    if (!esSi(r.activa) || !r.alerta) continue;
    const enLista = (texto) => String(texto || '').split(/[;,]/).map((x) => x.trim()).filter(Boolean);
    const zona = sumarZona(zonas, r.zona || r.alerta, { municipio: r.municipio, alertas: [r.alerta], barrios: enLista(r.barrios), cp: enLista(r.cp) });
    (zona.filas = zona.filas || []).push(r);
  }
  return zonas;
}

return { PESTANAS, hoja, prepararHoja, leerTabla, leerObjetos, anadirFilas, anadirObjetos, leerAjustes, zonasActivas };
})();

/* ========== src/apps-script/recolector.js ========== */
const apps_script_recolector = (() => {
const { comunidadDe } = datos_comunidades;
const { callesPorSituar, situarCalle } = fuentes_cartociudad;
const { resolver } = fuentes_consultas;
const { indiceDePrecios } = fuentes_ine;
const { codigosPostales, preciosEscriturados } = fuentes_notariado;
const { eventoAFila } = nucleo_eventos;
const { fechaEscrita } = nucleo_fechas;
const { esSi } = nucleo_texto;
const { asignarZona } = nucleo_zonas;
const { PORTALES, alertaDeCorreo, leerCorreo } = portales_index;
const { anadirFilas, anadirObjetos, hoja, leerAjustes, leerObjetos, leerTabla, prepararHoja, zonasActivas } = apps_script_hoja;

/**
 * Recolector: lee las alertas de Gmail y las apunta en la hoja. Corre dentro de
 * la cuenta del usuario, cada hora, y solo tiene permiso para leer el correo.
 */

/** Una ejecución puede durar 6 minutos: se para antes y sigue en la siguiente pasada. */
const LIMITE_LECTURA = 200000;
const LIMITE_TOTAL = 270000;
const CALLES_POR_PASADA = 25;
const PAUSA_ENTRE_CONSULTAS = 400;
/** Errores seguidos de Gmail que indican que hay que dejarlo descansar. */
const FALLOS_PARA_PARAR = 3;
/** Cuántos correos se miran uno a uno al buscar alertas, y cuántas alertas antiguas se rastrean. */
const CORREOS_RECIENTES = 60;
const MAXIMO_DE_ALERTAS = 25;
const ZONA_HORARIA = 'Europe/Madrid';

/* ---------- Funciones del menú ---------- */

/** Añade el menú «Radar» a la hoja. Lo ejecuta Google al abrirla. */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Radar')
    .addItem('Abrir el radar', 'abrirRadar')
    .addSeparator()
    .addItem('Instalar o actualizar', 'instalar')
    .addItem('Buscar alertas nuevas', 'buscarAlertas')
    .addItem('Leer ahora el correo', 'sincronizar')
    .addSeparator()
    .addItem('Parar la lectura automática', 'parar')
    .addToUi();
}

/** Primer paso: crea las pestañas, busca tus alertas y programa la lectura cada hora. Se puede repetir sin perder nada. */
function instalar() {
  prepararHoja();
  parar();
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('buscarAlertas').timeBased().everyDays(1).create();
  const nuevas = buscarAlertas();
  avisar(`Listo. ${nuevas.length ? `Alertas encontradas: ${nuevas.join(', ')}.` : 'No hay alertas de venta nuevas.'} Marca la casilla «activa» de las que quieras seguir en la pestaña «Zonas».`);
}

/** Quita la lectura automática. El histórico se queda en la hoja. */
function parar() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
}

/** Muestra la aplicación encima de la hoja. */
function abrirRadar() {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutputFromFile('Radar').setWidth(1400).setHeight(900), 'Radar de vivienda');
}

/** La misma aplicación en una dirección propia, si la publicas como aplicación web (docs/instalacion.md). */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Radar').setTitle('Radar de vivienda').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function avisar(texto) {
  Logger.log(texto);
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(texto, 'Radar', 15);
  } catch (error) {
    // Desde un disparador no hay nadie mirando la hoja
  }
}

/* ---------- Alertas ---------- */

/**
 * Apunta en «Zonas» las alertas que aún no están. Mira uno a uno los últimos
 * correos y, para dar con las que hace tiempo que no escriben, repite la búsqueda
 * descartando las que ya conoce.
 */
function buscarAlertas() {
  const libro = prepararHoja();
  const ajustes = leerAjustes(libro);
  const pestana = libro.getSheetByName('Zonas');
  const pestanaLeidos = libro.getSheetByName('Leidos');
  const conocidas = leerObjetos(pestana);
  const revisados = new Set(leerObjetos(pestanaLeidos).filter((r) => r.para === 'alertas').map((r) => r.mensaje));
  const hechos = [];
  const nuevas = [];
  for (const portal of PORTALES) {
    const vistas = new Set(conocidas.filter((r) => r.portal === portal.nombre).map((r) => r.alerta));
    const revisar = (ids) => {
      for (const id of ids.filter((x) => !revisados.has(x))) {
        const correo = intentarLeer(id, ajustes);
        if (!correo) continue;
        revisados.add(id);
        hechos.push([id, 'alertas']);
        if (!correo.alerta || vistas.has(correo.alerta)) continue;
        vistas.add(correo.alerta);
        // Las de alquiler no traen avisos: se recuerdan para no volver a mirarlas, pero no se apuntan
        const aviso = correo.avisos.find((a) => a.alerta === correo.alerta);
        if (aviso) nuevas.push({ zona: correo.alerta, portal: portal.nombre, alerta: correo.alerta, municipio: aviso.municipio, barrios: aviso.dudoso ? '' : aviso.barrio });
      }
    };
    revisar(listar(portal.gmail.conAlerta, CORREOS_RECIENTES).ids);
    for (let vuelta = 0, antes = -1; vuelta < MAXIMO_DE_ALERTAS && vistas.size > antes; vuelta++) {
      antes = vistas.size;
      revisar(listar([portal.gmail.conAlerta, ...[...vistas].map((a) => portal.gmail.sinAlerta(sinComillas(a)))].join(' '), 5).ids);
    }
  }
  anadirFilas(pestanaLeidos, hechos);
  if (nuevas.length) {
    const primera = pestana.getLastRow() + 1;
    anadirObjetos(pestana, nuevas);
    const columna = leerTabla(pestana)[0].indexOf('activa') + 1;
    pestana.getRange(primera, columna, nuevas.length, 1).setNumberFormat('General').insertCheckboxes();
  }
  return nuevas.map((n) => n.alerta);
}

const sinComillas = (s) => String(s).replace(/"/g, '');

/* ---------- Lectura del correo ---------- */

/** Lee los correos nuevos de las zonas activas. El histórico se carga solo, por tandas, una en cada pasada. */
function sincronizar() {
  const cerrojo = LockService.getScriptLock();
  if (!cerrojo.tryLock(1000)) return;
  try {
    const inicio = Date.now();
    const libro = prepararHoja();
    const zonas = zonasActivas(libro);
    if (!zonas.length) {
      avisar('Ninguna zona activa: marca la casilla «activa» en la pestaña «Zonas».');
      return;
    }
    const ajustes = leerAjustes(libro);
    const pendientes = leerPendientes(libro, zonas, ajustes, inicio);
    const queda = () => Date.now() - inicio < LIMITE_TOTAL;
    if (ajustes.situarCalles && queda()) situar(libro, queda);
    if (ajustes.indiceIne && queda()) actualizarIndices(libro);
    if (ajustes.notariado && queda()) actualizarNotariado(libro, zonas);
    const p = PropertiesService.getScriptProperties();
    p.setProperty('ULTIMA', Utilities.formatDate(new Date(), ZONA_HORARIA, "d/M/yyyy 'a las' H:mm"));
    p.setProperty('PENDIENTES', String(pendientes));
  } finally {
    cerrojo.releaseLock();
  }
}

/** @returns {number} correos que quedan para la próxima pasada */
function leerPendientes(libro, zonas, ajustes, inicio) {
  const pestanaEventos = libro.getSheetByName('Eventos');
  const pestanaLeidos = libro.getSheetByName('Leidos');
  const leidos = new Set(leerObjetos(pestanaLeidos).map((r) => `${r.mensaje}|${r.para}`));
  const claveDe = (f) => [f.mensaje, f.id, f.precio, f.zona].join('|');
  const apuntados = new Set(leerObjetos(pestanaEventos).map(claveDe));

  const cola = buscarPendientes(zonas, leidos);
  const filas = [];
  const hechos = [];
  let fallos = 0;
  for (const [mensaje, para] of cola) {
    if (hechos.length >= ajustes.correosPorPasada || Date.now() - inicio > LIMITE_LECTURA || fallos >= FALLOS_PARA_PARAR) break;
    const correo = intentarLeer(mensaje, ajustes);
    fallos = correo ? 0 : fallos + 1;
    if (!correo) continue; // queda pendiente para otra pasada
    for (const evento of correo.avisos) {
      const zona = asignarZona(evento, zonas);
      if (!zona) continue;
      aprenderBarrio(zona, evento);
      const fila = eventoAFila(evento, mensaje, zona.nombre);
      if (apuntados.has(claveDe(fila))) continue;
      apuntados.add(claveDe(fila));
      filas.push(fila);
    }
    hechos.push([mensaje, para]);
  }
  anadirObjetos(pestanaEventos, filas);
  anadirFilas(pestanaLeidos, hechos);
  guardarBarrios(libro, zonas);
  const quedan = cola.length - hechos.length;
  avisar(`Avisos nuevos: ${filas.length}. ${quedan ? `Correos por leer: ${quedan}; se irán leyendo en las próximas horas.` : 'Todo leído.'}`);
  return quedan;
}

/**
 * Correos sin leer de cada alerta y, al final, los de favoritos: no dicen de qué
 * alerta son y se reparten por barrio, así que hace falta conocer antes los de
 * cada zona. Si cambian las zonas activas, los favoritos se releen una vez.
 */
function buscarPendientes(zonas, leidos) {
  const busquedas = [];
  for (const zona of zonas) {
    for (const r of zona.filas) {
      const portal = PORTALES.find((p) => p.nombre === r.portal);
      const desde = r.desde && fechaEscrita(r.desde);
      if (r.desde && !desde) avisar(`No se entiende la fecha «${r.desde}» de la alerta «${r.alerta}»: escríbela como 2026-03-01.`);
      if (!portal || (r.desde && !desde)) continue;
      busquedas.push([portal.gmail.deAlerta(sinComillas(r.alerta)) + (desde ? ` after:${desde.replace(/-/g, '/')}` : ''), `${r.portal}:${r.alerta}`]);
    }
  }
  const huella = zonas.map((z) => z.id).sort().join('+');
  for (const p of PORTALES) if (p.gmail.favoritos) busquedas.push([p.gmail.favoritos, `favoritos ${p.nombre}:${huella}`]);

  const cola = [];
  for (const [consulta, para] of busquedas) {
    let pagina;
    do {
      const r = listar(consulta, 200, pagina);
      for (const id of r.ids) if (!leidos.has(`${id}|${para}`)) cola.push([id, para]);
      pagina = r.siguiente;
    } while (pagina && cola.length < 1000);
  }
  return cola;
}

function listar(consulta, maximo, pagina) {
  const r = Gmail.Users.Messages.list('me', { q: consulta, maxResults: maximo, pageToken: pagina || undefined });
  Utilities.sleep(200);
  return { ids: (r.messages || []).map((m) => m.id), siguiente: r.nextPageToken };
}

function leerMensajeDeGmail(id, ajustes) {
  const m = Gmail.Users.Messages.get('me', id, { format: 'full' });
  Utilities.sleep(ajustes.pausa);
  const cabeceras = {};
  for (const h of m.payload.headers) cabeceras[h.name.toLowerCase()] = h.value;
  const fecha = Utilities.formatDate(new Date(Number(m.internalDate)), ZONA_HORARIA, "yyyy-MM-dd'T'HH:mm");
  return { de: cabeceras.from || '', asunto: cabeceras.subject || '', fecha, cuerpo: cuerpoDe(m.payload) };
}

/** Avisos y alerta de un correo. null si Gmail no lo entrega: se reintenta otro día. Uno que no se entiende se da por leído. */
function intentarLeer(id, ajustes) {
  let correo;
  try {
    correo = leerMensajeDeGmail(id, ajustes);
  } catch (error) {
    Logger.log(`Gmail no ha entregado un correo: ${error}`);
    return null;
  }
  try {
    return { alerta: alertaDeCorreo(correo), avisos: leerCorreo(correo) };
  } catch (error) {
    Logger.log(`Un correo no se entiende y se salta: ${error}`);
    return { alerta: null, avisos: [] };
  }
}

/** HTML del mensaje; si no lo hay, el texto. */
function cuerpoDe(carga) {
  const cuerpos = {};
  (function recorrer(parte) {
    if (!parte) return;
    if (parte.body && parte.body.data && /^text\/(html|plain)$/.test(parte.mimeType) && !cuerpos[parte.mimeType]) {
      const datos = parte.body.data; // según la versión del servicio llega como texto en base64 o como bytes
      const bytes = typeof datos === 'string' ? Utilities.base64DecodeWebSafe(datos) : datos;
      cuerpos[parte.mimeType] = Utilities.newBlob(bytes).getDataAsString('UTF-8');
    }
    (parte.parts || []).forEach(recorrer);
  })(carga);
  return cuerpos['text/html'] || cuerpos['text/plain'] || '';
}

function aprenderBarrio(zona, evento) {
  if (!evento.alerta || evento.dudoso || !evento.barrio || zona.barrios.includes(evento.barrio)) return;
  zona.barrios.push(evento.barrio);
  zona.haAprendido = true;
}

function guardarBarrios(libro, zonas) {
  const aprendidas = zonas.filter((z) => z.haAprendido);
  if (!aprendidas.length) return;
  const pestana = libro.getSheetByName('Zonas');
  const columna = leerTabla(pestana)[0].indexOf('barrios') + 1;
  // Se vuelve a buscar la fila: puede que alguien haya ordenado la pestaña mientras se leía el correo
  const filas = leerObjetos(pestana);
  for (const z of aprendidas) {
    const suya = filas.find((r) => r.portal === z.filas[0].portal && r.alerta === z.filas[0].alerta);
    if (suya) pestana.getRange(suya._fila, columna).setValue(z.barrios.join('; '));
  }
}

/* ---------- Fuentes externas ---------- */

function pedirJson(url) {
  Utilities.sleep(PAUSA_ENTRE_CONSULTAS);
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error(`HTTP ${r.getResponseCode()}`);
  return JSON.parse(r.getContentText());
}

function situar(libro, queda) {
  const pestana = libro.getSheetByName('Calles');
  const pendientes = callesPorSituar(leerObjetos(libro.getSheetByName('Eventos')), leerObjetos(pestana)).slice(0, CALLES_POR_PASADA);
  const filas = [];
  for (const calle of pendientes) {
    if (!queda()) break;
    try {
      filas.push(resolver(situarCalle(calle), pedirJson));
    } catch (error) {
      Logger.log(`CartoCiudad no ha respondido (${calle.dir}): ${error}`);
      break; // se reintenta en la próxima pasada
    }
  }
  anadirObjetos(pestana, filas);
}

const hoyEnMadrid = () => Utilities.formatDate(new Date(), ZONA_HORARIA, 'yyyy-MM-dd');

/** ¿Toca pedirlo? Una vez al mes si salió bien, y como mucho un intento al día si no. */
function toca(tarea, hoy) {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty(tarea) === hoy) return false;
  p.setProperty(tarea, hoy);
  return true;
}

function actualizarIndices(libro) {
  const pestana = libro.getSheetByName('Indices');
  const hoy = hoyEnMadrid();
  const hechas = new Set(leerObjetos(pestana).filter((r) => r.fecha.slice(0, 7) === hoy.slice(0, 7)).map((r) => r.comunidad));
  const comunidades = new Map();
  const calles = leerObjetos(libro.getSheetByName('Calles'));
  for (const nombre of new Set(calles.map((c) => c.zona))) {
    const c = comunidadDe(calles.filter((x) => x.zona === nombre), hoy);
    if (c && !hechas.has(c.codigo)) comunidades.set(c.codigo, c);
  }
  if (!comunidades.size || !toca('INTENTO_INE', hoy)) return;
  for (const c of comunidades.values()) {
    try {
      const valores = resolver(indiceDePrecios(c.ine), pedirJson);
      if (valores.length) anadirObjetos(pestana, [{ fecha: hoy, comunidad: c.codigo, valores: valores.join(' ') }]);
    } catch (error) {
      Logger.log(`INE no ha respondido (${c.nombre}): ${error}`);
    }
  }
}

function actualizarNotariado(libro, zonas) {
  const pestana = libro.getSheetByName('Notariado');
  const hoy = hoyEnMadrid();
  const hechas = new Set(leerObjetos(pestana).filter((r) => r.fecha.slice(0, 7) === hoy.slice(0, 7)).map((r) => r.zona));
  const calles = leerObjetos(libro.getSheetByName('Calles'));
  const faltan = zonas
    .filter((z) => !hechas.has(z.nombre))
    .map((z) => ({ zona: z, cps: z.cp.length ? z.cp : codigosPostales(calles.filter((c) => c.zona === z.nombre)) }))
    .filter((x) => x.cps.length);
  if (!faltan.length || !toca('INTENTO_NOTARIADO', hoy)) return;
  for (const { zona, cps } of faltan) {
    try {
      anadirObjetos(pestana, resolver(preciosEscriturados({ zona: zona.nombre, cps, municipio: zona.municipio, hoy }), pedirJson));
    } catch (error) {
      Logger.log(`El Notariado no ha respondido (${zona.nombre}): ${error}`);
    }
  }
}

/* ---------- Lo que pide la página ---------- */

/** Todo lo que necesita la aplicación, en una sola llamada. */
function leerDatos() {
  const libro = prepararHoja();
  const p = PropertiesService.getScriptProperties();
  const tabla = (nombre) => leerTabla(libro.getSheetByName(nombre));
  const notas = {};
  for (const n of leerObjetos(libro.getSheetByName('Notas'))) notas[n.clave] = { estado: n.estado, portal: Number(n.portal) || null, texto: n.texto };
  const referencias = {};
  for (const r of leerObjetos(libro.getSheetByName('Referencias'))) referencias[r.zona] = JSON.parse(r.datos);
  const indices = {};
  for (const i of leerObjetos(libro.getSheetByName('Indices'))) indices[i.comunidad] = i.valores.split(' ').map(Number);
  return JSON.stringify({
    zonas: zonasActivas(libro).map(({ filas, ...z }) => z),
    eventos: tabla('Eventos'), calles: tabla('Calles'), notariado: tabla('Notariado'), notas, referencias, indices,
    situacion: {
      ultima: p.getProperty('ULTIMA'),
      pendientes: Number(p.getProperty('PENDIENTES')) || 0,
      sinActivar: leerObjetos(libro.getSheetByName('Zonas')).filter((r) => r.alerta && !esSi(r.activa)).length,
    },
  });
}

/** Guarda una nota o los datos externos de una zona. Es lo único que la página puede escribir. */
function guardarDato(parte, clave, json) {
  const pestana = { notas: 'Notas', referencias: 'Referencias' }[parte];
  if (!pestana || !clave) throw new Error('Ese dato no se puede guardar.');
  const libro = hoja();
  const destino = libro.getSheetByName(pestana);
  const valor = JSON.parse(json);
  const objeto = parte === 'notas' ? { clave, ...valor } : { zona: clave, datos: JSON.stringify(valor) };
  const columnas = leerTabla(destino)[0];
  const anterior = leerObjetos(destino).find((r) => r[columnas[0]] === clave);
  if (!anterior) anadirObjetos(destino, [objeto]);
  else destino.getRange(anterior._fila, 1, 1, columnas.length).setNumberFormat('@').setValues([columnas.map((c) => (objeto[c] == null ? '' : String(objeto[c])))]);
}

return { onOpen, instalar, parar, abrirRadar, doGet, buscarAlertas, sincronizar, leerDatos, guardarDato };
})();

return apps_script_recolector;
})();

/* ===== Funciones que se ven en el menú de Apps Script ===== */

/** Añade el menú «Radar» a la hoja. Lo ejecuta Google al abrirla. */
function onOpen() {
  return Radar_.onOpen();
}

/** Primer paso: crea las pestañas, busca tus alertas y programa la lectura cada hora. Se puede repetir sin perder nada. */
function instalar() {
  return Radar_.instalar();
}

/** Quita la lectura automática. El histórico se queda en la hoja. */
function parar() {
  return Radar_.parar();
}

/** Muestra la aplicación encima de la hoja. */
function abrirRadar() {
  return Radar_.abrirRadar();
}

/** La misma aplicación en una dirección propia, si la publicas como aplicación web (docs/instalacion.md). */
function doGet() {
  return Radar_.doGet();
}

/**
 * Apunta en «Zonas» las alertas que aún no están. Mira uno a uno los últimos
 * correos y, para dar con las que hace tiempo que no escriben, repite la búsqueda
 * descartando las que ya conoce.
 */
function buscarAlertas() {
  return Radar_.buscarAlertas();
}

/** Lee los correos nuevos de las zonas activas. El histórico se carga solo, por tandas, una en cada pasada. */
function sincronizar() {
  return Radar_.sincronizar();
}

/** Todo lo que necesita la aplicación, en una sola llamada. */
function leerDatos() {
  return Radar_.leerDatos();
}

/** Guarda una nota o los datos externos de una zona. Es lo único que la página puede escribir. */
function guardarDato(parte, clave, json) {
  return Radar_.guardarDato(parte, clave, json);
}
