import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dias, fechaEscrita, fechaLocal, momentoLocal, sumarDias } from '../../src/nucleo/fechas.js';
import { claveDeVia, mismaCalle, mismaVia, normalizarCalle, sinNumero } from '../../src/nucleo/calles.js';
import { esSi, escaparHtml, identificador, numero, numeroEscrito, porcentajeEscrito } from '../../src/nucleo/texto.js';

test('los precios de los correos llevan punto o coma de millar', () => {
  assert.equal(numero('355.000'), 355000);
  assert.equal(numero('349,000'), 349000);
  assert.equal(numero('1.250.000'), 1250000);
  assert.equal(numero(null), null);
});

test('un número escrito a mano admite decimales, unidades y separadores', () => {
  assert.equal(numeroEscrito('4.852'), 4852);
  assert.equal(numeroEscrito('4852,5 €'), 4852.5);
  assert.equal(numeroEscrito('6,2 %'), 6.2);
  assert.equal(numeroEscrito('79 m²'), 79);
  assert.equal(numeroEscrito('250.000'), 250000);
  assert.equal(numeroEscrito('0.5'), 0.5);
  assert.equal(numeroEscrito(''), null);
  assert.equal(numeroEscrito('mucho'), null);
});

test('un porcentaje no lleva millares', () => {
  assert.deepEqual(['3,125', '3.125', '6 %', '7,75%', '', 'nada'].map(porcentajeEscrito), [3.125, 3.125, 6, 7.75, null, null]);
});

test('una casilla de la hoja vale en cualquier idioma', () => {
  for (const si of [true, 'sí', 'si', 'SÍ', 'TRUE', 'VERDADERO', 'x']) assert.equal(esSi(si), true, String(si));
  for (const no of [false, '', 'no', 'FALSO', null, undefined]) assert.equal(esSi(no), false, String(no));
});

test('identificadores estables a partir de nombres', () => {
  assert.equal(identificador("L'Eixample, Barcelona"), 'l-eixample-barcelona');
  assert.equal(identificador('  Ñandú  '), 'nandu');
});

test('nada de lo que venga de un correo puede inyectar HTML', () => {
  assert.equal(escaparHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
});

test('fechas: días naturales, sin sorpresas por el cambio de hora', () => {
  assert.equal(dias('2026-03-28', '2026-03-30'), 2);
  assert.equal(dias('2026-10-24T23:50', '2026-10-26T00:10'), 2);
  assert.equal(sumarDias('2026-12-30', 3), '2027-01-02');
  assert.equal(fechaLocal(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
  assert.equal(momentoLocal(new Date(2026, 0, 5, 9, 5)), '2026-01-05T09:05');
  assert.deepEqual(['2026-03-01', '01/03/2026', '1-3-26', '1.3.2026', '31/02/x', 'ayer'].map(fechaEscrita), ['2026-03-01', '2026-03-01', '2026-03-01', '2026-03-01', null, null]);
});

test('direcciones de las cuatro lenguas', () => {
  const casos = {
    'Calle de la Brújula, 7': ['brujula', 7],
    "Carrer de l'Ermita, 9": ['ermita', 9],
    'Rúa do Príncipe 20': ['principe', 20],
    'Ledesma Musikariaren kalea, 5': ['ledesma musikariaren', 5],
    'C/ Mayor, s/n': ['mayor', null],
    'Avinguda del Paral·lel': ['avenida paral·lel', null],
    'Plaça Major, 3': ['plaza major', 3],
    'Gaztelu enparantza': ['plaza gaztelu', null],
    'Rambla de Catalunya, 40': ['rambla catalunya', 40],
  };
  for (const [direccion, [clave, n]] of Object.entries(casos)) {
    const calle = normalizarCalle(direccion);
    assert.deepEqual([calle.clave, calle.numero], [clave, n], direccion);
  }
  assert.equal(normalizarCalle(''), null);
  assert.equal(normalizarCalle('barrio del Pilar'), null);
  assert.notEqual(normalizarCalle('Plaza Mayor').clave, normalizarCalle('Calle Mayor').clave, 'son dos vías');
  assert.notEqual(claveDeVia('mayor 5', 'Toro'), claveDeVia('mayor 5', 'Benavente'), 'son dos pueblos');
  assert.equal(sinNumero('Calle Mayor, 5'), 'Calle Mayor');
  assert.equal(sinNumero('Calle Mayor, s/n'), 'Calle Mayor');
  const misma = (a, b) => mismaCalle(normalizarCalle(a), normalizarCalle(b));
  assert.deepEqual([misma('Avenida Mayor', 'Mayor, 5'), misma('Mayor', 'Plaza Mayor'), misma('Calle Mayor', 'Plaza Mayor')], [true, true, false], 'sin tipo, vale para cualquiera');
});

test('se descartan las calles parecidas que devuelve un geocodificador', () => {
  const casos = [
    ['Calle del Pino, 6', 'CALLE PINO 6, Puerto Quimera', 3],
    ['Calle del Pino, 6', 'CALLE VINO 6, Puerto Quimera', 0],
    ["Carrer de l'Ermita", "CALLE ERMITA DE BELLVITGE, L'Hospitalet de Llobregat", 0],
    ['Rúa do Príncipe, 20', 'RUA PRINCIPE 21, Vigo', 3],
    ['Gran Vía de Don Diego López de Haro, 30', 'KALEA KALE NAGUSIA ON DIEGO LOPEZ HAROKO/GRAN VIA DON DIEGO LOPEZ DE HARO 30, Bilbao', 3],
    ['Calle San Vicente Mártir, 50', 'CALLE SANT VICENT MÀRTIR / SAN VICENTE MARTIR 50, València', 3],
    ['Avenida de la Constitución', 'AVENIDA CONSTITUCION (LA), Sevilla', 3],
    ['Calle Mayor, 5', 'CALLE / KALEA MAYOR / NAGUSIA 5, Pamplona/Iruña', 3],
    ['Calle Mayor', 'CALLE OSA MAYOR, Alcalá de Henares', 0],
    ['Calle Mayor, 5', 'PLAZA MAYOR 5, Zamora', 2],
    ['Calle Alcalde Soto', 'AVENIDA ALCALDE SOTO, Zamora', 2],
    ['Paseo de Santa María', 'PASEO SANTA MARIA DE LA CABEZA, Madrid', 1],
  ];
  for (const [pedida, devuelta, esperado] of casos) assert.equal(mismaVia(pedida, devuelta), esperado, `${pedida} ~ ${devuelta}`);
});
