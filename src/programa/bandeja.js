import { join } from 'node:path';
import { Menu, Notification, Tray, app, nativeImage } from 'electron';

/** El icono junto al reloj y los avisos del sistema. */

/** En macOS la barra pinta el icono de su color; en Windows va con los suyos. */
const DIBUJO = process.platform === 'darwin' ? 'bandejaTemplate.png' : process.platform === 'win32' ? 'bandeja.ico' : 'bandeja.png';

export class Bandeja {
  #icono;
  #acciones;
  #sinVer = 0;

  /** @param {string} raiz @param {{mostrar: () => void, leer: () => void, salir: () => void, mandar: (orden: object) => void}} acciones */
  constructor(raiz, acciones) {
    this.#acciones = acciones;
    this.#icono = new Tray(nativeImage.createFromPath(join(raiz, 'recursos', DIBUJO)));
    this.#icono.on('click', () => process.platform !== 'darwin' && acciones.mostrar());
    this.poner({ resumen: app.getName(), lineas: [] });
  }

  /**
   * @param {{resumen: string, lineas: {texto: string, orden?: object}[]}} contenido lo que
   *   enseña la página: cada línea manda su orden al pulsarla, y sin orden es un rótulo
   */
  poner({ resumen, lineas }) {
    const { mostrar, leer, salir, mandar } = this.#acciones;
    this.#icono.setToolTip(String(resumen).slice(0, 120));
    this.#icono.setContextMenu(Menu.buildFromTemplate([
      { label: `Abrir ${app.getName()}`, click: mostrar },
      { label: 'Leer el correo ahora', click: leer },
      { type: 'separator' },
      ...lineas.slice(0, 12).map(({ texto, orden }) => ({
        // «&» subraya la letra siguiente en los menús de Windows
        label: String(texto).slice(0, 120).replace(/&/g, '&&'),
        enabled: Boolean(orden),
        click: () => {
          mostrar();
          mandar(orden);
        },
      })),
      ...(lineas.length ? [/** @type {const} */ ({ type: 'separator' })] : []),
      { label: 'Salir', click: salir },
    ]));
  }

  /** @param {{texto: string, orden?: object}[]} avisos */
  avisar(avisos) {
    if (!Notification.isSupported()) return;
    for (const { texto, orden } of avisos.slice(0, 5)) {
      const aviso = new Notification({ title: app.getName(), body: String(texto).slice(0, 300) });
      aviso.on('click', () => {
        this.#acciones.mostrar();
        if (orden) this.#acciones.mandar(orden);
      });
      // macOS no enseña los de un programa sin firmar: al menos, que se vea un número
      aviso.on('failed', () => this.#contar(1));
      aviso.show();
      vivos.add(aviso);
      aviso.on('close', () => vivos.delete(aviso));
    }
  }

  #contar(n) {
    this.#sinVer += n;
    if (process.platform === 'darwin') {
      this.#icono.setTitle(this.#sinVer ? ` ${this.#sinVer}` : '');
      app.setBadgeCount(this.#sinVer);
    }
  }

  /** Se ha abierto la ventana: ya está visto. */
  visto() {
    if (this.#sinVer) this.#contar(-this.#sinVer);
  }
}

/** Sin una referencia, el sistema se queda sin el aviso y el clic no llega. */
const vivos = new Set();
