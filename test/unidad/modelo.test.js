import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VERDAD, generar } from '../../demo/generar.js';
import { PREVIOS } from '../../src/datos/previos.js';
import { analizarZona } from '../../src/nucleo/analisis.js';
import { cuantil, inversa, kaplanMeier, media, mediana, regresionRobusta, sigmaRobusta } from '../../src/nucleo/estadistica.js';
import { tablaAObjetos } from '../../src/nucleo/eventos.js';
import { MINIMO_VIVIENDAS, errorMediano, estimarModelo } from '../../src/nucleo/modelo.js';
import { COBERTURA, NIVELES, calibrar } from '../../src/nucleo/tasacion/valoracion.js';
import { analizarDemo, cerca, probarConLaOtraMitad } from '../apoyo/demo.js';

test('estadística básica', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([]), null);
  assert.equal(media([1, 2, 6]), 3);
  assert.equal(cuantil([1, 2, 3, 4, 5], 0.25), 2);
  cerca(sigmaRobusta([1, 2, 3, 4, 100]), 1 / 0.6745, 1e-12);
  const M = [[4, 2, 1], [2, 5, 3], [1, 3, 6]];
  const P = inversa(M).map((f) => M[0].map((_, j) => f.reduce((s, x, k) => s + x * M[k][j], 0)));
  P.forEach((f, i) => f.forEach((x, j) => cerca(x, i === j ? 1 : 0, 1e-12)));
});

test('la regresión robusta no se deja arrastrar por un anuncio absurdo', () => {
  const X = Array.from({ length: 60 }, (_, i) => [1, i / 10]);
  const y = X.map(([, x], i) => 2 + 0.5 * x + (i % 2 ? 0.01 : -0.01));
  y[7] += 5;
  const r = regresionRobusta(X, y, { lambda: 0 });
  cerca(r.coef[0], 2, 0.02);
  cerca(r.coef[1], 0.5, 0.01);
  assert.ok(r.pesos[7] < 0.01);
});

test('Kaplan-Meier cuenta las viviendas que aún no han bajado', () => {
  const o = [[5, true], [8, false], [12, true], [20, false], [20, true]].map(([dias, ocurre]) => ({ dias, ocurre }));
  const k = kaplanMeier(o);
  cerca(k.en(4), 0);
  cerca(k.en(5), 1 / 5);
  cerca(k.en(12), 1 - (4 / 5) * (2 / 3));
  cerca(k.en(30), 1 - (4 / 5) * (2 / 3) * (1 / 2));
  assert.deepEqual([k.n, k.sucesos], [5, 3]);
});

test('el modelo recupera los efectos con los que se inventan las ciudades', () => {
  const efectos = {};
  const errores = { alta: [], media: [], baja: [] };
  const aciertos = [];
  for (let semilla = 1; semilla <= 12; semilla++) {
    const ciudad = generar(semilla * 7919);
    const { comparables, modelo, calibracion } = analizarZona({ filas: tablaAObjetos([ciudad.columnas, ...ciudad.eventos]), zona: ciudad.zonas[0], hoy: ciudad.hoy, calles: ciudad.calles });
    assert.equal(modelo.tipo, 'completo');
    modelo.factores.forEach((f, i) => (efectos[f.id] = efectos[f.id] || []).push(modelo.coef[i]));
    aciertos.push(probarConLaOtraMitad(comparables).aciertos);
    for (const nivel of NIVELES) if (calibracion.calidadPorNivel[nivel]) errores[nivel].push(calibracion.calidadPorNivel[nivel].mdape);
  }
  // Los sótanos son una decena por ciudad: el modelo, prudente, se queda corto con ellos
  const tolerancias = { sotano: 0.09, atico: 0.05 };
  for (const id of ['tamano', 'sotano', 'bajo', 'sinAscensor', 'alta', 'interior', 'reformada', 'porReformar', 'garaje', 'atico']) {
    cerca(media(efectos[id]), VERDAD[id], tolerancias[id] || 0.025, id);
  }
  cerca(media(aciertos), COBERTURA, 0.03, 'el rango acierta lo que promete, con viviendas que no lo han fijado');
  assert.ok(media(errores.alta) < media(errores.media) && media(errores.media) < media(errores.baja), 'la fiabilidad predice el error');
});

