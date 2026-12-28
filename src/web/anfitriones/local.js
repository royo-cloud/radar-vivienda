import { importarArchivos } from '../../correo/archivos.js';
import { callesPorSituar, situarCalle } from '../../fuentes/cartociudad.js';
import { resolverAsincrono } from '../../fuentes/consultas.js';
import { indiceDePrecios } from '../../fuentes/ine.js';
import { codigosPostales, preciosEscriturados } from '../../fuentes/notariado.js';
import { tablaAObjetos } from '../../nucleo/eventos.js';
import { fechaLocal } from '../../nucleo/fechas.js';
import { zonaDeFila } from '../../nucleo/zonas.js';
import { leerContornos } from '../contornos.js';
import { $ } from '../dom.js';
import { actualizarReferencias, datosVacios, elegirZona, emitir, estado, guardar, referenciasDe } from '../estado.js';
import { cuantos, num } from '../formato.js';

/**
 * Anfitrión «local»: la página abierta en un navegador, desde un archivo o desde
 * una web estática. Los datos viven en el navegador (IndexedDB) y no se envían a
 * ninguna parte; solo se consulta a fuentes oficiales cuando el usuario lo pide.
 */

const ALMACEN = 'partes';
const PARTES = ['zonas', 'eventos', 'calles', 'notariado', 'indices', 'notas', 'referencias', 'poligonos', 'fincas'];
const PAUSA = 250;
/** Una consulta que falla se deja para otra vez; tres seguidas es que el servicio no contesta. */
const FALLOS_SEGUIDOS = 3;

/**
 * Base de datos del navegador. Una página creada por la línea de comandos usa la
 * suya, para que dos archivos con datos distintos no se mezclen.
 */
let base = 'radar-vivienda';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function abrirBase() {
  return new Promise((bien, mal) => {
    const peticion = indexedDB.open(base, 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore(ALMACEN);
    peticion.onsuccess = () => bien(peticion.result);
    peticion.onerror = () => mal(peticion.error);
  });
}

async function conAlmacen(modo, operar) {
  const abierta = await abrirBase();
  return new Promise((bien, mal) => {
    const transaccion = abierta.transaction(ALMACEN, modo);
    const peticion = operar(transaccion.objectStore(ALMACEN));
    transaccion.oncomplete = () => {
      abierta.close();
      bien(peticion.result);
    };
    transaccion.onerror = () => mal(transaccion.error);
  });
}

/** Datos escritos dentro de la propia página: la demostración o los que incluye la línea de comandos. */
function incrustados(id) {
  const e = $(id);
  if (!e || !e.textContent.trim()) return null;
  const { columnas, eventos, ...resto } = JSON.parse(e.textContent);
  return { ...resto, eventos: tablaAObjetos([columnas, ...eventos]) };
}

async function leerGuardados() {
  const guardados = datosVacios();
  try {
    for (const parte of PARTES) {
      const valor = await conAlmacen('readonly', (a) => a.get(parte));
      if (valor) guardados[parte] = valor;
    }
  } catch (error) {
    // Sin almacenamiento (navegación privada, algunos visores) se trabaja en memoria
  }
  return guardados;
}

/** La ciudad inventada. */
export function datosDeEjemplo() {
  const { hoy, ...demo } = incrustados('datos-demo') || {};
  return { datos: { ...datosVacios(), ...demo }, ejemplo: true, hoy: hoy || fechaLocal(new Date()) };
}

/** Los avisos son los de la página; lo demás (notas, costes, calles situadas aquí) se guardó en el navegador. */
function completarIncluidos({ zonas, eventos, calles }, guardados) {
  const clave = (c) => `${c.zona}|${c.municipio}|${c.clave}`;
  const incluidas = new Set(calles.map(clave));
  return { ...guardados, zonas, eventos, calles: calles.concat(guardados.calles.filter((c) => !incluidas.has(clave(c)))) };
}

export const anfitrionLocal = {
  id: 'local',
  red: true,
  zonasEditables: true,

  async cargar() {
    const hoyReal = fechaLocal(new Date());
    const incluidos = incrustados('datos-incluidos');
    if (incluidos) {
      base += `:${location.pathname}`;
      anfitrionLocal.zonasEditables = false;
      return { datos: completarIncluidos(incluidos, await leerGuardados()), ejemplo: false, hoy: hoyReal };
    }
    const guardados = await leerGuardados();
    return guardados.eventos.length ? { datos: guardados, ejemplo: false, hoy: hoyReal } : datosDeEjemplo();
  },

  async guardar(parte, valor) {
    if (estado.ejemplo) throw new Error('la demostración no se guarda');
    await conAlmacen('readwrite', (a) => a.put(JSON.parse(JSON.stringify(valor)), parte));
  },

  vaciar: () => conAlmacen('readwrite', (a) => a.clear()),

  async descargar(nombre, contenido, tipo) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const enlace = Object.assign(document.createElement('a'), { href: url, download: nombre });
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },

  async pedirJson(url) {
    const respuesta = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    await esperar(PAUSA);
    return respuesta.json();
  },

  iniciarConexion(contenedor) {
    const conCarga = anfitrionLocal.zonasEditables;
    pintarConexion(contenedor, { titulo: 'Añadir correos', carga: conCarga ? ZONA_DE_CARGA : DESDE_LA_ORDEN, conCarga, fuentes: 'Solo cuando pulsas, y solo se envía esto', sitio: 'de este navegador' });
  },
};

