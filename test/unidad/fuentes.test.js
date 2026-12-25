import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMUNIDADES, comunidadDe } from '../../src/datos/comunidades.js';
import { callesPorSituar, resumirTrazado, situarCalle } from '../../src/fuentes/cartociudad.js';
import { fincasDeCalle, fincasDeParcela, leerPlanta, portalesCompatibles } from '../../src/fuentes/catastro.js';
import { conParametros, resolver, resolverAsincrono } from '../../src/fuentes/consultas.js';
import { indiceDePrecios } from '../../src/fuentes/ine.js';
import { codigosPostales, preciosEscriturados } from '../../src/fuentes/notariado.js';

/** Respuestas con la forma real de cada servicio; los datos son inventados. */
const candidato = (c) => ({ type: 'callejero', id: '1', address: '', muni: '', postalCode: '', lat: 0, lng: 0, province: 'Zamora', comunidadAutonomaCode: '07', ...c });

test('la misma consulta corre en síncrono y en asíncrono', async () => {
  const consulta = function* () {
    const a = yield 'uno';
    try {
      yield 'falla';
    } catch (e) {
      return a + e.message;
    }
    return null;
  };
  const pedir = (url) => {
    if (url === 'falla') throw new Error('!');
    return url;
  };
  assert.equal(resolver(consulta(), pedir), 'uno!');
  assert.equal(await resolverAsincrono(consulta(), async (u) => pedir(u)), 'uno!');
  assert.equal(conParametros('https://x', { q: 'Calle Ñ, 1', n: 2 }), 'https://x?q=Calle%20%C3%91%2C%201&n=2');
});

test('CartoCiudad: una calle pide su trazado y descarta otros municipios', () => {
  const pedidas = [];
  const pedir = (url) => {
    pedidas.push(url);
    if (url.includes('/find?')) return { lat: 41.5, lng: -5.74, geom: 'LINESTRING(-5.74 41.5, -5.7401 41.50001, -5.739 41.501)' };
    return [
      candidato({ address: 'CALLE REAL, Toro', muni: 'Toro', id: '9' }),
      candidato({ address: 'CALLE REALENGO, Zamora', muni: 'Zamora', id: '8' }),
      candidato({ address: 'CALLE REAL, Zamora', muni: 'Zamora', id: '7', postalCode: '49002 49004' }),
    ];
  };
  const fila = resolver(situarCalle({ zona: 'S', clave: 'real', dir: 'Calle Real', municipio: 'Zamora', numero: null }), pedir);
  assert.match(pedidas[1], /id=7&type=callejero/);
  assert.deepEqual([fila.precision, fila.lat, fila.cp, fila.nombre, fila.comunidad, fila.provincia], ['calle', 41.5, '49002 49004', 'CALLE REAL', '07', 'Zamora']);
  assert.equal(fila.geometria, '-5.74000,41.50000 -5.73900,41.50100');
});

test('CartoCiudad: un portal exige el número exacto y trae su parcela', () => {
  const pedir = () => [
    candidato({ type: 'portal', address: 'CALLE REAL 7, Zamora', muni: 'Zamora', portalNumber: 7, lat: 1, lng: 1 }),
    candidato({ type: 'portal', address: 'CALLE REAL 5, Zamora', muni: 'Zamora', portalNumber: 5, lat: 41.51, lng: -5.75, refCatastral: '0000000AA0000A', postalCode: '49002' }),
  ];
  const situar = (numero) => resolver(situarCalle({ zona: 'S', clave: `real ${numero}`, dir: `Calle Real, ${numero}`, municipio: 'Zamora', numero }), pedir);
  assert.deepEqual([situar(5).precision, situar(5).refcatastral, situar(5).nombre], ['portal', '0000000AA0000A', 'CALLE REAL']);
  assert.equal(situar(5).municipio, 'Zamora');
  assert.equal(situar(9).precision, 'no encontrada');
  assert.equal(resolver(situarCalle({ zona: 'S', clave: 'x', dir: 'Calle X', municipio: 'Zamora', numero: null }), () => []).precision, 'no encontrada', 'se apunta igual, para no repetir');
});

