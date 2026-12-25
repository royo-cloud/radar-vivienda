import { cuantil } from '../nucleo/estadistica.js';
import { $, esc } from './dom.js';
import { buscarVivienda, emitir, estado } from './estado.js';
import { calleCorta, colorDeVivienda, eur, nombreDeVivienda, num, textoDiferencia } from './formato.js';

/**
 * Mapa propio en SVG: calles del IGN, contornos de barrio y viviendas. No carga
 * nada de fuera salvo que el usuario pida el callejero de fondo.
 */

const MARGEN = 1.12;
const RADIO = 7.5;
const RADIO_ABIERTA = 11;
const TESELA = 'https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&layer=IGNBase-gris&style=default&tilematrixset=GoogleMapsCompatible&Format=image/jpeg';

const mapa = { vista: null, inicial: null, visibles: [], barrio: '', fondo: false, arrastre: null };

export function iniciarMapa() {
  const svg = $('mapa-svg');
  $('mapa-acercar').onclick = () => escalar(0.62);
  $('mapa-alejar').onclick = () => escalar(1.6);
  $('mapa-todo').onclick = () => {
    mapa.vista = null;
    pintarMapa();
  };
  $('mapa-fondo').onclick = () => {
    mapa.fondo = !mapa.fondo;
    pintarMapa();
  };
  svg.addEventListener('pointerdown', (e) => {
    if (mapa.vista) mapa.arrastre = { x: e.clientX, y: e.clientY, vista: { ...mapa.vista }, movido: 0 };
  });
  addEventListener('pointermove', mover);
  addEventListener('pointerup', () => {
    if (mapa.arrastre && mapa.arrastre.movido > 5) pintarMapa();
    setTimeout(() => {
      mapa.arrastre = null;
    });
  });
  svg.addEventListener('click', (e) => {
    const clave = e.target.dataset && e.target.dataset.abrir;
    if (clave && !(mapa.arrastre && mapa.arrastre.movido > 5)) emitir('abrir', clave);
  });
}

function mover(e) {
  const a = mapa.arrastre;
  if (!a || !mapa.vista) return;
  const escala = mapa.vista.w / $('mapa-svg').clientWidth;
  const [dx, dy] = [e.clientX - a.x, e.clientY - a.y];
  a.movido = Math.max(a.movido, Math.hypot(dx, dy));
  if (a.movido <= 5) return;
  Object.assign(mapa.vista, { x: a.vista.x - dx * escala, y: a.vista.y - dy * escala });
  encuadrar();
}

const encuadrar = () => $('mapa-svg').setAttribute('viewBox', [mapa.vista.x, mapa.vista.y, mapa.vista.w, mapa.vista.h].join(' '));

function escalar(k) {
  if (!mapa.vista) return;
  const v = mapa.vista;
  const w = Math.min(mapa.inicial.w * 1.3, Math.max(mapa.inicial.w / 9, v.w * k));
  const f = w / v.w;
  mapa.vista = { x: v.x + (v.w * (1 - f)) / 2, y: v.y + (v.h * (1 - f)) / 2, w, h: v.h * f };
  pintarMapa();
}

/** Viviendas que hay que dibujar y barrio elegido; vuelve a encuadrar si cambian. */
export function mostrarEnMapa(viviendas, barrio) {
  mapa.visibles = viviendas;
  if (barrio !== mapa.barrio) mapa.vista = null;
  mapa.barrio = barrio;
  pintarMapa();
}

export function reiniciarMapa() {
  mapa.vista = null;
}

function encuadreInicial(proporcion) {
  const { callejero, viviendas } = estado.analisis;
  let marco = callejero.barrios.filter((b) => !mapa.barrio || b.barrio === mapa.barrio).flatMap((b) => b.anillo);
  if (!marco.length) {
    const p = viviendas.filter((v) => v.punto && (!mapa.barrio || v.barrio === mapa.barrio)).map((v) => v.punto);
    if (!p.length) return null;
    // Sin contar los extremos: una calle mal situada no debe alejar todo el mapa
    const q = (eje, c) => cuantil(p.map((z) => z[eje]), c);
    marco = [{ x: q('x', 0.02) - 120, y: q('y', 0.02) - 120 }, { x: q('x', 0.98) + 120, y: q('y', 0.98) + 120 }];
  }
  const [x0, x1] = [Math.min(...marco.map((p) => p.x)), Math.max(...marco.map((p) => p.x))];
  const [y0, y1] = [Math.min(...marco.map((p) => p.y)), Math.max(...marco.map((p) => p.y))];
  let [w, h] = [(x1 - x0) * MARGEN, (y1 - y0) * MARGEN];
  if (w / h < proporcion) w = h * proporcion;
  else h = w / proporcion;
  return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
}

export function pintarMapa() {
  const svg = $('mapa-svg');
  if (!svg.clientWidth || !estado.analisis) return;
  const { callejero } = estado.analisis;
  if (!mapa.vista) {
    mapa.vista = encuadreInicial(svg.clientWidth / Math.max(1, svg.clientHeight));
    mapa.inicial = mapa.vista && { ...mapa.vista };
  }
  $('mapa-vacio').hidden = Boolean(mapa.vista);
  if (!mapa.vista) {
    svg.innerHTML = '';
    return;
  }
  const hayFondo = estado.anfitrion.red && !estado.zona.ficticia;
  $('mapa-fondo').hidden = !hayFondo;
  $('mapa-fondo').setAttribute('aria-pressed', mapa.fondo);
  $('mapa-atribucion').textContent = estado.zona.ficticia
    ? 'Calles inventadas.'
    : callejeroDeFondo() ? 'Mapa base: IGN, CC BY 4.0 scne.es' : 'Calles: CartoCiudad, CC BY 4.0 scne.es';

  const px = mapa.vista.w / svg.clientWidth; // metros por píxel
  const abierta = estado.abierta && buscarVivienda(estado.abierta);
  encuadrar();
  svg.innerHTML =
    (callejeroDeFondo() ? teselas(callejero.proyeccion, px) : '') +
    contornos(callejero) +
    (callejeroDeFondo() ? '' : calles(callejero, abierta && abierta.via, px)) +
    puntos(abierta, px);
}

