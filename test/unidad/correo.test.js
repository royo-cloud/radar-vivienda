import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodificarEntidades, htmlATexto } from '../../src/correo/html.js';
import { filasDeMensajes, pareceDePortal, unirFilas } from '../../src/correo/importar.js';
import { leerMensaje, mensajesDeMbox } from '../../src/correo/mensajes.js';
import { aEml, altaFotocasa, altaIdealista, correo, rebajaIdealista, retiradaIdealista } from '../apoyo/correos.js';

test('entidades HTML', () => {
  assert.equal(decodificarEntidades('Cam&iacute;n 80&nbsp;m&sup2; &#8364; &#x20AC; &amp;lt; &rara;'), 'Camín 80 m² € € &lt; &rara;');
});

test('el HTML queda en líneas limpias, sin estilos ni caracteres invisibles', () => {
  const html = '<style>a{}</style><!-- oculto --><div>Uno\u200b&nbsp; dos</div><table><tr><td>tres</td></tr></table>\n\n<p>cuatro<br/>cinco</p>';
  assert.equal(htmlATexto(html, () => null), 'Uno dos\ntres\ncuatro\ncinco');
});

for (const base64 of [true, false]) {
  test(`mensaje .eml en ${base64 ? 'base64' : 'quoted-printable'}`, () => {
    const m = leerMensaje(aEml(altaIdealista, { base64 }));
    assert.equal(m.asunto, altaIdealista.asunto);
    assert.match(m.de, /noresponder@idealista\.com/);
    assert.equal(m.fecha.toISOString(), new Date(altaIdealista.fecha).toISOString());
    assert.equal(m.cuerpo.trim(), altaIdealista.html);
  });
}

test('mensaje sin partes, con saltos de línea de Unix y otro juego de caracteres', () => {
  const m = leerMensaje('From: a@example.com\nSubject: hola\n seguido\nDate: Tue, 03 Nov 2026 10:00:00 +0100\nContent-Type: text/plain; charset=iso-8859-1\nContent-Transfer-Encoding: quoted-printable\n\nma=F1ana');
  assert.equal(m.asunto, 'hola seguido');
  assert.equal(m.cuerpo, 'mañana');
  assert.equal(leerMensaje('sin cabeceras').fecha, null);
});

test('un correo dañado se lee hasta donde se pueda', () => {
  const [m] = [aEml(altaIdealista, { base64: true })].map((t) => leerMensaje(t.replace('\r\n--frontera--', '\r\n==\r\nEnviado a la lista «vecinos»\r\n--frontera--')));
  assert.match(m.cuerpo, /vistas al puerto/);
  assert.equal(decodificarEntidades('Luminoso &#9999999;&#x41;'), 'Luminoso A');
  assert.equal(leerMensaje('Subject: =?UTF-8?B?wqFIb2xhIQ=x?=\n\nx').asunto, '¡Hola!');
});

test('el remitente se busca en toda la cabecera, por larga que sea', () => {
  const sellos = `ARC-Seal: i=1; b=${'A'.repeat(70)}\r\n${` ${'B'.repeat(70)}\r\n`.repeat(200)}`;
  assert.equal(pareceDePortal(sellos + aEml(altaIdealista)), true);
  assert.equal(pareceDePortal('From: yo@example.com\r\n\r\nFrom: noresponder@idealista.com'), false, 'el cuerpo no cuenta');
});

test('un .mbox se recorre a trozos, corte donde corte', async () => {
  const normal = 'From: yo@example.com\nSubject: otro\nDate: Tue, 03 Nov 2026 10:00:00 +0100\n\n>From aquí no empieza otro\nFrom esto tampoco\n';
  const mbox = [altaIdealista, normal, rebajaIdealista].map((c) => `From 1234@xxx Tue Nov 03 10:00:00 +0000 2026\n${typeof c === 'string' ? c : aEml(c)}\n`).join('');
  for (const tamano of [7, 64, 1000, 1e6]) {
    const trozos = [];
    for (let i = 0; i < mbox.length; i += tamano) trozos.push(mbox.slice(i, i + tamano));
    const mensajes = [];
    for await (const m of mensajesDeMbox(trozos)) mensajes.push(m);
    assert.equal(mensajes.length, 3, `trozos de ${tamano}`);
    assert.equal(leerMensaje(mensajes[0]).asunto, altaIdealista.asunto);
    assert.match(leerMensaje(mensajes[1]).cuerpo, /^From aquí no empieza otro\nFrom esto tampoco/);
    assert.deepEqual(mensajes.map(pareceDePortal), [true, false, true]);
  }
});

test('importar: la alerta crea la zona y los favoritos se reparten por barrio', () => {
  const zonas = [];
  const otraCiudad = correo('Cambio de precio en tus favoritos', altaIdealista.html.replace(/Puerto Quimera/g, 'Otra Ciudad'));
  const { filas, zonasNuevas, sinAnuncios } = filasDeMensajes([retiradaIdealista, otraCiudad, altaIdealista, rebajaIdealista, altaFotocasa].map((c) => aEml(c)), zonas);
  assert.deepEqual(zonasNuevas, ['Pisos Puerto Quimera', 'Los Astilleros']);
  assert.deepEqual(zonas.map((z) => [z.municipio, z.barrios]), [['Puerto Quimera', ['Ensanche del Faro']], ['Puerto Quimera', ['Los Astilleros']]]);
  assert.equal(filas.filter((f) => f.zona === 'Pisos Puerto Quimera').length, 4, 'alta, rebaja, retirada y recomendada');
  assert.equal(filas.some((f) => f.municipio === 'Otra Ciudad'), false);
  assert.equal(sinAnuncios, 0);
  assert.equal(filas[0].mensaje, '');
  assert.match(filas[0].fecha, /^2026-11-\d\dT\d\d:\d\d$/, 'con la hora, para ordenar lo del mismo día');

  const conFormula = correo('¡Nuevo piso en tu búsqueda: Trampa!', altaIdealista.html.replace('Calle de la Br&uacute;jula, 7', '=HYPERLINK("https://example.com")'));
  assert.equal(filasDeMensajes([aEml(conFormula)], []).filas[0].dir, 'HYPERLINK("https://example.com")', 'una dirección no se puede ejecutar como fórmula');

  const existentes = [];
  assert.equal(unirFilas(existentes, filas), filas.length);
  assert.equal(unirFilas(existentes, filas), 0, 'importar dos veces no duplica');
});
