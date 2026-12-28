import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { comoEml } from '../apoyo/ciudad.js';
import { filasDemo } from '../apoyo/demo.js';
import { servirCorreo } from '../apoyo/imap.js';

/**
 * El programa entero, abierto de verdad, contra un buzón de mentira. Hace falta haber
 * instalado Electron con «npm ci» en programa/; si no está, se salta.
 */

const PROGRAMA = fileURLToPath(new URL('../../programa', import.meta.url));
let electron;
let ejecutable;
try {
  ({ _electron: electron } = createRequire(import.meta.url)('playwright'));
  ejecutable = createRequire(join(PROGRAMA, 'package.json'))('electron');
} catch (error) {
  electron = null;
}
const opciones = { skip: electron && ejecutable ? false : 'hace falta Electron: npm ci en programa/' };

const YO = { usuario: 'yo@example.com', clave: 'abcd efgh ijkl mnop' };
const DATOS = mkdtempSync(join(tmpdir(), 'radar-programa-'));
const RED = join(DATOS, 'red.json');
const correos = filasDemo.map(comoEml);
let buzon;
let app;
let p;

before(async () => {
  if (opciones.skip) return;
  execFileSync(process.execPath, [join(PROGRAMA, 'preparar.js')]);
  buzon = await servirCorreo({ ...YO, clave: YO.clave.replace(/ /g, ''), carpetas: { INBOX: { mensajes: correos.slice() } } });
});
after(async () => {
  if (app) await app.close().catch(() => {});
  if (buzon) await buzon.cerrar();
  rmSync(DATOS, { recursive: true, force: true, maxRetries: 5 });
});

async function abrir(...argumentos) {
  const { NODE_OPTIONS, ...env } = process.env;
  // En una máquina de pruebas no hay llavero que abrir ni usuario que lo apruebe
  const deCada = { linux: ['--no-sandbox', '--password-store=basic'], darwin: ['--use-mock-keychain'] }[process.platform] || [];
  app = await electron.launch({ executablePath: ejecutable, args: [...deCada, `--user-data-dir=${DATOS}`, `--log-net-log=${RED}`, ...argumentos, PROGRAMA], env });
  // Los avisos y el menú del icono se apuntan en vez de enseñarse
  await app.evaluate(({ Notification, Tray }) => {
    Object.assign(globalThis, { avisos: [], menu: null, rotulo: '' });
    Notification.isSupported = () => true;
    Notification.prototype.show = function show() {
      globalThis.avisos.push(this);
    };
    Tray.prototype.setContextMenu = function setContextMenu(m) {
      globalThis.menu = m;
    };
    Tray.prototype.setToolTip = function setToolTip(t) {
      globalThis.rotulo = t;
    };
  });
  p = await app.firstWindow();
  p.errores = [];
  p.on('pageerror', (e) => p.errores.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errores.push(m.text()));
  await p.waitForFunction(() => !/Cargando/.test(document.getElementById('resumen').textContent));
}
const cerrar = async () => {
  assert.deepEqual(p.errores, []);
  await app.close();
  app = null;
};
const avisos = () => app.evaluate(() => globalThis.avisos.map((a) => a.body));
const olvidarAvisos = () => app.evaluate(() => void (globalThis.avisos.length = 0));
const menu = () => app.evaluate(() => globalThis.menu.items.map((i) => (i.type === 'separator' ? '-' : i.label)));
const pulsarEnElMenu = (texto) => app.evaluate((_, t) => void globalThis.menu.items.find((i) => i.label.includes(t)).click(), texto);
const mensaje = () => p.innerText('#correo-mensaje');
const alDia = () => p.waitForFunction(() => !document.getElementById('correo-leer').disabled);
async function leerAhora() {
  await p.click('nav a[href="#datos"]');
  await p.click('#correo-leer');
  await alDia();
}

