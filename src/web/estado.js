import { analizarZona, relativizar } from '../nucleo/analisis.js';
import { comunidadDe } from '../datos/comunidades.js';
import { REFERENCIAS_POR_DEFECTO } from '../datos/referencias.js';
import { identificador } from '../nucleo/texto.js';
import { zonaDeFila } from '../nucleo/zonas.js';

/**
 * Estado de la aplicación y sus cambios. Las vistas no se llaman entre sí: se
 * avisan por aquí, y así cada una se puede leer (o sustituir) por separado.
 */
export const estado = {
  /** Dónde corre la aplicación: guarda, descarga y dice si hay red. Ver docs/arquitectura.md. */
  anfitrion: null,
  datos: null,
  ejemplo: false,
  hoy: null,
  zona: null,
  analisis: null,
  /** Clave de la vivienda abierta en el mapa. */
  abierta: null,
  vista: 'mapa',
};

const oyentes = {};
export function escuchar(nombre, funcion) {
  (oyentes[nombre] = oyentes[nombre] || []).push(funcion);
}
export function emitir(nombre, dato) {
  for (const f of oyentes[nombre] || []) f(dato);
}

/** Datos vacíos con la forma que esperan todas las vistas. */
export function datosVacios() {
  return { zonas: [], eventos: [], calles: [], notariado: [], indices: {}, notas: {}, referencias: {}, poligonos: {}, fincas: {} };
}

const deLaZona = (filas, zona, zonas) => filas.filter((f) => zonaDeFila(f, zonas) === zona);

/** Datos externos de la zona: los que ha escrito el usuario sobre los de partida. */
export function referenciasDe(zona) {
  const { datos } = estado;
  const calles = deLaZona(datos.calles, zona, datos.zonas);
  const comunidad = comunidadDe(calles, estado.hoy);
  const propias = Object.fromEntries(Object.entries(datos.referencias[zona.id] || {}).filter(([, v]) => v !== '' && v != null));
  const automaticas = datos.notariado.filter((n) => Number(n.em2) > 0 && identificador(n.zona) === zona.id);
  const notariado = automaticas.concat(propias.notariado || []);
  const deLaComunidad = comunidad ? { itp: comunidad.itp, ipv: datos.indices[comunidad.codigo] } : {};
  return { ...REFERENCIAS_POR_DEFECTO, ...deLaComunidad, comunidad, ...propias, notariado };
}

function analizar() {
  const { datos, zona, hoy } = estado;
  const filas = deLaZona(datos.eventos, zona, datos.zonas);
  estado.analisis = analizarZona({
    filas,
    zona,
    hoy,
    calles: deLaZona(datos.calles, zona, datos.zonas),
    poligonos: datos.poligonos[zona.id] || [],
    referencias: referenciasDe(zona),
    portales: Object.fromEntries(Object.entries(datos.notas).filter(([, n]) => n && n.portal).map(([k, n]) => [k, Number(n.portal)])),
  });
}

/** Repite todo el cálculo de la zona actual: han cambiado sus avisos, sus calles o un portal. */
export function recalcular() {
  analizar();
  emitir('analisis', estado.analisis);
}

/** Han cambiado solo los datos externos de la zona: las viviendas y sus valores son los mismos. */
export function actualizarReferencias() {
  estado.analisis = relativizar(estado.analisis, referenciasDe(estado.zona));
  emitir('analisis', estado.analisis);
}

export function elegirZona(id) {
  estado.zona = estado.datos.zonas.find((z) => z.id === id) || estado.datos.zonas[0] || null;
  estado.abierta = null;
  estado.analisis = null;
  if (estado.zona) analizar();
  emitir('zona', estado.zona);
}

export function buscarVivienda(clave) {
  return estado.analisis ? estado.analisis.viviendas.find((v) => v.clave === clave || v.ids.includes(clave)) : undefined;
}

/** Guarda una parte de los datos y dice si se ha podido. Nunca interrumpe: lo peor es perderlo al cerrar. */
export async function guardar(parte, clave) {
  try {
    await estado.anfitrion.guardar(parte, estado.datos[parte], clave);
    return 'Guardado.';
  } catch (error) {
    return 'No se ha podido guardar: se pierde al cerrar.';
  }
}
