#!/usr/bin/env node
/**
 * Mide cuánto cambia el precio de un piso según cómo es en Madrid, Barcelona y Valencia, y
 * deja la media en src/datos/previos.js. Con eso arranca el modelo de cualquier zona.
 *
 *   node herramientas/idealista18/previos.js /tmp/idealista18
 *
 * Los datos los prepara exportar.py. Cada ciudad se ajusta con un nivel por zona y pesos de
 * Huber: solo cuentan las diferencias entre pisos del mismo sitio.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inversa, mediana } from '../../src/nucleo/estadistica.js';
import { CURVA, FACTORES, TAMANO } from '../../src/nucleo/modelo.js';
import { RAIZ } from '../construir.js';

export const CIUDADES = ['Madrid', 'Barcelona', 'Valencia'];
/** idealista18 no distingue un piso reformado de uno en buen estado, ni un ático del último piso. */
const SIN_DATO = ['reformada', 'atico'];
const RASGOS = [TAMANO, CURVA, ...FACTORES.filter((f) => !SIN_DATO.includes(f.id))];

export const leerCiudad = (carpeta, ciudad) => JSON.parse(readFileSync(join(carpeta, `${ciudad}.json`), 'utf8'));

/** Efecto de cada rasgo sobre el logaritmo del €/m², descontado el nivel de cada zona. */
export function medirEfectos(viviendas) {
  const X = viviendas.map((v) => RASGOS.map((f) => f.valor(v)));
  const y = viviendas.map((v) => Math.log(v.em2));
  const k = RASGOS.length;
  let pesos = y.map(() => 1);
  let coef;
  for (let vuelta = 0; vuelta < 12; vuelta++) {
    const medias = new Map();
    viviendas.forEach((v, l) => {
      const m = medias.get(v.barrio) || { peso: 0, x: new Array(k).fill(0), y: 0 };
      medias.set(v.barrio, m);
      m.peso += pesos[l];
      m.y += pesos[l] * y[l];
      for (let i = 0; i < k; i++) m.x[i] += pesos[l] * X[l][i];
    });
    const centrada = (l) => {
      const m = medias.get(viviendas[l].barrio);
      return [X[l].map((x, i) => x - m.x[i] / m.peso), y[l] - m.y / m.peso];
    };
    const XtX = Array.from({ length: k }, () => new Array(k).fill(0));
    const Xty = new Array(k).fill(0);
    for (let l = 0; l < y.length; l++) {
      const [x, q] = centrada(l);
      for (let i = 0; i < k; i++) {
        Xty[i] += pesos[l] * x[i] * q;
        for (let j = 0; j < k; j++) XtX[i][j] += pesos[l] * x[i] * x[j];
      }
    }
    const b = inversa(XtX).map((fila) => fila.reduce((s, a, i) => s + a * Xty[i], 0));
    const residuos = y.map((_, l) => {
      const [x, q] = centrada(l);
      return Math.abs(q - x.reduce((s, a, i) => s + a * b[i], 0));
    });
    const tope = (1.345 * mediana(residuos)) / 0.6745;
    pesos = residuos.map((e) => Math.min(1, tope / Math.max(1e-9, e)));
    coef = b;
  }
  return Object.fromEntries(RASGOS.map((f, i) => [f.id, coef[i]]));
}

export const mediaDe = (efectos) => Object.fromEntries(RASGOS.map(({ id }) => [id, efectos.reduce((s, e) => s + e[id], 0) / efectos.length]));

function escribir(carpeta) {
  const ciudades = CIUDADES.map((c) => leerCiudad(carpeta, c));
  const efectos = ciudades.map(medirEfectos);
  const media = mediaDe(efectos);
  const n = ciudades.reduce((s, c) => s + c.length, 0);
  const lineas = RASGOS.map(({ id }) => `  ${id}: ${media[id].toFixed(3)}, // ${CIUDADES.map((c, i) => `${c} ${efectos[i][id].toFixed(3)}`).join(', ')}`);
  writeFileSync(join(RAIZ, 'src/datos/previos.js'), `/**
 * Lo que cambia el precio de un piso según cómo es, antes de haber visto ninguno de la zona:
 * media de Madrid, Barcelona y Valencia, medida con ${n.toLocaleString('es-ES')} inmuebles de 2018. Archivo
 * generado por herramientas/idealista18/previos.js: no lo edites a mano.
 *
 * Son efectos sobre el logaritmo del €/m². Calculados a partir de idealista18 (Rey-Blanco, Arbués,
 * López y Páez, 2024, https://doi.org/10.1177/23998083241242844), base de datos con licencia ODbL 1.0.
 */
export const PREVIOS = {
${lineas.join('\n')}
};
`);
  console.table(Object.fromEntries(RASGOS.map(({ id }) => [id, Object.fromEntries([...CIUDADES.map((c, i) => [c, Number(efectos[i][id].toFixed(3))]), ['media', Number(media[id].toFixed(3))]])])));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) escribir(process.argv[2]);
