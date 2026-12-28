import { analizarZona, relativizar } from '../nucleo/analisis.js';
import { comunidadDe, itpDe } from '../datos/comunidades.js';
import { REFERENCIAS_POR_DEFECTO } from '../datos/referencias.js';
import { identificador } from '../nucleo/texto.js';
import { zonaDeFila } from '../nucleo/zonas.js';
import { CIUDAD, nivelOficial, referenciasOficiales, valorOficial } from './ciudad.js';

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
  /** Barrio de la ciudad abierto en «Barrios», por su identificador. */
  barrio: null,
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

const sinVacios = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));

/** Datos externos de la zona: los que ha escrito el usuario sobre los de partida. */
export function referenciasDe(zona) {
  const { datos } = estado;
  const calles = deLaZona(datos.calles, zona, datos.zonas);
  const comunidad = comunidadDe(calles, estado.hoy);
  const propias = sinVacios(datos.referencias[zona.id]);
  const oficiales = referenciasOficiales(zona);
  const automaticas = datos.notariado.filter((n) => Number(n.em2) > 0 && identificador(n.zona) === zona.id);
  const apuntados = automaticas.concat(propias.notariado || []);
  // Lo que haya traído o escrito el usuario es de su código postal: manda sobre el dato del barrio
  const notariado = apuntados.length ? apuntados : oficiales.notariado || [];
  const deLaComunidad = comunidad ? { itp: comunidad.itp, ipv: datos.indices[comunidad.codigo] } : {};
  return { ...REFERENCIAS_POR_DEFECTO, ...oficiales, ...deLaComunidad, comunidad, ...propias, notariado };
}

/** Lo mismo para un barrio de la ciudad. Los costes que el usuario ha puesto en su zona valen también aquí. */
export function referenciasDelBarrio(barrio) {
  const deSuZona = estado.zona && !estado.ejemplo ? sinVacios(estado.datos.referencias[estado.zona.id]) : {};
  const costes = Object.fromEntries(['negociacion', 'gastos', 'itp', 'interes', 'anios', 'reforma'].filter((k) => deSuZona[k] != null).map((k) => [k, deSuZona[k]]));
  const itp = itpDe(CIUDAD.comunidad, estado.hoy);
  return { ...REFERENCIAS_POR_DEFECTO, itp, ipv: estado.datos.indices[CIUDAD.comunidad], ...costes, alquiler: barrio.alquiler, renta: barrio.renta };
}

/** Un dato de las notas del usuario, por vivienda; sin las que no lo tienen. */
const deLasNotas = (dato) => Object.fromEntries(Object.entries(estado.datos.notas).map(([k, n]) => [k, n && dato(n)]).filter(([, x]) => x));

/** El análisis de una zona, esté o no en pantalla. */
export function analisisDe(zona) {
  const { datos, hoy } = estado;
  const filas = deLaZona(datos.eventos, zona, datos.zonas);
  const referencias = referenciasDe(zona);
  return analizarZona({
    filas,
    zona,
    hoy,
    calles: deLaZona(datos.calles, zona, datos.zonas),
    poligonos: datos.poligonos[zona.id] || [],
    referencias,
    valorDeFuera: (v) => valorOficial(v, zona.municipio, referencias.negociacion),
    nivelDe: (v) => nivelOficial(v, zona.municipio),
    portales: deLasNotas((n) => Number(n.portal)),
    estados: deLasNotas((n) => n.reforma),
  });
}

/** Repite todo el cálculo de la zona actual: han cambiado sus avisos, sus calles o un portal. */
export function recalcular() {
  estado.analisis = analisisDe(estado.zona);
  emitir('analisis', estado.analisis);
}

/** Han cambiado solo los datos externos de la zona: las viviendas y sus valores son los mismos. */
export function actualizarReferencias() {
  if (!estado.analisis.modelo) return recalcular(); // sin modelo propio, el valor depende de ellos
  estado.analisis = relativizar(estado.analisis, referenciasDe(estado.zona));
  return emitir('analisis', estado.analisis);
}

export function elegirZona(id) {
  estado.zona = estado.datos.zonas.find((z) => z.id === id) || estado.datos.zonas[0] || null;
  estado.abierta = null;
  estado.analisis = estado.zona ? analisisDe(estado.zona) : null;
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
