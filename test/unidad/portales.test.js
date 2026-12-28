import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { leerMensaje } from '../../src/correo/mensajes.js';
import { leerLugar, leerMarcas, leerRasgos } from '../../src/portales/comun.js';
import { PORTALES, leerCorreo, portalPorId, textoDeCorreo } from '../../src/portales/index.js';
import {
  FOTOCASA, IDEALISTA, altaFotocasa, altaIdealista, correo, fichaFotocasa, fichaIdealista, rebajaFotocasa, rebajaIdealista, retiradaIdealista,
} from '../apoyo/correos.js';

const leer = (c) => leerCorreo({ de: c.de, asunto: c.asunto, fecha: c.fecha.slice(0, 10), cuerpo: c.html });

test('todos los portales cumplen el contrato', () => {
  const ids = PORTALES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'identificadores únicos');
  for (const p of PORTALES) {
    assert.match(p.id, /^[a-z]$/);
    for (const metodo of ['esSuyo', 'marcaDeEnlace', 'enlace', 'leer']) assert.equal(typeof p[metodo], 'function', `${p.nombre}.${metodo}`);
    assert.equal(typeof p.gmail.conAlerta, 'string');
    assert.match(p.gmail.deAlerta('Mi alerta'), /Mi alerta/);
    assert.equal(p.esSuyo('Otro <hola@example.com>'), false);
    assert.equal(p.esSuyo(`Timo <hola@${p.gmail.conAlerta.match(/@(\S+)/)[1]}.example.com>`), false, 'no se deja engañar por un dominio parecido');
    assert.ok(p.esSuyo(`X <x@${p.dominio}>`), 'su dominio es suyo');
    assert.equal(portalPorId(p.id), p);
  }
});

test('idealista: anuncio nuevo con todos sus rasgos', () => {
  const [e, ...resto] = leer(altaIdealista);
  assert.equal(resto.length, 0);
  assert.deepEqual(
    { ...e },
    {
      hab: 3, m2: 80, planta: 4, ext: 1, asc: 1, garaje: 1, dir: 'Calle de la Brújula, 7', barrio: 'Ensanche del Faro', municipio: 'Puerto Quimera',
      corte: null, dudoso: false, portal: 'i', id: '900000101', fecha: '2026-11-03', clase: 'Piso', precio: 250000, antes: null, marcas: 'V',
      alerta: 'Pisos Puerto Quimera', tipo: 'alta',
    },
  );
});

test('idealista: rebaja con el precio anterior', () => {
  const [e] = leer(rebajaIdealista);
  assert.deepEqual([e.tipo, e.precio, e.antes, e.id], ['precio', 239900, 250000, '900000101']);
});

test('idealista: rebaja en una sola línea y con comas de millar', () => {
  const c = (linea) => correo('Cambio de precio en tus favoritos', fichaIdealista({ id: 900000111, cabecera: 'Piso en Calle del Ancla, Ensanche del Faro, Puerto Quimera', lineas: [linea, '2 hab. 60 m² bajo exterior con ascensor', 'x'] }));
  assert.deepEqual(leer(c('295.000 € 299.900€ ↓2.0%')).map((e) => [e.precio, e.antes, e.planta]), [[295000, 299900, 0]]);
  const [e] = leer(correo('¡Bajada de precio en tu búsqueda: X!', fichaIdealista({ id: 900000112, cabecera: 'Piso en Calle del Ancla, Ensanche del Faro, Puerto Quimera', lineas: ['349,000€ ↓8%', '321,000 € 4.000 €/m²', '2 hab. 80 m²', 'x'] })));
  assert.deepEqual([e.precio, e.antes], [321000, 349000]);
});

test('idealista: un favorito retirado llega sin número, y las recomendaciones no son suyas', () => {
  const [retirada, recomendada] = leer(retiradaIdealista);
  assert.deepEqual([retirada.tipo, retirada.id, retirada.precio, retirada.alerta], ['baja', null, 239900, null]);
  assert.deepEqual([recomendada.tipo, recomendada.id, recomendada.clase, recomendada.alerta], ['visto', '900000202', 'Ático', null]);
});

