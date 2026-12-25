import { conParametros } from './consultas.js';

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

export const COLUMNAS_NOTARIADO = [
  'fecha', 'zona', 'nivel', 'ambito', 'tipo', 'construccion', 'em2', 'ventas', 'informadas', 'importe', 'superficie', 'estimado',
];

/**
 * @param {{zona: string, cps: string[], municipio?: string, hoy: string}} peticion
 * @returns {Generator<string, object[], any>} filas de la pestaña «Notariado»
 */
export function* preciosEscriturados({ zona, cps, municipio, hoy }) {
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
export function codigosPostales(calles) {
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
