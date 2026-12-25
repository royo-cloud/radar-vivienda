import { COLUMNAS_CALLES } from '../fuentes/cartociudad.js';
import { COLUMNAS_NOTARIADO } from '../fuentes/notariado.js';
import { COLUMNAS } from '../nucleo/eventos.js';
import { esSi, numeroEscrito } from '../nucleo/texto.js';
import { sumarZona } from '../nucleo/zonas.js';

/**
 * La hoja de cálculo es la base de datos: cada pestaña es una tabla con cabecera
 * y el usuario puede leerla, filtrarla o corregirla. Las columnas se buscan por
 * nombre, así que se pueden mover.
 */

export const PESTANAS = {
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
export function hoja() {
  const activa = SpreadsheetApp.getActiveSpreadsheet();
  if (activa) return activa;
  const id = PropertiesService.getScriptProperties().getProperty('HOJA');
  if (!id) throw new Error('Este código tiene que estar dentro de una hoja de cálculo: Extensiones, Apps Script.');
  return SpreadsheetApp.openById(id);
}

/** Crea las pestañas que falten y añade las columnas nuevas de una versión posterior. */
export function prepararHoja() {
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
export function leerTabla(pestana) {
  const filas = pestana.getLastRow();
  if (!filas) return [];
  return pestana.getRange(1, 1, filas, pestana.getLastColumn()).getValues().map((f) => f.map(enTexto));
}

function enTexto(x) {
  if (x && typeof x.getTime === 'function') return Utilities.formatDate(x, 'Europe/Madrid', 'yyyy-MM-dd'); // celda con formato de fecha
  return typeof x === 'boolean' ? x : String(x);
}

/** Igual que `leerTabla`, pero como objetos con su número de fila en `_fila`. */
export function leerObjetos(pestana) {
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
export function anadirFilas(pestana, filas) {
  if (!filas.length) return;
  rango(pestana, pestana.getLastRow() + 1, 1, filas.length, filas[0].length).setNumberFormat('@').setValues(filas);
}

/** Objetos -> filas en el orden que tengan hoy las columnas de la pestaña. */
export function anadirObjetos(pestana, objetos) {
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

export function leerAjustes(libro) {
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
export function zonasActivas(libro) {
  const zonas = [];
  for (const r of leerObjetos(libro.getSheetByName('Zonas'))) {
    if (!esSi(r.activa) || !r.alerta) continue;
    const enLista = (texto) => String(texto || '').split(/[;,]/).map((x) => x.trim()).filter(Boolean);
    const zona = sumarZona(zonas, r.zona || r.alerta, { municipio: r.municipio, alertas: [r.alerta], barrios: enLista(r.barrios), cp: enLista(r.cp) });
    (zona.filas = zona.filas || []).push(r);
  }
  return zonas;
}
