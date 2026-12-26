import { mismoTexto } from '../nucleo/texto.js';
import { completarZonas } from '../nucleo/zonas.js';
import { CIUDAD } from './ciudad.js';
import { $, esc, ponerValor, valorDe } from './dom.js';
import { elegirZona, emitir, escuchar, estado } from './estado.js';
import { cuantos, fecha } from './formato.js';
import { iniciarMapa, pintarMapa } from './mapa.js';
import { CAMPOS_ANTICIPAR, iniciarAnticipar, pintarAnticipar } from './vistas/anticipar.js';
import { CAMPOS_BARRIOS, abrir as abrirBarrio, iniciarBarrios, pintarBarrios, redibujarBarrios, resumenDeCiudad } from './vistas/barrios.js';
import { iniciarDatos, pintarDatos } from './vistas/datos.js';
import { pintarFicha, pintarGraficoDeFicha } from './vistas/ficha.js';
import { FILTROS, iniciarLista, pintarLista } from './vistas/lista.js';
import { pintarMercado } from './vistas/mercado.js';
import { pintarMetodo } from './vistas/metodo.js';
import { CAMPOS_TASAR, iniciarTasar, pintarTasar, tasarEnBarrio, tasarVivienda } from './vistas/tasar.js';

/** Arranque y navegación. */

let recienAbierta = false;
const VISTAS = {
  anticipar: pintarAnticipar,
  barrios: pintarBarrios,
  mapa: () => {
    pintarLista();
    if (!estado.abierta) return;
    pintarFicha();
    // Con el teclado o un lector de pantalla se sigue leyendo donde ha aparecido la ficha
    if (recienAbierta) $('ficha').focus({ preventScroll: true });
    recienAbierta = false;
  },
  mercado: pintarMercado,
  tasar: pintarTasar,
  datos: pintarDatos,
  metodo: pintarMetodo,
};
/** Lo que depende del ancho de la ventana. Repintar la vista entera borraría lo que se está escribiendo. */
const AL_REDIMENSIONAR = {
  barrios: redibujarBarrios,
  mapa: () => {
    pintarMapa();
    pintarGraficoDeFicha();
  },
  mercado: pintarMercado,
};
const RECUERDO = 'radar-vivienda:vista';

/** Las que tienen algo que enseñar sin ningún anuncio. */
const SIN_ANUNCIOS = ['barrios', 'tasar', 'datos', 'metodo'];

function pintarVista() {
  // «#barrios/sol» abre un barrio: se puede guardar o mandar
  const [pedida, detalle] = location.hash.slice(1).split('/');
  estado.vista = VISTAS[pedida] ? pedida : 'anticipar';
  for (const v of Object.keys(VISTAS)) $(`vista-${v}`).hidden = v !== estado.vista;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${estado.vista}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  pintarCabecera();
  if (estado.analisis || SIN_ANUNCIOS.includes(estado.vista)) VISTAS[estado.vista]();
  if (estado.vista === 'barrios' && detalle && detalle !== estado.barrio) abrirBarrio(detalle);
}

function irA(vista) {
  if (location.hash !== `#${vista}`) location.hash = vista; // al cambiar, se pinta sola
  if (estado.vista === vista) pintarVista();
}

function pintarCabecera() {
  const { datos, zona, analisis, ejemplo, hoy } = estado;
  $('zona').innerHTML = datos.zonas.map((z) => `<option value="${esc(z.id)}">${esc(z.nombre)}</option>`).join('');
  if (zona) $('zona').value = zona.id;
  $('zona').parentElement.hidden = datos.zonas.length < 2 || estado.vista === 'barrios';
  // Los barrios son los de una ciudad: a quien sigue otra no le dicen nada
  document.querySelector('nav a[href="#barrios"]').hidden = !ejemplo && !datos.zonas.some((z) => mismoTexto(z.municipio, CIUDAD.municipio));
  $('aviso-ejemplo').hidden = !ejemplo || estado.vista === 'barrios'; // los barrios son de verdad
  if (estado.vista === 'barrios') {
    $('resumen').textContent = resumenDeCiudad();
    return;
  }
  if (!analisis || !analisis.viviendas.length) {
    $('resumen').textContent = 'Todavía no hay avisos en esta zona.';
    return;
  }
  const inicio = analisis.viviendas.reduce((m, v) => (v.inicio < m ? v.inicio : m), '9999');
  const fin = analisis.viviendas.reduce((m, v) => (v.fin > m ? v.fin : m), '');
  $('resumen').textContent = `${cuantos(analisis.viviendas.length, 'vivienda')} detrás de ${cuantos(analisis.historico.anuncios.length, 'anuncio')}, del ${fecha(inicio, hoy)}${fin === inicio ? '' : ` al ${fecha(fin, hoy)}`}`;
}