test('con muestra grande y sin rebajas, los efectos se recuperan con precisión', () => {
  let s = 7;
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const normal = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
  const viviendas = Array.from({ length: 1500 }, (_, i) => {
    const v = { clave: String(i), clase: 'Piso', barrio: azar() < 0.4 ? 'Uno' : 'Dos', m2: Math.round(75 * Math.exp(0.35 * normal())), planta: Math.floor(azar() * 7), asc: azar() < 0.7 ? 1 : 0, ext: azar() < 0.8 ? 1 : 0, marcas: azar() < 0.2 ? 'V' : '', lugar: null };
    const l = Math.log(v.m2 / 75);
    v.em2 = Math.exp(8 - 0.15 * l + 0.05 * l * l + (v.planta === 0 ? -0.12 : 0) + (v.planta >= 1 && !v.asc ? -0.2 : 0) + (v.ext ? 0 : -0.08) + (v.marcas ? 0.1 : 0) + (v.barrio === 'Uno' ? 0.15 : 0) + 0.08 * normal());
    return v;
  });
  const m = estimarModelo(viviendas);
  const b = Object.fromEntries(m.factores.map((f, i) => [f.id, m.coef[i]]));
  const verdad = { tamano: -0.15, tamano2: 0.05, bajo: -0.12, sinAscensor: -0.2, interior: -0.08, reformada: 0.1, 'barrio:Uno frente a Dos': 0.15 };
  for (const [id, x] of Object.entries(verdad)) cerca(b[id] === undefined ? b['barrio:Uno'] : b[id], x, 0.02, id);
  assert.ok(m.credibilidad.every((z) => z >= 0 && z <= 1));
});

/** Pisos iguales salvo en lo que se indica, con un ruido pequeño y siempre el mismo. */
function pisos(grupos) {
  let s = 11;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
  return grupos.flatMap(({ n, em2, ...rasgos }, g) =>
    Array.from({ length: n }, (_, i) => {
      const m2 = Math.round(75 * Math.exp(0.25 * normal()));
      const v = { clave: `${g}-${i}`, clase: 'Piso', hab: 2, m2, planta: 2 + (i % 3), asc: 1, ext: 1, marcas: '', garaje: null, lugar: null, silencio: 0, ...rasgos };
      return { ...v, em2: em2 * Math.exp(0.06 * normal()), get precio() { return this.em2 * m2; } };
    }));
}
/** Cuánto se aparta de su valor, de mediana, un grupo de viviendas. */
const desvio = (viviendas, calibracion) => mediana(viviendas.map((v) => v.em2 / calibracion.pruebas.get(v.clave).em2 - 1));

test('los barrios pequeños no mueven la referencia del grande', () => {
  const caros = Array.from({ length: 8 }, (_, i) => ({ barrio: `Caro ${i}`, n: 10, em2: 4000 }));
  const viviendas = pisos([{ barrio: 'Popular', n: 20, em2: 2000 }, { barrio: 'Medio', n: 14, em2: 3000 }, ...caros]);
  const modelo = estimarModelo(viviendas);
  const efecto = (id) => Math.exp(modelo.coef[modelo.factores.findIndex((f) => f.id === id)]) - 1;
  cerca(efecto('barrio:Medio'), 0.5, 0.15, 'el medio es más caro que el popular, no más barato');
  cerca(efecto('barrio:otros'), 1, 0.15);
  assert.ok(Math.abs(desvio(viviendas.filter((v) => v.barrio === 'Popular'), calibrar(viviendas, modelo))) < 0.05);
});

test('con historia suficiente, los precios viejos se llevan a hoy', () => {
  // Dos años en un mercado que sube un 10 % al año
  const viviendas = pisos(Array.from({ length: 24 }, (_, mes) => ({ barrio: 'Centro', n: 12, em2: 3000 * 1.1 ** (-mes / 12), silencio: mes * 30 })));
  const modelo = estimarModelo(viviendas);
  const calibracion = calibrar(viviendas, modelo);
  for (const [cuales, grupo] of [['los de ahora', (v) => v.silencio < 90], ['los de hace más de año y medio', (v) => v.silencio > 540]]) {
    assert.ok(Math.abs(desvio(viviendas.filter(grupo), calibracion)) < 0.03, cuales);
  }
  cerca(modelo.efectoFecha({ silencio: 365 }), 1 / 1.1, 0.03);
  // Con seis meses no se distingue la subida del azar: el modelo no lo intenta
  const corta = estimarModelo(viviendas.filter((v) => v.silencio < 180));
  assert.equal(corta.efectoFecha({ silencio: 365 }), 1);
  assert.equal(corta.factores.some((f) => f.id === 'fecha'), false);
});

