import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { medirCalidad } from '../../src/nucleo/calidad.js';
import { cuantil, kaplanMeier, poissonConPrevio, regresionRobusta } from '../../src/nucleo/estadistica.js';
import { estimarModelo } from '../../src/nucleo/modelo.js';
import { analizarDemo, cerca } from '../apoyo/demo.js';

const GUION = fileURLToPath(new URL('../referencia/referencia.py', import.meta.url));
const PYTHON = process.env.PYTHON || 'python3';
const hayNumpy = spawnSync(PYTHON, ['-c', 'import numpy']).status === 0;

test('los cálculos coinciden con una implementación independiente en Python', { skip: hayNumpy ? false : 'hace falta Python con NumPy' }, () => {
  const { comparables, viviendas } = analizarDemo();
  const modelo = estimarModelo(comparables);
  const X = comparables.map((v) => modelo.factores.map((f) => f.valor(v)));
  const y = comparables.map((v) => Math.log(v.em2));
  const observaciones = viviendas.map((v) => ({ dias: Math.max(1, v.dias), ocurre: v.descuento < 0 }));
  const pares = viviendas.filter((v) => v.valor).map((v) => ({ valor: v.valor.em2 * v.m2, precio: v.precio }));

  // Frecuencias con cuatro casillas: pocas, muchas y ninguna rebaja
  const casillas = [[1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 1, 1]].map((x, i) => ({ x, expuesto: [900, 4000, 250, 60][i], sucesos: [3, 31, 0, 2][i] }));
  const [esperado, peso] = [[Math.log(0.004), 0.5, -0.8], [10, 4, 4]];
  const poisson = { x: casillas.map((c) => c.x), expuesto: casillas.map((c) => c.expuesto), sucesos: casillas.map((c) => c.sucesos), esperado, peso };

  const carpeta = mkdtempSync(join(tmpdir(), 'radar-'));
  const entrada = join(carpeta, 'entrada.json');
  writeFileSync(entrada, JSON.stringify({ X, y, poisson, km: [observaciones.map((o) => o.dias), observaciones.map((o) => o.ocurre)], valor: pares.map((p) => p.valor), precio: pares.map((p) => p.precio) }));
  const proceso = spawnSync(PYTHON, [GUION, entrada], { encoding: 'utf8', maxBuffer: 1e8 });
  rmSync(carpeta, { recursive: true });
  assert.equal(proceso.status, 0, proceso.stderr);
  const ref = JSON.parse(proceso.stdout);

  const r = regresionRobusta(X, y);
  ref.regresion.coef.forEach((b, i) => cerca(r.coef[i], b, 1e-9, `coeficiente ${i}`));
  ref.regresion.t.forEach((t, i) => cerca(r.t[i], t, 1e-6, `t ${i}`));
  ref.regresion.loo.forEach((e, i) => cerca(r.loo[i], e, 1e-9, `residuo ${i}`));
  // Quitando de verdad la vivienda, el error es el mismo que da la fórmula abreviada
  for (const [i, e] of ref.regresion.brutos) cerca(r.loo[i], e, 2e-4, `sin la vivienda ${i}`);

  const frecuencias = poissonConPrevio(casillas, esperado, peso);
  ref.poisson.coef.forEach((b, i) => cerca(frecuencias.coef[i], b, 1e-9, `frecuencia, coeficiente ${i}`));
  ref.poisson.error.forEach((e, i) => cerca(frecuencias.error[i], e, 1e-9, `frecuencia, error ${i}`));
  poissonConPrevio([], esperado, peso).coef.forEach((b, i) => cerca(b, esperado[i], 1e-12));

  const km = kaplanMeier(observaciones);
  assert.equal(km.curva.length, ref.kaplanMeier.length);
  km.curva.forEach(([t, p], i) => {
    assert.equal(t, ref.kaplanMeier[i][0]);
    cerca(p, ref.kaplanMeier[i][1], 1e-12, `Kaplan-Meier a los ${t} días`);
  });

  const q = medirCalidad(pares);
  for (const k of ['mdape', 'mape', 'ppe10', 'ppe20', 'ratioMediana', 'cod', 'prd']) cerca(q[k], ref.calidad[k], 1e-9, k);
  for (const k of ['prb', 'vei']) ['valor', 'minimo', 'maximo'].forEach((x, i) => cerca(q[k][x], ref.calidad[k][i], 1e-9, `${k}, ${x}`));
  [0.1, 0.25, 0.5, 0.9].forEach((p, i) => cerca(cuantil(pares.map((x) => x.precio), p), ref.cuantiles[i], 1e-6, `cuantil ${p}`));
});
