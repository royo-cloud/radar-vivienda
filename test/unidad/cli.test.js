import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { anonimizar } from '../../src/cli/anonimizar.js';
import { principal } from '../../src/cli/principal.js';
import { leerCsv } from '../../src/salidas/csv.js';
import { aEml, altaFotocasa, altaIdealista, correo, fichaIdealista, rebajaIdealista, retiradaIdealista } from '../apoyo/correos.js';

const PROGRAMA = fileURLToPath(new URL('../../bin/radar.js', import.meta.url));
const carpeta = mkdtempSync(join(tmpdir(), 'radar-'));
after(() => rmSync(carpeta, { recursive: true, force: true }));
const en = (...partes) => join(carpeta, ...partes);
const leer = (...partes) => readFileSync(en(...partes), 'utf8');

const personal = 'From: amiga@example.com\nSubject: cena\nDate: Tue, 03 Nov 2026 10:00:00 +0100\n\n¿Quedamos?\n';
writeFileSync(en('mbox'), 'From 1@xxx Tue Nov 03 10:00:00 +0000 2026\n' + aEml(altaIdealista));
writeFileSync(en('buzon.mbox'), [altaIdealista, personal, rebajaIdealista, retiradaIdealista].map((c) => `From 1@xxx Tue Nov 03 10:00:00 +0000 2026\n${typeof c === 'string' ? c : aEml(c)}\n`).join(''));
writeFileSync(en('suelto.eml'), aEml(altaFotocasa, { base64: true }));

/** Ejecuta una orden y devuelve lo que ha escrito. */
async function ejecutar(t, ...argumentos) {
  const lineas = [];
  for (const canal of ['log', 'error']) t.mock.method(console, canal, (x) => lineas.push(x));
  const salida = await principal(argumentos);
  t.mock.restoreAll();
  return { salida, texto: lineas.join('\n') };
}

const incluidos = (html) => JSON.parse(html.match(/id="datos-incluidos">([\s\S]*?)<\/script>/)[1]);

test('importar crea el radar y repetirlo solo añade lo nuevo', async (t) => {
  const primera = await ejecutar(t, 'importar', en('buzon.mbox'), en('suelto.eml'), '--salida', en('radar'));
  assert.equal(primera.salida, 0, primera.texto);
  assert.match(primera.texto, /5 correos, 4 de portales\.\n5 avisos nuevos\./);
  assert.deepEqual(readdirSync(en('radar')).sort(), ['historico.csv', 'radar.html', 'zonas.json']);
  const datos = incluidos(leer('radar', 'radar.html'));
  assert.equal(datos.eventos.length, 5);
  assert.deepEqual(datos.zonas.map((z) => z.nombre), ['Pisos Puerto Quimera', 'Los Astilleros']);
  assert.doesNotMatch(JSON.stringify(datos), /SECRETO|amiga|cena/);

  const segunda = await ejecutar(t, 'importar', en('buzon.mbox'), '--salida', en('radar'), '--juntar', 'Quimera');
  assert.match(segunda.texto, /\n0 avisos nuevos\.\n {2}Quimera: 3 viviendas/);
  assert.equal(leerCsv(leer('radar', 'historico.csv')).length, 6);
  assert.deepEqual(JSON.parse(leer('radar', 'zonas.json')).map((z) => [z.nombre, z.alertas.length]), [['Quimera', 2]]);

  // El propio histórico se puede llevar a otra carpeta
  const tercera = await ejecutar(t, 'importar', en('radar', 'historico.csv'), '--salida', en('copia'));
  assert.match(tercera.texto, /^5 avisos nuevos/);
});

test('reconoce una copia del buzón aunque no lleve extensión', async (t) => {
  const { texto } = await ejecutar(t, 'importar', en('mbox'), '--salida', en('sin-extension'));
  assert.match(texto, /1 correo, 1 de portales\.\n1 aviso nuevo\./);
});

