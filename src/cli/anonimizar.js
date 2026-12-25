import { sinNumero } from '../nucleo/calles.js';
import { mismoTexto } from '../nucleo/texto.js';
import { RE_VIA, leerLugar } from '../portales/comun.js';

/**
 * Prepara un correo que se lee mal para poder enseñarlo en una incidencia:
 * conserva la forma, que es lo que hace falta para arreglar el lector, y cambia
 * lo que identifica a alguien. Es una ayuda, no una garantía: hay que revisarlo.
 *
 * @param {string} texto
 * @param {object} [opciones]
 * @param {object[]} [opciones.avisos] lo que se ha entendido del correo
 * @param {string[]} [opciones.ocultar] palabras que hay que tapar además
 */
export function anonimizar(texto, { avisos = [], ocultar = [] } = {}) {
  const cambios = [...nombresPropios(texto, avisos), ...ocultar.map((x) => [x, '…'])]
    // Primero los más largos: «Pisos Puerto Quimera» antes que «Puerto Quimera»
    .sort((a, b) => b[0].length - a[0].length);
  const tapado = cambios.reduce((t, [nombre, generico]) => t.replace(palabraEntera(nombre), generico), texto);
  return ocultarCalles(tapado)
    .replace(/https?:\/\/\S+/g, 'https://…')
    // Enlaces de Fotocasa: llevan el municipio; el último tramo («terraza-ascensor») sí hace falta
    .replace(/(\/es\/\w+\/)[^\s⟧"]*?(\/[^/\s⟧"]+\/\d+\/d)\b/g, '$1vivienda/municipio$2')
    // Los remitentes de los portales se dejan: dicen qué lector toca arreglar
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (c) => (/@([\w-]+\.)*(idealista\.com|fotocasa\.es)$/i.test(c) ? c : 'alguien@example.com'))
    .replace(/(?:\+34[ .-]?)?\b[6789]\d{2}[ .-]?\d{3}[ .-]?\d{3}\b/g, (n) => (/^\d{9}$/.test(n) ? '900000000' : '600 000 000'))
    .replace(/\d{7,}/g, '900000000')
    .replace(RE_SALUDO, '$1:')
    .replace(/\bNombre(?:\s+\p{Lu}[\p{L}'-]+)+/gu, 'Nombre'); // y sus apellidos
}

const RE_SALUDO = /^(\s*(?:hola|buenos días|buenas tardes|estimad[oa])\b)([^\n]*)/gim;
/** «Piso en Calle X, 5, Barrio, Municipio» y «piso · Calle X, Municipio», aunque debajo no se entienda el precio. */
const RE_LUGAR = /^(?!Asunto:).{0,60}?(?: en | · )([^\n€|·]+,[^\n€|·]+)$/gm;

const palabraEntera = (s) => new RegExp(`(?<![\\p{L}\\d])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'giu');

/** Cada nombre distinto recibe una letra: se ve qué se repite sin ver qué es. */
function nombresPropios(texto, avisos) {
  const lugares = [...avisos, ...[...texto.matchAll(RE_LUGAR)].map((m) => leerLugar(m[1].trim()))];
  const alertas = [
    ...avisos.map((a) => a.alerta),
    ...[...texto.matchAll(/b[úu]squeda: (.+?)!?$/gm)].map((m) => m[1]),
    ...[...texto.matchAll(/Resumen de tu búsqueda\n(.+?) (?:Venta|Alquiler)\b/g)].map((m) => m[1]),
  ];
  const lectores = [...texto.matchAll(RE_SALUDO)].flatMap((m) => m[2].match(/\p{Lu}[\p{L}'-]+/gu) || []);
  const via = (dir) => (dir.match(RE_VIA) || ['Calle'])[0];
  return [
    ...conLetra(alertas, () => 'Alerta'),
    ...conLetra(lugares.map((l) => l.dir && sinNumero(l.dir)), via),
    ...conLetra(lugares.map((l) => l.barrio), () => 'Barrio'),
    ...conLetra(lugares.map((l) => l.municipio), () => 'Municipio'),
    ...lectores.map((n) => [n, 'Nombre']),
  ];
}

const letra = (i) => String.fromCharCode(65 + (i % 26));

function conLetra(nombres, generico) {
  const distintos = nombres.filter((n, i) => n && nombres.findIndex((m) => m && mismoTexto(m, n)) === i);
  return distintos.map((n, i) => [n, `${generico(n)} ${letra(i)}`]);
}

/** Las demás calles que nombre el texto, y todos los números de portal. */
function ocultarCalles(texto) {
  const vistas = [];
  const calle = new RegExp(`(?<![\\p{L}\\d])(${RE_VIA.source.slice(1)})\\s+([^,.\\n"⟧€]+)((?:,\\s*\\d+\\w?)?)`, 'giu');
  return texto.replace(calle, (todo, via, ...resto) => {
    const [nombre, numero] = resto.slice(-4);
    // «El precio ronda los…» no es una calle: su nombre empieza por mayúscula
    if (!/^(?:(?:del?|la|las|los|el|do|da|dels?|els?)\s+)*\p{Lu}/u.test(nombre)) return todo;
    if (!/^[A-Z]$/.test(nombre) && !vistas.includes(nombre)) vistas.push(nombre);
    const suya = /^[A-Z]$/.test(nombre) ? nombre : letra(25 - vistas.indexOf(nombre));
    return `${via} ${suya}${numero ? ', 1' : ''}`;
  });
}
