import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tablaAObjetos } from '../../src/nucleo/eventos.js';
import { TIPOS_DE_EVENTO } from '../../src/nucleo/eventos.js';
import { escribirCsv, leerCsv } from '../../src/salidas/csv.js';
import { aGeoJson, enlaceDeVivienda } from '../../src/salidas/geojson.js';
import { aProyectoGeolibre } from '../../src/salidas/geolibre.js';
import { advertencias, informeHtml } from '../../src/salidas/informe.js';
import { analizarDemo, cerca, demo, filasDemo } from '../apoyo/demo.js';

const A = analizarDemo();

test('CSV: comas, comillas y saltos de línea van y vuelven', () => {
  const filas = [{ a: 'uno, dos', b: 'dice "hola"' }, { a: 'línea\npartida', b: null }];
  const texto = escribirCsv(filas, ['a', 'b']);
  assert.ok(texto.startsWith('\ufeff'));
  assert.deepEqual(tablaAObjetos(leerCsv(texto)), [{ a: 'uno, dos', b: 'dice "hola"' }, { a: 'línea\npartida', b: '' }]);
});

test('CSV de Excel en español, con punto y coma y saltos de Windows', () => {
  assert.deepEqual(leerCsv('fecha;precio\r\n2026-01-01;"1;2"\r\n\r\n'), [['fecha', 'precio'], ['2026-01-01', '1;2']]);
  assert.deepEqual(leerCsv(''), []);
});

test('exportar el histórico y volver a cargarlo da el mismo análisis', () => {
  const csv = escribirCsv(filasDemo);
  const B = analizarDemo({ filas: tablaAObjetos(leerCsv(csv)) });
  const huella = (X) => X.viviendas.map((v) => [v.ids.join(' '), v.precio, v.dias, v.serie.length, v.valor && v.valor.em2.toFixed(6)].join()).sort();
  assert.deepEqual(huella(B), huella(A));
});

test('GeoJSON válido y con las viviendas en su sitio', () => {
  const g = aGeoJson(A);
  assert.equal(g.features.length, A.viviendas.filter((v) => v.punto).length);
  const lats = demo.calles.map((c) => Number(c.lat));
  for (const f of g.features) {
    const [lng, lat] = f.geometry.coordinates;
    assert.ok(lat > Math.min(...lats) - 0.01 && lat < Math.max(...lats) + 0.01 && lng > 1 && lng < 1.2);
    assert.equal(f.properties.enlace, '', 'los anuncios inventados no llevan enlace');
  }
  const conPortal = A.viviendas.find((v) => v.punto && v.punto.exacto);
  const calle = demo.calles.find((c) => c.clave === `${conPortal.calle.clave} ${conPortal.calle.numero}`);
  const { lat } = A.callejero.proyeccion.aGrados(conPortal.punto);
  cerca(lat, Number(calle.lat), 1e-6);
});

test('enlaces a cada portal', () => {
  assert.equal(enlaceDeVivienda({ ids: ['F1', '900000001'], ruta: null }), 'https://www.idealista.com/inmueble/900000001/');
  assert.equal(enlaceDeVivienda({ ids: ['F900000003'], ruta: '/es/comprar/x/900000003/d' }), 'https://www.fotocasa.es/es/comprar/x/900000003/d');
  assert.equal(enlaceDeVivienda({ ids: ['F900000003'], ruta: null }), '');
});

test('proyecto de GeoLibre: capas, cortes y ficha apuntan a campos que existen', () => {
  const p = aProyectoGeolibre(A);
  const capa = p.layers.find((l) => l.name === 'Viviendas');
  const campos = new Set(Object.keys(capa.geojson.features[0].properties));
  for (const f of [capa.popup.titleField, ...capa.popup.fields.map((x) => x.field), ...capa.quickFilters.map((x) => x.field), capa.style.vectorStyleProperty]) assert.ok(campos.has(f), f);
  const cortes = capa.style.vectorStyleStops.map((s) => s.value);
  assert.deepEqual(cortes, cortes.slice().sort((a, b) => a - b));
  assert.equal(p.layers.length, 1, 'sin contornos no hay capa de barrios');
  const anillo = [[1.04, 39.34], [1.06, 39.34], [1.06, 39.36], [1.04, 39.34]].map(([lng, lat]) => ({ lng, lat }));
  const conBarrios = aProyectoGeolibre(analizarDemo({ poligonos: [{ barrio: 'Ensanche del Faro', anillo }] }));
  assert.deepEqual(conBarrios.layers.map((l) => l.name), ['Barrios', 'Viviendas']);
  cerca(conBarrios.layers[0].geojson.features[0].geometry.coordinates[0][1][0], 1.06, 1e-6);
});

test('advertencias según lo que se sabe de la vivienda', () => {
  const titulos = (v, valor, o) => advertencias(v, valor, o).map((a) => a.titulo);
  const buena = { nivel: 'alta', comparacion: { validos: 9 } };
  assert.deepEqual(titulos({ marcas: '' }, buena), ['Metros', 'Valor de referencia', 'Estado']);
  assert.ok(titulos({ marcas: 'OA' }, buena).includes('Ocupada'));
  assert.ok(titulos({ marcas: '' }, { nivel: 'baja', comparacion: { validos: 4 } }).includes('Pocos testigos'));
  assert.ok(titulos({ marcas: '', punto: { exacto: false } }, buena).includes('Portal sin confirmar'));
});

test('el informe dice siempre que no es una tasación, y escapa lo que recibe', () => {
  const vacio = { vivienda: [], columnas: [], testigos: [], metodos: [], advertencias: [], calidad: [] };
  const html = informeHtml({ ...vacio, titulo: '<script>alert(1)</script>', subtitulo: 's', valor: 'v', rango: 'r', explicacion: 'e', pie: 'p' });
  assert.match(html, /No es una tasación oficial/);
  assert.match(html, /no sirve para pedir una hipoteca/);
  assert.doesNotMatch(html, /<script/);
});

test('los códigos de evento no chocan', () => {
  assert.equal(new Set(Object.values(TIPOS_DE_EVENTO)).size, Object.keys(TIPOS_DE_EVENTO).length);
});