test('importar --situar pregunta al IGN una sola vez por cada calle', async (t) => {
  const pedidas = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    pedidas.push(decodeURIComponent(url));
    const comun = { muni: 'Puerto Quimera', province: 'Inventada', comunidadAutonomaCode: '10', postalCode: '00000', lat: 39.35, lng: 1.05 };
    if (url.includes('/find')) return Response.json({ lat: 39.35, lng: 1.05, geom: 'LINESTRING(1.05 39.35, 1.051 39.35)' });
    const n = url.match(/%2C%20(\d+)/);
    return Response.json([n ? { ...comun, type: 'portal', address: 'Calle de la Brújula 7', portalNumber: Number(n[1]) } : { ...comun, type: 'callejero', id: '1', address: decodeURIComponent(url).match(/q=([^,&]+)/)[1] }]);
  });
  const { salida, texto } = await ejecutar(t, 'importar', en('buzon.mbox'), '--salida', en('situado'), '--situar');
  assert.equal(salida, 0, texto);
  assert.match(texto, /3 de 3 calles y portales situados/);
  assert.ok(pedidas.every((u) => u.startsWith('https://www.cartociudad.es/')));
  assert.ok(readdirSync(en('situado')).includes('pisos-puerto-quimera.geolibre.json'));
  assert.equal(JSON.parse(leer('situado', 'pisos-puerto-quimera.geojson')).features.length, 2);

  t.mock.method(globalThis, 'fetch', async () => assert.fail('no debe volver a preguntar'));
  const otra = await ejecutar(t, 'importar', en('buzon.mbox'), '--salida', en('situado'), '--situar');
  assert.equal(otra.salida, 0, otra.texto);
});

test('si el IGN no responde se guarda lo demás', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  const { salida, texto } = await ejecutar(t, 'importar', en('buzon.mbox'), '--salida', en('sin-red'), '--situar');
  assert.equal(salida, 0);
  assert.match(texto, /CartoCiudad no ha respondido \(HTTP 503\)/);
  assert.equal(incluidos(leer('sin-red', 'radar.html')).eventos.length, 4);
});

test('los datos no pueden romper la página que se genera', async (t) => {
  const malo = correo('¡Nuevo piso en tu búsqueda: &lt;/script&gt;$&amp;!', altaIdealista.html.replace('Ensanche del Faro', '&lt;/script&gt;&lt;script&gt;x()'));
  writeFileSync(en('malo.eml'), aEml(malo));
  const { salida } = await ejecutar(t, 'importar', en('malo.eml'), '--salida', en('malo'));
  assert.equal(salida, 0);
  const html = leer('malo', 'radar.html');
  assert.equal(html.includes('<script>x()'), false);
  assert.equal(incluidos(html).eventos.length, 1);
});

test('los errores se explican y devuelven un código distinto de cero', async (t) => {
  for (const [argumentos, mensaje] of [
    [['importar'], /di qué archivos/],
    [['importar', en('no-existe.mbox')], /no encuentro el archivo/],
    [['importar', en('suelto.eml'), '--inventada'], /inventada/],
    [['anonimizar'], /di qué correo/],
    [['otra-cosa'], /radar-vivienda importar/],
  ]) {
    const { salida, texto } = await ejecutar(t, ...argumentos);
    assert.equal(salida, 1);
    assert.match(texto, mensaje);
  }
  writeFileSync(en('personal.eml'), personal);
  const vacio = await ejecutar(t, 'importar', en('personal.eml'), '--salida', en('vacio'));
  assert.equal(vacio.salida, 1);
  assert.match(vacio.texto, /no hay ningún anuncio de venta/);
  assert.equal(spawnSync(process.execPath, [PROGRAMA, 'ayuda'], { encoding: 'utf8' }).status, 0);
});

test('demo sirve la página solo en este ordenador', async () => {
  const proceso = spawn(process.execPath, [PROGRAMA, 'demo', '--puerto', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const aviso = String(await new Promise((listo) => proceso.stdout.once('data', listo)));
    const url = aviso.match(/http:\/\/127\.0\.0\.1:\d+/)[0];
    const r = await fetch(url);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<title>Radar de vivienda/);
  } finally {
    proceso.kill();
  }
});

