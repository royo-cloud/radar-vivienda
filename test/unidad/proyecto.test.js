import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { RAIZ, construir } from '../../herramientas/construir.js';
import { PORTALES } from '../../src/portales/index.js';

const archivos = () =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: RAIZ, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && existsSync(join(RAIZ, f)) && !/\.(png|woff2|gif|ico)$|(^|\/)package-lock\.json$/.test(f));

test('dist/ está al día con src/', () => {
  for (const [ruta, contenido] of Object.entries(construir())) {
    assert.ok(readFileSync(join(RAIZ, ruta), 'utf8') === contenido, `${ruta}: ejecuta «npm run construir»`);
  }
});

test('la aplicación solo puede hablar con servicios oficiales', () => {
  const html = readFileSync(join(RAIZ, 'dist/radar.html'), 'utf8');
  const politica = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(politica, /default-src 'none'/);
  assert.doesNotMatch(politica.match(/script-src [^;]+/)[0], /unsafe|http/);
  const permitidos = politica.match(/connect-src ([^;]+)/)[1].split(' ').map((u) => new URL(u).hostname);
  assert.deepEqual(permitidos.sort(), ['ovc.catastro.meh.es', 'services-eu1.arcgis.com', 'servicios.ine.es', 'www.cartociudad.es']);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=/, 'todo va dentro del archivo');
});

test('el repositorio no contiene datos de nadie', () => {
  // Dominios reservados para ejemplos y remitentes de los portales
  const permitidos = ['example.com', 'example.org', 'example.net', 'example', ...PORTALES.map((p) => p.gmail.conAlerta.match(/@(\S+)/)[1])];
  const dominio = (correo) => correo.replace(/^.*@/, '').replace(/[.-]+$/, '').toLowerCase();
  for (const f of archivos()) {
    const texto = readFileSync(join(RAIZ, f), 'utf8');
    for (const [correo] of texto.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g)) {
      if (/^[\w./-]+@\d|^@/.test(correo)) continue; // versiones: actions/checkout@4.1
      assert.ok(permitidos.some((d) => dominio(correo) === d || dominio(correo).endsWith(`.${d}`)), `${f}: ${correo}`);
    }
    // Los números de anuncio de los ejemplos están en un rango que los portales no usan
    for (const [, id] of texto.matchAll(/inmueble\/(\d{6,})/g)) assert.match(id, /^9000\d{5}$/, `${f}: anuncio ${id}`);
  }
});

test('la versión es la misma en todas partes', () => {
  const { version } = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8'));
  for (const f of ['programa/package.json', 'programa/package-lock.json']) assert.equal(JSON.parse(readFileSync(join(RAIZ, f), 'utf8')).version, version, f);
  for (const f of ['CHANGELOG.md', 'CITATION.cff', 'README.md', 'dist/apps-script/Codigo.gs']) assert.ok(readFileSync(join(RAIZ, f), 'utf8').includes(version), f);
});

test('los enlaces internos de la documentación llevan a algún sitio', () => {
  const documentos = archivos().filter((f) => f.endsWith('.md'));
  const leer = (f) => readFileSync(join(RAIZ, f), 'utf8');
  /** Ancla que GitHub da a un título: sin signos, en minúsculas y con guiones. */
  const ancla = (titulo) => titulo.replace(/[`*]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
  const anclas = (f) => [...leer(f).matchAll(/^#{1,6} (.+)$/gm)].map((m) => ancla(m[1]));
  for (const f of documentos) {
    const enlaces = [...leer(f).matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1] || m[2]);
    for (const enlace of enlaces.filter((e) => !/^[a-z]+:/.test(e))) {
      const [ruta, titulo] = enlace.split('#');
      const destino = ruta ? join(dirname(f), ruta) : f;
      assert.ok(existsSync(join(RAIZ, destino)), `${f}: ${enlace}`);
      if (titulo) assert.ok(anclas(destino).includes(decodeURIComponent(titulo)), `${f}: ${enlace}`);
    }
    // [texto][referencia] y su definición
    const definidas = new Set([...leer(f).matchAll(/^\[([^\]]+)\]: /gm)].map((m) => m[1]));
    for (const [, r] of leer(f).matchAll(/\]\[([^\]]+)\]/g)) assert.ok(definidas.has(r), `${f}: falta la referencia [${r}]`);
  }
});