/**
 * Lo que es igual en el navegador y en el programa: añadir archivos, completar la zona con
 * fuentes oficiales y borrarlo todo.
 *
 * @param {HTMLElement} contenedor
 * @param {{titulo: string, carga: string, conCarga: boolean, fuentes: string, sitio: string}} textos
 */
export function pintarConexion(contenedor, { titulo, carga, conCarga, fuentes, sitio }) {
  contenedor.innerHTML = `<h3>${titulo}</h3>
      ${carga}
      <h3>Completar la zona con fuentes oficiales</h3>
      <p>${fuentes}: al IGN, el nombre de las calles y su municipio; al INE, nada tuyo; al Notariado, los códigos postales y el municipio.</p>
      <div class="acciones"><button id="situar">Situar las calles (IGN)</button><button id="traer-ine">Traer el índice de precios (INE)</button></div>
      <label class="casilla"><input type="checkbox" id="notariado-acepto">Acepto las condiciones del Notariado: uso personal, sin fines comerciales y sin difundir sus datos. Se consulta la capa de su mapa, que no es un servicio pensado para programas y puede cerrarse</label>
      <div class="acciones"><button id="traer-notariado" disabled>Traer los precios escriturados</button></div>
      <p class="mensaje" id="fuentes-mensaje" aria-live="polite"></p>
      <details><summary>Más opciones</summary>
      <label>Contornos de barrio para el mapa (GeoJSON)<input type="file" id="poligonos" accept=".geojson,.json"></label>
      <div class="acciones"><button id="vaciar">Borrar mis datos ${sitio}</button><button id="vaciar-confirmar" class="peligro" hidden>Sí, borrarlos</button></div>
      <p class="mensaje" id="vaciar-mensaje" aria-live="polite"></p></details>`;

  if (conCarga) prepararCarga();
  $('situar').onclick = () => conMensaje('situar', situarYPintar);
  $('traer-ine').onclick = () => conMensaje('traer-ine', () => traerIndice(estado.zona));
  $('notariado-acepto').onchange = (e) => ($('traer-notariado').disabled = !e.target.checked);
  $('traer-notariado').onclick = () => conMensaje('traer-notariado', traerNotariado);
  $('poligonos').onchange = cargarPoligonos;
  $('vaciar').onclick = () => ($('vaciar-confirmar').hidden = false);
  $('vaciar-confirmar').onclick = vaciar;
}

export const RECUADRO_DE_CARGA = `<label class="soltar" id="soltar">Elegir o arrastrar archivos<input id="archivos" type="file" multiple></label>
      <p class="mensaje" id="archivos-mensaje" aria-live="polite"></p>`;
const ZONA_DE_CARGA = `<p>Suelta aquí tus alertas: el <code>.zip</code> de Google Takeout, una copia del buzón (<code>.mbox</code>) o correos sueltos (<code>.eml</code>). También el histórico en <code>.csv</code> o una copia de seguridad. Se leen en tu navegador y no se envían a ningún sitio.</p>
      ${RECUADRO_DE_CARGA}
      <details id="como-sacarlos"><summary>Cómo sacar los correos de Gmail</summary>
      <p><strong>Para probar, uno solo.</strong> En un ordenador, abre una alerta de idealista o Fotocasa, pulsa los tres puntos de arriba a la derecha del mensaje y elige «Descargar mensaje». Sale un <code>.eml</code>.</p>
      <p><strong>Todas.</strong> Ponles una etiqueta. En <a href="https://takeout.google.com" target="_blank" rel="noopener noreferrer">Google Takeout</a> deja marcado solo Correo y, dentro, solo esa etiqueta. Google te manda un <code>.zip</code>: tráelo sin descomprimir.</p>
      <p>Con Outlook, Apple Mail o Thunderbird, <a href="https://github.com/royo-cloud/radar-vivienda/blob/main/docs/instalacion.md#página-con-una-copia-del-correo" target="_blank" rel="noopener noreferrer">sigue estos pasos</a>. Esta página no entra en tu correo; para que se lea solo está <a href="https://github.com/royo-cloud/radar-vivienda/blob/main/docs/instalacion.md#programa-para-windows-y-mac" target="_blank" rel="noopener noreferrer">el programa</a>.</p></details>`;