test('idealista: varias fichas en un correo, y «similares» en una descripción no es un título', () => {
  const ficha = (id, calle, texto) => fichaIdealista({ id, cabecera: `Piso en ${calle}, Centro, Zamora`, lineas: ['120.000 €', '2 hab. 80 m² 1ª planta exterior', texto] });
  const tres = ficha(900000401, 'Calle del Ancla', 'Cocina con calidades similares a obra nueva') + ficha(900000402, 'Calle del Timonel', 'Luminoso') + ficha(900000403, 'Calle de la Quilla', 'Luminoso');
  const leidas = leer(correo('¡Nuevos pisos en tu búsqueda: Pisos Zamora!', tres));
  assert.deepEqual(leidas.map((e) => [e.id, e.dir, e.alerta, e.tipo]), [
    ['900000401', 'Calle del Ancla', 'Pisos Zamora', 'alta'], ['900000402', 'Calle del Timonel', 'Pisos Zamora', 'alta'], ['900000403', 'Calle de la Quilla', 'Pisos Zamora', 'alta'],
  ]);
  for (const titulo of ['Pisos similares', 'Otros anuncios similares que te pueden interesar', 'Recomendaciones para ti']) {
    const [propia, ajena] = leer(correo('¡Nuevo piso en tu búsqueda: X!', `${ficha(900000401, 'Calle del Ancla', 'Luminoso')}<p>${titulo}</p>${ficha(900000402, 'Calle del Timonel', 'Luminoso')}`));
    assert.deepEqual([propia.alerta, ajena.alerta, ajena.tipo], ['X', null, 'visto'], titulo);
  }
});

test('idealista: un salto de línea en el código HTML no parte la ficha', () => {
  const partida = fichaIdealista({ id: 900000420, cabecera: 'Piso en Calle del Ancla, 7, Centro,\n        Zamora', lineas: ['250.000 €', '<span>3 hab.</span>\n<span>80 m²</span>', 'x'] });
  const [e] = leer(correo('¡Nuevo piso en tu búsqueda: X!', partida));
  assert.deepEqual([e.municipio, e.hab, e.m2], ['Zamora', 3, 80]);
});

test('idealista: alquileres, frases y fotos nuevas no son anuncios de venta', () => {
  const alquiler = correo('¡Nuevo piso en tu búsqueda: Alquiler!', fichaIdealista({ id: 900000120, cabecera: 'Piso en Calle del Ancla, Centro, Zamora', lineas: ['900 €/mes', '2 hab. 60 m²'] }));
  assert.equal(leer(alquiler).length, 0);
  assert.equal(leer(correo('¡Nuevo piso en tu búsqueda: X!', '<p>Vivienda en perfecto estado para entrar a vivir</p><p>Sin precio</p>')).length, 0);
  const fotos = correo('Tu favorito tiene nuevas fotos', fichaIdealista({ id: 900000121, cabecera: 'Piso en Calle del Ancla, Centro, Zamora', lineas: ['100.000 €', '2 hab. 60 m²', 'x'] }));
  assert.equal(leer(fotos)[0].tipo, 'visto', 'no es un alta');
});

test('idealista: un estudio sin habitaciones y un chalet sin barrio', () => {
  const [estudio] = leer(correo('¡Nuevo estudio en tu búsqueda: X!', fichaIdealista({ id: 900000130, cabecera: 'Estudio en Calle del Ancla, 3, Centro, Zamora', lineas: ['80.000 €', '42 m² 1ª planta interior sin ascensor', 'x'] })));
  assert.deepEqual([estudio.hab, estudio.m2, estudio.ext, estudio.asc], [undefined, 42, 0, 0]);
  const [chalet] = leer(correo('¡Nuevo chalet adosado en tu búsqueda: X!', fichaIdealista({ id: 900000131, cabecera: 'Chalet adosado en Rosales, Tres Cantos', lineas: ['600.000 €', '4 hab. 200 m²', 'x'] })));
  assert.deepEqual([chalet.clase, chalet.barrio, chalet.dudoso], ['Chalet adosado', 'Rosales', true]);
});

