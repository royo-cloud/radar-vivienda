import assert from 'node:assert/strict';
import { test } from 'node:test';
import { juzgar, medirCalidad } from '../../src/nucleo/calidad.js';
import { TESTIGOS_MAXIMOS, TESTIGOS_MINIMOS, distanciaEntre, homogeneizar, valorarPorComparacion } from '../../src/nucleo/tasacion/comparacion.js';
import { K_PROMOCION, coeficienteDepreciacion, descomponerValor, valorDeReconstruccion } from '../../src/nucleo/tasacion/coste.js';
import { cuotaMensual, financiar } from '../../src/nucleo/tasacion/financiacion.js';
import { factorDeActualizacion, mediaDeSeisAnios, valorAjustado } from '../../src/nucleo/tasacion/prudencia.js';
import { rentabilidades, valorPorRenta } from '../../src/nucleo/tasacion/renta.js';
import { nivelDeFiabilidad, rangoConforme, valorar } from '../../src/nucleo/tasacion/valoracion.js';
import { analizarDemo, cerca } from '../apoyo/demo.js';

const { comparables, modelo, calibracion } = analizarDemo();

test('depreciación: coincide con la tabla del anexo II del RD 1492/2011', () => {
  // Antigüedad en % de la vida útil -> normal, regular, deficiente, ruinoso
  const tabla = { 0: [0, 0.15, 0.5, 1], 50: [0.375, 0.4688, 0.6875, 1], 100: [1, 1, 1, 1] };
  for (const [anios, valores] of Object.entries(tabla)) {
    ['normal', 'regular', 'deficiente', 'ruinoso'].forEach((conservacion, i) => cerca(coeficienteDepreciacion(Number(anios), { conservacion }), valores[i], 5e-5, `${anios} años, ${conservacion}`));
  }
  assert.equal(coeficienteDepreciacion(250), 1, 'más viejo que su vida útil');
  assert.equal(coeficienteDepreciacion(-3), 0, 'aún sin terminar');
});

test('residual estático: suelo = venta / 1,40 − construcción (RD 1492/2011, art. 22.2)', () => {
  const r = descomponerValor({ em2: 2800, coste: 1000 });
  assert.equal(K_PROMOCION, 1.4);
  cerca(r.suelo, 1000);
  cerca(r.promocion, 800);
  cerca(r.pesoSuelo, 0.5);
  cerca(descomponerValor({ em2: 2800, coste: 1000, antiguedad: 50 }).suelo, 2000 - 625);
  assert.equal(valorDeReconstruccion(80, 1300), 104000);
});

test('renta y financiación', () => {
  cerca(valorPorRenta({ rentaM2: 10, gastos: 0.25, rentabilidad: 0.03 }), 3000);
  const r = rentabilidades({ em2: 3000, costeTotalM2: 3300, rentaM2: 10, gastos: 0.25 });
  cerca(r.bruta, 0.04);
  cerca(r.neta, 90 / 3300);
  cerca(r.aniosDeAlquiler, 25);

  const corta = financiar({ precio: 300000, tasacion: 250000, itp: 0.06, gastos: 1600 });
  assert.deepEqual([corta.prestamo, corta.entrada, corta.impuesto, corta.ahorro], [200000, 100000, 18000, 119600]);
  const larga = financiar({ precio: 300000, tasacion: 400000, itp: 0.06 });
  assert.equal(larga.prestamo, 240000, 'tasar por encima del precio no da más préstamo');
  assert.equal(financiar({ precio: 300000, tasacion: 300000, itp: 0.1, valorReferencia: 350000 }).impuesto, 35000);

  cerca(cuotaMensual(200000, 0.03, 30), 843.21, 0.01);
  cerca(cuotaMensual(120000, 0, 10), 1000);
});

test('lecturas prudentes', () => {
  assert.equal(valorAjustado(100000), 90000);
  assert.equal(valorAjustado(100000, { volatil: true }), 85000);
  const plano = mediaDeSeisAnios(new Array(30).fill(100));
  assert.deepEqual(plano, { cociente: 1, trimestres: 24 });
  assert.ok(mediaDeSeisAnios(Array.from({ length: 24 }, (_, i) => 100 + i)).cociente < 1, 'si los precios han subido, la media queda por debajo');
  assert.equal(mediaDeSeisAnios([100, 101]), null);
  cerca(factorDeActualizacion([100, 102, 104, 106]), 106 / 103);
  assert.equal(factorDeActualizacion([]), null);
});

test('testigos: se eligen los más parecidos y nunca la propia vivienda', () => {
  for (const v of comparables.slice(0, 40)) {
    const c = valorarPorComparacion(v, comparables, modelo);
    assert.equal(c.testigos.length, TESTIGOS_MAXIMOS);
    assert.ok(c.testigos.every((t) => t.vivienda !== v));
    const lejos = Math.max(...c.testigos.map((t) => t.distancia));
    const elegidos = new Set(c.testigos.map((t) => t.vivienda));
    assert.ok(comparables.filter((x) => x !== v && !elegidos.has(x)).every((x) => distanciaEntre(v, x) >= lejos - 1e-12));
    cerca(c.testigos.reduce((s, t) => s + t.peso, 0), 1, 1e-9, 'los pesos suman uno');
    assert.ok(c.testigos.filter((t) => t.anormal).every((t) => t.peso === 0));
    assert.ok(c.validos >= TESTIGOS_MINIMOS);
    const precios = c.testigos.filter((t) => !t.anormal).map((t) => t.em2);
    assert.ok(c.em2 >= Math.min(...precios) && c.em2 <= Math.max(...precios), 'el valor queda entre sus testigos');
  }
});

