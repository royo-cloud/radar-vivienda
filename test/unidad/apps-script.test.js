import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { altaFotocasa, altaIdealista, correo, fichaIdealista, rebajaFotocasa, rebajaIdealista, retiradaIdealista } from '../apoyo/correos.js';
import { crearGoogle } from '../apoyo/google.js';

const otraCiudad = correo(
  '¡Nuevo piso en tu búsqueda: Pisos Zamora!',
  fichaIdealista({ id: 900000501, cabecera: 'Piso en Calle Real, 5, Centro, Zamora', lineas: ['120.000 € 1.500 €/m²', '2 hab. 80 m² 1ª planta exterior sin ascensor', 'x'] }),
);
const correos = [altaIdealista, rebajaIdealista, retiradaIdealista, altaFotocasa, rebajaFotocasa, otraCiudad];

const candidato = (c) => ({ type: 'callejero', id: '1', lat: 0, lng: 0, province: 'Zamora', comunidadAutonomaCode: '07', postalCode: '49001', ...c });
function red(url) {
  if (url.includes('/candidates')) {
    const [, calle, municipio] = url.match(/q=(.*), ([^,]+)$/);
    const nombre = calle.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ (DE LA|DEL|DE) /g, ' ');
    const numero = (calle.match(/, (\d+)$/) || [])[1];
    return numero
      ? [candidato({ type: 'portal', address: `${nombre.replace(',', '')}, ${municipio}`, muni: municipio, portalNumber: Number(numero), lat: 39.35, lng: 1.05, refCatastral: '0000000AA0000A' })]
      : [candidato({ address: `${nombre}, ${municipio}`, muni: municipio })];
  }
  if (url.includes('/find')) return { lat: 39.35, lng: 1.05, geom: 'LINESTRING(1.05 39.35, 1.051 39.351)' };
  if (url.includes('ine.es')) return [{ Nombre: 'Castilla y León. Vivienda segunda mano. Índice. ', Data: [100, 101, 102, 103].map((Valor, i) => ({ Anyo: 2026, FK_Periodo: 19 + i, Valor })) }];
  if (url.includes('FeatureServer/4')) return { features: [{ attributes: { cp: '49001', tipo_construccion_id: 9, clase_finca_urbana_id: 14, precio_m2: 1400, precio_medio: 110000, superficie_media: 79, total: 30, total_informados: 30 } }] };
  if (url.includes('FeatureServer/3')) return { features: [] };
  return null;
}

const activar = (g, alerta, cambios = {}) => {
  const [cabecera, ...filas] = g.hojas.Zonas.filas;
  const fila = filas.find((f) => f[cabecera.indexOf('alerta')] === alerta);
  Object.entries({ activa: true, ...cambios }).forEach(([k, v]) => (fila[cabecera.indexOf(k)] = v));
};
const ajustar = (g, ajuste, valor) => (g.hojas.Ajustes.filas.find((f) => f[0] === ajuste)[1] = valor);

