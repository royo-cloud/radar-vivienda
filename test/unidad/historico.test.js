import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLUMNAS, eventoAFila, tablaAObjetos } from '../../src/nucleo/eventos.js';
import { construirHistorico } from '../../src/nucleo/historico.js';
import { asignarZona, resolverLugares, sumarZona, zonaDeFila } from '../../src/nucleo/zonas.js';

const fila = (cambios) => ({
  fecha: '2026-05-01', portal: 'i', id: '900000001', tipo: 'n', precio: 200000, antes: '', clase: 'Piso', dir: 'Calle del Ancla, 3', barrio: 'Faro',
  municipio: 'Puerto Quimera', hab: 2, m2: 70, planta: 3, ext: 1, asc: 1, garaje: '', banos: 1, marcas: '', ...cambios,
});

test('un evento va y vuelve por la tabla sin perder nada', () => {
  const f = eventoAFila({ fecha: '2026-05-01', tipo: 'precio', precio: 100, portal: 'i', id: '1' }, 'm1', 'Zona');
  const [o] = tablaAObjetos([COLUMNAS, COLUMNAS.map((c) => f[c])]);
  assert.deepEqual(o, f);
  assert.deepEqual([o.tipo, o.precio, o.zona, o.mensaje, o.antes], ['p', 100, 'Zona', 'm1', '']);
  assert.deepEqual(tablaAObjetos([]), []);
});

test('los avisos se reúnen por anuncio, sin duplicados y con las marcas acumuladas', () => {
  const { anuncios, eventos } = construirHistorico([
    fila({ fecha: '2026-06-01', tipo: 'p', precio: 190000, antes: 200000, marcas: 'V', planta: '' }),
    fila({ marcas: 'R' }),
    fila({ marcas: 'R' }), // repetido
    fila({ tipo: 'v' }), // mismo día y precio: no aporta
    fila({ id: '900000001', portal: 'f' }), // mismo número en otro portal: es otro anuncio
    fila({ fecha: 'ayer' }), // sin fecha válida
    fila({ precio: '' }), // sin precio
  ]);
  assert.equal(eventos, 3);
  assert.deepEqual(anuncios.map((a) => a.id), ['900000001', 'F900000001']);
  assert.deepEqual(anuncios[0].ev.map((e) => [e.f, e.t, e.p, e.a]), [['2026-05-01', 'n', 200000, null], ['2026-06-01', 'p', 190000, 200000]]);
  assert.equal(anuncios[0].marcas, 'RV');
  assert.equal(anuncios[0].planta, 3, 'un dato vacío no borra el conocido');
});

test('un aviso que solo da la calle no borra el portal que ya se sabía', () => {
  const dos = (dir) => construirHistorico([fila({}), fila({ fecha: '2026-06-01', tipo: 'p', precio: 190000, dir })]).anuncios[0];
  assert.deepEqual([dos('Calle del Ancla').dir, dos('Calle del Ancla').calle.numero], ['Calle del Ancla, 3', 3]);
  assert.equal(dos('').calle.numero, 3);
  assert.deepEqual([dos('Calle del Timonel').calle.clave, dos('Calle del Timonel').calle.numero], ['timonel', null], 'si cambia de calle, manda la nueva');
});

test('una retirada sin número se asigna al anuncio que coincide', () => {
  const baja = fila({ fecha: '2026-07-01', id: '', tipo: 'x' });
  const igual = construirHistorico([fila({}), fila({ id: '900000002', m2: 90 }), baja, baja]);
  assert.deepEqual(igual.anuncios[0].ev.map((e) => e.t), ['n', 'x']);
  assert.equal(igual.anuncios[1].ev.length, 1);
  assert.equal(igual.sinAsignar, 0);
  assert.equal(construirHistorico([fila({}), fila({ fecha: '2026-07-01', id: '', tipo: 'x', precio: 999000 })]).sinAsignar, 1);
});

test('si se retira y se republica el mismo día, la retirada es del anuncio viejo', () => {
  const { anuncios } = construirHistorico([fila({}), fila({ fecha: '2026-07-01', id: '900000009' }), fila({ fecha: '2026-07-01', id: '', tipo: 'x' })]);
  assert.deepEqual(anuncios.map((a) => a.ev.map((e) => e.t).join('')), ['nx', 'n']);
});

const zonas = () => [
  { id: 'a', nombre: 'A', municipio: 'Puerto Quimera', alertas: ['Pisos Quimera', 'QUIMERA'], barrios: ['Ensanche del Faro', 'Casco Viejo'] },
  { id: 'b', nombre: 'B', municipio: 'Zamora', alertas: ['zamora centro'], barrios: ['Centro'] },
];

test('cada aviso va a su zona por alerta o, si no la lleva, por municipio y barrio', () => {
  const id = (e) => (asignarZona({ alerta: null, municipio: null, barrio: null, corte: null, ...e }, zonas()) || {}).id;
  assert.equal(id({ alerta: 'pisos quimera' }), 'a');
  assert.equal(id({ alerta: 'desconocida', municipio: 'Zamora', barrio: 'Centro' }), undefined);
  assert.equal(id({ municipio: 'Zamora', barrio: 'centro' }), 'b');
  assert.equal(id({ municipio: 'Getafe', barrio: 'Centro' }), undefined, 'mismo barrio, otro municipio');
  assert.equal(id({ municipio: 'Puerto Quimera', barrio: 'Otro' }), undefined);
  assert.equal(id({ barrio: 'Casco Viejo', corte: 'Puer' }), 'a', 'municipio recortado');
});

test('una cabecera recortada se completa si solo encaja un barrio', () => {
  const e = { alerta: 'QUIMERA', municipio: null, barrio: null, corte: 'Ensanche del F' };
  asignarZona(e, zonas());
  assert.deepEqual([e.municipio, e.barrio], ['Puerto Quimera', 'Ensanche del Faro']);
});

test('«Piso en X, Municipio»: X es barrio solo si se ha visto como barrio', () => {
  const A = resolverLugares([{ dir: 'Calle A', barrio: 'Centro' }, { dir: null, barrio: 'Rosales' }, { dir: null, barrio: 'Centro' }], { barrios: [] });
  assert.deepEqual(A.map((x) => [x.dir, x.barrio]), [['Calle A', 'Centro'], ['Rosales', null], [null, 'Centro']]);
});

test('el mismo nombre o la misma alerta son la misma zona', () => {
  const Z = zonas();
  assert.equal(sumarZona(Z, 'Otro nombre', { alertas: ['quimera'], barrios: ['Los Astilleros'] }).id, 'a');
  assert.deepEqual(Z[0].barrios, ['Ensanche del Faro', 'Casco Viejo', 'Los Astilleros']);
  assert.equal(sumarZona(Z, 'Nueva', { municipio: 'Vigo', alertas: ['v'] }).municipio, 'Vigo');
  assert.equal(Z.length, 3);
  assert.equal(zonaDeFila({ zona: 'B' }, Z).id, 'b');
  assert.equal(zonaDeFila({ zona: '', alerta: 'zamora centro' }, Z).id, 'b');
});