const DESDE_LA_ORDEN = '<p>Esta página la ha creado la línea de comandos con tus correos dentro. Para añadir más, repite <code>importar</code> con la misma carpeta.</p>';

function prepararCarga() {
  const zona = $('soltar');
  // Se puede soltar en cualquier parte: fuera del recuadro, el navegador cambiaría la página por el archivo
  for (const e of ['dragover', 'dragleave', 'drop']) {
    addEventListener(e, (ev) => {
      if (ev.target.closest && ev.target.closest('input:not([type=file])')) return; // arrastrar texto a un campo
      ev.preventDefault();
      zona.classList.toggle('encima', e === 'dragover');
      if (e !== 'drop') return;
      irALaCarga();
      recibir([...ev.dataTransfer.files]);
    });
  }
  $('archivos').onchange = (e) => recibir([...e.target.files]).then(() => (e.target.value = ''));
  if ($('como-sacarlos')) $('como-sacarlos').open = estado.ejemplo;
  $('aviso-ejemplo').querySelector('a[href="#datos"]').onclick = (e) => {
    e.preventDefault();
    irALaCarga();
  };
}

/** En un móvil, el recuadro queda por debajo de lo que se ve al abrir «Datos». */
function irALaCarga() {
  const mostrar = () => $('conexion').scrollIntoView({ block: 'start' });
  if (location.hash === '#datos') return mostrar();
  addEventListener('hashchange', mostrar, { once: true });
  location.hash = 'datos';
}

const SIN_ARCHIVO = 'Eso no es un archivo. Un correo no se puede arrastrar desde Gmail: descárgalo antes, en los tres puntos del mensaje, «Descargar mensaje».';
const explicar = () => $('como-sacarlos') && ($('como-sacarlos').open = true);

/** Pase lo que pase, la página dice qué ha ocurrido. */
async function recibir(archivos) {
  const salida = $('archivos-mensaje');
  if (!archivos.length) {
    salida.textContent = SIN_ARCHIVO;
    explicar();
    return;
  }
  try {
    await sumar(archivos, salida);
  } catch (error) {
    salida.textContent = `No se han podido leer (${error.message}).`;
  }
}

async function sumar(archivos, salida) {
  salida.textContent = 'Leyendo…';
  // Los datos propios sustituyen a la demostración, pero solo si traen algo
  const datos = estado.ejemplo ? datosVacios() : estado.datos;
  const r = await importarArchivos(archivos.map((a) => ({ nombre: a.name, blob: a })), datos, (t) => (salida.textContent = t));
  const partes = [r.nuevos ? `${cuantos(r.nuevos, 'aviso nuevo', 'avisos nuevos')}.` : 'Ningún aviso nuevo.'];
  if (r.zonasNuevas.length) partes.push(`${r.zonasNuevas.length === 1 ? 'Zona nueva' : 'Zonas nuevas'}: ${r.zonasNuevas.join(', ')}.`);
  if (r.sinAnuncios) partes.push(r.sinAnuncios === 1 ? 'Un correo no trae anuncios de venta.' : `${num(r.sinAnuncios)} correos no traen anuncios de venta.`);
  if (r.ilegibles) partes.push(r.ilegibles === 1 ? 'Un correo está dañado y se ha saltado.' : `${num(r.ilegibles)} correos están dañados y se han saltado.`);
  if (r.reenviados) partes.push(`${r.reenviados === 1 ? 'Un correo está reenviado' : `${num(r.reenviados)} correos están reenviados`} y así no se puede leer: hace falta el original.`);
  for (const f of r.fallidos) partes.push(`No se ha leído ${f}.`);
  if (!r.nuevos && estado.ejemplo) {
    partes.push('Sigues viendo la ciudad inventada.');
    explicar();
  }
  if (r.nuevos) {
    const estrena = estado.ejemplo;
    Object.assign(estado, { datos, ejemplo: false, hoy: fechaLocal(new Date()) });
    const guardado = await Promise.all(PARTES.map((p) => guardar(p)));
    if (guardado.some((g) => g !== 'Guardado.')) partes.push('Este navegador no deja guardarlos: se pierden al cerrar.');
    emitir('datos');
    elegirZona(estrena || !estado.zona ? datos.zonas[0].id : estado.zona.id);
    if (estrena && !datos.calles.length) partes.push('Pulsa «Situar las calles» para verlas en el mapa.');
  }
  salida.textContent = partes.join(' ');
}