test('se abre con la ciudad inventada y la página no ve el sistema', opciones, async () => {
  await abrir();
  assert.match(await p.innerText('#resumen'), /viviendas detrás de/);
  assert.match(await p.innerText('#aviso-ejemplo'), /Conecta tu correo/);
  assert.equal(await p.evaluate(() => [typeof require, typeof process, typeof module].join()), 'undefined,undefined,undefined');
  assert.deepEqual(await p.evaluate(() => Object.keys(window.programa)), ['pedir', 'alMandar']);
  const pedir = (...a) => p.evaluate((x) => window.programa.pedir(...x), a);
  assert.ok((await pedir('constructor')).error);
  assert.match((await pedir('pedirJson', 'https://example.com/')).error.texto, /no está en la lista/);
  assert.match((await pedir('guardar', '../fuera', 1)).error.texto, /no se sabe guardar/);
  // Ni se va a otra página ni abre ventanas
  await p.evaluate(() => void (location.href = 'https://example.com/'));
  await p.waitForTimeout(200);
  assert.equal(await p.evaluate(() => location.origin), 'radar://app');
  await cerrar();
});

test('conecta el correo, lo lee entero y lo guarda', opciones, async () => {
  await abrir();
  await p.click('#aviso-ejemplo a');
  await p.fill('#correo-usuario', `yo@${'gmail.com'}`);
  assert.equal(await p.inputValue('#correo-servidor'), 'imap.gmail.com');
  assert.match(await p.innerText('#correo-pasos'), /contraseña de aplicación/);
  await p.fill('#correo-usuario', `yo@${'hotmail.com'}`);
  assert.ok(await p.isDisabled('#correo-conectar'));
  await p.fill('#correo-usuario', YO.usuario);
  await p.fill('#correo-servidor', '127.0.0.1');
  await p.fill('#correo-puerto', String(buzon.puerto));
  await p.uncheck('#correo-fuentes'); // las calles no existen: no se molesta al IGN
  await p.fill('#correo-clave', 'la de siempre');
  await p.click('#correo-conectar');
  await p.waitForFunction(() => /no acepta/.test(document.getElementById('correo-mensaje').textContent));

  // Se corta a la mitad: lo leído se queda, lo dice y al volver a leer sigue donde estaba
  buzon.cortarTras = 250;
  await p.fill('#correo-clave', YO.clave);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /Se ha cortado la conexión/.test((document.getElementById('aviso-programa') || {}).textContent), null, { timeout: 60000 });
  assert.equal(await p.isVisible('#aviso-ejemplo'), false, 'lo leído ya se ve');
  const antes = buzon.ordenes.length;
  buzon.cortarTras = Infinity;
  await p.click('#correo-leer');
  await p.waitForFunction(() => location.hash === '#anticipar', null, { timeout: 60000 });
  const pedidos = buzon.ordenes.slice(antes).filter((o) => o.startsWith('UID FETCH')).length;
  assert.ok(pedidos < correos.length / 20 && pedidos > 10, `no vuelve a pedirlo todo: ${pedidos} tandas`);
  assert.equal(await p.isVisible('#aviso-ejemplo'), false);
  assert.match(await p.innerText('#resumen'), /^2\d\d viviendas detrás de 300 anuncios/);
  assert.deepEqual(await avisos(), [], 'la primera vez no se avisa de meses de golpe');
  assert.ok(!buzon.ordenes.some((o) => /SELECT|STORE|COPY|MOVE|EXPUNGE|APPEND|DELETE/.test(o)));

  const carpeta = join(DATOS, 'datos');
  assert.equal(readFileSync(join(carpeta, 'historico.csv'), 'utf8').trim().split(/\r?\n/).length, correos.length + 1);
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.json'))) assert.doesNotMatch(readFileSync(join(carpeta, f), 'utf8'), /abcdefgh|mnop/, f);
  await cerrar();
});

