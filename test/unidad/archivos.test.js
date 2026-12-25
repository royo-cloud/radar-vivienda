import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importarArchivos } from '../../src/correo/archivos.js';
import { archivosDeZip } from '../../src/correo/zip.js';
import { escribirCopia, sumarCopia } from '../../src/salidas/copia.js';
import { escribirCsv } from '../../src/salidas/csv.js';
import { aEml, altaFotocasa, altaIdealista, rebajaIdealista } from '../apoyo/correos.js';
import { hacerZip } from '../apoyo/zip.js';

const archivo = (nombre, contenido) => ({ nombre, blob: new Blob([contenido]) });
const vacios = () => ({ zonas: [], eventos: [], calles: [], notariado: [], indices: {}, notas: {}, referencias: {}, poligonos: {}, fincas: {} });
const mbox = (...correos) => correos.map((c) => `From 1@xxx Tue Nov 03 10:00:00 +0000 2026\n${aEml(c)}\n`).join('');
async function importar(...archivos) {
  const datos = vacios();
  return { datos, r: await importarArchivos(archivos, datos) };
}

test('el .zip de Takeout se lee tal cual, sin descomprimirlo antes', async () => {
  const dentro = { 'Takeout/archive_browser.html': '<p>Índice</p>', 'Takeout/Correo/Alertas de búsqueda.mbox': mbox(altaIdealista, rebajaIdealista), 'Takeout/Correo/suelto.eml': aEml(altaFotocasa) };
  for (const opciones of [{}, { comprimir: false }, { comentario: 'PK de relleno'.repeat(50) }]) {
    const { r } = await importar(archivo('takeout.zip', hacerZip(dentro, opciones)));
    assert.deepEqual([r.correos, r.dePortales, r.nuevos, r.fallidos], [3, 3, 3, []]);
  }
  const [primero] = await archivosDeZip(new Blob([hacerZip(dentro)]));
  assert.equal(primero.nombre, 'Takeout/archive_browser.html');
});

test('lo que no se puede leer se explica, y no impide leer lo demás', async () => {
  const zip = hacerZip({ 'x.mbox': mbox(altaIdealista) });
  const casos = {
    'takeout.tgz': ['\x1f\x8b\x08', /elige «\.zip» en Takeout/], 'correo.msg': [Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1]), /es un \.msg de Outlook/],
    'factura.pdf': ['%PDF-1.7', /es un PDF/], 'foto.jpg': [Uint8Array.from([0xff, 0xd8, 0xff]), /no parece un correo/], 'otra.csv': ['a,b\n1,2', /no tiene avisos del Radar/],
    'mapa.json': ['{"type":"FeatureCollection"}', /no es una copia de seguridad/], 'roto.json': ['{', /no se entiende/],
    'fotos.zip': [hacerZip({ 'a.jpg': 'x' }), /no lleva correos dentro/], 'cortado.zip': [zip.subarray(0, zip.length - 30), /está incompleto/],
  };
  for (const [nombre, [contenido, motivo]] of Object.entries(casos)) {
    const bytes = typeof contenido === 'string' ? Uint8Array.from(contenido, (c) => c.charCodeAt(0)) : contenido;
    const { r } = await importar(archivo(nombre, bytes), archivo('bueno.eml', aEml(altaIdealista)));
    assert.equal(r.fallidos.length, 1, nombre);
    assert.match(r.fallidos[0], motivo);
    assert.equal(r.nuevos, 1, nombre);
  }
});

test('la copia de seguridad devuelve todo a su sitio y no pisa lo nuevo', async () => {
  const { datos } = await importar(archivo('a.mbox', mbox(altaIdealista, rebajaIdealista)));
  const [zona] = datos.zonas;
  Object.assign(datos.notas, { 900000101: { estado: 'Visitada', texto: 'derrama' } });
  Object.assign(datos.referencias, { [zona.id]: { alquiler: 12 } });
  Object.assign(datos.poligonos, { [zona.id]: [{ barrio: 'x', anillo: [] }] });
  datos.calles.push({ zona: zona.nombre, municipio: 'Puerto Quimera', clave: 'brujula', lat: '39.3', lng: '1.0' });
  const copia = escribirCopia(datos, '2026-12-25');

  const { datos: otra, r } = await importar(archivo('radar-copia.json', copia));
  assert.equal(r.nuevos, 2);
  assert.deepEqual(otra, datos);

  // Sobre datos más nuevos, y con la zona renombrada
  const nuevos = vacios();
  await importarArchivos([archivo('b.mbox', mbox(altaIdealista))], nuevos);
  nuevos.notas[900000101] = { estado: 'Me interesa' };
  Object.assign(nuevos.zonas[0], { id: 'mi-barrio', nombre: 'Mi barrio' });
  assert.equal(sumarCopia(nuevos, copia), 1, 'solo la rebaja era nueva');
  assert.equal(nuevos.notas[900000101].estado, 'Me interesa');
  assert.deepEqual(nuevos.zonas.map((z) => z.id), ['mi-barrio']);
  assert.deepEqual(nuevos.referencias, { 'mi-barrio': { alquiler: 12 } }, 'sus costes van a la zona que los hereda');
  assert.equal(sumarCopia(nuevos, copia), 0, 'repetirlo no duplica');
  assert.equal(nuevos.calles.length, 1);
});

test('el histórico en CSV conserva la alerta: un correo nuevo cae en su zona aunque se haya renombrado', async () => {
  const { datos } = await importar(archivo('a.eml', aEml(altaIdealista)));
  for (const f of datos.eventos) f.zona = 'Mi casa';
  const { datos: otra } = await importar(archivo('nuevo.eml', aEml(rebajaIdealista)), archivo('historico.csv', escribirCsv(datos.eventos)));
  assert.deepEqual(otra.zonas.map((z) => [z.nombre, z.alertas]), [['Mi casa', ['Pisos Puerto Quimera']]]);
  assert.deepEqual(otra.eventos.map((f) => f.zona), ['Mi casa', 'Mi casa']);
});
