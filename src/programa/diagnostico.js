import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import tls from 'node:tls';
import { Notification, app } from 'electron';
import { autoridades } from './imap.js';
import { PAGINA } from './ventana.js';

/**
 * El programa se examina a sí mismo y escribe lo que ha visto. Sirve para saber si un
 * instalador recién hecho funciona en su sistema, y para que quien tenga un problema pueda
 * contarlo: no incluye correos, direcciones ni contraseñas.
 *
 *   "Radar de vivienda.exe" --diagnostico=carpeta
 */

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function diagnosticar({ ventana, carpeta, cuenta, bandeja, arranque, destino }) {
  const informe = { version: app.getVersion(), sistema: `${process.platform} ${process.arch} ${process.getSystemVersion()}`, electron: process.versions.electron, empaquetado: app.isPackaged, pruebas: {} };
  const probar = async (nombre, hacer) => {
    try {
      informe.pruebas[nombre] = { bien: true, valor: await hacer() };
    } catch (error) {
      informe.pruebas[nombre] = { bien: false, error: error.message };
    }
  };
  const exigir = (condicion, mensaje) => {
    if (!condicion) throw new Error(mensaje);
  };
  const enLaPagina = (codigo) => ventana.webContents.executeJavaScript(codigo);
  const errores = [];
  ventana.webContents.on('console-message', (e) => e.level === 'error' && errores.push(e.message));

  await probar('la página se abre', async () => {
    ventana.show();
    await ventana.loadURL(PAGINA);
    await esperar(1500);
    const resumen = await enLaPagina("document.getElementById('resumen').textContent");
    exigir(/viviendas detrás de/.test(resumen), resumen);
    exigir((await enLaPagina("document.querySelectorAll('.parte-fila').length")) > 0, 'sin pronósticos');
    exigir(!errores.length, errores.join(' | '));
    return resumen;
  });
  await probar('la página habla con el programa', async () => {
    const r = await enLaPagina("programa.pedir('cargar')");
    exigir(r.valor && r.valor.version === app.getVersion(), JSON.stringify(r).slice(0, 200));
    const ajena = await enLaPagina("programa.pedir('constructor')");
    exigir(ajena.error, 'atiende órdenes que no tiene');
    return Object.keys(r.valor).join(' ');
  });
  await probar('no ve Node ni Electron', async () => {
    const visto = await enLaPagina("[typeof require, typeof process, typeof module].join()");
    exigir(visto === 'undefined,undefined,undefined', visto);
    return visto;
  });
  await probar('guarda y recupera', async () => {
    await carpeta.escribir('historico.csv', 'fecha\n', '2026-01-01');
    await carpeta.escribir('historico.csv', 'fecha\n2026-01-01\n', '2026-01-02');
    exigir((await carpeta.leer('historico.csv')) === 'fecha\n2026-01-01\n', 'no coincide');
    return 'ok';
  });
  await probar('cifra la contraseña', async () => {
    const clave = 'ñandú secreto';
    await cuenta.guardar({ usuario: 'alguien@example.com', servidor: 'imap.example.com', puerto: 993, clave });
    exigir(!(await carpeta.leer('cuenta.json')).includes('secreto'), 'se ha guardado sin cifrar');
    exigir((await cuenta.completa()).clave === clave, 'no se recupera');
    await cuenta.olvidar();
    exigir((await cuenta.datos()) === null, 'no se olvida');
    return 'ok';
  });
  await probar('pone el icono junto al reloj', () => bandeja.poner({ resumen: 'Diagnóstico', lineas: [{ texto: 'Una & otra', orden: { tipo: 'ir', vista: 'mapa' } }] }));
  await probar('puede comprobar quién es un servidor', () => {
    const ca = autoridades();
    exigir(ca && ca.length > tls.rootCertificates.length, 'no ve los certificados del sistema');
    tls.createSecureContext({ ca }); // uno estropeado lo impediría todo
    return ca.length;
  });
  // Lo que sigue depende de los permisos de cada equipo: se apunta, pero no cuenta como fallo
  arranque.poner(true);
  await esperar(500);
  informe.arranque = arranque.puesto() ? 'se puede abrir con el equipo' : 'este sistema no lo permite';
  arranque.poner(false);
  informe.avisos = await new Promise((acabar) => {
    if (!Notification.isSupported()) return acabar('este sistema no los admite');
    const aviso = new Notification({ title: app.getName(), body: 'Prueba' });
    aviso.on('show', () => acabar('se enseñan'));
    aviso.on('failed', (_, motivo) => acabar(`no se enseñan: ${motivo}`));
    aviso.show();
    return setTimeout(() => acabar('sin respuesta del sistema'), 6000);
  });

  informe.bien = Object.values(informe.pruebas).every((p) => p.bien);
  await mkdir(destino, { recursive: true });
  await writeFile(join(destino, 'ventana.png'), (await ventana.webContents.capturePage()).toPNG());
  await writeFile(join(destino, 'diagnostico.json'), `${JSON.stringify(informe, null, 2)}\n`);
  app.exit(informe.bien ? 0 : 1);
}
