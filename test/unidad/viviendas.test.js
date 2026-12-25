import assert from 'node:assert/strict';
import { test } from 'node:test';
import { construirHistorico } from '../../src/nucleo/historico.js';
import { agruparAnuncios, construirVivienda, fechaDeCreacion, fronteraDeIds, motivoDeExclusion } from '../../src/nucleo/viviendas.js';

const HOY = '2026-08-01';
const base = { portal: 'i', clase: 'Piso', dir: 'Calle del Ancla', barrio: 'Faro', municipio: 'Puerto Quimera', hab: 2, m2: 70, planta: 3, ext: 1, asc: 1 };
const fila = (id, fecha, tipo, precio, cambios = {}) => ({ ...base, id: String(id), fecha, tipo, precio, antes: '', marcas: '', ...cambios });
const viviendas = (filas) => {
  const { anuncios } = construirHistorico(filas);
  const frontera = fronteraDeIds(anuncios);
  return agruparAnuncios(anuncios).map((g) => construirVivienda(g, HOY, frontera));
};

test('dos anuncios de la misma casa suman sus días y su rebaja', () => {
  const [v, ...otras] = viviendas([
    fila(900000100, '2026-04-01', 'n', 200000), fila(900000100, '2026-05-01', 'p', 195000, { antes: 200000 }), fila(900000100, '2026-06-01', 'x', 195000),
    fila(900000500, '2026-06-05', 'n', 189000), fila(900000500, '2026-07-01', 'p', 180000, { antes: 189000 }),
  ]);
  assert.equal(otras.length, 0);
  assert.deepEqual([v.ids.length, v.dias, v.diasUltimoAnuncio, v.precioInicial, v.precio, v.descuento], [2, 122, 57, 200000, 180000, -0.1]);
  assert.deepEqual(v.serie.map((s) => s.p), [200000, 195000, 189000, 180000]);
  assert.equal(v.retirada, false);
});

test('no se confunden viviendas distintas', () => {
  const casos = {
    'otra planta': { planta: 5 }, 'más metros': { m2: 75 }, 'otras habitaciones': { hab: 3 }, 'interior y exterior': { ext: 0 },
    'otra calle': { dir: 'Calle del Timonel' }, 'otro barrio': { barrio: 'Casco' }, 'un chalet': { clase: 'Chalet adosado' }, 'precio muy distinto': { precio: 260000 },
  };
  for (const [nombre, cambio] of Object.entries(casos)) {
    assert.equal(viviendas([fila(900000100, '2026-04-01', 'n', 200000), fila(900000200, '2026-04-20', 'n', 199000, cambio)]).length, 2, nombre);
  }
  const portales = [fila(900000100, '2026-04-01', 'n', 200000, { dir: 'Calle del Ancla, 3' }), fila(900000200, '2026-04-20', 'n', 199000, { dir: 'Calle del Ancla, 9' })];
  assert.equal(viviendas(portales).length, 2, 'portales distintos');
});

test('la calle Mayor de otro pueblo, o la plaza Mayor, no son la calle Mayor', () => {
  const par = (cambio) => viviendas([fila(900000100, '2026-04-01', 'n', 80000, { dir: 'Calle Mayor, 5', municipio: 'Toro' }), fila(900000200, '2026-04-20', 'n', 78000, { dir: 'Calle Mayor, 5', municipio: 'Toro', ...cambio })]).length;
  assert.equal(par({}), 1);
  assert.equal(par({ municipio: 'Benavente' }), 2);
  assert.equal(par({ dir: 'Plaza Mayor, 5' }), 2);
});

test('un anuncio que no dice si es avenida o plaza se junta con el que sí lo dice', () => {
  const [v, ...otras] = viviendas([fila(900000100, '2026-04-01', 'n', 200000, { dir: 'Avenida de los Delfines, 7' }), fila(900000200, '2026-04-20', 'n', 199000, { dir: 'Delfines' })]);
  assert.equal(otras.length, 0);
  assert.equal(v.dir, 'Avenida de los Delfines, 7', 'se queda con la dirección más precisa');
  const mezcla = ['Calle Mayor', 'Plaza Mayor', 'Mayor'].map((dir, i) => fila(900000100 + i, `2026-04-0${i + 1}`, 'n', 200000, { dir }));
  assert.equal(viviendas(mezcla).length, 2, 'pero no hace de puente entre una calle y una plaza');
});

test('un piso en los dos portales es uno, aunque cada uno llame al barrio a su manera', () => {
  const [v, ...otras] = viviendas([fila(900000100, '2026-04-01', 'n', 200000), fila(900000200, '2026-04-20', 'n', 199000, { portal: 'f', barrio: 'Puerto Quimera capital', planta: '', asc: '' })]);
  assert.equal(otras.length, 0);
  assert.deepEqual([v.ids, v.barrio], [['900000100', 'F900000200'], 'Faro'], 'se queda con el barrio que da el portal que lo sabe');
});

