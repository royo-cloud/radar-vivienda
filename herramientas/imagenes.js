#!/usr/bin/env node
/**
 * Rehace las imágenes de la documentación a partir de la ciudad inventada: la
 * portada, las capturas y el recorrido animado. Hace falta Playwright y, para el
 * GIF, ffmpeg.
 *
 *   npm run construir && npm run imagenes
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { RAIZ } from './construir.js';

const DESTINO = join(RAIZ, 'docs/imagenes');
const RADAR = pathToFileURL(join(RAIZ, 'dist/radar.html')).href;

/* ---------- Portada: una fachada en la que cada toldo es un anuncio ---------- */

const VERDE = ['#0c5a42', '#0f664b'];
const TONOS = {
  azul: ['#1757ac', '#2164ba'], celeste: ['#6aabf1', '#7db6f4'], rosa: ['#f08a8a', '#f39a9a'], rojo: ['#c22a2c', '#cc3b3d'],
};
/** Los pisos que se apartan de su valor: columna, fila, tono y diferencia. */
const APARTADOS = [[3, 0, 'rojo', '+24 %'], [1, 1, 'azul', '−23 %'], [4, 1, 'rosa', '+11 %'], [2, 2, 'celeste', '−12 %'], [0, 3, 'celeste', '−15 %']];

function balcon(x, y, [oscuro, claro], etiqueta, bajado) {
  const ancho = 104;
  const alto = 34 + bajado;
  const franjas = Array.from({ length: 8 }, (_, i) => {
    const [a, b] = [x + (i * ancho) / 8, x + ((i + 1) * ancho) / 8];
    const vuelo = (q) => x + ancho / 2 + (q - x - ancho / 2) * 1.13; // el toldo sale hacia la calle
    const [c, d] = [vuelo(a), vuelo(b)];
    return `<path d="M${a} ${y}H${b}L${d} ${y + alto}A${(d - c) / 2} 6 0 0 1 ${c} ${y + alto}Z" fill="${i % 2 ? claro : oscuro}"/>`;
  }).join('');
  const barrotes = Array.from({ length: 13 }, (_, i) => `<path d="M${x - 4 + i * 9.33} ${y + 88}V${y + 116}"/>`).join('');
  const rotulo = etiqueta
    ? `<g transform="translate(${x + ancho / 2} ${y + alto - 13})"><rect x="-33" y="-15" width="66" height="25" rx="4" fill="#fff"/><text y="4" text-anchor="middle" class="rotulo">${etiqueta}</text></g>`
    : '';
  return `<rect x="${x + 6}" y="${y}" width="${ancho - 12}" height="116" fill="#26312c"/>
    <path d="M${x + 6} ${y}h${ancho / 2 - 8}v116h-${ancho / 2 - 8}z" fill="#33413b"/>
    <path d="M${x - 2} ${y + 4}h${ancho + 4}l6 ${alto + 6}h-${ancho + 16}z" fill="#17201c" opacity=".16"/>${franjas}${rotulo}
    <g stroke="#17201c" stroke-width="1.6" fill="none">${barrotes}<path stroke-width="3" d="M${x - 6} ${y + 88}h${ancho + 12}M${x - 6} ${y + 116}h${ancho + 12}"/></g>`;
}

function portada(ancho, alto) {
  const [columnas, paso, altura] = [5, 146, 158];
  const filas = Math.floor(alto / altura);
  const izquierda = ancho - columnas * paso - 4;
  const arriba = (alto - filas * altura) / 2 + 21;
  let balcones = '';
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      const [, , tono, etiqueta] = APARTADOS.find(([cx, fy]) => cx === c && fy === f) || [];
      balcones += balcon(izquierda + c * paso + 22, arriba + f * altura, tono ? TONOS[tono] : VERDE, etiqueta, ((c * 7 + f * 5 + 12) % 4) * 7);
    }
  }
  const fuente = (familia, archivo) => `@font-face{font-family:"${familia}";font-weight:100 900;src:url(data:font/woff2;base64,${readFileSync(join(RAIZ, 'src/web/fuentes', archivo)).toString('base64')})}`;
  return `<!DOCTYPE html><style>${fuente('Familjen Grotesk', 'familjen-grotesk.woff2')}${fuente('Hanken Grotesk', 'hanken-grotesk.woff2')}
    body{margin:0;width:${ancho}px;height:${alto}px;overflow:hidden;position:relative;background:#eef1ef}
    svg{position:absolute;inset:0}.rotulo{font:700 17px "Familjen Grotesk";fill:#17201c}
    main{position:absolute;left:64px;top:0;bottom:0;width:${izquierda - 84}px;display:flex;flex-direction:column;justify-content:center}
    h1{font:700 92px/.92 "Familjen Grotesk";letter-spacing:-.02em;color:#0c5a42;margin:0 0 26px}
    p{font:500 26px/1.32 "Hanken Grotesk";color:#17201c;margin:0;text-wrap:balance}</style>
    <svg width="${ancho}" height="${alto}"><defs><pattern id="ladrillo" width="46" height="24" patternUnits="userSpaceOnUse"><path d="M0 .5H46M0 12.5H46M12.5 0V12M35.5 12V24" stroke="#dde3df" fill="none"/></pattern></defs>
    <rect x="${izquierda}" width="${ancho}" height="${alto}" fill="url(#ladrillo)"/><path d="M${izquierda} 0V${alto}" stroke="#cfd6d2" stroke-width="2"/>${balcones}</svg>
    <main><h1>Radar de vivienda</h1><p>Tus alertas de idealista y Fotocasa guardan la historia de cada piso. Úsala para anticipar.</p></main>`;
}

