import { htmlATexto } from '../correo/html.js';
import { fotocasa } from './fotocasa.js';
import { idealista } from './idealista.js';

/**
 * Portales que se saben leer. Para añadir uno: escribe su módulo con el mismo
 * contrato, ponlo en esta lista y añade una prueba con un correo inventado.
 * Guía paso a paso en docs/portales.md.
 */
export const PORTALES = [idealista, fotocasa];

export function portalPorId(id) {
  return PORTALES.find((p) => p.id === id) || null;
}

/** HTML -> texto, con las marcas de enlace de todos los portales. */
export function textoDeCorreo(html) {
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
export function alertaDeCorreo({ de, asunto, cuerpo }) {
  const portal = portalDe(de);
  return portal ? portal.alertaDe({ asunto, texto: textoDeCorreo(cuerpo) }) : null;
}

/**
 * Avisos que contiene un correo; lista vacía si no es de un portal conocido.
 *
 * @param {{de: string, asunto: string, fecha: string, cuerpo: string}} correo `cuerpo` es su HTML
 * @returns {import('../nucleo/tipos.js').Aviso[]}
 */
export function leerCorreo({ de, asunto, fecha, cuerpo }) {
  const portal = portalDe(de);
  if (!portal) return [];
  const leer = (html) => portal.leer({ asunto, fecha, texto: textoDeCorreo(html) });
  const avisos = leer(cuerpo);
  // Un salto en el código HTML puede separar dos líneas o partir una: vale la lectura que entienda más fichas
  const seguido = leer(cuerpo.replace(/\s*\n\s*/g, ' '));
  return seguido.length > avisos.length ? seguido : avisos;
}
