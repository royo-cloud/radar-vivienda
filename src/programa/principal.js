import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, ipcMain, net, powerMonitor, safeStorage, shell } from 'electron';
import { SERVICIOS } from '../fuentes/servicios.js';
import { PORTALES } from '../portales/index.js';
import { Bandeja } from './bandeja.js';
import { Carpeta } from './carpeta.js';
import { Lectura, historicoCompleto } from './correo.js';
import { guardarCuentaEn, limpiarClave } from './cuenta.js';
import { diagnosticar } from './diagnostico.js';
import { Buzon, ErrorDeCorreo } from './imap.js';
import { PAGINA, apagarCorrector, comoEsta, crearVentana, declararProtocolo, esLaPagina, ponerMenu } from './ventana.js';
import { esPosterior } from './version.js';

/**
 * El Radar como programa de escritorio, para Windows y macOS. Este lado entra en el correo,
 * guarda en el disco y habla con el sistema. La página es la misma que en el navegador: lee
 * los correos que se le pasan, calcula y dice de qué hay que avisar.
 */

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IDENTIDAD = 'io.github.royo-cloud.radar-vivienda';
const PROYECTO = 'royo-cloud/radar-vivienda';
const CADA = 30 * 60 * 1000;
/** Al despertar el equipo, la red tarda un poco en volver. */
const TRAS_DESPERTAR = 20 * 1000;
const PARTES = ['zonas', 'calles', 'notariado', 'indices', 'notas', 'referencias', 'poligonos', 'fincas'];
const AJUSTES = { avisar: true, arranque: false, fuentes: true, novedades: true, despedida: false, ventana: null };
const OCULTA = '--oculta';

/** El diagnóstico escribe y borra: trabaja en una carpeta suya, nunca en la del histórico. */
const DIAGNOSTICO = (process.argv.find((a) => a.startsWith('--diagnostico=')) || '').slice('--diagnostico='.length);
if (DIAGNOSTICO) app.setPath('userData', join(app.getPath('temp'), `radar-diagnostico-${process.pid}`));

const carpeta = new Carpeta(join(app.getPath('userData'), 'datos'));
const cuenta = guardarCuentaEn(carpeta, {
  async cifrar(texto) {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('este sistema no ofrece dónde guardar la contraseña cifrada');
    return safeStorage.encryptStringAsync(texto);
  },
  async descifrar(dato) {
    try {
      return (await safeStorage.decryptStringAsync(dato)).result;
    } catch (error) {
      throw new ErrorDeCorreo('clave', 'no se puede descifrar'); // la carpeta viene de otro equipo o de otro usuario
    }
  },
});

let ventana = null;
let bandeja = null;
let ajustes = { ...AJUSTES };
let conectada = false;
let saliendo = false;
let lectura = null;

const mandar = (orden) => ventana && ventana.webContents.send('orden', orden);

function mostrar() {
  if (!ventana) return;
  if (ventana.isMinimized()) ventana.restore();
  ventana.show();
  ventana.focus();
  bandeja.visto();
}

/* ---------- Lo que puede pedir la página ---------- */

/** Las marcas van con su cuenta: al volver a conectarla se sigue donde estaba. */
const claveDe = (c) => `${c.usuario}@@${c.servidor}`.toLowerCase();
const marcasDe = async (c) => (c && (await carpeta.leerJson('marcas.json', {}))[claveDe(c)]) || {};
async function guardarMarcas(marcas) {
  const c = await cuenta.datos();
  if (c) await carpeta.escribirJson('marcas.json', { ...(await carpeta.leerJson('marcas.json', {})), [claveDe(c)]: marcas });
}

/** Se puede haber cerrado mientras la página calculaba: al desconectar la cuenta, por ejemplo. */
function laAbierta() {
  if (!lectura) throw new ErrorDeCorreo('conexion', 'la lectura ya está cerrada');
  return lectura;
}
async function cerrarLectura() {
  const suya = lectura;
  lectura = null;
  if (suya) await suya.terminar();
}

