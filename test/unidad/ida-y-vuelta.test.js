import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filasDeMensajes } from '../../src/correo/importar.js';
import { mensajesDeMbox } from '../../src/correo/mensajes.js';
import { analizarZona } from '../../src/nucleo/analisis.js';
import { comoEml } from '../apoyo/ciudad.js';
import { analizarDemo, filasDemo } from '../apoyo/demo.js';

/**
 * El camino completo: los avisos de la ciudad inventada se escriben como correos,
 * se guardan en una copia del buzón y se vuelven a leer. Tiene que salir lo mismo.
 */

const mbox = filasDemo.map((f, i) => `From ${i}@xxx Tue Nov 03 10:00:00 +0000 2026\n${comoEml(f, i)}\n`).join('');

async function leerBuzon() {
  const mensajes = [];
  for await (const m of mensajesDeMbox([mbox])) mensajes.push(m);
  const zonas = [];
  return { mensajes, zonas, ...filasDeMensajes(mensajes, zonas) };
}

test('los correos de una ciudad entera se leen sin perder nada', async () => {
  const { mensajes, filas, sinAnuncios } = await leerBuzon();
  assert.equal(mensajes.length, filasDemo.length);
  assert.equal(sinAnuncios, 0);
  assert.equal(filas.length, filasDemo.length);
  /** Las marcas son un conjunto de letras: da igual en qué orden salgan. La hora depende de dónde se ejecute la prueba. */
  const valor = (f, c) => (c === 'marcas' ? [...f[c]].sort().join('') : c === 'fecha' ? f[c].slice(0, 10) : String(f[c]));
  // Las bajas llegan sin enlace: no se pueden emparejar por número
  const conNumero = (f) => f.tipo !== 'x';
  const orden = (a, b) => (`${a.fecha}${a.id}${a.tipo}` < `${b.fecha}${b.id}${b.tipo}` ? -1 : 1);
  const [leidas, originales] = [filas, filasDemo].map((l) => l.filter(conNumero).sort(orden));
  const comunes = ['fecha', 'portal', 'id', 'tipo', 'precio', 'antes', 'clase', 'hab', 'm2', 'dir', 'municipio'];
  const deIdealista = [...comunes, 'barrio', 'garaje', 'marcas', 'alerta'];
  const deFotocasa = [...comunes, 'banos', 'ruta'];
  leidas.forEach((leida, i) => {
    const original = originales[i];
    // Las casas no llevan planta, y sin ella tampoco dicen si son exteriores
    const columnas = original.portal === 'f' ? deFotocasa : original.planta === '' ? deIdealista : [...deIdealista, 'planta', 'ext', 'asc'];
    for (const c of columnas) assert.equal(valor(leida, c), valor(original, c), `${original.fecha} ${original.id}: ${c}`);
  });
});

test('y con ellos sale el mismo mercado', async () => {
  const { filas, zonas } = await leerBuzon();
  const idealista = zonas.find((z) => z.nombre === 'Pisos Puerto Quimera');
  const deLaZona = filas.filter((f) => f.zona === idealista.nombre);
  const leido = analizarZona({ filas: deLaZona, zona: idealista, hoy: '2026-11-30', referencias: {} });
  const original = analizarDemo({ filas: filasDemo.filter((f) => f.portal === 'i' || f.tipo === 'x'), calles: [], referencias: {} });
  assert.ok(Math.abs(leido.viviendas.length - original.viviendas.length) <= 0.03 * original.viviendas.length, `${leido.viviendas.length} frente a ${original.viviendas.length}`);
  assert.ok(Math.abs(leido.calibracion.calidad.mdape - original.calibracion.calidad.mdape) < 0.01);
});