function abrir(clave) {
  estado.abierta = clave;
  recienAbierta = true;
  $('lista-panel').hidden = true;
  $('ficha').hidden = false;
  irA('mapa');
  $('ficha').scrollTop = 0;
  if (matchMedia('(max-width: 860px)').matches) $('ficha').scrollIntoView({ block: 'start' });
}

function cerrar() {
  const clave = estado.abierta;
  const desdeLaFicha = $('ficha').contains(document.activeElement);
  estado.abierta = null;
  $('lista-panel').hidden = false;
  $('ficha').hidden = true;
  pintarMapa();
  const enLaLista = desdeLaFicha && $('lista').querySelector(`[data-abrir="${CSS.escape(clave)}"]`);
  if (enLaLista) enLaLista.focus();
}

/** Recuerda filtros, zona y vista en este navegador. Es una comodidad: si falla, no pasa nada. */
let seRecuerda = true;
function recordar() {
  if (!seRecuerda) return;
  try {
    const campos = Object.fromEntries([...FILTROS, ...CAMPOS_ANTICIPAR, ...CAMPOS_TASAR, ...CAMPOS_BARRIOS].map((id) => [id, valorDe(id)]));
    localStorage.setItem(RECUERDO, JSON.stringify({ campos, zona: estado.zona && estado.zona.id, ejemplo: estado.ejemplo }));
  } catch (error) {
    // Sin almacenamiento local
  }
}
function recuperar() {
  try {
    return JSON.parse(localStorage.getItem(RECUERDO)) || {};
  } catch (error) {
    return {};
  }
}

/** Al borrar los datos se borra también esto, y no se vuelve a escribir al salir. */
function olvidar() {
  seRecuerda = false;
  try {
    localStorage.removeItem(RECUERDO);
  } catch (error) {
    // Sin almacenamiento local
  }
}

/** Globo de ayuda de puntos y gráficos. */
function iniciarAyuda() {
  const globo = $('ayuda');
  document.addEventListener('pointerover', (e) => {
    const con = e.target.closest && e.target.closest('[data-ayuda]');
    globo.hidden = !con;
    if (!con) return;
    globo.textContent = con.dataset.ayuda;
    globo.style.left = `${Math.max(8, Math.min(innerWidth - globo.offsetWidth - 8, e.clientX + 14))}px`;
    globo.style.top = `${Math.min(innerHeight - globo.offsetHeight - 8, e.clientY + 16)}px`;
  });
}

/** @param {object} anfitrion quien guarda, descarga y da los datos; ver docs/arquitectura.md */
export async function arrancar(anfitrion) {
  estado.anfitrion = anfitrion;
  try {
    Object.assign(estado, await anfitrion.cargar());
  } catch (error) {
    $('resumen').textContent = `No se han podido cargar los datos: ${error.message}`;
    return;
  }
  completarZonas(estado.datos);
  iniciarAnticipar();
  iniciarBarrios();
  iniciarMapa();
  iniciarLista();
  iniciarTasar();
  iniciarDatos();
  iniciarAyuda();

  // Después de las vistas: cuando se pinta, sus formularios ya conocen la zona
  escuchar('zona', () => {
    $('lista-panel').hidden = false;
    $('ficha').hidden = true;
    pintarVista();
  });
  escuchar('analisis', pintarVista);
  escuchar('datos', () => {
    pintarCabecera();
    if (estado.vista === 'datos') pintarDatos();
  });
  escuchar('abrir', abrir);
  escuchar('cerrar', cerrar);
  escuchar('vaciar', olvidar);
  escuchar('tasar', (clave) => {
    tasarVivienda(clave);
    irA('tasar');
    scrollTo(0, 0);
  });
  escuchar('tasar-en', (barrio) => {
    tasarEnBarrio(barrio);
    irA('tasar');
    scrollTo(0, 0);
  });

  const recuerdo = recuperar();
  const mismo = recuerdo.ejemplo === estado.ejemplo;
  elegirZona(mismo ? recuerdo.zona : undefined);
  if (mismo) for (const [id, valor] of Object.entries(recuerdo.campos || {})) if ($(id)) ponerValor(id, valor);
  pintarVista();

  $('zona').onchange = (e) => elegirZona(e.target.value);
  addEventListener('hashchange', pintarVista);
  addEventListener('pagehide', recordar);
  document.addEventListener('visibilitychange', recordar);
  document.addEventListener('click', (e) => {
    const enlace = e.target.closest('a[data-abrir]');
    if (!enlace) return;
    e.preventDefault();
    emitir('abrir', enlace.dataset.abrir);
  });
  $('mercado-nube').addEventListener('click', (e) => e.target.dataset.abrir && emitir('abrir', e.target.dataset.abrir));
  let espera;
  addEventListener('resize', () => {
    clearTimeout(espera);
    espera = setTimeout(() => estado.analisis && AL_REDIMENSIONAR[estado.vista] && AL_REDIMENSIONAR[estado.vista](), 150);
  });
}