test('varios avisos del mismo día se ordenan por su hora', () => {
  const alta = fila(900000100, '2026-06-01T09:20', 'n', 200000);
  const baja = fila(900000100, '2026-06-01T18:00', 'p', 190000, { antes: 200000 });
  for (const filas of [[alta, baja], [baja, alta]]) assert.deepEqual([viviendas(filas)[0].precio, viviendas(filas)[0].serie.length], [190000, 2]);
  const retirada = fila('', '2026-07-01T10:00', 'x', 190000);
  const vuelve = fila(900000100, '2026-07-01T18:00', 'r', 190000);
  assert.equal(viviendas([alta, baja, retirada])[0].retirada, true);
  assert.equal(viviendas([alta, baja, vuelve, retirada])[0].retirada, false, 'se retira por la mañana y vuelve por la tarde');
  // El mismo día se retira un anuncio y se publica otro de la misma casa: sigue en venta, llegue antes el correo que llegue
  for (const hora of ['08:00', '20:00']) {
    const [v] = viviendas([alta, fila(900000100, '2026-07-01T12:00', 'x', 200000), fila(900000300, `2026-07-01T${hora}`, 'n', 195000)]);
    assert.deepEqual([v.ids.length, v.retirada, v.precio], [2, false, 195000], hora);
  }
});

test('sin calle hace falta la misma planta y casi el mismo precio', () => {
  const par = (precio, planta = 3) => viviendas([fila(900000100, '2026-04-01', 'n', 200000), fila(900000200, '2026-04-20', 'n', precio, { dir: '', planta })]).length;
  assert.equal(par(199500), 1);
  assert.equal(par(190000), 2);
  assert.equal(par(199500, ''), 2);
});

test('el ascensor solo separa dentro del mismo portal', () => {
  const par = (portal) => viviendas([fila(900000100, '2026-04-01', 'n', 200000), fila(900000200, '2026-04-20', 'n', 200000, { portal, asc: 0 })]).length;
  assert.equal(par('f'), 1);
  assert.equal(par('i'), 2);
});

test('el número del anuncio fecha los que no se vieron nacer', () => {
  const frontera = [{ fecha: '2026-04-01', id: 100 }, { fecha: '2026-05-01', id: 200 }];
  assert.deepEqual(fechaDeCreacion('150', frontera), { fecha: '2026-05-01', anterior: false });
  assert.deepEqual(fechaDeCreacion('50', frontera), { fecha: '2026-04-01', anterior: true });
  assert.equal(fechaDeCreacion('999', frontera), null);
  const [, v] = viviendas([fila(900000100, '2026-04-01', 'n', 300000, { m2: 100 }), fila(900000050, '2026-07-01', 'p', 180000, { antes: 200000 })]);
  assert.deepEqual([v.dias, v.desdeMinimo, v.precioInicial], [122, true, 200000]);
});

test('el orden de llegada de los correos no cambia el resultado', () => {
  const filas = [
    fila(900000100, '2026-04-01', 'n', 200000), fila(900000100, '2026-06-01', 'x', 195000), fila(900000500, '2026-06-05', 'n', 189000),
    fila(900000300, '2026-05-01', 'n', 400000, { m2: 120, hab: 4 }), fila(900000100, '2026-05-01', 'p', 195000, { antes: 200000 }),
  ];
  const huella = (f) => JSON.stringify(viviendas(f).map((v) => [v.ids, v.serie, v.dias, v.retirada]));
  const esperado = huella(filas);
  for (let k = 1; k < filas.length; k++) assert.equal(huella([...filas.slice(k), ...filas.slice(0, k)]), esperado);
});

test('qué queda fuera de la comparación', () => {
  const v = { clase: 'Piso', marcas: '', m2: 70, precio: 200000 };
  assert.equal(motivoDeExclusion(v), null);
  assert.equal(motivoDeExclusion({ ...v, clase: 'Chalet adosado' }), 'chalet o casa');
  assert.equal(motivoDeExclusion({ ...v, marcas: 'VO' }), 'ocupada');
  assert.equal(motivoDeExclusion({ ...v, marcas: 'N' }), 'nuda propiedad');
  assert.equal(motivoDeExclusion({ ...v, marcas: 'S' }), 'subasta');
  assert.equal(motivoDeExclusion({ ...v, marcas: 'RA' }), 'alquilada');
  assert.equal(motivoDeExclusion({ ...v, m2: null }), 'sin datos');
  assert.equal(motivoDeExclusion(v, 3000), 'precio anómalo');
});
