import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MADRID } from '../../src/datos/madrid.js';
import { barrioEnPunto, barrioPorNombre, metrosPara, pagoCorriente, perfilDe, prepararCiudad, valorarEnCiudad } from '../../src/nucleo/ciudad.js';
import { cerca } from '../apoyo/demo.js';

const ciudad = prepararCiudad(MADRID);
const barrio = (nombre) => barrioPorNombre(ciudad, nombre);
const NORMAL = { m2: 75, planta: 3, asc: 1, ext: 1, marcas: '', garaje: 0, piscina: 0 };

test('los datos de Madrid están completos y son verosímiles', () => {
  assert.equal(ciudad.barrios.length, 135);
  assert.equal(new Set(ciudad.barrios.map((b) => b.id)).size, 135);
  assert.equal(Object.keys(ciudad.distritos).length, 21);
  for (const b of ciudad.barrios) {
    assert.ok(b.hoy > 1500 && b.hoy < 15000, `${b.nombre}: ${b.hoy}`);
    assert.ok(b.encaje > 0.6 && b.encaje < 1.5, `${b.nombre}: ${b.encaje}`);
    assert.equal(b.serie.length, ciudad.anios.length);
    assert.ok(b.serie[b.serie.length - 1] > 0 && b.alquiler > 5 && b.renta > 15000 && b.precioMedio > 80000, b.nombre);
    assert.ok(b.nombreDeDistrito && b.anillos.length && b.anillos.every((a) => a.length >= 4), b.nombre);
    assert.ok(Object.values(b.normal).every((x) => x >= 0 && x <= 1), b.nombre);
  }
  // Cada distrito, con lo que publica la Comunidad de Madrid: son dos fuentes que no comparten el cálculo
  for (const [codigo, d] of Object.entries(ciudad.distritos)) {
    const suyos = ciudad.barrios.filter((b) => b.distrito === Number(codigo));
    assert.ok(suyos.length, d.nombre);
    const medio = suyos.reduce((s, b) => s + b.hoy, 0) / suyos.length;
    assert.ok(Math.abs(medio / d.em2 - 1) < 0.2, `${d.nombre}: ${Math.round(medio)} frente a ${d.em2}`);
  }
});

test('un punto cae en su barrio, y un nombre lo encuentra', () => {
  const en = (lat, lng) => (barrioEnPunto(ciudad, { lat, lng }) || {}).nombre;
  assert.equal(en(40.4169, -3.7035), 'Sol');
  assert.equal(en(40.5065, -3.6735), 'Las Tablas');
  assert.equal(en(41.65, -0.88), undefined, 'Zaragoza no está en Madrid');
  assert.equal(barrio('las tablas').nombre, 'Las Tablas');
  assert.equal(barrio('Lavapiés').nombre, 'Lavapiés-Embajadores');
  assert.equal(barrio('Chueca').nombre, 'Chueca-Justicia');
  for (const nombre of ['', null, 'Puerto Quimera']) assert.equal(barrio(nombre), null);
  for (const b of ciudad.barrios) assert.equal(barrio(b.portal), b, `${b.portal}, como lo escribe el portal`);
});

test('el valor se puede seguir paso a paso', () => {
  const b = barrio('Sol');
  const v = { ...NORMAL, m2: 60, planta: 4, asc: 0, ext: 0, marcas: 'R' };
  const x = valorarEnCiudad(ciudad, b, v, 0.06);
  cerca(x.pasos.reduce((p, q) => p * q.factor, x.oficial), x.pagado, 0.6, 'los pasos que se enseñan llevan al resultado');
  cerca(x.em2 * (1 - 0.06), x.pagado, 1e-9);
  assert.ok(x.minimo < x.em2 && x.em2 < x.maximo);
  assert.deepEqual(x.pasos.map((p) => p.nombre).slice(2), ['Tamaño', 'Planta y ascensor', 'Interior', 'Estado']);
  // Al piso de referencia no se le corrige nada
  const normal = valorarEnCiudad(ciudad, b, NORMAL, 0);
  cerca(normal.pagado, b.hoy * b.encaje, 1e-9);
  assert.ok(normal.pasos.length <= 2);
  // Cada cosa empuja hacia donde debe
  const vale = (cambios) => valorarEnCiudad(ciudad, b, { ...NORMAL, ...cambios }, 0).em2;
  for (const peor of [{ planta: 0 }, { planta: -1 }, { asc: 0 }, { ext: 0 }, { marcas: 'R' }, { m2: 120 }]) assert.ok(vale(peor) < vale({}), JSON.stringify(peor));
  for (const mejor of [{ garaje: 1 }, { piscina: 1 }, { planta: 8 }, { m2: 45 }]) assert.ok(vale(mejor) > vale({}), JSON.stringify(mejor));
  assert.ok(vale({ planta: 4, asc: 0 }) < vale({ planta: 1, asc: 0 }), 'sin ascensor, cuanto más alto, peor');
  assert.equal(vale({ planta: null, asc: null, ext: null, garaje: null, piscina: null }), vale({}), 'lo que no se sabe se da por normal');
});

test('del presupuesto a los metros, y vuelta', () => {
  for (const nombre of ['Sol', 'Las Tablas', 'San Cristóbal']) {
    const b = barrio(nombre);
    const m2 = metrosPara(ciudad, b, 300000);
    cerca(pagoCorriente(ciudad, b, m2), 300000, 1500, nombre);
    assert.ok(pagoCorriente(ciudad, b, 90) > pagoCorriente(ciudad, b, 60));
  }
  assert.equal(metrosPara(ciudad, barrio('Sol'), 20000), null);
  assert.equal(metrosPara(ciudad, barrio('Sol'), 1e8), 500);
});

test('el perfil de un barrio no inventa los años que faltan', () => {
  const p = perfilDe({ serie: [null, 2000, 2200], hoy: 2400, alquiler: 11, renta: 40000, precioMedio: 220000 }, [2023, 2024, 2025]);
  assert.equal(p.desdeElPrincipio, null);
  cerca(p.ultimoAnio, 0.1);
  cerca(p.rentabilidad, (11 * 12) / 2000);
  cerca(p.m2Medio, 100);
});