const ORDENES = {
  async cargar() {
    const partes = {};
    for (const p of PARTES) partes[p] = await carpeta.leerJson(`${p}.json`);
    const suya = await cuenta.datos();
    return {
      partes, historico: await carpeta.leer('historico.csv'), cuenta: suya, completo: historicoCompleto(await marcasDe(suya)),
      ajustes, version: app.getVersion(),
    };
  },

  async guardar(parte, valor, hoy) {
    if (parte === 'eventos') return carpeta.escribir('historico.csv', String(valor), hoy);
    if (!PARTES.includes(parte)) throw new Error('no se sabe guardar eso');
    return carpeta.escribirJson(`${parte}.json`, valor);
  },

  /** Entra una vez con lo que se ha escrito y, si puede, lo guarda. */
  async conectar({ usuario, clave, servidor, puerto }) {
    const nueva = { usuario: String(usuario).trim(), servidor: String(servidor).trim().toLowerCase(), puerto: Number(puerto) || 993, clave: limpiarClave(String(clave)) };
    if (!/^[a-z0-9.:-]+$/.test(nueva.servidor)) throw new ErrorDeCorreo('conexion', 'servidor');
    const buzon = await Buzon.conectar(nueva);
    try {
      await buzon.entrar(nueva.usuario, nueva.clave);
      await buzon.carpetas();
    } finally {
      await buzon.salir();
    }
    await cuenta.guardar(nueva);
    conectada = true;
    return { cuenta: await cuenta.datos(), completo: historicoCompleto(await marcasDe(nueva)) };
  },

  async desconectar() {
    await cerrarLectura();
    await cuenta.olvidar();
    conectada = false;
  },

  async empezarLectura() {
    await cerrarLectura();
    const c = await cuenta.completa();
    if (!c) throw new ErrorDeCorreo('clave', 'no hay cuenta');
    lectura = await Lectura.empezar(c, await marcasDe(c), PORTALES.map((p) => p.dominio));
    return { total: lectura.total };
  },
  siguienteTanda: () => laAbierta().siguiente(),
  apuntarLeido: () => guardarMarcas(laAbierta().apuntar()),
  async terminarLectura() {
    if (!lectura) return { completo: false };
    const { marcas } = lectura;
    await guardarMarcas(marcas);
    await cerrarLectura();
    return { completo: historicoCompleto(marcas) };
  },

  avisar: (avisos) => ajustes.avisar && bandeja.avisar(avisos),
  bandeja: (contenido) => bandeja.poner(contenido),

  async ajustar(cambios) {
    if ('arranque' in cambios) {
      abrirseSolo(Boolean(cambios.arranque));
      ajustes.arranque = seAbreSolo(); // el sistema puede no dejar
    }
    for (const c of ['avisar', 'fuentes', 'novedades']) if (c in cambios) ajustes[c] = Boolean(cambios[c]);
    await carpeta.escribirJson('ajustes.json', ajustes);
    return ajustes;
  },

  abrirCarpeta: async () => {
    await carpeta.escribirJson('ajustes.json', ajustes); // si aún no existía, que haya algo que abrir
    return shell.openPath(carpeta.ruta);
  },

  /** Las consultas a fuentes oficiales salen de aquí, y a ningún otro sitio. */
  async pedirJson(url) {
    if (!SERVICIOS.includes(new URL(url).origin)) throw new Error('ese sitio no está en la lista');
    return pedir(url);
  },

  /** ¿Hay una versión más nueva para descargar? Se pregunta a GitHub, sin decirle nada. */
  async buscarVersion() {
    if (!ajustes.novedades) return null;
    const { tag_name: etiqueta, assets } = await pedir(`https://api.github.com/repos/${PROYECTO}/releases/latest`);
    const suyo = process.platform === 'darwin' ? /\.dmg$/ : /\.exe$/;
    return esPosterior(etiqueta, app.getVersion()) && (assets || []).some((a) => suyo.test(a.name)) ? { version: etiqueta.replace(/^v/, ''), enlace: `https://github.com/${PROYECTO}/releases/latest` } : null;
  },

  async vaciar() {
    await cerrarLectura();
    abrirseSolo(false);
    await carpeta.vaciar();
    ajustes = { ...AJUSTES };
    conectada = false;
    bandeja.poner({ resumen: app.getName(), lineas: [] });
  },
};