/* ---------- Capturas ---------- */

async function abrir(navegador, opciones) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, ...opciones });
  const pagina = await contexto.newPage();
  await pagina.goto(RADAR);
  await pagina.waitForSelector('#anticipar-rebajas button');
  return pagina;
}
const ir = async (p, vista) => {
  await p.click(`nav a[href="#${vista}"]`);
  await p.waitForSelector(`#vista-${vista}`, { state: 'visible' });
};
const guardar = (p, nombre, opciones = {}) => p.screenshot({ path: join(DESTINO, nombre), ...opciones });

async function capturas(navegador) {
  for (const [esquema, sufijo] of [['light', ''], ['dark', '-oscuro']]) {
    const p = await abrir(navegador, { colorScheme: esquema, viewport: { width: 1280, height: 976 } });
    await guardar(p, `anticipar${sufijo}.png`);
    await p.setViewportSize({ width: 1280, height: 1090 });
    await ir(p, 'mapa');
    await guardar(p, `mapa${sufijo}.png`);
    await p.click('#lista button >> nth=1');
    await p.click('#ficha-tasar');
    await p.waitForSelector('.testigos');
    await p.evaluate(() => document.querySelector('.tasacion').scrollIntoView());
    await guardar(p, `tasar${sufijo}.png`);
    await p.evaluate(() => scrollTo(0, 0));
    await p.setViewportSize({ width: 1280, height: 1300 });
    await ir(p, 'mercado');
    await p.addStyleTag({ content: 'details { visibility: hidden }' });
    const abajo = await p.evaluate(() => document.getElementById('mercado-meses').getBoundingClientRect().bottom);
    await guardar(p, `mercado${sufijo}.png`, { clip: { x: 0, y: 0, width: 1280, height: Math.ceil(abajo) + 14 } });
    await p.context().close();
  }
}

/** Recorrido animado: de los pronósticos a la ficha, y de la ficha a la tasación. */
async function recorrido(navegador) {
  const carpeta = mkdtempSync(join(tmpdir(), 'recorrido-'));
  const p = await abrir(navegador, { viewport: { width: 1100, height: 780 }, deviceScaleFactor: 1 });
  const lista = [];
  const foto = async (segundos) => {
    const ruta = join(carpeta, `${String(lista.length).padStart(3, '0')}.png`);
    await p.screenshot({ path: ruta });
    lista.push([ruta, segundos]);
  };
  await foto(2.4);
  await p.fill('#a-precio', '260.000');
  await p.check('#a-ascensor');
  await foto(1.8);
  await p.click('#anticipar-urgentes button >> nth=0');
  await p.waitForSelector('#ficha h2');
  await p.evaluate(() => scrollTo(0, 0));
  await foto(2.6);
  await p.click('#ficha-tasar');
  await p.waitForSelector('.testigos');
  const alto = await p.evaluate(() => document.querySelector('.tasacion').getBoundingClientRect().top + scrollY - 12);
  for (let i = 1; i <= 8; i++) {
    await p.evaluate((y) => scrollTo(0, y), (alto * i) / 8);
    await foto(i < 8 ? 0.06 : 2.6);
  }
  for (let i = 1; i <= 10; i++) {
    await p.evaluate((y) => scrollTo(0, y), alto + i * 62);
    await foto(i < 10 ? 0.06 : 2.6);
  }
  await p.evaluate(() => scrollTo(0, 0));
  await ir(p, 'mercado');
  await foto(2.6);
  await p.context().close();

  const guion = lista.flatMap(([ruta, s]) => ['-loop', '1', '-t', String(s), '-i', ruta]);
  const entradas = lista.map((_, i) => `[${i}:v]`).join('');
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', ...guion.flatMap((x) => (x === '-loop' ? ['-framerate', '15', x] : [x])),
    '-filter_complex', `${entradas}concat=n=${lista.length}:v=1:a=0,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
    join(DESTINO, 'recorrido.gif')], { stdio: 'inherit' });
  rmSync(carpeta, { recursive: true });
  if (r.error) console.error('Sin ffmpeg no se puede hacer el recorrido animado.');
}

const navegador = await chromium.launch();
for (const [nombre, ancho, alto] of [['portada.png', 1280, 480], ['social.png', 1280, 640]]) {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: nombre === 'portada.png' ? 2 : 1 });
  await p.setContent(portada(ancho, alto));
  await p.evaluate(() => document.fonts.ready);
  await guardar(p, nombre);
}
if (!process.argv.includes('--solo-portada')) {
  await capturas(navegador);
  await recorrido(navegador);
}
await navegador.close();
