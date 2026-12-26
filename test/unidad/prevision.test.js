import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VERDAD, generar, tasaDeRebaja } from '../../demo/generar.js';
import { MERCADO } from '../../src/datos/mercado.js';
import { analizarZona } from '../../src/nucleo/analisis.js';
import { media } from '../../src/nucleo/estadistica.js';
import { tablaAObjetos } from '../../src/nucleo/eventos.js';
import { dias, sumarDias } from '../../src/nucleo/fechas.js';
import {
  HORIZONTE, PREVIAS, TRAMOS, calendarioDeRebajas, comprobarPrevision, enVenta, estimarPrevision, exposicion, frecuenciaPublicada, permanencia, pronosticar,
  rebajasEsperadas, ritmoDeAltas, tendenciaDeSalida,
} from '../../src/nucleo/prevision.js';
import { analizarDemo, cerca } from '../apoyo/demo.js';

const HOY = '2026-06-30';
const hace = (n) => sumarDias(HOY, -n);
/** Vivienda con lo justo: cambios de precio y señales, en días antes de hoy. */
function vivienda(clave, cambios, { hoy = HOY, senales = [], retirada = false } = {}) {
  const serie = cambios.map(([n, p]) => ({ f: hace(n), p }));
  const eventos = [...serie.map((s, i) => ({ f: s.f, t: i ? 'p' : 'n', p: s.p, id: clave })), ...senales.map((n) => ({ f: hace(n), t: 'v', p: serie[serie.length - 1].p, id: clave }))];
  if (retirada) eventos.push({ f: hace(retirada), t: 'x', p: serie[serie.length - 1].p, id: clave });
  eventos.sort((a, b) => (a.f < b.f ? -1 : 1));
  const fin = eventos[eventos.length - 1].f;
  return { clave, ids: [clave], serie, eventos, desde: serie[0].f, inicio: serie[0].f, fin, retirada: Boolean(retirada), silencio: dias(fin, hoy), precio: serie[serie.length - 1].p, precioInicial: serie[0].p, m2: 75, exclusion: null };
}

test('un anuncio dura lo que se publica, y cada día queda alguno menos', () => {
  for (const [dia, parte] of MERCADO.permanencia) cerca(permanencia(dia), parte, 1e-12, `a los ${dia} días`);
  for (let d = 1; d < 800; d++) assert.ok(permanencia(d) < permanencia(d - 1));
  assert.ok(permanencia(5000) > 0);
});

test('lo expuesto y las rebajas se cuentan en su sitio', () => {
  // Diez días a un precio y tres semanas a otro, con señal el último día
  const { celdas, tamanos } = exposicion([vivienda('a', [[31, 200000], [21, 190000]], { senales: [0] })], HOY);
  const [reciente, temprano, medio] = [0, 1, 2];
  assert.deepEqual([celdas[reciente][0], celdas[temprano][0], celdas[reciente][1], celdas[temprano][1], celdas[medio][1]], [
    { expuesto: 7, rebajas: 0 }, { expuesto: 3, rebajas: 1 }, { expuesto: 7, rebajas: 0 }, { expuesto: 14, rebajas: 0 }, { expuesto: 0, rebajas: 0 },
  ]);
  cerca(tamanos[0], 0.05);
  // Una subida no es una rebaja, y una errata corregida tampoco
  assert.equal(exposicion([vivienda('b', [[31, 200000], [21, 210000]]), vivienda('c', [[31, 2000000], [21, 200000]])], HOY).tamanos.length, 0);
  // La rebaja por la que se conoció el piso no cuenta: no se vio venir
  const conocida = vivienda('d', [[10, 200000], [10, 190000]]);
  assert.equal(exposicion([conocida], HOY).tamanos.length, 0);
  assert.equal(exposicion([conocida], HOY).celdas[0][0].expuesto, 0);
  assert.ok(exposicion([conocida], HOY).celdas[0][1].expuesto > 0, 'pero sí que ya ha bajado una vez');
});

