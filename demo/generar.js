#!/usr/bin/env node
/**
 * Genera la zona de demostración: una ciudad que no existe, con calles, pisos y
 * anuncios inventados. Los precios y las rebajas siguen fórmulas conocidas (VERDAD), así
 * que además de enseñar la aplicación sirve para comprobar que los modelos las recuperan.
 *
 *   node demo/generar.js   ->  demo/datos.json
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MERCADO } from '../src/datos/mercado.js';
import { COLUMNAS } from '../src/nucleo/eventos.js';
import { sumarDias } from '../src/nucleo/fechas.js';
import { normalizarCalle } from '../src/nucleo/calles.js';
import { proyeccionLocal } from '../src/nucleo/geometria.js';

export const HOY = '2026-11-30';
const INICIO = '2026-03-02';
const DIAS = 273;
const MUNICIPIO = 'Puerto Quimera';
const ZONA = 'Puerto Quimera';
/** En mitad del mar: nadie vive aquí. */
const CENTRO = { lat: 39.35, lng: 1.05 };

/** Efectos verdaderos sobre el logaritmo del €/m². */
export const VERDAD = {
  base: Math.log(3350),
  tamano: -0.12,
  tamano2: 0.06,
  sotano: -0.3,
  bajo: -0.14,
  sinAscensor: -0.17,
  alta: 0.05,
  interior: -0.09,
  reformada: 0.09,
  porReformar: -0.13,
  garaje: 0.06,
  atico: 0.1,
  barrios: { 'Ensanche del Faro': 0, 'Casco Viejo': -0.08, 'Los Astilleros': 0.12 },
  microzona: 0.07, // amplitud de la variación suave dentro de cada barrio
  // Lo que ninguna característica explica. Como en la realidad, los pisos poco corrientes son más imprevisibles
  ruido: (v) => 0.045 + 0.15 * Math.abs(Math.log(v.m2 / 75)) + (v.planta < 0 || v.clase === 'Ático' ? 0.08 : 0),
  /**
   * Rebajas al día de un precio que lleva de tres semanas a tres meses quieto, y por cuánto se
   * multiplican en los demás casos. Una de cada tres viviendas baja en sus 90 primeros días.
   */
  rebaja: { tasa: 0.0036, reciente: 0.8, temprano: 2.4, parado: 0.6, una: 1.6, varias: 2 },
};

/** Probabilidad de que un precio baje hoy, según los días que lleva quieto y las rebajas que ya ha hecho. */
export function tasaDeRebaja(quieto, previas) {
  const r = VERDAD.rebaja;
  const tramo = quieto < 7 ? r.reciente : quieto < 21 ? r.temprano : quieto < 90 ? 1 : r.parado;
  return r.tasa * tramo * (previas > 1 ? r.varias : previas ? r.una : 1);
}