test('CartoCiudad: qué calles faltan', () => {
  const fila = (dir, municipio = 'Zamora') => ({ zona: 'S', dir, municipio });
  const filas = [fila('Calle Real, 5'), fila('Calle Real, 5'), fila('C/ Mayor'), fila(''), fila('Calle Real', 'Toro')];
  const consultadas = [{ zona: 'S', municipio: 'Zamora', clave: 'mayor', precision: 'no encontrada' }];
  assert.deepEqual(callesPorSituar(filas, consultadas).map((c) => [c.municipio, c.clave, c.numero]), [['Zamora', 'real', null], ['Zamora', 'real 5', 5], ['Toro', 'real', null]]);
});

test('trazados de varios tramos', () => {
  assert.equal(resumirTrazado('MULTILINESTRING((1 2, 1.1 2),(3 4, 3.1 4))'), '1.00000,2.00000 1.10000,2.00000|3.00000,4.00000 3.10000,4.00000');
  assert.equal(resumirTrazado(null), '');
});

const finca = (pt, sfc, extra = {}) => ({
  rc: { pc1: '0000000', pc2: 'AA0000A', car: '0001', cc1: 'A', cc2: 'B' },
  dt: { locs: { lous: { lourb: { dir: { pnp: '5' }, loint: { es: '1', pt, pu: 'A' } } } } },
  debi: { luso: 'Residencial', sfc: String(sfc), ant: '1968', ...extra },
});

test('Catastro: solo viviendas, también en edificios de una sola', () => {
  const lista = resolver(fincasDeParcela('0000000AA0000A'), () => ({ consulta_dnprcResult: { lrcdnp: { rcdnp: [finca('03', 72), finca('00', 90, { luso: 'Comercial' })] } } }));
  assert.deepEqual(lista, [{ referencia: '0000000AA0000A0001AB', escalera: '1', planta: '03', puerta: 'A', m2: 72, anio: 1968 }]);
  assert.equal(resolver(fincasDeParcela('x'), () => ({ consulta_dnprcResult: { bico: { bi: finca('BJ', 50) } } })).length, 1);
  assert.deepEqual(resolver(fincasDeParcela('x'), () => ({ consulta_dnprcResult: { lerr: [{ cod: '4' }] } })), []);
});

test('Catastro: recorre la calle y para cuando deja de haber edificios', () => {
  const vistos = [];
  const pedir = (url) => {
    const n = Number(url.match(/Numero=(\d+)/)[1]);
    vistos.push(n);
    assert.match(url, /Sigla=PS&Calle=GAVIOTAS&/);
    return { consulta_dnplocResult: n === 2 || n === 5 ? { lrcdnp: { rcdnp: [finca('03', 70 + n)] } } : { lerr: [{ cod: '43' }] } };
  };
  const portales = resolver(fincasDeCalle({ provincia: 'Zamora', municipio: 'Zamora', via: 'Paseo Gaviotas' }), pedir);
  assert.deepEqual(Object.keys(portales), ['2', '5']);
  assert.equal(vistos.length, 17, 'doce números vacíos después del último');
  assert.deepEqual(portalesCompatibles({ m2: 75, planta: 3 }, portales).map((p) => p.numero), [5, 2]);
  assert.deepEqual(portalesCompatibles({ m2: 75, planta: 7 }, portales), []);
  assert.deepEqual(portalesCompatibles({ m2: 120, planta: 3 }, portales), []);
});

test('Catastro: plantas', () => {
  assert.deepEqual(['BJ', '00', 'EN', 'SS', '05', 'AT'].map(leerPlanta), [0, 0, 0.5, -1, 5, null]);
});

