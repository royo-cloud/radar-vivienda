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
 * @param {import('../nucleo/tipos.js').Aviso[]} [deAntes] los que en la tanda anterior se quedaron sin zona
 * @returns {{filas: import('../nucleo/tipos.js').Fila[], zonasNuevas: string[], sinZona: import('../nucleo/tipos.js').Aviso[], sinAnuncios: number, reenviados: number, ilegibles: number}}
 */
export function filasDeMensajes(mensajes, zonas, deAntes = []) {
  const filas = [];
  const zonasNuevas = new Set();
  const pendientes = deAntes.slice();
  const sinZona = [];
  let sinAnuncios = 0;
  let reenviados = 0;
  let ilegibles = 0;

  const apuntar = (evento, zona) => {
    // Los barrios vistos en una alerta permiten asignar después los avisos de favoritos
    if (evento.alerta && evento.barrio && !evento.dudoso) sumarZona(zonas, zona.nombre, { barrios: [evento.barrio], municipio: evento.municipio });
    filas.push(eventoAFila(evento, '', zona.nombre));
  };

  for (const texto of mensajes) {
    let eventos;
    try {
      eventos = avisosDeMensaje(texto);
    } catch (error) {
      ilegibles++; // un correo dañado no debe impedir que se lean los demás
      continue;
    }
    if (!eventos.length && estaReenviado(texto)) reenviados++;
    else if (!eventos.length) sinAnuncios++;
    for (const e of eventos) {
      let zona = asignarZona(e, zonas);
      if (!zona && e.alerta) {
        zona = sumarZona(zonas, e.alerta, { municipio: e.municipio, alertas: [e.alerta] });
        zonasNuevas.add(zona.nombre);
      }
      if (zona) apuntar(e, zona);
      else pendientes.push(e);
    }
  }
  // Los de favoritos no llevan alerta: se reparten cuando ya se conocen los barrios de cada zona
  for (const e of pendientes) {
    const zona = asignarZona(e, zonas);
    if (zona) apuntar(e, zona);
    else sinZona.push(e);
  }
  return { filas, zonasNuevas: [...zonasNuevas], sinZona, sinAnuncios, reenviados, ilegibles };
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
