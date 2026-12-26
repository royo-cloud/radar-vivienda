import { CREAR_LLAVE, canjear, leerBuzon, leerLlave, leerVuelta, prepararEntrada, renovar, retirar } from '../../correo/gmail.js';
import { momentoLocal } from '../../nucleo/fechas.js';
import { $, esc } from '../dom.js';
import { cuantos, fecha, num } from '../formato.js';

/**
 * Apartado «Conectar tu Gmail» de la página. La primera vez pide la llave que el
 * usuario crea en su cuenta de Google; después, basta con pulsar un botón, o con
 * nada si pidió recordar el permiso.
 */

const PENDIENTE = 'radar-vivienda:entrada';
const PAGINA_WEB = 'https://royo-cloud.github.io/radar-vivienda/';

/** Google devuelve a una dirección de internet: un archivo abierto con doble clic no la tiene. */
const puedeConectar = () => isSecureContext && /^https?:$/.test(location.protocol);
const vuelta = () => location.origin + location.pathname.replace(/index\.html$/, '');

/** Lo que se guarda en este navegador: la llave y, si se pide, el permiso. */
let guardado = {};
let ocupado = false;
let respuesta = null;
let servicios = null;

/**
 * Recoge la respuesta de Google si se viene de allí. Hay que llamarla antes de
 * pintar: deja la dirección limpia y en la pestaña Datos.
 */
export function recogerVuelta() {
  if (!puedeConectar()) return;
  let pendiente = null;
  try {
    pendiente = JSON.parse(sessionStorage.getItem(PENDIENTE));
    sessionStorage.removeItem(PENDIENTE);
  } catch (error) {
    // Sin almacenamiento no se puede comprobar la respuesta, y se rechaza
  }
  respuesta = leerVuelta(location.search, pendiente);
  if (!respuesta) return;
  respuesta.pendiente = pendiente;
  history.replaceState(null, '', `${location.pathname}#datos`);
}

export const APARTADO_GMAIL = `<h3>Conectar tu Gmail</h3>
      <p id="gmail-estado"></p>
      <div id="gmail-guia" hidden>
        <p>Google pide que la conexión use una llave tuya. Es gratis, se crea una sola vez y solo abre tu propia cuenta.</p>
        <ol>
          <li>Abre <a href="${CREAR_LLAVE}" target="_blank" rel="noopener noreferrer">Crear mi llave en Google</a> con la cuenta que recibe las alertas.</li>
          <li>Elige «Aplicación web». En «URI de redireccionamiento autorizados», añade <code id="gmail-vuelta"></code> <button id="gmail-copiar">Copiar</button></li>
          <li>Acepta las condiciones, pulsa «Continuar» y luego «Descargar JSON».</li>
          <li>Trae aquí ese archivo.</li>
        </ol>
        <label class="soltar">Elegir el archivo de la llave<input id="gmail-llave" type="file" accept=".json,application/json"></label>
      </div>
      <div id="gmail-entrar" hidden>
        <label class="casilla"><input type="checkbox" id="gmail-recordar">Recordar el permiso, para que se ponga al día solo al abrir esta página. No lo marques en un ordenador compartido</label>
      </div>
      <div class="acciones"><button id="gmail-conectar" class="principal"></button><button id="gmail-quitar" hidden>Desconectar</button></div>
      <p class="mensaje" id="gmail-mensaje" aria-live="polite"></p>`;

export const APARTADO_SIN_GMAIL = `<h3>Conectar tu Gmail</h3>
      <p>Un archivo suelto no puede pedir permiso a Google. Para conectar tu Gmail, abre el Radar en <a href="${PAGINA_WEB}" target="_blank" rel="noopener noreferrer">su página web</a>. Lo que leas allí también se queda en tu navegador.</p>`;

function pintar() {
  const { llave, cuenta, cuando, duradero } = guardado;
  const momento = cuando && momentoLocal(new Date(cuando));
  $('gmail-estado').textContent = cuando
    ? `Conectado${cuenta ? ` con ${cuenta}` : ''}. Leído por última vez el ${fecha(momento)} a las ${momento.slice(11)}.`
    : 'Lee solo tus alertas de idealista y de Fotocasa. Lo que lee se queda en este navegador.';
  $('gmail-conectar').textContent = cuando ? 'Leer lo nuevo' : 'Conectar con Gmail';
  $('gmail-entrar').hidden = !llave || Boolean(duradero);
  $('gmail-quitar').hidden = !cuando;
  if (llave) $('gmail-guia').hidden = true;
  $('gmail-conectar').hidden = !$('gmail-guia').hidden; // con la guía abierta, lo que toca es traer la llave
  for (const id of ['gmail-conectar', 'gmail-quitar']) $(id).disabled = ocupado;
}