test('recorrido completo: instalar, activar una zona, leer y mirar los datos', () => {
  const g = crearGoogle({ correos, red });
  g.instalar();
  assert.deepEqual(g.objetos('Zonas').map((z) => [z.alerta, z.portal, z.activa, z.municipio]).sort(), [
    ['Los Astilleros', 'Fotocasa', false, 'Puerto Quimera'],
    ['Pisos Puerto Quimera', 'idealista', false, 'Puerto Quimera'],
    ['Pisos Zamora', 'idealista', false, 'Zamora'],
  ]);
  assert.deepEqual(g.estado.disparadores.map((t) => t.funcion), ['sincronizar', 'buscarAlertas']);
  assert.equal(g.objetos('Eventos').length, 0, 'sin zonas activas no se guarda nada');

  // Dos alertas con el mismo nombre de zona se juntan
  activar(g, 'Pisos Puerto Quimera', { zona: 'Quimera' });
  activar(g, 'Los Astilleros', { zona: 'Quimera' });
  g.sincronizar();
  const eventos = g.objetos('Eventos');
  assert.deepEqual(eventos.map((e) => [e.portal, e.tipo, e.id, Number(e.precio)]).sort(), [
    ['f', 'n', '900000303', 196000], ['f', 'p', '900000303', 189000], ['i', 'n', '900000101', 250000], ['i', 'p', '900000101', 239900],
    ['i', 'v', '900000202', 310000], ['i', 'x', '', 239900],
  ]);
  assert.ok(eventos.every((e) => e.zona === 'Quimera'));
  assert.equal(eventos.find((e) => e.id === '900000101' && e.tipo === 'n').fecha, '2026-11-03T10:20', 'hora de Madrid');
  assert.match(g.objetos('Zonas').find((z) => z.alerta === 'Pisos Puerto Quimera').barrios, /Ensanche del Faro/);

  const calles = g.objetos('Calles');
  assert.equal(calles.find((c) => c.clave === 'brujula 7').precision, 'portal');
  assert.equal(calles.find((c) => c.clave === 'quilla').geometria, '1.05000,39.35000 1.05100,39.35100');
  assert.deepEqual(g.objetos('Indices').map((i) => [i.comunidad, i.valores]), [['07', '100 101 102 103']]);
  assert.equal(g.objetos('Notariado').length, 0, 'el Notariado solo se consulta si se acepta');

  // Activar otra ciudad es marcar su casilla
  activar(g, 'Pisos Zamora');
  ajustar(g, 'precios del Notariado', 'sí');
  g.sincronizar();
  assert.equal(g.objetos('Eventos').filter((e) => e.zona === 'Pisos Zamora').length, 1);
  assert.equal(g.objetos('Eventos').length, 7, 'los favoritos se releen una vez y no se duplican');
  assert.equal(g.objetos('Notariado').length, 2, 'un código postal por zona');

  const datos = JSON.parse(g.leerDatos());
  assert.deepEqual(datos.zonas.map((z) => [z.id, z.alertas.slice().sort()]).sort(), [['pisos-zamora', ['Pisos Zamora']], ['quimera', ['Los Astilleros', 'Pisos Puerto Quimera']]]);
  assert.equal(datos.eventos.length, 8, 'cabecera y siete avisos');
  assert.deepEqual(datos.indices, { '07': [100, 101, 102, 103] });
  assert.equal(datos.situacion.pendientes, 0);
  assert.match(datos.situacion.ultima, /^\d+\/\d+\/\d{4} a las \d+:\d\d$/);
});

const venta = (alerta, id, { calle = 'Calle Real, 5', precio = '120.000 €', lugar = 'Centro, Zamora', fecha } = {}) =>
  correo(`¡Nuevo piso en tu búsqueda: ${alerta}!`, fichaIdealista({ id, cabecera: `Piso en ${calle}, ${lugar}`, lineas: [precio, '2 hab. 80 m² 1ª planta exterior', 'x'] }), fecha ? { fecha } : {});
const alertas = (g) => g.objetos('Zonas').map((z) => z.alerta).sort();

test('encuentra todas las alertas, aunque el nombre de una esté dentro del de otra', () => {
  const nombres = ['Pisos Zamora', 'Pisos Zamora centro', 'Pisos Zamora con garaje', 'Vigo'];
  for (const orden of [nombres, nombres.slice().reverse()]) {
    const g = crearGoogle({ correos: orden.map((n, i) => venta(n, 900000601 + i)) });
    g.instalar();
    assert.deepEqual(alertas(g), nombres.slice().sort());
  }
});

test('las alertas de alquiler no se apuntan ni tapan a las demás', () => {
  const alquiler = Array.from({ length: 70 }, (_, i) => venta('Alquiler Zamora', 900000700 + i, { precio: '650 €/mes' }));
  const g = crearGoogle({ correos: [venta('Pisos Zamora', 900000601), venta('Vigo', 900000602), ...alquiler] });
  g.instalar();
  assert.deepEqual(alertas(g), ['Pisos Zamora', 'Vigo'], 'están detrás de setenta correos de alquiler');
  assert.match(crearYInstalar(alquiler).estado.avisos.at(-1), /No hay alertas de venta nuevas/);
});
const crearYInstalar = (buzon) => {
  const g = crearGoogle({ correos: buzon });
  g.instalar();
  return g;
};

