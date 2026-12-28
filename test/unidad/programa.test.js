import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { filasDeMensajes, unirFilas } from '../../src/correo/importar.js';
import { proveedorDe } from '../../src/correo/proveedores.js';
import { analizarZona } from '../../src/nucleo/analisis.js';
import { cambiosDesde, esBuenPrecio, retrato } from '../../src/nucleo/novedades.js';
import { PORTALES } from '../../src/portales/index.js';
import { Carpeta } from '../../src/programa/carpeta.js';
import { Lectura, carpetasDeAlertas, deEstosRemitentes, historicoCompleto } from '../../src/programa/correo.js';
import { guardarCuentaEn, limpiarClave } from '../../src/programa/cuenta.js';
import { Buzon, entreComillas, rangos, separarRespuestas, sinCifrar } from '../../src/programa/imap.js';
import { esPosterior } from '../../src/programa/version.js';
import { textoDeCambio } from '../../src/web/formato.js';
import { certificadoPropio } from '../apoyo/certificado.js';
import { comoEml } from '../apoyo/ciudad.js';
import { analizarDemo, demo, filasDemo, zonaDemo } from '../apoyo/demo.js';
import { servirCorreo } from '../apoyo/imap.js';

/** El programa de escritorio, sin ventana: el correo, el disco y de qué se avisa. */

const DOMINIOS = PORTALES.map((p) => p.dominio);
const YO = { usuario: 'yo@example.com', clave: 'cláve "rara" \\ larga' };
const personal = 'From: Ana <ana@example.com>\r\nSubject: cena\r\n\r\nidealista.com me ha dicho algo\r\n';

const servidores = [];
const servir = async (opciones) => {
  const s = await servirCorreo({ ...YO, ...opciones });
  servidores.push(s);
  return { s, cuenta: { ...YO, servidor: '127.0.0.1', puerto: s.puerto } };
};
const carpetasTemporales = [];
const enCarpeta = () => {
  const ruta = mkdtempSync(join(tmpdir(), 'radar-'));
  carpetasTemporales.push(ruta);
  return new Carpeta(join(ruta, 'datos'));
};
after(async () => {
  for (const s of servidores) await s.cerrar();
  for (const c of carpetasTemporales) rmSync(c, { recursive: true, force: true });
});

/** Lee hasta el final o hasta `tope` tandas. */
async function leer(cuenta, marcas, tope = Infinity) {
  const lectura = await Lectura.empezar(cuenta, marcas, DOMINIOS);
  const mensajes = [];
  try {
    for (let i = 0; i < tope; i++) {
      const t = await lectura.siguiente();
      if (!t) break;
      mensajes.push(...t.mensajes);
      lectura.apuntar();
    }
  } finally {
    await lectura.terminar();
  }
  return { mensajes, marcas: lectura.marcas, total: lectura.total };
}

test('las respuestas del servidor se entienden aunque lleguen partidas por cualquier sitio', () => {
  const todo = Buffer.from('* 1 FETCH (UID 7 BODY[] {11}\r\nñu\r\n)\r\nA1 OK UID 9)\r\n* LIST () "/" {0}\r\n\r\nR1 OK hecho\r\n');
  const esperado = [['* 1 FETCH (UID 7 BODY[] ', Buffer.from('ñu\r\n)\r\nA1 '), 'OK UID 9)'], ['* LIST () "/" ', Buffer.alloc(0), ''], ['R1 OK hecho']];
  for (let corte = 1; corte < todo.length; corte++) {
    const salen = [];
    const separar = separarRespuestas((partes) => salen.push(partes));
    separar(todo.subarray(0, corte));
    for (const octeto of todo.subarray(corte)) separar(Buffer.from([octeto]));
    assert.deepEqual(salen, esperado, `corte en ${corte}`);
  }
  assert.throws(() => separarRespuestas(() => {})(Buffer.from('* 1 FETCH (BODY[] {99999999999}\r\n')), /ocupa/);
});

test('lo que se manda al servidor no puede colar otra orden', () => {
  assert.equal(entreComillas('a "b" \\ c'), '"a \\"b\\" \\\\ c"');
  assert.throws(() => entreComillas('INBOX"\r\nA1 DELETE x'));
  assert.equal(rangos([3, 1, 2, 9, 7]), '1:3,7,9');
  assert.equal(deEstosRemitentes(['a.es', 'b.es', 'c.es']), 'OR FROM "c.es" OR FROM "b.es" FROM "a.es"');
});

