import { readFileSync } from 'node:fs';
import { analizarZona } from '../../src/nucleo/analisis.js';
import { mediana } from '../../src/nucleo/estadistica.js';
import { tablaAObjetos } from '../../src/nucleo/eventos.js';
import { estimarModelo } from '../../src/nucleo/modelo.js';
import { calibrar, valorar } from '../../src/nucleo/tasacion/valoracion.js';

export const demo = JSON.parse(readFileSync(new URL('../../demo/datos.json', import.meta.url), 'utf8'));
export const filasDemo = tablaAObjetos([demo.columnas, ...demo.eventos]);
export const zonaDemo = demo.zonas[0];

/** Análisis completo de la ciudad inventada. */
export function analizarDemo(cambios = {}) {
  return analizarZona({
    filas: filasDemo, zona: zonaDemo, hoy: demo.hoy, calles: demo.calles, referencias: demo.referencias[zonaDemo.id], ...cambios,
  });
}

/** Comparación con tolerancia. */
export function cerca(real, esperado, tolerancia = 1e-9, mensaje = '') {
  if (!(Math.abs(real - esperado) <= tolerancia)) throw new Error(`${mensaje} ${real} no está a menos de ${tolerancia} de ${esperado}`);
}

/** Estima con la mitad de las viviendas y mide con la otra mitad, que el modelo no ha visto. */
export function probarConLaOtraMitad(viviendas) {
  const [vistas, apartadas] = [0, 1].map((resto) => viviendas.filter((_, i) => i % 2 === resto));
  const modelo = estimarModelo(vistas);
  const calibracion = calibrar(vistas, modelo);
  const valores = apartadas.map((v) => ({ v, valor: valorar(v, vistas, modelo, calibracion) }));
  return {
    error: mediana(valores.map(({ v, valor }) => Math.abs(valor.em2 / v.em2 - 1))),
    aciertos: valores.filter(({ v, valor }) => v.em2 >= valor.minimo && v.em2 <= valor.maximo).length / valores.length,
  };
}