test('fotocasa: alta y rebaja', () => {
  const [alta] = leer(altaFotocasa);
  assert.deepEqual(
    [alta.portal, alta.id, alta.tipo, alta.precio, alta.antes, alta.dir, alta.municipio, alta.barrio, alta.alerta, alta.hab, alta.m2, alta.banos, alta.asc, alta.clase],
    ['f', '900000303', 'alta', 196000, null, 'Calle de la Quilla', 'Puerto Quimera', 'Los Astilleros', 'Los Astilleros', 2, 56, 1, 1, 'Piso'],
  );
  const [rebaja] = leer(rebajaFotocasa);
  assert.deepEqual([rebaja.tipo, rebaja.precio, rebaja.antes], ['precio', 189000, 196000]);
  assert.equal(portalPorId('f').enlace(alta.id, alta.ruta), 'https://www.fotocasa.es/es/comprar/vivienda/puerto-quimera/terraza-ascensor/900000303/d');
});

test('fotocasa: cada ficha se queda con su enlace, vaya encima, debajo o en los dos sitios', () => {
  const enlace = (id) => `<p><a href="https://www.fotocasa.es/es/comprar/vivienda/puerto-quimera/x/${id}/d?token=SECRETO">Ver</a></p>`;
  const ficha = (calle) => `<p>196.000 €</p><p>piso · ${calle}, Puerto Quimera</p><p>2 habs · 56 m² · 1 baño</p>`;
  const plantillas = { encima: (id, c) => enlace(id) + ficha(c), debajo: (id, c) => ficha(c) + enlace(id), ambos: (id, c) => enlace(id) + ficha(c) + enlace(id) };
  for (const [nombre, plantilla] of Object.entries(plantillas)) {
    const html = plantilla(900000301, 'Calle A') + plantilla(900000302, 'Calle B') + plantilla(900000303, 'Calle C');
    const leidas = leer(correo('Tienes 3 anuncios nuevos', html, { de: FOTOCASA }));
    assert.deepEqual(leidas.map((e) => [e.dir, e.id]), [['Calle A', '900000301'], ['Calle B', '900000302'], ['Calle C', '900000303']], nombre);
  }
  const sinUno = ficha('Calle A') + enlace(900000301) + ficha('Calle B') + ficha('Calle C') + enlace(900000303);
  assert.deepEqual(leer(correo('Tienes 3 anuncios nuevos', sinUno, { de: FOTOCASA })).map((e) => e.id), ['900000301', null, '900000303'], 'si a una le falta, no coge el de otra');
});

test('fotocasa: la etiqueta de encima del precio avisa de lo que no es un piso normal', () => {
  const ficha = (id, etiqueta) => fichaFotocasa({ id, lineas: [...etiqueta, '150.000 €', 'piso · Calle A, Puerto Quimera', '2 habs · 56 m² · 1 baño'] });
  const html = ficha(900000301, ['NUDA PROPIEDAD']) + ficha(900000302, ['NOVEDAD']) + ficha(900000303, []) + ficha(900000304, ['OCUPADO']);
  assert.deepEqual(leer(correo('Tienes 4 anuncios nuevos', html, { de: FOTOCASA })).map((e) => [e.id, e.marcas]), [['900000301', 'N'], ['900000302', ''], ['900000303', ''], ['900000304', 'O']]);
});

test('un correo de otro remitente no se lee', () => {
  assert.deepEqual(leer({ ...altaIdealista, de: 'Phishing <idealista@example.com>' }), []);
  assert.ok(leer({ ...altaIdealista, de: IDEALISTA }).length);
});

test('los parámetros de seguimiento no sobreviven', () => {
  for (const c of [altaIdealista, rebajaIdealista, retiradaIdealista, altaFotocasa, rebajaFotocasa]) {
    assert.doesNotMatch(textoDeCorreo(c.html), /SECRETO/);
    assert.doesNotMatch(JSON.stringify(leer(c)), /SECRETO/);
  }
  const envuelto = '<a href="https://www.google.com/url?q=https%3A%2F%2Fwww.idealista.com%2Finmueble%2F900000101%2F%3Fxts%3DSECRETO">x</a>';
  assert.equal(textoDeCorreo(envuelto), '⟦900000101⟧ x');
});

