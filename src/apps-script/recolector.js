import { comunidadDe } from '../datos/comunidades.js';
import { callesPorSituar, situarCalle } from '../fuentes/cartociudad.js';
import { resolver } from '../fuentes/consultas.js';
import { indiceDePrecios } from '../fuentes/ine.js';
import { codigosPostales, preciosEscriturados } from '../fuentes/notariado.js';
import { eventoAFila } from '../nucleo/eventos.js';
import { fechaEscrita } from '../nucleo/fechas.js';
import { esSi } from '../nucleo/texto.js';
import { asignarZona } from '../nucleo/zonas.js';
import { PORTALES, alertaDeCorreo, leerCorreo } from '../portales/index.js';
import { anadirFilas, anadirObjetos, hoja, leerAjustes, leerObjetos, leerTabla, prepararHoja, zonasActivas } from './hoja.js';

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
export function onOpen() {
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
export function instalar() {
  prepararHoja();
  parar();
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('buscarAlertas').timeBased().everyDays(1).create();
  const nuevas = buscarAlertas();
  avisar(`Listo. ${nuevas.length ? `Alertas encontradas: ${nuevas.join(', ')}.` : 'No hay alertas de venta nuevas.'} Marca la casilla «activa» de las que quieras seguir en la pestaña «Zonas».`);
}

/** Quita la lectura automática. El histórico se queda en la hoja. */
export function parar() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
}

/** Muestra la aplicación encima de la hoja. */
export function abrirRadar() {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutputFromFile('Radar').setWidth(1400).setHeight(900), 'Radar de vivienda');
}

/** La misma aplicación en una dirección propia, si la publicas como aplicación web (docs/instalacion.md). */
export function doGet() {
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
export function buscarAlertas() {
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
export function sincronizar() {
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
  avisar(`${filas.length} avisos nuevos. ${cola.length > hechos.length ? `Quedan ${cola.length - hechos.length} correos: se leerán en las próximas horas.` : 'Todo leído.'}`);
  return cola.length - hechos.length;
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
export function leerDatos() {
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
export function guardarDato(parte, clave, json) {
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
