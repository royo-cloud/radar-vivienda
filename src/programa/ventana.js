import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BrowserWindow, Menu, protocol, screen, session, shell } from 'electron';

/**
 * La ventana. Enseña la misma página que se abre en un navegador, servida desde un
 * protocolo propio que solo sabe dar ese archivo. Nada de fuera se carga dentro: los
 * enlaces se abren en el navegador del usuario.
 */

const PROTOCOLO = 'radar';
export const PAGINA = `${PROTOCOLO}://app/`;
/** La dirección cambia de ancla al cambiar de pestaña. */
export const esLaPagina = (url) => String(url).split('#')[0] === PAGINA;
const TAMANO = { width: 1200, height: 840, minWidth: 400, minHeight: 480 };

/** Antes de que la aplicación esté lista: si no, el protocolo no tendría almacenamiento. */
export function declararProtocolo() {
  protocol.registerSchemesAsPrivileged([{ scheme: PROTOCOLO, privileges: { standard: true, secure: true } }]);
}

/**
 * El corrector ortográfico se baja sus diccionarios de Google nada más arrancar, aunque esté
 * apagado. Sin idiomas no hay nada que bajar. Tiene que ser lo primero.
 */
export function apagarCorrector() {
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]); // el de macOS es del sistema
  session.defaultSession.setSpellCheckerEnabled(false);
}

/** @param {string} raiz carpeta del programa @param {{ventana?: object}} ajustes */
export async function crearVentana(raiz, ajustes) {
  const html = await readFile(join(raiz, 'dist', 'radar.html'));
  protocol.handle(PROTOCOLO, (peticion) =>
    esLaPagina(peticion.url)
      ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' } })
      : new Response('', { status: 404 }));
  // Ni cámara, ni ubicación, ni nada: la página no lo necesita
  session.defaultSession.setPermissionRequestHandler((_, __, responder) => responder(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  const ventana = new BrowserWindow({
    ...TAMANO,
    ...dentroDePantalla(ajustes.ventana),
    show: false,
    backgroundColor: '#0c5a42',
    icon: join(raiz, 'recursos', 'icono.png'),
    webPreferences: {
      preload: join(raiz, 'src', 'programa', 'puente.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false, // escondida sigue leyendo el correo
    },
  });
  if (ajustes.ventana && ajustes.ventana.maximizada) ventana.maximize();

  const { webContents } = ventana;
  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (evento) => {
    if (!esLaPagina(evento.url)) evento.preventDefault();
  });
  webContents.on('context-menu', (_, donde) => menuDeEdicion(donde).popup({ window: ventana }));
  webContents.on('render-process-gone', (_, { reason }) => reason !== 'clean-exit' && ventana.reload());
  return ventana;
}

/** El botón derecho no hace nada de serie, y hace falta para pegar la contraseña. */
function menuDeEdicion({ isEditable, editFlags, selectionText }) {
  const plantilla = isEditable
    ? [
        { label: 'Cortar', role: 'cut', enabled: editFlags.canCut },
        { label: 'Copiar', role: 'copy', enabled: editFlags.canCopy },
        { label: 'Pegar', role: 'paste', enabled: editFlags.canPaste },
        { type: 'separator' },
        { label: 'Seleccionar todo', role: 'selectAll' },
      ]
    : [{ label: 'Copiar', role: 'copy', enabled: Boolean(selectionText) }];
  return Menu.buildFromTemplate(/** @type {any} */ (plantilla));
}

/** Donde se dejó, si ese monitor sigue conectado. */
function dentroDePantalla(antes) {
  if (!antes || !antes.width) return {};
  const { workArea } = screen.getDisplayMatching(antes);
  const cabe = antes.x < workArea.x + workArea.width - 80 && antes.x + antes.width > workArea.x + 80 && antes.y >= workArea.y - 10 && antes.y < workArea.y + workArea.height - 80;
  const { width, height } = antes;
  return cabe ? { x: antes.x, y: antes.y, width, height } : { width: Math.min(width, workArea.width), height: Math.min(height, workArea.height) };
}

export const comoEsta = (ventana) => ({ ...ventana.getNormalBounds(), maximizada: ventana.isMaximized() });

/** En macOS, sin menú no funcionan Cmd+C ni Cmd+V. En Windows no hace falta barra. */
export function ponerMenu(nombre) {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: nombre, submenu: [{ label: `Acerca de ${nombre}`, role: 'about' }, { type: 'separator' }, { label: `Ocultar ${nombre}`, role: 'hide' }, { label: 'Ocultar las demás', role: 'hideOthers' }, { type: 'separator' }, { label: `Salir de ${nombre}`, role: 'quit' }] },
    { label: 'Edición', submenu: [{ label: 'Deshacer', role: 'undo' }, { label: 'Rehacer', role: 'redo' }, { type: 'separator' }, { label: 'Cortar', role: 'cut' }, { label: 'Copiar', role: 'copy' }, { label: 'Pegar', role: 'paste' }, { label: 'Seleccionar todo', role: 'selectAll' }] },
    { label: 'Ventana', submenu: [{ label: 'Minimizar', role: 'minimize' }, { label: 'Cerrar', role: 'close' }, { type: 'separator' }, { label: 'Aumentar', role: 'zoomIn' }, { label: 'Reducir', role: 'zoomOut' }, { label: 'Tamaño real', role: 'resetZoom' }, { label: 'Pantalla completa', role: 'togglefullscreen' }] },
  ]));
}