test('la fecha «desde» se entiende como la escribe una persona', () => {
  const buscar = (desde) => {
    const g = crearYInstalar([venta('Pisos Zamora', 900000601)]);
    activar(g, 'Pisos Zamora', { desde });
    g.sincronizar();
    return { consulta: g.estado.consultas.findLast((q) => q.includes('"Pisos Zamora"') && !q.includes('-subject')), avisos: g.estado.avisos.join('\n'), leidos: g.objetos('Eventos').length };
  };
  for (const desde of ['01/03/2026', '1-3-2026', '2026-03-01', new Date(2026, 2, 1, 12)]) assert.match(buscar(desde).consulta, / after:2026\/03\/01$/, String(desde));
  assert.equal(buscar('').leidos, 1);
  const mal = buscar('la primavera pasada');
  assert.match(mal.avisos, /No se entiende la fecha «la primavera pasada»/);
  assert.equal(mal.leidos, 0, 'no lee de más sin permiso');
});

test('se puede ordenar la hoja a mano: las columnas se escriben por su nombre', () => {
  const buzon = [venta('Pisos Zamora', 900000601)];
  const g = crearYInstalar(buzon);
  activar(g, 'Pisos Zamora');
  g.sincronizar();
  const antes = g.hojas.Eventos.filas[0].indexOf('precio');
  g.hojas.Eventos.filas.forEach((f, i) => f.splice(antes, 0, i ? '' : 'mis notas'));
  buzon.push(venta('Pisos Zamora', 900000602, { precio: '130.000 €' }));
  g.sincronizar();
  assert.deepEqual(g.objetos('Eventos').map((e) => [e.id, e['mis notas'], Number(e.precio), e.clase]), [['900000601', '', 120000, 'Piso'], ['900000602', '', 130000, 'Piso']]);
});

test('ordenar «Zonas» mientras se lee el correo no cambia los barrios de fila', () => {
  let leyendo = false;
  const g = crearGoogle({
    correos: [venta('Vigo', 900000604, { lugar: 'Bouzas, Vigo' }), venta('Zamora', 900000601, { lugar: 'El Arrabal, Zamora' })],
    fallaAlLeer: () => {
      if (leyendo) {
        const f = g.hojas.Zonas.filas;
        [f[1], f[2]] = [f[2], f[1]];
        leyendo = false;
      }
      return false;
    },
  });
  g.instalar();
  for (const a of ['Vigo', 'Zamora']) activar(g, a, { barrios: '' });
  leyendo = true;
  g.sincronizar();
  assert.deepEqual(g.objetos('Zonas').map((z) => [z.alerta, z.barrios]).sort(), [['Vigo', 'Bouzas'], ['Zamora', 'El Arrabal']]);
});

test('una pestaña crece cuando se llena', () => {
  const g = crearYInstalar(Array.from({ length: 1100 }, (_, i) => venta('Pisos Zamora', 900010000 + i)));
  activar(g, 'Pisos Zamora');
  ajustar(g, 'correos por pasada', '1100');
  g.sincronizar();
  g.sincronizar();
  assert.equal(g.objetos('Eventos').length, 1100);
  assert.ok(g.objetos('Leidos').length > 1100);
});

test('repetir no relee, no duplica y no vuelve a preguntar fuera', () => {
  const g = crearGoogle({ correos, red });
  g.instalar();
  for (const a of ['Pisos Puerto Quimera', 'Los Astilleros']) activar(g, a);
  g.sincronizar();
  const antes = [g.estado.lecturas, g.estado.urls.length, g.objetos('Eventos').length];
  g.sincronizar();
  g.buscarAlertas();
  assert.equal(g.objetos('Zonas').length, 3);
  assert.deepEqual([g.estado.lecturas, g.estado.urls.length, g.objetos('Eventos').length], antes);
  g.instalar();
  assert.equal(g.estado.disparadores.length, 2, 'instalar dos veces no duplica los disparadores');
  g.parar();
  assert.equal(g.estado.disparadores.length, 0);
});

test('el histórico largo se lee por tandas', () => {
  const muchos = Array.from({ length: 25 }, (_, i) => venta('Pisos Zamora', 900001000 + i));
  const g = crearGoogle({ correos: muchos, red });
  g.instalar();
  activar(g, 'Pisos Zamora');
  ajustar(g, 'correos por pasada', '10');
  const pendientes = [];
  for (let i = 0; i < 3; i++) {
    g.sincronizar();
    pendientes.push([g.objetos('Eventos').length, JSON.parse(g.leerDatos()).situacion.pendientes]);
  }
  assert.deepEqual(pendientes, [[10, 15], [20, 5], [25, 0]]);
});