test('la cuenta por tramos es la misma que día a día', () => {
  const { comparables } = analizarDemo();
  const hoy = '2026-11-30';
  const { celdas } = exposicion(comparables, hoy);
  const aMano = TRAMOS.map(() => PREVIAS.map(() => 0));
  for (const v of comparables) {
    const anuncio = v.eventos.find((e) => e.id === v.eventos[v.eventos.length - 1].id).f;
    let [k, previas, desde] = [0, 0, v.desde];
    for (let d = 0; sumarDias(v.inicio, d) < (v.retirada ? v.fin : hoy); d++) {
      const f = sumarDias(v.inicio, d);
      while (k + 1 < v.serie.length && v.serie[k + 1].f <= f) {
        if (v.serie[k + 1].p < v.serie[k].p) previas++;
        desde = v.serie[++k].f;
      }
      const tramo = TRAMOS.filter((t) => dias(desde, f) >= t.desde).length - 1;
      aMano[tramo][Math.min(2, previas)] += f <= v.fin ? 1 : permanencia(dias(anuncio, f)) / permanencia(Math.max(0, dias(anuncio, v.fin)));
    }
  }
  celdas.forEach((deTramo, t) => deTramo.forEach((c, g) => cerca(c.expuesto, aMano[t][g], 1e-6, `${TRAMOS[t].nombre}, ${PREVIAS[g].nombre}`)));
});

test('sin rebajas propias manda lo publicado; con muchas, el histórico', () => {
  const vacia = estimarPrevision([], HOY, 'Madrid');
  cerca(vacia.tasa(30, 0), frecuenciaPublicada('Madrid'), 1e-12);
  assert.equal(vacia.tamano.media, MERCADO.rebajaMedia);
  assert.ok(frecuenciaPublicada('Madrid') > frecuenciaPublicada('Zamora'));
  // Con esa frecuencia, en un trimestre baja la parte que se publica: los anuncios están expuestos menos de 60 días de media
  const alTrimestre = 1 - Math.exp(-frecuenciaPublicada('Madrid') * 91);
  assert.ok(alTrimestre > MERCADO.rebajan.madrid && alTrimestre < 1.7 * MERCADO.rebajan.madrid, alTrimestre);

  // Doscientos pisos que nunca bajan, con señales hasta hoy
  const quietos = Array.from({ length: 200 }, (_, i) => vivienda(`q${i}`, [[80, 200000]], { senales: [0] }));
  assert.ok(estimarPrevision(quietos, HOY).tasa(30, 0) < 0.35 * frecuenciaPublicada(''));
});

test('las rebajas se recuperan de ciudades en las que se sabe la verdad', () => {
  const factores = {};
  const [tasas, previstas, reales] = [[], [], []];
  const grupos = [[], [], []];
  for (let semilla = 1; semilla <= 16; semilla++) {
    const c = generar(semilla * 104729);
    const { comparables, prevision } = analizarZona({ filas: tablaAObjetos([c.columnas, ...c.eventos]), zona: c.zonas[0], hoy: c.hoy, calles: c.calles });
    for (const [k, e] of Object.entries(prevision.efectos)) (factores[k] = factores[k] || []).push(e.factor);
    tasas.push(prevision.tasa(30, 0));
    const p = comprobarPrevision(comparables, c.hoy);
    previstas.push(p.previsto);
    reales.push(p.real);
    p.grupos.forEach((g, i) => grupos[i].push(g.real));
  }
  // Con un centenar de rebajas por ciudad todavía pesa algo lo de partida
  cerca(media(tasas), VERDAD.rebaja.tasa, 0.2 * VERDAD.rebaja.tasa, 'frecuencia');
  cerca(media(factores.temprano), VERDAD.rebaja.temprano, 0.4);
  cerca(media(factores.reciente), VERDAD.rebaja.reciente, 0.25);
  cerca(media(factores.parado), VERDAD.rebaja.parado, 0.25);
  assert.ok(Math.abs(media(previstas) / media(reales) - 1) < 0.15, `previsto ${media(previstas)}, real ${media(reales)}`);
  assert.ok(media(grupos[2]) > 1.6 * media(grupos[0]), 'los que más papeletas tenían bajan más');
  assert.equal(tasaDeRebaja(10, 1), VERDAD.rebaja.tasa * VERDAD.rebaja.temprano * VERDAD.rebaja.una);
});

test('volver atrás no hace trampa: lo que pasó después no cambia el pronóstico', () => {
  const { comparables } = analizarDemo();
  const corte = '2026-08-15';
  const hastaEntonces = comparables
    .map((v) => ({ ...v, eventos: v.eventos.filter((e) => e.f <= corte), serie: v.serie.filter((s) => s.f <= corte) }))
    .filter((v) => v.eventos.length);
  const [con, sin] = [estimarPrevision(comparables, corte), estimarPrevision(hastaEntonces, corte)];
  assert.ok(con.rebajas > 20);
  for (const t of TRAMOS) for (let g = 0; g < 3; g++) cerca(con.tasa(t.desde, g), sin.tasa(t.desde, g), 1e-12);
  assert.ok(con.rebajas < estimarPrevision(comparables, '2026-11-30').rebajas);
});