test('homogeneizar: ida y vuelta se cancelan, y sin diferencias no cambia nada', () => {
  const [a, b] = comparables;
  const ida = homogeneizar(a, b, modelo).total;
  const vuelta = homogeneizar(b, a, modelo).total;
  cerca(ida * vuelta, 1, 1e-12);
  const gemela = { ...a, clave: 'gemela' };
  cerca(homogeneizar({ ...a, lugar: null }, { ...gemela, lugar: null }, modelo).total, 1, 1e-12);
  assert.equal(distanciaEntre({ ...a, lugar: null, silencio: 0 }, { ...a, lugar: null, silencio: 0 }), 0.08, 'solo pesa no saber dónde están');
  const peor = { ...a, planta: 0, lugar: null };
  assert.ok(homogeneizar({ ...a, planta: 3, asc: 1, lugar: null }, peor, modelo).coeficientes.planta > 1, 'un testigo en un bajo se corrige al alza');
});

test('un testigo con un precio disparatado queda fuera', () => {
  const v = comparables[10];
  const limpio = valorarPorComparacion(v, comparables, modelo);
  const raro = limpio.testigos[0].vivienda;
  const manchado = comparables.map((x) => (x === raro ? { ...raro, em2: raro.em2 * 4 } : x));
  const c = valorarPorComparacion(v, manchado, modelo);
  assert.ok(c.testigos.find((t) => t.vivienda.clave === raro.clave).anormal);
  assert.ok(Math.abs(c.em2 / limpio.em2 - 1) < 0.12);
});

test('sin seis testigos no hay valor por comparación', () => {
  assert.equal(valorarPorComparacion(comparables[0], comparables.slice(0, TESTIGOS_MINIMOS), modelo), null);
  assert.ok(valorarPorComparacion(comparables[0], comparables.slice(0, TESTIGOS_MINIMOS + 1), modelo));
  assert.equal(nivelDeFiabilidad(null), 'baja');
});

test('mejor piso, más valor', () => {
  const base = { clave: null, clase: 'Piso', barrio: 'Ensanche del Faro', m2: 80, hab: 3, planta: 3, asc: 1, ext: 1, garaje: null, marcas: '', silencio: 0, lugar: null };
  const valor = (cambio) => valorar({ ...base, ...cambio }, comparables, modelo, calibracion).em2;
  assert.ok(valor({ planta: 0 }) < valor({}));
  assert.ok(valor({ asc: 0 }) < valor({}));
  assert.ok(valor({ marcas: 'V' }) > valor({ marcas: 'R' }));
  const v = valorar(base, comparables, modelo, calibracion);
  assert.ok(v.minimo < v.em2 && v.em2 < v.maximo);
  assert.equal(valorar(base, comparables, null, null), null);
});

test('rango conforme: cobertura garantizada sin suponer normalidad', () => {
  const r = rangoConforme(Array.from({ length: 99 }, (_, i) => i + 1));
  assert.deepEqual([r.inferior, r.superior], [10, 90]);
  assert.equal(rangoConforme([1, 2, 3]).superior, 3, 'con pocos datos, el rango entero');
});

test('calidad: un tasador perfecto y uno que infravalora lo caro', () => {
  const precios = Array.from({ length: 50 }, (_, i) => 100000 + 10000 * i);
  const perfecto = medirCalidad(precios.map((precio) => ({ valor: precio, precio })));
  assert.deepEqual([perfecto.mdape, perfecto.ppe10, perfecto.cod, perfecto.prd, perfecto.vei.valor], [0, 1, 0, 1, 0]);
  cerca(perfecto.prb.valor, 0);
  const regresivo = medirCalidad(precios.map((precio) => ({ valor: 300000 * (precio / 300000) ** 0.8, precio })));
  assert.ok(regresivo.prd > 1.01 && regresivo.prb.valor < -0.05 && regresivo.vei.maximo < 0);
  assert.equal(medirCalidad(precios.slice(0, 19).map((precio) => ({ valor: precio, precio }))).vei, null, 'el VEI pide veinte viviendas');
  assert.equal(medirCalidad([]), null);
});

test('los umbrales son los publicados', () => {
  assert.deepEqual([0.08, 0.12, 0.14].map((x) => juzgar('mape', x)), ['bien', 'regular', 'mal']);
  assert.deepEqual([0.55, 0.45].map((x) => juzgar('ppe10', x)), ['bien', 'mal']);
  assert.deepEqual([1, 0.88, 0.8].map((x) => juzgar('ratioMediana', x)), ['bien', 'regular', 'mal']);
  assert.deepEqual([0.1, 0.17, 0.25].map((x) => juzgar('cod', x)), ['bien', 'regular', 'mal']);
  assert.deepEqual([1, 1.05].map((x) => juzgar('prd', x)), ['bien', 'mal']);
  const con = (valor, margen) => ({ valor, minimo: valor - margen, maximo: valor + margen });
  assert.deepEqual([con(-0.04, 0.1), con(-0.08, 0.04), con(-0.08, 0.01)].map((x) => juzgar('prb', x)), ['bien', 'regular', 'mal'], 'solo suspende si todo el intervalo queda fuera');
  assert.deepEqual([con(0.09, 0.2), con(-0.12, 0.04), con(0.485, 0.19)].map((x) => juzgar('vei', x)), ['bien', 'regular', 'mal']);
  assert.equal(juzgar('vei', null), null);
  assert.equal(juzgar('otra', 1), null);
});