/** Ejecuta una consulta externa, con el botón desactivado y el resultado a la vista. */
async function conMensaje(boton, tarea) {
  const salida = $('fuentes-mensaje');
  if (estado.ejemplo) {
    salida.textContent = 'La ciudad de la demostración no existe: carga primero tus correos.';
    return;
  }
  $(boton).disabled = true;
  try {
    salida.textContent = await tarea((t) => (salida.textContent = t));
  } catch (error) {
    salida.textContent = `No ha respondido (${error.message}). Prueba más tarde.`;
  }
  $(boton).disabled = false;
}

async function situarYPintar(avisar) {
  const zona = estado.zona.id;
  try {
    const r = await situarCalles(estado.zona, avisar);
    return r.total ? `${r.bien} de ${r.total} situadas.` : 'Todas las calles de la zona están ya consultadas.';
  } finally {
    elegirZona(zona);
  }
}

/** Pregunta por las calles de una zona que aún no se han consultado. @returns {Promise<{bien: number, total: number}>} */
export async function situarCalles(zona, avisar) {
  const { datos } = estado;
  const filas = datos.eventos.filter((f) => zonaDeFila(f, datos.zonas) === zona).map((f) => ({ ...f, zona: zona.nombre, municipio: f.municipio || zona.municipio }));
  const pendientes = callesPorSituar(filas, datos.calles);
  if (!pendientes.length) return { bien: 0, total: 0 };
  let [bien, fallos] = [0, 0];
  try {
    for (const [i, calle] of pendientes.entries()) {
      avisar(`Situando ${i + 1} de ${pendientes.length}: ${calle.dir}…`);
      try {
        const fila = await resolverAsincrono(situarCalle(calle), estado.anfitrion.pedirJson);
        datos.calles.push(fila);
        if (fila.lat) bien++;
        fallos = 0;
      } catch (error) {
        if (++fallos === FALLOS_SEGUIDOS) throw error;
      }
    }
  } finally {
    // Lo conseguido se conserva aunque se corte a medias
    await guardar('calles');
  }
  return { bien, total: pendientes.length };
}

export async function traerIndice(zona) {
  const { comunidad } = referenciasDe(zona);
  if (!comunidad) return 'Sitúa antes las calles: así se sabe en qué comunidad está la zona.';
  const ipv = await resolverAsincrono(indiceDePrecios(comunidad.ine), estado.anfitrion.pedirJson);
  if (!ipv.length) return `El INE no publica este índice para ${comunidad.nombre}.`;
  estado.datos.indices[comunidad.codigo] = ipv;
  await guardar('indices');
  actualizarReferencias();
  return `Índice de ${comunidad.nombre}: ${ipv.length} trimestres.`;
}

async function traerNotariado() {
  const { datos, zona, hoy } = estado;
  const cps = codigosPostales(datos.calles.filter((c) => zonaDeFila(c, datos.zonas) === zona));
  if (!cps.length) return 'Sitúa antes las calles: hacen falta los códigos postales de la zona.';
  const filas = await resolverAsincrono(preciosEscriturados({ zona: zona.nombre, cps, municipio: zona.municipio, hoy }), estado.anfitrion.pedirJson);
  if (!filas.length) return `Sin datos para ${cps.join(', ')}: el Notariado no publica zonas con muy pocas ventas.`;
  datos.notariado = datos.notariado.filter((n) => n.zona !== zona.nombre).concat(filas);
  await guardar('notariado');
  actualizarReferencias();
  emitir('datos');
  return `Precios escriturados de ${cps.join(', ')}.`;
}

async function cargarPoligonos(e) {
  const salida = $('vaciar-mensaje');
  try {
    const todos = leerContornos(await e.target.files[0].text());
    estado.datos.poligonos[estado.zona.id] = todos;
    await guardar('poligonos');
    elegirZona(estado.zona.id);
    salida.textContent = `${cuantos(todos.length, 'contorno añadido', 'contornos añadidos')}.`;
  } catch (error) {
    salida.textContent = `Ese archivo ${error instanceof SyntaxError ? 'no es un GeoJSON' : error.message}.`;
  }
}

async function vaciar() {
  try {
    await estado.anfitrion.vaciar();
  } catch (error) {
    $('vaciar-mensaje').textContent = `No se han podido borrar (${error.message}).`;
    return;
  }
  emitir('vaciar');
  location.hash = '';
  location.reload();
}