test('el pronóstico de un piso: cuándo, cuánto y si merece la pena esperar', () => {
  const prevision = estimarPrevision([], HOY, 'Madrid');
  const p = (v) => pronosticar(v, prevision);
  const recien = p(vivienda('a', [[3, 300000]]));
  assert.deepEqual(recien.ventana, { desde: sumarDias(HOY, 4), hasta: sumarDias(HOY, 18) }, 'lo más fácil, entre los 7 y los 21 días');
  assert.equal(recien.precio, 300000 * (1 - MERCADO.rebajaMedia));
  cerca(recien.ahorro, 300000 * MERCADO.rebajaMedia * recien.probabilidad);
  cerca(recien.sigue, permanencia(3), 1e-12);
  cerca(recien.seVa, 1 - permanencia(3 + HORIZONTE) / permanencia(3), 1e-12);
  const parado = p(vivienda('b', [[150, 300000]], { senales: [0] }));
  assert.ok(parado.probabilidad < 0.5 * recien.probabilidad && parado.ventana === null);
  assert.ok(p(vivienda('c', [[60, 320000], [10, 300000]])).probabilidad > recien.probabilidad, 'quien ha bajado, baja');
  assert.equal(p(vivienda('d', [[60, 300000]], { retirada: 20 })), null);

  // El calendario cubre el plazo entero, sin huecos, y suma la misma probabilidad
  for (const quieto of [0, 3, 10, 40, 85, 200]) {
    const v = vivienda('e', [[quieto, 300000]]);
    const tramos = calendarioDeRebajas(v, prevision);
    assert.equal(tramos[0].desde, 0);
    assert.equal(tramos[tramos.length - 1].hasta, HORIZONTE);
    tramos.slice(1).forEach((t, i) => assert.equal(t.desde, tramos[i].hasta));
    const mayor = Math.max(...TRAMOS.flatMap((t) => PREVIAS.map((_, g) => prevision.tasa(t.desde, g))));
    cerca(1 - Math.exp(-tramos.reduce((s, t) => s + (t.hasta - t.desde) * t.peso * mayor, 0)), p(v).probabilidad, 1e-12);
  }
});

test('cuántas bajarán: solo las que siguen en venta, y con su margen', () => {
  const { comparables, prevision } = analizarDemo();
  const vivas = enVenta(comparables);
  assert.ok(vivas.length > 20 && vivas.every((v) => !v.retirada && v.silencio <= 60));
  const { esperadas, minimo, maximo } = rebajasEsperadas(vivas, prevision);
  assert.ok(minimo < esperadas && esperadas < maximo && maximo < vivas.length);
  const suma = vivas.reduce((s, v) => s + pronosticar(v, prevision).probabilidad, 0);
  assert.ok(esperadas < suma, 'de las que ya no estén no llegará aviso');
  assert.deepEqual(rebajasEsperadas([], prevision), { esperadas: 0, minimo: 0, maximo: 0 });
  assert.equal(comprobarPrevision([], HOY), null);
  assert.equal(comprobarPrevision([vivienda('a', [[50, 1000]])], HOY), null, 'con dos meses no hay nada que comprobar');
});

test('cada cuánto sale uno como el que se busca', () => {
  const viviendas = Array.from({ length: 20 }, (_, i) => vivienda(`v${i}`, [[100 - i * 5, 100000 + i * 10000]]));
  const r = ritmoDeAltas(viviendas, HOY, (v) => v.precioInicial <= 140000);
  assert.deepEqual([r.n, r.observado, r.cadaCuanto, r.ultima.clave], [5, 100, 20, 'v4']);
  assert.ok(r.otraEnElPlazo > 0.7 && r.otraEnElPlazo < 1 - Math.exp(-1.5) + 0.05);
  assert.equal(ritmoDeAltas(viviendas, HOY, () => false).cadaCuanto, null);
  assert.equal(ritmoDeAltas([], HOY, () => true), null);
});

test('hacia dónde va el precio: ve una subida y no se inventa ninguna', () => {
  const { comparables, modelo, hoy } = analizarDemo();
  const plana = tendenciaDeSalida(comparables, modelo);
  assert.ok(Math.abs(plana.alMes) < 2 * plana.margen);
  // El mismo mercado con salidas que suben un 2 % al mes
  const subiendo = comparables.map((v) => ({ ...v, precioInicial: v.precioInicial * 1.02 ** (-dias(v.inicio, hoy) / 30.4) }));
  cerca(tendenciaDeSalida(subiendo, modelo).alMes - plana.alMes, Math.log(1.02), 0.002);
  assert.equal(tendenciaDeSalida(comparables.slice(0, 20), modelo), null);
  assert.equal(tendenciaDeSalida(comparables, null), null);
});