test('el error de la mediana del barrio se mide sin contar la propia vivienda', () => {
  const viviendas = pisos([{ barrio: 'Uno', n: 30, em2: 2000 }, { barrio: 'Dos', n: 9, em2: 3000 }, { barrio: 'Tres', n: 8, em2: 4000 }]);
  const errores = viviendas.map((v) => {
    const vecinos = viviendas.filter((x) => x !== v && x.barrio === v.barrio);
    const muestra = vecinos.length >= 8 ? vecinos : viviendas.filter((x) => x !== v);
    return Math.abs(Math.exp(mediana(muestra.map((x) => Math.log(x.em2)))) / v.em2 - 1);
  });
  cerca(estimarModelo(viviendas).errorMedianaBarrio, mediana(errores), 1e-12);
});

test('con pocas viviendas no se inventa nada', () => {
  const { comparables } = analizarDemo();
  assert.equal(estimarModelo(comparables.slice(0, MINIMO_VIVIENDAS - 1)), null);
  // Con quince, casi todo es lo que ya se sabía: un rasgo que nadie tiene se queda como estaba
  const justo = estimarModelo(comparables.slice(0, MINIMO_VIVIENDAS));
  justo.factores.forEach((f, i) => {
    if (!(f.id in PREVIOS)) return;
    if (!justo.casos[i]) assert.equal(justo.coef[i], PREVIOS[f.id], f.id);
    assert.ok(Math.abs(justo.aplicado[i] - PREVIOS[f.id]) < 0.15, f.id);
  });
  assert.ok(justo.factores.filter((f) => !(f.id in PREVIOS)).length * 4 <= MINIMO_VIVIENDAS, 'lo que no se sabía de antemano pide cuatro viviendas por efecto');
});

test('lo que se sabe de antemano ayuda cuando hay pocas viviendas y no estorba cuando hay muchas', () => {
  // La ciudad inventada tiene sus propios efectos, parecidos a los de partida pero no iguales
  const { comparables } = analizarDemo();
  const todos = estimarModelo(comparables);
  const efecto = (m, id) => m.aplicado[m.factores.findIndex((f) => f.id === id)];
  for (const id of ['tamano', 'bajo', 'interior', 'garaje']) {
    assert.ok(Math.abs(efecto(todos, id) - VERDAD[id]) < Math.abs(PREVIOS[id] - VERDAD[id]) + 0.03, `${id}: con toda la ciudad manda la ciudad`);
  }
  // Un barrio con dos anuncios parte de su precio oficial y no del de sus vecinos
  const viviendas = pisos([{ barrio: 'Barato', n: 30, em2: 2000 }, { barrio: 'Caro', n: 2, em2: 4000 }]);
  const oficial = (v) => Math.log(v.barrio === 'Caro' ? 3900 : 2050);
  const deCaro = (m) => m.predecir({ ...viviendas[0], m2: 75, barrio: 'Caro' });
  cerca(deCaro(estimarModelo(viviendas, oficial)), 4000, 500);
  assert.ok(deCaro(estimarModelo(viviendas)) < 3000, 'sin él no hay manera de saberlo');
  assert.equal(estimarModelo(viviendas, () => null).factores.some((f) => f.id === 'nivel'), false);
});

test('el efecto de microzona ayuda, y una vivienda no opina sobre sí misma', () => {
  // En una sola ciudad puede tocar que no; de media, saber dónde está cada piso baja el error
  const errores = [1, 2, 3, 4, 5, 6, 7, 8].map((semilla) => {
    const c = generar(semilla * 7919);
    const a = analizarZona({ filas: tablaAObjetos([c.columnas, ...c.eventos]), zona: c.zonas[0], hoy: c.hoy, calles: c.calles });
    return [a.modelo, estimarModelo(a.comparables.map((v) => ({ ...v, lugar: null })))].map((m) => errorMediano(m.loo));
  });
  assert.ok(media(errores.map((e) => e[0])) < media(errores.map((e) => e[1])));

  const { comparables, modelo } = analizarDemo();
  const v = comparables.find((x) => x.lugar);
  const cara = { ...v, em2: v.em2 * 3 };
  const otro = estimarModelo(comparables.map((x) => (x === v ? cara : x)));
  cerca(otro.efectoLugar(cara), modelo.efectoLugar(v), 0.02, 'triplicar su precio no cambia su propio efecto');
});
