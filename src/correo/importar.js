import { eventoAFila } from '../nucleo/eventos.js';
import { momentoLocal } from '../nucleo/fechas.js';
import { asignarZona, sumarZona } from '../nucleo/zonas.js';
import { PORTALES, leerCorreo } from '../portales/index.js';
import { htmlATexto } from './html.js';
import { leerMensaje } from './mensajes.js';

/** De mensajes de correo a filas del histórico. Lo usan la página y la línea de comandos. */

/** Descarta deprisa lo que no es de un portal, antes de decodificar nada. */
export function pareceDePortal(texto) {
  const fin = texto.search(/\r?\n\r?\n/);
  const de = texto.slice(0, fin < 0 ? undefined : fin).match(/^From:.*(?:\r?\n[ \t].*)*/im);
  return Boolean(de && PORTALES.some((p) => p.esSuyo(de[0])));
}

/**
 * @param {string[]} mensajes textos .eml completos
 * @param {import('../nucleo/zonas.js').Zona[]} zonas se amplía con las zonas nuevas que aparezcan
 * @returns {{filas: import('../nucleo/tipos.js').Fila[], zonasNuevas: string[], sinAnuncios: number, reenviados: number, ilegibles: number}}
 */
export function filasDeMensajes(mensajes, zonas) {
  const leidos = [];
  let sinAnuncios = 0;
  let reenviados = 0;
  let ilegibles = 0;
  for (const texto of mensajes) {
    try {
      const avisos = avisosDeMensaje(texto);
      leidos.push(...avisos);
      if (!avisos.length && estaReenviado(texto)) reenviados++;
      else if (!avisos.length) sinAnuncios++;
    } catch (error) {
      ilegibles++; // un correo dañado no debe impedir que se lean los demás
    }
  }
  return { ...filasDeAvisos(leidos, zonas), sinAnuncios, reenviados, ilegibles };
}

/**
 * Reparte los avisos entre las zonas. Una alerta que no se conocía crea la suya.
 *
 * @param {import('../nucleo/tipos.js').Aviso[]} avisos
 * @param {import('../nucleo/zonas.js').Zona[]} zonas se amplía
 */
export function filasDeAvisos(avisos, zonas) {
  const filas = [];
  const zonasNuevas = new Set();
  const pendientes = [];

  const apuntar = (aviso, zona) => {
    // Los barrios vistos en una alerta permiten asignar después los avisos de favoritos
    if (aviso.alerta && aviso.barrio && !aviso.dudoso) sumarZona(zonas, zona.nombre, { barrios: [aviso.barrio], municipio: aviso.municipio });
    filas.push(eventoAFila(aviso, '', zona.nombre));
  };

  for (const a of avisos) {
    let zona = asignarZona(a, zonas);
    if (!zona && a.alerta) {
      zona = sumarZona(zonas, a.alerta, { municipio: a.municipio, alertas: [a.alerta] });
      zonasNuevas.add(zona.nombre);
    }
    if (zona) apuntar(a, zona);
    else pendientes.push(a);
  }
  // Los de favoritos no llevan alerta: se reparten cuando ya se conocen los barrios de cada zona
  for (const a of pendientes) {
    const zona = asignarZona(a, zonas);
    if (zona) apuntar(a, zona);
  }
  return { filas, zonasNuevas: [...zonasNuevas] };
}

/** Lo manda otra persona, pero dentro cita a un portal: al reenviarlo se pierden los datos que se leen. */
function estaReenviado(texto) {
  return !pareceDePortal(texto) && PORTALES.some((p) => p.esSuyo(htmlATexto(leerMensaje(texto).cuerpo, () => '')));
}

/** Avisos de un mensaje .eml. */
export function avisosDeMensaje(texto) {
  const m = leerMensaje(texto);
  return m.fecha ? leerCorreo({ ...m, fecha: momentoLocal(m.fecha) }) : [];
}

/** Añade filas sin repetir las que ya están. Devuelve cuántas eran nuevas. */
export function unirFilas(existentes, nuevas) {
  const clave = (f) => [f.fecha, f.portal, f.id, f.tipo, f.precio, f.m2, f.dir, f.zona].map((x) => String(x == null ? '' : x)).join('|');
  const vistas = new Set(existentes.map(clave));
  let anadidas = 0;
  for (const f of nuevas) {
    if (vistas.has(clave(f))) continue;
    vistas.add(clave(f));
    existentes.push(f);
    anadidas++;
  }
  return anadidas;
}