test('anonimizar conserva la forma y cambia lo personal', async (t) => {
  writeFileSync(en('mio.eml'), aEml(correo('¡Nuevo piso en tu búsqueda: Casa de Ana!', `<p>Hola, Ana:</p>${altaIdealista.html}<p>Llama al 612 345 678 o a ana@example.net</p><p>Ana, puedes darte de baja</p>`)));
  const { texto } = await ejecutar(t, 'anonimizar', en('mio.eml'));
  assert.doesNotMatch(texto, /Ana\b|Brújula|Ensanche|Quimera|345|example\.net|900000101/);
  assert.match(texto, /Piso en Calle A, 1, Barrio A, Municipio A/);
  assert.match(texto, /Asunto: ¡Nuevo piso en tu búsqueda: Alerta A!/);
  assert.match(texto, /3 hab\. 80 m² 4ª planta exterior con ascensor/);
  assert.match(texto, /"dir": "Calle A, 1"/);
  const foto = await ejecutar(t, 'anonimizar', en('suelto.eml'), '--ocultar', 'baño');
  assert.doesNotMatch(foto.texto, /Quilla|Astilleros|[Qq]uimera|900000303|baño/);
  assert.match(foto.texto, /⟦F900000000 \/es\/comprar\/vivienda\/municipio\/terraza-ascensor\/900000000\/d⟧/);
});

test('anonimizar también tapa un correo que no se entiende, que es para lo que sirve', async (t) => {
  const ficha = (cabecera) => `<p>Hola Lucía,</p>${fichaIdealista({ id: 900000101, cabecera, lineas: ['250.000 euros', '3 hab. 80 m² 4ª planta', 'Junto a la calle Escollera'] })}<p>Lucía Gómez, puedes darte de baja</p>`;
  for (const cabecera of ['Piso en Glorieta del Compás, 7, Los Muelles, Puerto Quimera', 'Ático en Gran Vía, 30, Sal, Puerto Quimera', "Piso en Passatge de l'Ancla, 3, Los Muelles, Puerto Quimera"]) {
    writeFileSync(en('raro.eml'), aEml(correo('¡Nuevo piso en tu búsqueda: Cerca de mamá, La Lonja!', ficha(cabecera))));
    const { texto } = await ejecutar(t, 'anonimizar', en('raro.eml'));
    assert.match(texto, /Asunto: ¡Nuevo piso en tu búsqueda: Alerta A!/);
    assert.match(texto, /Lo que entiende el Radar: ningún anuncio/);
    assert.doesNotMatch(texto, /mamá|Lonja|Compás|Ancla|Muelles|\bSal\b|Quimera|Escollera|Lucía|Gómez|, (7|30|3),/, cabecera);
    assert.match(texto, /en [^\n]+ A, 1, Barrio A, Municipio A\n250\.000 euros/);
    assert.match(texto, /puede quedar algún nombre a la vista/);
  }
});

test('anonimizar: calles sueltas, y frases que solo lo parecen', () => {
  assert.equal(anonimizar('Calle Real, 3\nPlaza Mayor\nCalle Real'), 'Calle Z, 1\nPlaza Y\nCalle Z');
  assert.equal(anonimizar('El precio ronda los 200.000 €'), 'El precio ronda los 200.000 €');
  assert.equal(anonimizar('noresponder@idealista.com'), 'noresponder@idealista.com');
});

test('un correo dañado no impide leer los demás', async (t) => {
  const danado = aEml(altaIdealista, { base64: true }).replace(/(\r\n--frontera--)/, '\r\n____\r\nEnviado a la lista «vecinos»$1');
  const roto = aEml(altaIdealista).replace('Content-Type: text/html; charset=utf-8', 'Content-Type: text/html; charset=utf-8; boundary="("');
  writeFileSync(en('danados.mbox'), [danado, roto, aEml(rebajaIdealista)].map((c) => `From 1@xxx Tue Nov 03 10:00:00 +0000 2026\n${c}\n`).join(''));
  const { salida, texto } = await ejecutar(t, 'importar', en('danados.mbox'), '--salida', en('danados'));
  assert.equal(salida, 0, texto);
  assert.match(texto, /\n2 avisos nuevos/);
});