test('lugares: calle, barrio, municipio y cabeceras recortadas', () => {
  const L = (t) => {
    const { dir, barrio, municipio, corte, dudoso } = leerLugar(t);
    return [dir, barrio, municipio, corte, dudoso];
  };
  assert.deepEqual(L('Calle del Ancla, 5, Centro, Zamora'), ['Calle del Ancla, 5', 'Centro', 'Zamora', null, false]);
  assert.deepEqual(L('Calle del Ancla, 5, Zamora'), ['Calle del Ancla, 5', null, 'Zamora', null, false]);
  assert.deepEqual(L('Calle del Ancla, Zamora'), ['Calle del Ancla', null, 'Zamora', null, false]);
  assert.deepEqual(L('Centro, Zamora'), [null, 'Centro', 'Zamora', null, true]);
  assert.deepEqual(L('Calle del Contramaestre, 42, Ensanche del F...'), ['Calle del Contramaestre, 42', null, null, 'Ensanche del F', false]);
  assert.deepEqual(L('Calle del Ancla, Centro,...'), ['Calle del Ancla', 'Centro', null, '', false]);
  assert.deepEqual(L("Carrer de Balmes, 120, L'Antiga Esquerra de l'Eixample, Barcelona"), ['Carrer de Balmes, 120', "L'Antiga Esquerra de l'Eixample", 'Barcelona', null, false]);
});

test('rasgos y marcas', () => {
  assert.deepEqual(leerRasgos('1 hab. 1.040 m² entreplanta interior sin ascensor'), { hab: 1, m2: 1040, planta: 0.5, ext: 0, asc: 0 });
  assert.deepEqual(leerRasgos('semisótano 30 m²'), { m2: 30, planta: -1 });
  assert.equal(leerMarcas('Piso para reformar, ideal inversores, alquilado'), 'RA');
  assert.equal(leerMarcas('Venta de nuda propiedad'), 'N');
  assert.equal(leerMarcas('Vivienda ocupada, sin posesión'), 'O');
  assert.equal(leerMarcas(''), '');
  for (const s of ['Precisa reforma', 'Necesita una pequeña reforma', 'Piso para actualizar a tu gusto', 'Pendiente de reformar', 'En estado de origen', 'Para reforma integral']) assert.equal(leerMarcas(s), 'R', s);
  for (const s of ['Reforma integral en 2024', 'Con reforma reciente', 'Recién renovado', 'Totalmente reformada']) assert.equal(leerMarcas(s), 'V', s);
});

test('las palabras que dicen lo contrario no marcan nada', () => {
  const casos = {
    'Piso desocupado, listo para entrar a vivir': '', 'Zona libre de okupas': '', 'Puerta antiokupas': '', 'Nunca ha estado alquilada': '',
    'En perfecto estado, no necesita reforma': '', 'Calidades similares a obra nueva': '', 'No es subasta': '',
    'Para entrar a vivir sin reformas': '', 'No precisa de ninguna reforma': '', 'Sin necesidad de reformar': '',
    'Edificio con portal y fachada recién reformados': '', 'Finca reformada. Piso a reformar': 'R', 'Portal reformado; vivienda reformada en 2024': 'V',
    'Vivienda ocupada, no se puede visitar': 'O', 'Actualmente alquilado': 'A', 'Vivienda en rentabilidad, ideal inversores': 'A', 'Zona de alta rentabilidad': '', 'Reformado, a estrenar': 'V', 'Promoción de obra nueva': 'C',
  };
  for (const [texto, marcas] of Object.entries(casos)) assert.equal(leerMarcas(texto), marcas, texto);
});

test('los correos de ejemplo de demo/correos se leen enteros', () => {
  const carpeta = new URL('../../demo/correos/', import.meta.url);
  const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.eml'));
  assert.ok(archivos.length >= 5);
  for (const archivo of archivos) {
    const m = leerMensaje(readFileSync(new URL(archivo, carpeta), 'utf8'));
    const [e] = leerCorreo({ ...m, fecha: '2026-11-03' });
    assert.ok(e && e.precio > 100000 && e.m2 && e.municipio === 'Puerto Quimera', archivo);
    assert.equal(e.tipo, { alta: 'alta', rebaja: 'precio', retirada: 'baja' }[archivo.match(/-(\w+)\./)[1]], archivo);
  }
});