test('solo se entra sin cifrar en este mismo equipo', () => {
  assert.equal(sinCifrar('imap.gmail.com', 143), false);
  assert.equal(sinCifrar('localhost.example.com', 143), false);
  assert.equal(sinCifrar('localhost', 993), false);
  assert.equal(sinCifrar('127.0.0.1', 1143), true);
});

test('en Gmail se mira la carpeta con todo; en los demás, todas menos la papelera y el correo no deseado', () => {
  const c = (nombre, ...marcas) => ({ nombre, marcas });
  const nombres = (l) => carpetasDeAlertas(l).map((x) => x.nombre);
  assert.deepEqual(nombres([c('INBOX'), c('[Gmail]', '\\noselect'), c('[Gmail]/Todos', '\\all'), c('[Gmail]/Papelera', '\\trash'), c('Pisos')]), ['[Gmail]/Todos']);
  assert.deepEqual(nombres([c('INBOX'), c('Pisos'), c('Basura', '\\trash'), c('Papelera'), c('INBOX.Spam'), c('Correo no deseado'), c('Elementos eliminados'), c('Sent Items'), c('Enviados a Ana')]), ['INBOX', 'Pisos', 'Enviados a Ana']);
});

test('lee el buzón entero por tandas, se puede cortar y sigue donde estaba', async () => {
  const correos = filasDemo.map(comoEml);
  const { s, cuenta } = await servir({
    carpetas: {
      INBOX: { mensajes: correos.filter((_, i) => i % 2).flatMap((m, i) => (i % 5 ? [m] : [personal, m])) },
      'Búsquedas de españa "caras"': { mensajes: correos.filter((_, i) => i % 2 === 0) },
      Papelera: { marcas: '\\Trash', mensajes: [comoEml({ ...filasDemo[0], id: '900000999' })] },
    },
  });
  let r = await leer(cuenta, {}, 3);
  assert.equal(r.total, correos.length, 'cuenta solo lo de los portales');
  assert.equal(historicoCompleto(r.marcas), false);
  const mensajes = r.mensajes;
  // Se corta la conexión a mitad de una tanda: lo no apuntado se vuelve a pedir
  s.cortarTras = 30;
  await assert.rejects(leer(cuenta, r.marcas), (e) => e.codigo === 'conexion');
  s.cortarTras = Infinity;
  r = await leer(cuenta, r.marcas);
  mensajes.push(...r.mensajes);
  assert.equal(historicoCompleto(r.marcas), true);

  const zonas = [];
  const eventos = [];
  unirFilas(eventos, filasDeMensajes(mensajes, zonas).filas);
  assert.equal(eventos.length, filasDemo.length);
  assert.ok(!eventos.some((e) => e.id === '900000999'), 'la papelera no se mira');

  // Ya está al día: no baja nada, y lo nuevo sí
  assert.equal((await leer(cuenta, r.marcas)).mensajes.length, 0);
  s.carpetas.INBOX.mensajes.push(personal, comoEml({ ...filasDemo[3], id: '900000777' }));
  const nuevo = await leer(cuenta, r.marcas);
  assert.equal(nuevo.mensajes.length, 1);
  assert.equal((await leer(cuenta, nuevo.marcas)).mensajes.length, 0);
  // Si el servidor vuelve a numerar, se empieza otra vez: unirFilas quita lo repetido
  s.carpetas.INBOX.validez = 2;
  assert.ok((await leer(cuenta, nuevo.marcas)).mensajes.length > 200);

  const prohibidas = s.ordenes.filter((o) => !/^(CAPABILITY|AUTHENTICATE PLAIN|LIST "" "\*"|EXAMINE "|UID SEARCH |UID FETCH \S+ \(UID BODY\.PEEK\[\]\)$|LOGOUT)/.test(o));
  assert.deepEqual(prohibidas, [], 'ninguna orden puede cambiar el buzón');
});

test('se entiende con servidores que dicen menos', async () => {
  const mensajes = filasDemo.slice(0, 45).map(comoEml);
  const { s, cuenta } = await servir({ carpetas: { INBOX: { mensajes }, Vacia: { mensajes: [] } }, sinPlain: true, sinUidnext: true });
  const r = await leer(cuenta, {});
  assert.equal(r.mensajes.length, 45);
  assert.ok(historicoCompleto(r.marcas));
  assert.equal((await leer(cuenta, r.marcas)).mensajes.length, 0);
  mensajes.push(comoEml(filasDemo[50]));
  assert.equal((await leer(cuenta, r.marcas)).mensajes.length, 1);
  assert.ok(s.ordenes.includes('LOGIN'));
});

test('en Gmail usa su buscador y, si no lo admite, el de todos', async () => {
  const mensajes = filasDemo.slice(0, 30).map(comoEml).concat(personal);
  for (const gmail of ['entiende', 'protesta']) {
    const { s, cuenta } = await servir({ carpetas: { INBOX: { mensajes: [] }, '[Gmail]/Todos': { marcas: '\\All', mensajes } }, gmail });
    assert.equal((await leer(cuenta, {})).mensajes.length, 30, gmail);
    assert.ok(s.ordenes.some((o) => /^UID SEARCH UID 1:31 OR X-GM-RAW "from:\(idealista\.com OR fotocasa\.es\)" OR FROM /.test(o)), s.ordenes.join('\n'));
    assert.ok(!s.ordenes.includes('EXAMINE "INBOX"'), 'con la carpeta de todos basta');
  }
});

test('no manda la contraseña a quien no puede demostrar quién es', async () => {
  const certificado = certificadoPropio();
  const { s, cuenta } = await servir({ carpetas: { INBOX: { mensajes: [comoEml(filasDemo[0])] } }, certificado });
  await assert.rejects(Buzon.conectar({ ...cuenta, cifrado: true }), (e) => e.codigo === 'certificado');
  assert.deepEqual(s.ordenes, [], 'ni una orden');
  // Con uno en el que se confía, pero a nombre de otro
  await assert.rejects(Buzon.conectar({ ...cuenta, servidor: '127.0.0.2', cifrado: true, ca: [certificado.cert] }), (e) => ['certificado', 'conexion'].includes(e.codigo));
  assert.deepEqual(s.ordenes, []);
  const b = await Buzon.conectar({ ...cuenta, servidor: 'localhost', cifrado: true, ca: [certificado.cert] });
  await b.entrar(YO.usuario, YO.clave);
  assert.equal((await b.carpetas()).length, 1);
  await b.salir();
});

test('cada fallo dice de qué es', async () => {
  const { s, cuenta } = await servir({ carpetas: { INBOX: { mensajes: [] } } });
  const codigoDe = async (c) => {
    const b = await Buzon.conectar(c).catch((e) => e);
    if (b.codigo) return b.codigo;
    const e = await b.entrar(c.usuario, c.clave).catch((x) => x);
    await b.salir();
    return e && e.codigo;
  };
  assert.equal(await codigoDe(cuenta), undefined);
  assert.equal(await codigoDe({ ...cuenta, clave: 'otra' }), 'clave');
  await s.cerrar();
  assert.equal(await codigoDe(cuenta), 'conexion');
  const mudo = await servirCorreo({ ...YO, carpetas: {} });
  servidores.push(mudo);
  const b = await Buzon.conectar({ ...cuenta, puerto: mudo.puerto, plazo: 80 });
  await new Promise((r) => setTimeout(r, 160));
  await assert.rejects(b.entrar(YO.usuario, YO.clave), (e) => e.codigo === 'tardanza');
});

test('la carpeta de datos no deja nada a medias y guarda copias', async () => {
  const c = enCarpeta();
  assert.equal(await c.leer('historico.csv'), null);
  await c.escribir('historico.csv', 'uno', '2026-01-01');
  await Promise.all(['dos', 'tres', 'cuatro'].map((t) => c.escribir('historico.csv', t, '2026-01-01')));
  assert.equal(await c.leer('historico.csv'), 'cuatro', 'van en orden');
  for (let d = 2; d <= 15; d++) await c.escribir('historico.csv', `día ${d}`, `2026-01-${String(d).padStart(2, '0')}`);
  const copias = readdirSync(join(c.ruta, 'copias'));
  assert.equal(copias.length, 10);
  assert.equal(readFileSync(join(c.ruta, 'copias', 'historico-2026-01-15.csv'), 'utf8'), 'día 14', 'la copia es de antes de cambiarlo');
  assert.deepEqual(readdirSync(c.ruta).sort(), ['copias', 'historico.csv'], 'no quedan archivos a medias');

  writeFileSync(join(c.ruta, 'zonas.json'), '[{"id":"quim');
  assert.deepEqual(await c.leerJson('zonas.json', []), [], 'uno roto se aparta');
  assert.ok(readdirSync(c.ruta).some((f) => /^zonas\.json\.\d+\.estropeado$/.test(f)));
  for (const malo of ['../fuera.json', 'a/b.json', '.json', 'x.exe']) await assert.rejects(async () => c.leer(malo), /no admitido/);
  await c.vaciar();
  assert.equal(await c.leer('historico.csv'), null);
  await assert.rejects(new Carpeta(tmpdir()).vaciar(), /no es la carpeta/);
});

test('la contraseña solo se guarda cifrada', async () => {
  const c = enCarpeta();
  const cuenta = guardarCuentaEn(c, { cifrar: async (t) => Buffer.from(t.split('').reverse().join('')), descifrar: async (d) => d.toString().split('').reverse().join('') });
  assert.equal(await cuenta.datos(), null);
  await cuenta.guardar({ usuario: 'yo@example.com', servidor: 'imap.example.com', puerto: 993, clave: 'secreto' });
  assert.doesNotMatch(readFileSync(join(c.ruta, 'cuenta.json'), 'utf8'), /secreto/);
  assert.deepEqual(await cuenta.datos(), { usuario: 'yo@example.com', servidor: 'imap.example.com', puerto: 993 });
  assert.equal((await cuenta.completa()).clave, 'secreto');
  const deOtroEquipo = guardarCuentaEn(c, { cifrar: async (t) => Buffer.from(t), descifrar: () => Promise.reject(new Error('clave de otro usuario')) });
  await assert.rejects(deOtroEquipo.completa(), { codigo: 'cifrado' });
  await cuenta.olvidar();
  assert.equal(await cuenta.completa(), null);
  assert.equal(limpiarClave(' abcd efgh ijkl mnop '), 'abcdefghijklmnop');
  assert.equal(limpiarClave('con espacios mía'), 'con espacios mía');
});

test('cada dirección de correo lleva a su servidor', () => {
  const en = (dominio) => proveedorDe(`yo@${dominio}`);
  assert.equal(en('Gmail.com ').servidor, 'imap.gmail.com');
  assert.equal(en('me.com').servidor, 'imap.mail.me.com');
  assert.equal(en('yahoo.es').servidor, 'imap.mail.yahoo.com');
  assert.match(en('hotmail.es').imposible, /Outlook/);
  assert.equal(en('correo.example.org').servidor, 'imap.correo.example.org');
  for (const nada of ['', 'yo', 'yo@', 'yo@gmail', '@gmail.com']) assert.equal(proveedorDe(nada), null, nada);
});

test('sabe qué versión es posterior', () => {
  assert.ok(esPosterior('v1.10.0', '1.9.3'));
  for (const no of ['v1.2.0', '1.1.9', 'v2', 'mañana', undefined]) assert.equal(esPosterior(no, '1.2.0'), false, String(no));
});

test('cuenta lo que cambia entre dos lecturas', () => {
  const analizar = (filas) => analizarZona({ filas, zona: zonaDemo, hoy: demo.hoy, calles: [], referencias: {} }).viviendas;
  const { viviendas } = analizarDemo({ calles: [] });
  const antes = retrato(viviendas);
  assert.deepEqual(cambiosDesde(antes, viviendas), [], 'sin correos nuevos no hay nada que contar');

  const viva = (n) => viviendas.filter((v) => !v.retirada && !v.exclusion && v.portales.length === 1 && v.portales[0] === 'i' && v.dir && v.ids.length === 1 && v.silencio < 40)[n];
  const [baja, seVa, molde] = [viva(0), viva(1), viva(2)];
  const fila = (v, cambios) => ({ ...filasDemo.find((f) => f.id === v.ids[0]), fecha: demo.hoy, antes: '', ...cambios });
  const nuevas = [
    fila(baja, { tipo: 'p', precio: baja.precio - 9000, antes: baja.precio }),
    fila(seVa, { tipo: 'x', id: '', precio: seVa.precio }), // los favoritos retirados llegan sin número
    fila(molde, { tipo: 'n', id: '900000901', dir: 'Calle de la Prueba, 3', precio: 199000 }),
    fila(molde, { tipo: 'v', id: '900000902', dir: 'Calle de la Prueba, 9', precio: 401000 }),
  ];
  const cambios = cambiosDesde(antes, analizar([...filasDemo, ...nuevas]));
  assert.deepEqual(cambios.map((c) => c.que).sort(), ['aparece', 'baja', 'retirada', 'sale']);
  const suyo = (que) => cambios.find((c) => c.que === que);
  assert.equal(suyo('baja').v.ids[0], baja.ids[0]);
  assert.equal(suyo('baja').antes, baja.precio);
  assert.match(textoDeCambio(suyo('baja')), /^Baja un \d+(,\d)?\s%, a [\d.]+\s€: /);
  assert.match(textoDeCambio(suyo('sale')), /^Sale a 199\.000\s€: Prueba, 3, .*\. \d+\s% por (debajo|encima) de su valor\.$/);
  assert.match(textoDeCambio(suyo('retirada')), /^Se ha retirado uno que te interesa: /);
  assert.ok(viviendas.filter(esBuenPrecio).every((v) => v.diferencia <= -0.1 && !v.retirada));
});
