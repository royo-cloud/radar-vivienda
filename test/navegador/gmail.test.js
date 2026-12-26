import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { aEml, altaFotocasa, altaIdealista, rebajaIdealista } from '../apoyo/correos.js';

/** La conexión con Gmail, con Google simulado: la página sale, vuelve con el código y lee el buzón. */
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch (error) {
  chromium = null;
}
const opciones = { skip: chromium ? false : 'hace falta Playwright' };
const PAGINA = new URL('../../dist/radar.html', import.meta.url);

let navegador;
let servidor;
let origen;
before(async () => {
  if (!chromium) return;
  navegador = await chromium.launch();
  servidor = createServer((_, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(PAGINA)));
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  origen = `http://localhost:${servidor.address().port}/radar/`;
});
after(async () => {
  if (!chromium) return;
  await navegador.close();
  servidor.close();
});

const json = (datos, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' }, body: JSON.stringify(datos) });
const llave = (vuelta) => ({ name: 'client_secret.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ web: { client_id: '1-a.apps.googleusercontent.com', client_secret: 's', project_id: 'mio', redirect_uris: [vuelta] } })) });

/** @param {{correos: Record<string, string>, permiso?: string, fallo?: [object, number]}} google se puede cambiar sobre la marcha */
async function abrir(google, { ancho = 1280, alto = 900 } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto } });
  const p = await contexto.newPage();
  p.errores = [];
  p.pedidos = [];
  p.on('pageerror', (e) => p.errores.push(e.message));
  p.on('request', (r) => !r.url().startsWith(origen) && !r.url().startsWith('data:') && p.pedidos.push(r.url()));
  await contexto.route('https://accounts.google.com/**', (ruta) => {
    const u = new URL(ruta.request().url()).searchParams;
    google.entrada = Object.fromEntries(u);
    return ruta.fulfill({ status: 302, headers: { location: `${u.get('redirect_uri')}?state=${u.get('state')}&${google.permiso || 'code=codigo'}` } });
  });
  await contexto.route('https://oauth2.googleapis.com/**', (ruta) => {
    const datos = new URLSearchParams(ruta.request().postData());
    (google.canjes = google.canjes || []).push(datos.get('grant_type') || 'retirar');
    return ruta.fulfill(json({ access_token: 'pase', scope: 'https://www.googleapis.com/auth/gmail.readonly', ...(google.entrada.access_type === 'offline' && datos.has('code') ? { refresh_token: 'dura' } : {}) }));
  });
  await contexto.route('https://gmail.googleapis.com/**', (ruta) => {
    const u = new URL(ruta.request().url());
    if (ruta.request().method() === 'OPTIONS') return ruta.fulfill(json({}));
    if (google.fallo) return ruta.fulfill(json(...google.fallo));
    if (u.pathname.endsWith('/profile')) return ruta.fulfill(json({ emailAddress: 'yo@example.com' }));
    if (!u.pathname.endsWith('/messages')) return ruta.fulfill(json({ raw: Buffer.from(google.correos[u.pathname.split('/').pop()]).toString('base64url') }));
    const [, de] = u.searchParams.get('q').match(/from:(\S+)/);
    return ruta.fulfill(json({ messages: Object.keys(google.correos).filter((id) => google.correos[id].includes(de)).map((id) => ({ id })) }));
  });
  await p.goto(origen);
  await p.waitForFunction(() => !/Cargando/.test(document.getElementById('resumen').textContent));
  return p;
}
/** Entre ir a Google y volver, la página aún no existe. */
const cuandoDiga = (p, texto) => p.waitForFunction((t) => (document.getElementById('gmail-mensaje') || document.head).textContent.includes(t), texto);

test('conectar Gmail: llave, permiso, lectura, y al volver solo lo nuevo', opciones, async () => {
  const google = { correos: { a: aEml(altaIdealista), b: aEml(altaFotocasa) } };
  const p = await abrir(google, { ancho: 390, alto: 800 });
  assert.deepEqual(p.pedidos, [], 'al abrir no se habla con nadie');
  await p.click('#aviso-ejemplo a');
  await p.click('#gmail-conectar');
  assert.equal(await p.innerText('#gmail-vuelta'), origen);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'cabe en el móvil');

  await p.setInputFiles('#gmail-llave', llave('https://otra.example/'));
  await cuandoDiga(p, `le falta la dirección ${origen}`);
  await p.setInputFiles('#archivos', llave(origen)); // en cualquiera de los dos recuadros
  await cuandoDiga(p, 'Llave guardada');
  assert.deepEqual(p.pedidos, []);

  await p.check('#gmail-recordar');
  await p.click('#gmail-conectar');
  await cuandoDiga(p, '2 avisos nuevos. Zonas nuevas: Pisos Puerto Quimera, Los Astilleros.');
  assert.equal(p.url(), `${origen}#datos`, 'la dirección queda limpia');
  assert.equal(google.entrada.scope, 'https://www.googleapis.com/auth/gmail.readonly');
  assert.match(await p.innerText('#gmail-estado'), /Conectado con yo@example\.com/);
  assert.ok(await p.isHidden('#aviso-ejemplo'));

  google.correos.c = aEml(rebajaIdealista);
  await p.reload();
  await cuandoDiga(p, '1 aviso nuevo.');
  assert.deepEqual(google.canjes, ['authorization_code', 'refresh_token'], 'se pone al día sin preguntar');
  assert.equal(p.pedidos.filter((u) => u.includes('format=raw')).length, 3, 'cada correo se lee una vez');

  await p.click('#gmail-quitar');
  await cuandoDiga(p, 'Desconectado');
  assert.equal(google.canjes.at(-1), 'retirar');
  assert.match(await p.innerText('#resumen'), /^1 vivienda/, 'lo leído se queda');
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('sin recordar, cada lectura pasa por Google; y los fallos se explican', opciones, async () => {
  const google = { correos: { a: aEml(altaIdealista) }, permiso: 'error=access_denied' };
  const p = await abrir(google);
  await p.click('nav a[href="#datos"]');
  await p.click('#gmail-conectar');
  await p.setInputFiles('#gmail-llave', llave(origen));
  await cuandoDiga(p, 'Llave guardada');
  await p.click('#gmail-conectar');
  await cuandoDiga(p, 'No has dado el permiso');
  assert.match(await p.innerText('#resumen'), /335 viviendas/, 'sigue la demostración');

  google.permiso = 'code=codigo';
  google.fallo = [{ error: { message: 'x', details: [{ reason: 'SERVICE_DISABLED' }] } }, 403];
  await p.click('#gmail-conectar');
  await cuandoDiga(p, 'Falta activar Gmail');
  assert.match(await p.getAttribute('#gmail-mensaje a', 'href'), /project=mio$/);

  google.fallo = null;
  await p.click('#gmail-conectar');
  await cuandoDiga(p, '1 aviso nuevo.');
  await p.click('#gmail-conectar');
  await cuandoDiga(p, 'Al día');
  assert.ok(!google.canjes.includes('refresh_token'));

  // Una respuesta que no se ha pedido no vale
  await p.goto(`${origen}?state=ajeno&code=ajeno`);
  await cuandoDiga(p, 'no corresponde a esta visita');
  assert.deepEqual(p.errores, []);
  await p.context().close();
});