test('al volver a abrirlo está todo, y avisa de lo que llega', opciones, async () => {
  const hoy = new Date();
  const dia = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  await abrir();
  await p.waitForFunction(() => !document.getElementById('aviso-programa') || document.getElementById('aviso-programa').hidden);
  assert.match(await p.innerText('#resumen'), /detrás de 300 anuncios/);
  await leerAhora();
  assert.equal(await mensaje(), 'Al día. No hay avisos nuevos.');

  await olvidarAvisos();
  const molde = filasDemo.find((f) => f.portal === 'i' && f.tipo === 'n' && f.dir && f.planta >= 2 && f.m2 > 60 && f.m2 < 100 && !f.marcas);
  const nuevo = (id, calle, precio) => comoEml({ ...molde, id, fecha: dia, dir: `Calle ${calle}`, precio, antes: '' });
  buzon.carpetas.INBOX.mensajes.push(nuevo('900000801', 'de la Ganga, 1', Math.round((molde.precio * 0.72) / 1000) * 1000), nuevo('900000802', 'del Oro, 2', molde.precio * 2), 'From: Ana <ana@example.com>\r\nSubject: x\r\n\r\nhola\r\n');
  await leerAhora();
  assert.match(await mensaje(), /^2 avisos nuevos/);
  const lista = await avisos();
  assert.equal(lista.length, 1, lista.join(' | '));
  assert.match(lista[0], /^Sale a [\d.]+\s€: Ganga, 1, .* por debajo de su valor\.$/);

  // Al pulsarlo se abre su ficha; lo mismo desde el icono
  await app.evaluate(() => globalThis.avisos[0].emit('click'));
  await p.waitForFunction(() => /Ganga/.test(document.getElementById('ficha').textContent));
  const lineas = await menu();
  assert.equal(lineas[1], 'Leer el correo ahora');
  assert.match(lineas[3], /^(En 30 días bajarán unos|No se esperan)/);
  assert.ok(lineas.some((l) => /Ganga, 1, .* por debajo$/.test(l)), lineas.join(' | '));
  assert.match(await app.evaluate(() => globalThis.rotulo), /en venta\. Correo leído a las \d\d:\d\d$/);

  // Lo que se busca manda en los avisos, salvo en los que interesan
  await p.selectOption('#nota-estado', 'Me interesa');
  await p.click('#nota-guardar');
  await p.click('nav a[href="#anticipar"]');
  await p.fill('#a-precio', '1000');
  await olvidarAvisos();
  const rebaja = { ...molde, id: '900000801', fecha: dia, dir: 'Calle de la Ganga, 1', tipo: 'p', precio: Math.round((molde.precio * 0.7) / 1000) * 1000, antes: Math.round((molde.precio * 0.72) / 1000) * 1000 };
  buzon.carpetas.INBOX.mensajes.push(nuevo('900000803', 'del Chollo, 3', Math.round((molde.precio * 0.72) / 1000) * 1000), comoEml(rebaja));
  await pulsarEnElMenu('Leer el correo ahora');
  await p.waitForFunction(() => /avisos nuevos/.test(document.getElementById('correo-mensaje').textContent));
  await alDia();
  const segundos = await avisos();
  assert.equal(segundos.length, 1, segundos.join(' | '));
  assert.match(segundos[0], /^Baja un [\d,]+\s%, a [\d.]+\s€: Ganga, 1/);
});

test('si no puede entrar lo dice, y al cerrar la ventana sigue junto al reloj', opciones, async () => {
  await olvidarAvisos();
  buzon.clave = 'ya no vale';
  await leerAhora();
  assert.match(await mensaje(), /no acepta esa dirección con esa contraseña/);
  assert.match(await p.innerText('#aviso-programa'), /Reintentar/);
  assert.equal((await avisos()).length, 1);
  buzon.clave = YO.clave.replace(/ /g, '');
  await p.click('#aviso-programa button');
  await alDia();
  assert.equal(await p.isVisible('#aviso-programa'), false);

  await olvidarAvisos();
  const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((v) => v.isVisible()));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  assert.deepEqual(await visible(), [false]);
  assert.match((await avisos())[0], /^Sigo aquí, junto al reloj/);
  await pulsarEnElMenu('Abrir Radar');
  assert.deepEqual(await visible(), [true]);
});

