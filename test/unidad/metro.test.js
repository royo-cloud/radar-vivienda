import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRAMOS_DE_TAMANO, indiceMensual, precioNotarial, precioNotarialMunicipal, resumenDeGrupo } from '../../src/nucleo/metro.js';
import { relativizar } from '../../src/nucleo/analisis.js';
import { analizarDemo, cerca, demo } from '../apoyo/demo.js';

const A = analizarDemo();

test('igualar por tamaño no cambia una vivienda de 75 m² y es reversible', () => {
  const { efecto } = A.contexto;
  cerca(efecto(75), 0, 1e-12);
  const v = A.comparables.find((x) => x.m2 > 100);
  cerca(v.metro.em2Igualado, v.em2 * Math.exp(efecto(75) - efecto(v.m2)), 1e-9);
});

test('métricas de una vivienda, a mano', () => {
  const v = A.comparables.find((x) => x.descuento < 0 && x.hab);
  const r = demo.referencias['puerto-quimera'];
  cerca(v.metro.em2, v.precio / v.m2);
  cerca(v.metro.rebajaM2, (v.precioInicial - v.precio) / v.m2);
  cerca(v.metro.conGastos, v.em2 * (1 + r.itp) + r.gastos / v.m2);
  cerca(v.metro.conReforma, v.metro.conGastos + r.reforma);
  cerca(v.metro.alquiler.bruta, (r.alquiler * 12) / v.em2);
  cerca(v.metro.frenteANotaria, v.em2 / r.notariado[0].em2 - 1);
  cerca(v.metro.metrosPagados, v.precio / v.valor.em2);
  assert.ok(v.metro.percentil >= 0 && v.metro.percentil <= 1);
});

test('sin datos externos, las métricas que los necesitan quedan vacías', () => {
  const B = analizarDemo({ referencias: {} });
  const { metro } = B.comparables[0];
  for (const k of ['conGastos', 'conReforma', 'alquiler', 'frenteANotaria', 'aniosDeRenta']) assert.equal(metro[k], null, k);
  assert.equal(B.contexto.brecha, undefined);
});

test('precio notarial: pisos de segunda mano, lo más reciente, ponderado por ventas', () => {
  const fila = (ambito, tipo, construccion, em2, ventas, fecha = '2026-11-03', nivel = 'cp') => ({ ambito, tipo, construccion, em2: String(em2), ventas: String(ventas), importe: '100', superficie: '80', fecha, nivel, estimado: 'no' });
  const filas = [
    fila('CP 1', 'Todos', 'Todas', 9000, 500), fila('CP 1', 'Pisos', 'Segunda mano', 3000, 300), fila('CP 2', 'Pisos', 'Segunda mano', 2000, 100),
    fila('CP 1', 'Pisos', 'Segunda mano', 1000, 900, '2026-01-01'), fila('Ciudad', 'Pisos', 'Segunda mano', 2500, 9999, '2026-11-03', 'municipio'),
  ];
  const n = precioNotarial(filas);
  assert.deepEqual([n.em2, n.ventas, n.ambito, n.superficie], [2750, 400, 'CP 1, CP 2', 80]);
  assert.equal(precioNotarialMunicipal(filas).em2, '2500');
  assert.equal(precioNotarial([]), null);
});

test('un código postal sin superficie no cuenta como cero metros', () => {
  const fila = { fecha: '2026-12-01', nivel: 'cp', tipo: 'Pisos', construccion: 'Segunda mano', em2: 2900, ventas: 100, estimado: 'no' };
  const con = { ...fila, ambito: 'CP 1', superficie: 80, importe: 232000 };
  const sin = { ...fila, ambito: 'CP 2', superficie: '', importe: '' };
  const { superficie, importe, ventas } = precioNotarial([con, sin]);
  assert.deepEqual([superficie, importe, ventas], [80, 232000, 200]);
  assert.equal(precioNotarial([sin, { ...sin, ambito: 'CP 3' }]).superficie, null);
});

test('la brecha con la notaría se explica por tamaño y fecha', () => {
  const { contexto } = A;
  const n = contexto.notaria;
  assert.equal(relativizar(analizarDemo(), {}).contexto.brecha, undefined, 'sin precio notarial no hay brecha');
  cerca(contexto.brecha, n.em2 / contexto.oferta - 1);
  cerca(contexto.brechaNeta, contexto.notariaHoy / contexto.ofertaIgualada - 1);
  assert.ok(contexto.notariaHoy > n.em2, 'los precios suben: la media de 12 meses se queda corta');
});

test('el índice mensual descuenta que unos meses salgan pisos mejores', () => {
  const { modelo, comparables, contexto } = A;
  const ordenadas = comparables.slice().sort((a, b) => a.em2 - b.em2);
  // Mismas viviendas, pero las caras se anuncian todas en junio y las baratas en mayo
  const trucadas = ordenadas.map((v, i) => ({ ...v, inicio: i < ordenadas.length / 2 ? '2026-05-10' : '2026-06-10' }));
  const [mayo, junio] = indiceMensual(trucadas, { ...modelo, predecir: (v) => modelo.predecir(comparables.find((x) => x.clave === v.clave)) }, contexto.patron);
  const bruto = junio.em2 / mayo.em2 - 1;
  const ajustado = junio.ajustado / mayo.ajustado - 1;
  assert.ok(bruto > 0.25, 'sin ajustar parece una subida enorme');
  assert.ok(Math.abs(ajustado) < bruto / 2, 'ajustado, casi desaparece');
});

test('resumen de un grupo y tramos de tamaño sin huecos', () => {
  const r = resumenDeGrupo(A.comparables);
  assert.equal(r.n, A.comparables.length);
  assert.ok(r.anunciosPorVivienda >= 1 && r.rebajadas > 0 && r.rebajadas < 1 && r.desgaste > 0);
  TRAMOS_DE_TAMANO.slice(1).forEach((t, i) => assert.equal(t.desde, TRAMOS_DE_TAMANO[i].hasta));
});