async function pedir(url) {
  const r = await net.fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

ipcMain.handle('programa', async (evento, orden, ...datos) => {
  if (!evento.senderFrame || !esLaPagina(evento.senderFrame.url) || !Object.hasOwn(ORDENES, orden)) return { error: { codigo: 'orden', texto: 'orden desconocida' } };
  try {
    return { valor: await ORDENES[orden](...datos) };
  } catch (error) {
    return { error: { codigo: error.codigo || 'programa', texto: error.message } };
  }
});

/* ---------- Abrirse con el equipo ---------- */

const seAbreSolo = () => app.isPackaged && app.getLoginItemSettings({ args: [OCULTA] }).openAtLogin;
function abrirseSolo(si) {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: si, args: [OCULTA] });
}
const sinVentana = () => process.argv.includes(OCULTA) || (process.platform === 'darwin' && app.isPackaged && app.getLoginItemSettings().wasOpenedAtLogin);

/* ---------- Vida del programa ---------- */

/** Cerrar la ventana no lo cierra si está leyendo un correo: se queda junto al reloj. */
function alCerrar(evento) {
  ajustes.ventana = comoEsta(ventana);
  if (saliendo || !conectada) {
    carpeta.escribirJson('ajustes.json', ajustes).catch(() => {});
    return;
  }
  evento.preventDefault();
  ventana.hide();
  if (!ajustes.despedida) {
    ajustes.despedida = true;
    bandeja.avisar([{ texto: 'Sigo aquí, junto al reloj, leyendo tus alertas. Para cerrarme del todo, usa «Salir» en el menú del icono.' }]);
  }
  carpeta.escribirJson('ajustes.json', ajustes).catch(() => {});
}

async function empezar() {
  apagarCorrector();
  ajustes = { ...AJUSTES, ...(await carpeta.leerJson('ajustes.json', {})) };
  conectada = Boolean(await cuenta.datos());
  if (ajustes.arranque && !seAbreSolo()) abrirseSolo(true); // instalar una versión nueva lo quita
  ponerMenu(app.getName());
  bandeja = new Bandeja(RAIZ, { mostrar, mandar, leer: () => mandar({ tipo: 'leer', aMano: true }), salir: () => app.quit() });
  ventana = await crearVentana(RAIZ, ajustes);
  ventana.on('close', alCerrar);
  ventana.on('closed', () => (ventana = null));
  ventana.on('session-end', () => (saliendo = true)); // Windows se está apagando: no se le hace esperar
  ventana.on('show', () => bandeja.visto());

  if (DIAGNOSTICO) {
    await diagnosticar({ ventana, carpeta, cuenta, bandeja, arranque: { poner: abrirseSolo, puesto: seAbreSolo }, destino: DIAGNOSTICO });
    return;
  }
  const escondida = conectada && sinVentana();
  if (!escondida) ventana.once('ready-to-show', () => ventana.show());
  await ventana.loadURL(PAGINA);
  setInterval(() => mandar({ tipo: 'leer' }), CADA);
  powerMonitor.on('resume', () => setTimeout(() => mandar({ tipo: 'leer' }), TRAS_DESPERTAR));
}

app.setAppUserModelId(IDENTIDAD);
app.commandLine.appendSwitch('lang', 'es'); // los botones del sistema, en el idioma de la página
declararProtocolo();
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', mostrar);
  app.on('activate', mostrar);
  app.on('before-quit', () => (saliendo = true));
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(empezar).catch((error) => {
    console.error(error);
    app.exit(1);
  });
} else app.quit();