test('INE: la serie de la comunidad, en orden', () => {
  const serie = (Nombre, Data) => ({ COD: 'IPV', Nombre, Data });
  const dato = (Anyo, FK_Periodo, Valor) => ({ Anyo, FK_Periodo, Valor, Fecha: 0, Secreto: false });
  const datos = [
    serie('Nacional. Vivienda segunda mano. Índice. ', [dato(2026, 21, 1)]),
    serie('Castilla y León. Vivienda nueva. Índice. ', [dato(2026, 21, 2)]),
    serie('Castilla y León. Vivienda segunda mano. Índice. ', [dato(2026, 20, 103), dato(2025, 22, 101), dato(2026, 19, 102), dato(2026, 21, null)]),
  ];
  assert.deepEqual(resolver(indiceDePrecios(COMUNIDADES['07'].ine), () => datos), [101, 102, 103]);
  assert.deepEqual(resolver(indiceDePrecios('Atlántida'), () => datos), []);
});

const atributos = (a) => ({ attributes: { cp: '49002', tipo_construccion_id: 9, clase_finca_urbana_id: 14, precio_m2: 1500.4, precio_medio: 120000.2, superficie_media: 80.1, total: 40, total_informados: 38, es_estimado: 0, ...a } });

test('Notariado: códigos postales y, si no hay duda, el municipio', () => {
  const pedir = (homonimos) => (url) => {
    const w = decodeURIComponent(url);
    if (w.includes('/4/query')) return { features: [atributos({}), atributos({ precio_m2: 0 }), atributos({ clase_finca_urbana_id: 77 })] };
    assert.match(w, /name_muni = 'L''Escala'/, 'los apóstrofos se escapan');
    return { features: [atributos({ cod_prov: 1, cod_muni: 1 }), ...(homonimos ? [atributos({ cod_prov: 2, cod_muni: 9 })] : [])] };
  };
  const peticion = { zona: 'S', cps: ['49002', "1' OR 1=1"], municipio: "L'Escala", hoy: '2026-11-01' };
  const filas = resolver(preciosEscriturados(peticion), pedir(false));
  assert.deepEqual(filas.map((f) => [f.nivel, f.ambito, f.tipo, f.construccion, f.em2, f.superficie, f.ventas]), [['cp', 'CP 49002', 'Pisos', 'Segunda mano', 1500, 80, 40], ['municipio', "L'Escala", 'Pisos', 'Segunda mano', 1500, 80, 40]]);
  assert.equal(resolver(preciosEscriturados(peticion), pedir(true)).length, 1, 'dos municipios con el mismo nombre: no se adivina');
  const caido = (url) => (url.includes('/3/query') ? { error: { message: 'caída' } } : pedir(false)(url));
  assert.equal(resolver(preciosEscriturados(peticion), caido).length, 1, 'el municipio es prescindible');
  assert.throws(() => resolver(preciosEscriturados(peticion), () => ({ error: { message: 'caída' } })), /caída/);
});

test('códigos postales de la zona, sin los del borde', () => {
  const calles = [...new Array(8).fill({ cp: '49001' }), { cp: '49001 49002' }, { cp: '49009' }, { cp: '' }];
  assert.deepEqual(codigosPostales(calles), ['49001']);
  assert.deepEqual(codigosPostales([]), []);
});

test('las diecinueve comunidades tienen sus datos', () => {
  assert.equal(Object.keys(COMUNIDADES).length, 19);
  for (const [codigo, c] of Object.entries(COMUNIDADES)) {
    assert.match(codigo, /^\d{2}$/);
    assert.ok(c.itp >= 0.04 && c.itp <= 0.11, `${c.nombre}: ${c.itp}`);
  }
  assert.equal(comunidadDe([{ comunidad: '07' }, { comunidad: '07' }, { comunidad: '13' }, { comunidad: '' }], '2026-12-25').nombre, 'Castilla y León');
  assert.equal(comunidadDe([], '2026-12-25'), null);
  const andaluz = (hoy) => comunidadDe([{ comunidad: '01' }], hoy).itp;
  assert.deepEqual([andaluz('2026-12-31'), andaluz('2027-01-01')], [0.07, 0.0675], 'un cambio aprobado entra en vigor el día que toca');
});
