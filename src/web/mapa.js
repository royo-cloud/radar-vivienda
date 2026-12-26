import { cuantil } from '../nucleo/estadistica.js';
import { $, esc } from './dom.js';
import { buscarVivienda, emitir, estado } from './estado.js';
import { calleCorta, colorDeVivienda, eur, nombreDeVivienda, num, textoDiferencia } from './formato.js';
import { crearLienzo, repartirRotulos, rotulo, trazo } from './lienzo.js';

/**
 * Mapa propio en SVG: calles del IGN, contornos de barrio y viviendas. No carga
 * nada de fuera salvo que el usuario pida el callejero de fondo.
 */

const RADIO = 7.5;
const RADIO_ABIERTA = 11;
const TESELA = 'https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&layer=IGNBase-gris&style=default&tilematrixset=GoogleMapsCompatible&Format=image/jpeg';

const mapa = { visibles: [], barrio: '', fondo: false };
let lienzo;

export function iniciarMapa() {
  const svg = $('mapa-svg');
  lienzo = crearLienzo(svg, pintarMapa);
  $('mapa-acercar').onclick = () => lienzo.escalar(0.62);
  $('mapa-alejar').onclick = () => lienzo.escalar(1.6);
  $('mapa-todo').onclick = () => {
    lienzo.olvidar();
    pintarMapa();
  };
  $('mapa-fondo').onclick = () => {
    mapa.fondo = !mapa.fondo;
    pintarMapa();
  };
  svg.addEventListener('click', (e) => {
    const clave = e.target.dataset && e.target.dataset.abrir;
    if (clave && !lienzo.arrastrando()) emitir('abrir', clave);
  });
}

/** Viviendas que hay que dibujar y barrio elegido; vuelve a encuadrar si cambian. */
export function mostrarEnMapa(viviendas, barrio) {
  mapa.visibles = viviendas;
  if (barrio !== mapa.barrio) lienzo.olvidar();
  mapa.barrio = barrio;
  pintarMapa();
}

export function reiniciarMapa() {
  lienzo.olvidar();
}

/** Los contornos de la zona o, si no hay, sus viviendas. */
function puntosQueEncuadrar() {
  const { callejero, viviendas } = estado.analisis;
  const marco = callejero.barrios.filter((b) => !mapa.barrio || b.barrio === mapa.barrio).flatMap((b) => b.anillo);
  if (marco.length) return marco;
  const p = viviendas.filter((v) => v.punto && (!mapa.barrio || v.barrio === mapa.barrio)).map((v) => v.punto);
  if (!p.length) return null;
  // Sin contar los extremos: una calle mal situada no debe alejar todo el mapa
  const q = (eje, c) => cuantil(p.map((z) => z[eje]), c);
  return [{ x: q('x', 0.02) - 120, y: q('y', 0.02) - 120 }, { x: q('x', 0.98) + 120, y: q('y', 0.98) + 120 }];
}

export function pintarMapa() {
  const svg = $('mapa-svg');
  if (!svg.clientWidth || !estado.analisis) return;
  const { callejero } = estado.analisis;
  const vista = lienzo.encajar(lienzo.vista() ? null : puntosQueEncuadrar());
  $('mapa-vacio').hidden = Boolean(vista);
  if (!vista) {
    svg.innerHTML = '';
    return;
  }
  const hayFondo = estado.anfitrion.red && !estado.zona.ficticia;
  $('mapa-fondo').hidden = !hayFondo;
  $('mapa-fondo').setAttribute('aria-pressed', mapa.fondo);
  $('mapa-atribucion').textContent = estado.zona.ficticia
    ? 'Calles inventadas.'
    : callejeroDeFondo() ? 'Mapa base: IGN, CC BY 4.0 scne.es' : 'Calles: CartoCiudad, CC BY 4.0 scne.es';

  const px = lienzo.pixel(); // metros por píxel
  const abierta = estado.abierta && buscarVivienda(estado.abierta);
  svg.innerHTML =
    (callejeroDeFondo() ? teselas(callejero.proyeccion, px) : '') +
    contornos(callejero) +
    (callejeroDeFondo() ? '' : calles(callejero, abierta && abierta.via, px)) +
    puntos(abierta, px);
}

const callejeroDeFondo = () => mapa.fondo && estado.anfitrion.red && !estado.zona.ficticia;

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
  const largo = (l) => l.reduce((s, p, i) => (i ? s + Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) : 0), 0);
  const nombres = vias
    .map(([clave, via]) => {
      const tramo = via.tramos.reduce((a, b) => (largo(b) > largo(a) ? b : a));
      return { texto: calleCorta(via.nombre), centro: tramo[tramo.length >> 1], cabe: largo(tramo), fijo: clave === abierta };
    })
    .sort((a, b) => b.cabe - a.cabe);
  return repartirRotulos(nombres, lienzo.vista(), px).map((r) => rotulo(esc(r.texto), r.centro, px)).join('');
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
  const v = lienzo.vista();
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