const decir = (texto) => ($('gmail-mensaje').textContent = texto);

async function recordar(cambios) {
  guardado = { ...guardado, ...cambios };
  await servicios.guardar(guardado);
}

/** Una cosa cada vez. Todo fallo se explica y, si se arregla en otra página, lleva a ella. */
async function conGmail(tarea) {
  if (ocupado) return;
  ocupado = true;
  pintar();
  try {
    await tarea();
  } catch (error) {
    if (error.caducado) await recordar({ duradero: null });
    if (error.sinLlave) await recordar({ llave: null, duradero: null });
    $('gmail-mensaje').innerHTML = `${esc(error.message)}${error.enlace ? ` <a href="${esc(error.enlace)}" target="_blank" rel="noopener noreferrer">Abrir Google</a>` : ''}`;
  }
  ocupado = false;
  pintar();
}

/** Guarda la llave que descarga Google. */
export function cargarLlave(texto) {
  return conGmail(async () => {
    await recordar({ llave: leerLlave(texto, vuelta()) });
    decir('Llave guardada. Ya puedes conectar.');
  });
}

async function irAGoogle() {
  const { url, pendiente } = await prepararEntrada({ llave: guardado.llave, vuelta: vuelta(), recordar: $('gmail-recordar').checked, cuenta: guardado.cuenta });
  sessionStorage.setItem(PENDIENTE, JSON.stringify(pendiente));
  decir('Abriendo Google…');
  location.assign(url);
}

async function leer(pase) {
  decir('Buscando tus alertas…');
  const r = await leerBuzon({
    pase, llave: guardado.llave, desde: guardado.cuando || null, vistos: guardado.vistos,
    alAvanzar: (hechos, total) => decir(`Leyendo ${num(hechos)} de ${cuantos(total, 'correo')}…`),
  });
  const primera = !guardado.cuando;
  const sumado = await servicios.sumarAvisos(r.avisos);
  if (primera && !r.vistos.length) return decir('En esa cuenta no hay alertas de idealista ni de Fotocasa. ¿Es la que las recibe?');
  await recordar({ cuenta: r.cuenta, cuando: new Date().toISOString(), vistos: r.vistos });
  return decir(sumado);
}

function conectar() {
  if (!guardado.llave) {
    $('gmail-guia').hidden = false;
    pintar();
    $('gmail-guia').scrollIntoView({ block: 'nearest' });
    return decir('');
  }
  return conGmail(async () => {
    if (!guardado.duradero) return irAGoogle();
    return leer((await renovar(guardado)).pase);
  });
}

async function quitar() {
  const { duradero } = guardado;
  await recordar({ duradero: null, cuenta: '', cuando: null, vistos: [] });
  if (duradero) await retirar({ duradero }).catch(() => null); // si no llega, se retira en la cuenta de Google
  decir('Desconectado. Tus avisos siguen aquí.');
  pintar();
}

/**
 * @param {object} p
 * @param {() => Promise<object|undefined>} p.leer lo guardado en este navegador
 * @param {(valor: object) => Promise<void>} p.guardar
 * @param {(avisos: object[]) => Promise<string>} p.sumarAvisos los añade al histórico y dice qué ha pasado
 */
export async function iniciarGmail(p) {
  if (!$('gmail-conectar')) return;
  servicios = p;
  $('gmail-vuelta').textContent = vuelta();
  $('gmail-copiar').onclick = () => navigator.clipboard.writeText(vuelta()).then(() => decir('Dirección copiada.'), () => decir('Este navegador no deja copiar: selecciónala a mano.'));
  $('gmail-llave').onchange = async (e) => {
    await cargarLlave(await e.target.files[0].text());
    e.target.value = '';
  };
  $('gmail-conectar').onclick = conectar;
  $('gmail-quitar').onclick = quitar;
  guardado = (await p.leer()) || {};
  pintar();

  const { codigo, error, pendiente } = respuesta || {};
  respuesta = null;
  if (error) return decir(error);
  if (codigo) {
    return conGmail(async () => {
      const { pase, duradero } = await canjear({ llave: guardado.llave, codigo, verificador: pendiente.verificador, vuelta: vuelta() });
      await recordar({ duradero: pendiente.recordar ? duradero : null });
      await leer(pase);
    });
  }
  return guardado.duradero ? conectar() : undefined;
}

export const hayGmail = puedeConectar;