test('se puede desconectar y borrar todo', opciones, async () => {
  await p.click('nav a[href="#datos"]');
  await p.click('#correo-desconectar');
  await p.waitForSelector('#correo-usuario');
  assert.match(await p.innerText('#resumen'), /anuncios/, 'el histórico se queda');
  await p.evaluate(() => document.querySelector('#correo-otros details').setAttribute('open', ''));
  await p.click('#vaciar');
  await p.click('#vaciar-confirmar');
  await p.waitForSelector('#aviso-ejemplo:not([hidden])');
  assert.equal(existsSync(join(DATOS, 'datos', 'historico.csv')), false);
});

test('sitúa las calles y trae el índice sin preguntar, una sola vez', opciones, async () => {
  // Un IGN y un INE de mentira: las calles de los ejemplos no existen
  await app.evaluate(({ net }) => {
    globalThis.pedidas = [];
    net.fetch = async (direccion) => {
      const url = decodeURIComponent(String(direccion));
      globalThis.pedidas.push(url);
      const comun = { muni: 'Puerto Quimera', province: 'Zamora', comunidadAutonomaCode: '07', postalCode: '49001' };
      const [, calle, n] = url.match(/q=(.+?)(?:, (\d+))?, Puerto Quimera/) || [];
      const respuesta = url.includes('/candidates')
        ? [n ? { ...comun, type: 'portal', address: `${calle} ${n}, Puerto Quimera`, portalNumber: Number(n), lat: 41.5, lng: -5.74 } : { ...comun, type: 'callejero', id: calle, address: `${calle}, Puerto Quimera` }]
        : url.includes('/find')
          ? { lat: 41.5, lng: -5.74, geom: 'LINESTRING(-5.74 41.5, -5.737 41.5)' }
          : [{ Nombre: 'Castilla y León. Vivienda segunda mano. Índice. ', Data: Array.from({ length: 24 }, (_, i) => ({ Anyo: 2021 + Math.floor(i / 4), FK_Periodo: 19 + (i % 4), Valor: 100 + i })) }];
      return new Response(JSON.stringify(respuesta));
    };
  });
  buzon.carpetas.INBOX.mensajes = correos.filter((_, i) => filasDemo[i].dir && filasDemo[i].portal === 'i' && filasDemo[i].tipo === 'n').slice(0, 4);
  await p.click('nav a[href="#datos"]');
  await p.fill('#correo-usuario', YO.usuario);
  await p.fill('#correo-servidor', '127.0.0.1');
  await p.fill('#correo-puerto', String(buzon.puerto));
  await p.fill('#correo-clave', YO.clave);
  assert.ok(await p.isChecked('#correo-fuentes'));
  await p.click('#correo-conectar');
  await p.waitForFunction(() => location.hash === '#anticipar');
  await p.click('nav a[href="#datos"]');
  await p.waitForFunction(() => /en el mapa\.$/.test(document.getElementById('correo-mensaje').textContent), null, { timeout: 30000 });
  const pedidas = () => app.evaluate(() => globalThis.pedidas);
  assert.ok((await pedidas()).every((u) => /^https:\/\/(www\.cartociudad\.es|servicios\.ine\.es)\//.test(u)));
  const cuantas = (await pedidas()).length;
  await p.click('nav a[href="#mapa"]');
  await p.waitForSelector('#mapa-svg path', { state: 'attached' });
  await leerAhora();
  await p.waitForTimeout(300);
  assert.equal((await pedidas()).length, cuantas, 'lo que ya se preguntó no se repite');
  await cerrar();
});

test('no habla con nadie más que con el correo y con GitHub, para saber si hay versión nueva', opciones, () => {
  const visitas = [...readFileSync(RED, 'utf8').matchAll(/"url":"([a-z]+:\/\/[^/"]+)/g)].map((m) => m[1]).filter((u) => !/^(radar|devtools|chrome|ws|http):/.test(u));
  assert.deepEqual([...new Set(visitas)], ['https://api.github.com']);
});