const callejeroDeFondo = () => mapa.fondo && estado.anfitrion.red && !estado.zona.ficticia;
const trazo = (linea) => `M${linea.map((p) => `${p.x.toFixed(0)} ${p.y.toFixed(0)}`).join('L')}`;

function contornos({ barrios }) {
  return barrios
    .map((b) => `<path d="${trazo(b.anillo)}Z" fill="var(--barrio)" fill-opacity="${callejeroDeFondo() ? 0.25 : 1}" stroke="var(--sub)" stroke-width="1.5" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>`)
    .join('');
}

function calles(callejero, abierta, px) {
  const vias = Object.entries(callejero.calles);
  const lineas = vias
    .map(([clave, via]) => {
      const destacada = clave === abierta;
      return `<path d="${via.tramos.map(trazo).join('')}" fill="none" stroke="var(--${destacada ? 'ink' : 'calle'})" stroke-width="${destacada ? 4 : 3}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    })
    .join('');
  return lineas + rotulos(vias, abierta, px);
}

/** Nombres de calle, de las más largas a las más cortas y solo donde caben sin pisarse. */
function rotulos(vias, abierta, px) {
  const v = mapa.vista;
  const puestos = [];
  const largo = (l) => l.reduce((s, p, i) => (i ? s + Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) : 0), 0);
  return vias
    .map(([clave, via]) => {
      const tramo = via.tramos.reduce((a, b) => (largo(b) > largo(a) ? b : a));
      return { clave, nombre: calleCorta(via.nombre), centro: tramo[tramo.length >> 1], largo: largo(tramo) };
    })
    .sort((a, b) => b.largo - a.largo)
    .map(({ clave, nombre, centro, largo: metros }) => {
      const ancho = nombre.length * 6.6 * px;
      const caja = [centro.x - ancho / 2, centro.y - 8 * px, centro.x + ancho / 2, centro.y + 8 * px];
      const fuera = caja[0] < v.x || caja[2] > v.x + v.w || caja[1] < v.y || caja[3] > v.y + v.h;
      const pisa = puestos.some((q) => caja[0] < q[2] && caja[2] > q[0] && caja[1] < q[3] && caja[3] > q[1]);
      if ((clave !== abierta && metros < ancho * 0.7) || fuera || pisa) return '';
      puestos.push(caja);
      return `<text x="${centro.x}" y="${centro.y + 4 * px}" text-anchor="middle" style="font-size:${12 * px}px;stroke-width:${3 * px}px">${esc(nombre)}</text>`;
    })
    .join('');
}

function puntos(abierta, px) {
  const lista = mapa.visibles.filter((v) => v.punto);
  if (abierta && abierta.punto && !lista.includes(abierta)) lista.unshift(abierta);
  // Las primeras de la lista (las más interesantes según el orden elegido) quedan encima
  const orden = lista.slice().reverse().sort((a, b) => (a === abierta) - (b === abierta));
  return orden
    .map((v) => {
      const color = colorDeVivienda(v);
      const { x, y, exacto } = v.punto;
      const ayuda = `${nombreDeVivienda(v)}: ${eur(v.precio)}, ${v.m2 ? num(v.m2) : '–'} m². ${textoDiferencia(v)}`;
      return `<circle class="vivienda" data-abrir="${esc(v.clave)}" data-ayuda="${esc(ayuda)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(v === abierta ? RADIO_ABIERTA : RADIO) * px}" fill="${exacto ? color : 'var(--bg)'}" stroke="${exacto ? 'var(--bg)' : color}" stroke-width="${(exacto ? 2 : 3.5) * px}"/>`;
    })
    .join('');
}

/** Teselas del mapa base del IGN que cubren la vista, colocadas en la proyección local. */
function teselas(proyeccion, px) {
  const v = mapa.vista;
  const { lat } = proyeccion.centro;
  const z = Math.max(6, Math.min(18, Math.round(Math.log2((156543.03 * Math.cos((lat * Math.PI) / 180)) / px))));
  const n = 2 ** z;
  const aTesela = (p) => {
    const g = proyeccion.aGrados(p);
    const s = Math.sin((g.lat * Math.PI) / 180);
    return { col: ((g.lng + 180) / 360) * n, fila: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
  };
  const esquina = (col, fila) =>
    proyeccion.aMetros({ lng: (col / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * fila) / n))) * 180) / Math.PI });
  const a = aTesela({ x: v.x, y: v.y });
  const b = aTesela({ x: v.x + v.w, y: v.y + v.h });
  let html = '';
  for (let col = Math.floor(a.col); col <= Math.floor(b.col); col++) {
    for (let fila = Math.floor(a.fila); fila <= Math.floor(b.fila); fila++) {
      const [p, q] = [esquina(col, fila), esquina(col + 1, fila + 1)];
      const url = `${TESELA}&TileMatrix=${z}&TileRow=${fila}&TileCol=${col}`;
      html += `<image href="${esc(url)}" x="${p.x}" y="${p.y}" width="${q.x - p.x + px * 0.5}" height="${q.y - p.y + px * 0.5}" preserveAspectRatio="none"/>`;
    }
  }
  return html;
}