test('si un servicio externo falla, el correo se lee igual y se reintenta', () => {
  let caido = true;
  const g = crearGoogle({ correos, red: (u) => (caido ? null : red(u)) });
  g.instalar();
  activar(g, 'Pisos Puerto Quimera');
  g.sincronizar();
  assert.ok(g.objetos('Eventos').length);
  assert.equal(g.objetos('Calles').length, 0, 'una avería no se apunta como «no encontrada»');
  caido = false;
  g.sincronizar();
  assert.ok(g.objetos('Calles').length);
});

test('si Gmail falla a medias, lo leído se guarda y se sigue después', () => {
  let rotos = new Set(['m1']); // la bajada de precio
  const g = crearGoogle({ correos, red, fallaAlLeer: (id) => rotos.has(id) });
  g.instalar();
  activar(g, 'Pisos Puerto Quimera');
  g.sincronizar();
  assert.ok(g.objetos('Eventos').length >= 2, 'un correo roto no bloquea a los demás');
  assert.equal(JSON.parse(g.leerDatos()).situacion.pendientes, 1);

  rotos = new Set();
  g.sincronizar();
  assert.equal(JSON.parse(g.leerDatos()).situacion.pendientes, 0);
  assert.equal(g.objetos('Eventos').filter((e) => e.tipo === 'p').length, 1);

  // Muchos errores seguidos: se deja descansar a la cuenta
  const cansado = crearGoogle({ correos: Array.from({ length: 20 }, () => otraCiudad), red, fallaAlLeer: () => cansado && cansado.estado.agotado });
  cansado.instalar();
  activar(cansado, 'Pisos Zamora');
  cansado.estado.agotado = true;
  const antes = cansado.estado.lecturas;
  cansado.sincronizar();
  assert.equal(cansado.estado.lecturas - antes, 3);
});

test('notas y referencias: lo único que la página puede escribir', () => {
  const g = crearGoogle({ correos, red });
  g.instalar();
  g.guardarDato('notas', '900000101', JSON.stringify({ estado: 'Me interesa', portal: 7, texto: '=HYPERLINK("x")' }));
  g.guardarDato('notas', '900000101', JSON.stringify({ estado: 'Visitada', portal: null, texto: '' }));
  g.guardarDato('referencias', 'quimera', JSON.stringify({ itp: 0.08 }));
  const d = JSON.parse(g.leerDatos());
  assert.deepEqual(d.notas, { 900000101: { estado: 'Visitada', portal: null, texto: '' } });
  assert.deepEqual(d.referencias, { quimera: { itp: 0.08 } });
  assert.throws(() => g.guardarDato('Eventos', 'x', '{}'), /no se puede guardar/);
});

test('una hoja de una versión anterior recibe las columnas nuevas sin perder datos', () => {
  const g = crearGoogle({ correos, red });
  g.instalar();
  for (const f of g.hojas.Eventos.filas) f.pop();
  g.instalar();
  assert.equal(g.hojas.Eventos.filas[0].at(-1), 'ruta');
});

test('publicada como aplicación web, encuentra su hoja', () => {
  const g = crearGoogle({ correos, red });
  g.instalar();
  g.estado.activa = false;
  assert.ok(JSON.parse(g.leerDatos()).zonas);
});

test('nada personal llega a la hoja', () => {
  const g = crearGoogle({ correos, red });
  g.instalar();
  for (const a of ['Pisos Puerto Quimera', 'Los Astilleros', 'Pisos Zamora']) activar(g, a);
  g.sincronizar();
  assert.doesNotMatch(JSON.stringify(Object.values(g.hojas).map((h) => h.filas)), /SECRETO|example\.com|Hola/);
});

test('permisos: leer el correo y tocar solo esta hoja', () => {
  const { oauthScopes } = JSON.parse(readFileSync(new URL('../../dist/apps-script/appsscript.json', import.meta.url), 'utf8'));
  assert.ok(oauthScopes.includes('https://www.googleapis.com/auth/gmail.readonly'));
  assert.ok(oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets.currentonly'));
  for (const s of oauthScopes) assert.doesNotMatch(s, /mail\.google\.com|gmail\.(send|modify|compose)|drive|auth\/spreadsheets$/, s);
});