/* ---------- Azar reproducible ---------- */
const SEMILLA = 20261130;
let semilla = SEMILLA;
function azar() {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const normal = () => Math.sqrt(-2 * Math.log(1 - azar())) * Math.cos(2 * Math.PI * azar());
const entre = (a, b) => a + (b - a) * azar();
const entero = (a, b) => Math.floor(entre(a, b + 1));
const uno = (lista) => lista[Math.floor(azar() * lista.length)];
const suerte = (p) => azar() < p;

/* ---------- Calles ---------- */
const BARRIOS = [
  {
    nombre: 'Ensanche del Faro', origen: [40, 0], giro: 0.2, ancho: 6, alto: 5, manzana: [118, 104], curva: 0,
    calles: ['Avenida de los Delfines', 'Calle de la Brújula', 'Calle del Sextante', 'Calle de la Marejada', 'Calle del Astrolabio', 'Calle de la Pleamar',
      'Calle del Levante', 'Calle del Timonel', 'Calle de la Goleta', 'Calle del Ancla', 'Calle de la Bitácora', 'Calle del Velero', 'Calle de la Jarcia'],
  },
  {
    nombre: 'Casco Viejo', origen: [-590, -30], giro: 0.42, ancho: 6, alto: 5, manzana: [68, 72], curva: 16,
    calles: ['Calle de los Toneleros', 'Calle del Aljibe', 'Calle de la Campana Rota', 'Plaza del Pósito', 'Calle de las Redes', 'Calle del Boticario',
      'Travesía del Grumete', 'Calle del Horno Chico', 'Calle de la Sirena', 'Calle del Contramaestre', 'Calle de la Lonja', 'Calle del Cordelero', 'Calle de los Abades'],
  },
  {
    nombre: 'Los Astilleros', origen: [-60, 520], giro: 0.12, ancho: 8, alto: 3, manzana: [126, 92], curva: 6,
    calles: ['Paseo de las Gaviotas', 'Calle de la Quilla', 'Calle del Mascarón', 'Calle de la Dársena', 'Calle del Calafate', 'Calle de la Carena',
      'Calle del Varadero', 'Calle de la Cuaderna', 'Calle del Bauprés', 'Calle de la Amura', 'Calle del Codaste', 'Calle de la Grada', 'Calle del Espeque'],
  },
];

function trazarBarrio(b) {
  const [cos, sen] = [Math.cos(b.giro), Math.sin(b.giro)];
  const [w, h] = [b.ancho * b.manzana[0], b.alto * b.manzana[1]];
  const aPlano = (u, v) => ({
    x: b.origen[0] + (u - w / 2) * cos - (v - h / 2) * sen,
    y: b.origen[1] + (u - w / 2) * sen + (v - h / 2) * cos,
  });
  const lineas = [];
  for (let i = 0; i <= b.alto; i++) lineas.push((t) => aPlano(t * w, i * b.manzana[1] + b.curva * Math.sin(t * 5 + i)));
  for (let i = 0; i <= b.ancho; i++) lineas.push((t) => aPlano(i * b.manzana[0] + b.curva * Math.sin(t * 4 + i * 2), t * h));
  return b.calles.map((nombre, i) => {
    const linea = lineas[i % lineas.length];
    const largo = i <= b.alto ? w : h;
    const puntos = Array.from({ length: 13 }, (_, k) => linea(k / 12));
    // Pares a un lado y nonos al otro, uno cada 11 metros
    const portal = (n) => {
      const p = linea(Math.min(0.98, (n * 5.5) / largo));
      const lado = n % 2 ? 7 : -7;
      return { x: p.x + lado * sen, y: p.y + lado * cos };
    };
    return { nombre, barrio: b.nombre, puntos, portal, portales: Math.floor((largo * 0.95) / 5.5) };
  });
}

/** Variación suave del precio dentro de la ciudad: lo que el modelo debe captar como microzona. */
const microzona = ({ x, y }) => VERDAD.microzona * (Math.sin(x / 210 + 1) + Math.cos(y / 170 - 0.6)) * 0.75;

/* ---------- Viviendas ---------- */
function inventarVivienda(calles) {
  const calle = uno(calles);
  const m2 = Math.round(Math.min(210, Math.max(28, Math.exp(4.33 + 0.33 * normal()))));
  const alturas = calle.barrio === 'Casco Viejo' ? 4 : 9;
  const planta = suerte(0.03) ? -1 : suerte(0.14) ? 0 : entero(1, alturas);
  const asc = suerte(calle.barrio === 'Casco Viejo' ? 0.3 : 0.85) || planta > 5 ? 1 : 0;
  const estado = suerte(0.2) ? 'V' : suerte(0.14) ? 'R' : '';
  const atico = planta === alturas && suerte(0.5);
  const numero = entero(1, calle.portales);
  const v = {
    clase: atico ? 'Ático' : m2 < 38 ? 'Estudio' : 'Piso',
    calle, numero, m2, planta, asc,
    hab: m2 < 38 ? null : Math.max(1, Math.min(6, Math.round(m2 / 31 + 0.35 * normal()))),
    banos: m2 > 95 ? 2 : 1,
    ext: suerte(0.86) ? 1 : 0,
    garaje: suerte(calle.barrio === 'Los Astilleros' ? 0.3 : 0.08) ? 1 : null,
    marcas: estado + (suerte(0.02) ? uno(['O', 'N', 'S']) : ''),
  };
  v.em2 = Math.exp(precioVerdadero(v) + VERDAD.ruido(v) * normal());
  if (/[ONS]/.test(v.marcas)) v.em2 *= 0.5;
  return v;
}

export function precioVerdadero(v) {
  const V = VERDAD;
  const l = Math.log(v.m2 / 75);
  return (
    V.base + V.tamano * l + V.tamano2 * l * l + V.barrios[v.calle.barrio] + microzona(v.calle.portal(v.numero)) +
    (v.planta < 0 ? V.sotano : v.planta === 0 ? V.bajo : 0) +
    (v.planta >= 1 && !v.asc ? V.sinAscensor : 0) +
    (v.planta >= 5 && v.asc ? V.alta : 0) +
    (v.ext ? 0 : V.interior) +
    (/V/.test(v.marcas) ? V.reformada : /R/.test(v.marcas) ? V.porReformar : 0) +
    (v.garaje ? V.garaje : 0) +
    (v.clase === 'Ático' ? V.atico : 0)
  );
}

/* ---------- Anuncios y avisos ---------- */
/** Días que dura un anuncio, repartidos como los que publica idealista. */
function duracion() {
  const u = 1 - azar();
  const P = MERCADO.permanencia;
  const k = Math.min(P.length - 2, P.findIndex((p, i) => i && u >= p[1]) - 1);
  const [[a, p], [b, q]] = k < 0 ? P.slice(-2) : [P[k], P[k + 1]];
  return Math.round(a + ((b - a) * Math.log(u / p)) / Math.log(q / p));
}

/** 249.900 € mejor que 250.000 €. */
const redondo = (p) => Math.round(p / 1000) * 1000 - (suerte(0.45) ? 100 : 0);

function anunciar(v, eventos) {
  const nace = entero(0, DIAS - 3);
  const conNumero = suerte(0.3);
  const conCalle = conNumero || suerte(0.62);
  const dir = conCalle ? v.calle.nombre + (conNumero ? `, ${v.numero}` : '') : '';
  let precio = redondo(v.em2 * v.m2);
  const comunes = {
    clase: v.clase, dir, barrio: v.calle.barrio, municipio: MUNICIPIO, hab: v.hab, m2: v.m2, planta: v.planta, ext: v.ext, asc: v.asc,
    garaje: v.garaje, banos: v.banos, marcas: v.marcas, zona: ZONA,
  };
  const idNuevo = (dia) => String(900000000 + dia * 2100 + entero(0, 2000));
  let portal = suerte(0.12) ? 'f' : 'i';
  let id = idNuevo(nace);
  const avisar = (dia, tipo, antes) => {
    if (dia > DIAS) return;
    const alerta = portal === 'f' ? 'QUIMERA' : 'Pisos Puerto Quimera';
    const ruta = portal === 'f' ? `/es/comprar/vivienda/puerto-quimera/demostracion/${id}/d` : '';
    eventos.push({ ...comunes, fecha: sumarDias(INICIO, dia), portal, id, tipo, precio, antes, alerta: tipo === 'x' ? '' : alerta, ruta, mensaje: '' });
  };

  let dia = nace;
  avisar(dia, suerte(0.9) ? 'n' : 'v');
  const vida = duracion();
  let desde = nace;
  let previas = 0;
  while (++dia < Math.min(nace + vida, DIAS)) {
    if (!suerte(tasaDeRebaja(dia - 1 - desde, previas))) continue;
    const antes = precio;
    precio = redondo(precio * (1 - Math.min(0.12, 0.02 + 0.03 * -Math.log(1 - azar()))));
    if (precio >= antes) continue;
    avisar(dia, 'p', antes);
    desde = dia;
    previas++;
    if (suerte(0.3)) {
      // Se retira y vuelve a salir con otro número: el portal pone a cero sus días
      dia += entero(1, 9);
      avisar(dia, 'x');
      dia += entero(0, 6);
      if (suerte(0.25)) portal = portal === 'f' ? 'i' : 'f';
      id = idNuevo(Math.min(DIAS, dia));
      avisar(dia, 'n');
    }
  }
  const visto = nace + entero(4, 90);
  if (suerte(0.35) && visto > desde && visto < Math.min(nace + vida, DIAS)) avisar(visto, 'v');
  if (suerte(0.08)) avisar(Math.min(DIAS, nace + vida + 5), 'x');
}

/** @param {number} [inicio] otra semilla da otra ciudad con las mismas reglas */
export function generar(inicio = SEMILLA) {
  semilla = inicio;
  const calles = BARRIOS.flatMap(trazarBarrio);
  const eventos = [];
  const viviendas = Array.from({ length: 330 }, () => inventarVivienda(calles));
  for (const v of viviendas) anunciar(v, eventos);
  // Tres chalets, para que se vea que quedan fuera de la comparación
  for (let i = 0; i < 3; i++) {
    const v = { ...inventarVivienda(calles), clase: 'Chalet adosado', m2: 180 + 20 * i, planta: null, marcas: '' };
    anunciar(v, eventos);
  }
  eventos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));

  const proyeccion = proyeccionLocal(CENTRO);
  const g = (p) => proyeccion.aGrados(p);
  const filasCalles = calles.flatMap((c) => {
    const clave = normalizarCalle(c.nombre).clave;
    const medio = g(c.puntos[6]);
    const comunes = { zona: ZONA, municipio: MUNICIPIO, cp: '', nombre: c.nombre, comunidad: '', provincia: '' };
    const via = {
      ...comunes, clave, lat: medio.lat.toFixed(6), lng: medio.lng.toFixed(6), precision: 'calle', refcatastral: '',
      geometria: c.puntos.map(g).map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(' '),
    };
    const usados = [...new Set(viviendas.filter((v) => v.calle === c).map((v) => v.numero))];
    const portales = usados.map((n) => {
      const p = g(c.portal(n));
      return { ...comunes, clave: `${clave} ${n}`, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6), precision: 'portal', refcatastral: '', geometria: '' };
    });
    return [via, ...portales];
  });

  return {
    ficticia: true,
    hoy: HOY,
    zonas: [{ id: 'puerto-quimera', nombre: ZONA, municipio: MUNICIPIO, alertas: ['Pisos Puerto Quimera', 'QUIMERA'], barrios: BARRIOS.map((b) => b.nombre), cp: [], ficticia: true }],
    columnas: COLUMNAS,
    eventos: eventos.map((e) => COLUMNAS.map((c) => (e[c] == null ? '' : e[c]))),
    calles: filasCalles,
    referencias: {
      'puerto-quimera': {
        itp: 0.08, gastos: 1600, reforma: 800, alquiler: 12.5, gastosAlquiler: 0.25, renta: 36500, negociacion: 0.062, costeConstruccion: 1323,
        ipv: Array.from({ length: 24 }, (_, i) => Number((100 * 1.018 ** i).toFixed(2))),
        notariado: [{ fecha: '2026-11-03', nivel: 'cp', ambito: 'CP 00000 (inventado)', tipo: 'Pisos', construccion: 'Segunda mano', em2: 2890, ventas: 412, importe: 228310, superficie: 79, estimado: 'no' }],
      },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const datos = generar();
  const destino = fileURLToPath(new URL('./datos.json', import.meta.url));
  // Una fila por línea: así las diferencias entre versiones se pueden leer
  const lista = (filas) => `[\n${filas.map((f) => JSON.stringify(f)).join(',\n')}\n]`;
  const { eventos, calles, ...resto } = datos;
  writeFileSync(destino, `${JSON.stringify(resto).slice(0, -1)},\n"eventos":${lista(eventos)},\n"calles":${lista(calles)}}\n`);
  console.log(`${datos.eventos.length} avisos y ${datos.calles.length} calles y portales en ${destino}`);
}
