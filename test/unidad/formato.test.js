import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calleCorta, coeficiente, cuantos, diasEnVenta, eur, eurCorto, eurM2, fecha, num, pct, pctConSigno, planta } from '../../src/web/formato.js';

/** Los espacios que no parten la línea estorban al comparar. */
const plano = (s) => s.replace(/\u00a0/g, ' ');

test('nombres de calle legibles', () => {
  const casos = {
    'Calle de la Quilla, 5': 'Quilla, 5',
    'CALLE DE LA QUILLA': 'Quilla',
    'Calle CAMPANA ROTA, 5': 'Campana Rota, 5',
    'Calle PASEO DE LAS REDES': 'Paseo de las Redes',
    "Carrer de l'Ermita, 9": "L'Ermita, 9",
    'Avenida de los Delfines': 'Avenida de los Delfines',
    'Plaza del Pósito': 'Plaza del Pósito',
  };
  for (const [entera, corta] of Object.entries(casos)) assert.equal(calleCorta(entera), corta);
});

test('números como se escriben en España', () => {
  assert.equal(plano(eur(4852)), '4.852 €', 'también con cuatro cifras');
  assert.equal(plano(eurM2(3125.4)), '3.125 €/m²');
  assert.equal(plano(eurCorto(250000)), '250 mil €');
  assert.equal(plano(eurCorto(1250000)), '1,25 M€');
  assert.equal(plano(pct(0.1234, 1)), '12,3 %');
  assert.equal(plano(pctConSigno(-0.05)), '−5 %');
  assert.equal(plano(pctConSigno(0.05)), '+5 %');
  assert.equal(num(null), '–');
  assert.equal(coeficiente(1.001), '–', 'un ajuste que no se nota no se escribe');
  assert.equal(coeficiente(0.9), '0,90');
});

test('una cosa no lleva plural', () => {
  assert.equal(cuantos(1, 'vivienda'), '1 vivienda');
  assert.equal(cuantos(0, 'vivienda'), '0 viviendas');
  assert.equal(cuantos(1234, 'aviso nuevo', 'avisos nuevos'), '1.234 avisos nuevos');
  assert.equal(diasEnVenta(0, 'al menos '), 'menos de un día');
  assert.equal(diasEnVenta(1), '1 día');
  assert.equal(diasEnVenta(120, 'al menos '), 'al menos 120 días');
});

test('fechas y plantas', () => {
  assert.equal(fecha('2026-11-03T10:20', '2026-12-01'), '3 nov');
  assert.equal(fecha('2025-11-03', '2026-12-01'), '3 nov 2025');
  assert.deepEqual([null, -1, 0, 0.5, 4].map(planta), ['planta sin indicar', 'sótano o semisótano', 'bajo', 'entreplanta', '4ª planta']);
});
