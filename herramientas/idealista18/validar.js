#!/usr/bin/env node
/**
 * Cuánto acierta el modelo según los pisos que ha visto, con inmuebles reales de tres
 * ciudades. En cada barrio se toma una muestra, se estima con ella y se valoran 40 pisos que
 * no estaban. De aquí sale la tabla de docs/metodologia.md, apartado 7.
 *
 *   node herramientas/idealista18/validar.js /tmp/idealista18
 *
 * Los datos los prepara exportar.py. Tarda unos minutos.
 */
import { mediana } from '../../src/nucleo/estadistica.js';
import { estimarModelo } from '../../src/nucleo/modelo.js';
import { calibrar, valorar } from '../../src/nucleo/tasacion/valoracion.js';
import { CIUDADES, leerCiudad } from './previos.js';

const MUESTRAS = [15, 30, 60, 120, 250];
const APARTADOS = 40;

let semilla = 18;
const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
function barajar(lista) {
  const l = lista.slice();
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}
const pct = (x) => `${(x * 100).toFixed(1).replace('.', ',')} %`;

for (const ciudad of CIUDADES) {
  const barrios = new Map();
  for (const v of leerCiudad(process.argv[2], ciudad)) barrios.set(v.barrio, [...(barrios.get(v.barrio) || []), v]);
  // Los mismos barrios en todas las columnas: los que tienen pisos para la muestra más grande
  const grandes = [...barrios.values()].filter((l) => l.length >= MUESTRAS[MUESTRAS.length - 1] + APARTADOS);
  const tabla = {};
  for (const n of MUESTRAS) {
    const [errores, soloMediana] = [[], []];
    let aciertos = 0;
    for (const barrio of grandes) {
      const orden = barajar(barrio);
      const [muestra, nuevos] = [orden.slice(0, n), orden.slice(n, n + APARTADOS)];
      const modelo = estimarModelo(muestra);
      const calibracion = calibrar(muestra, modelo);
      const tipico = mediana(muestra.map((v) => v.em2));
      for (const v of nuevos) {
        const valor = valorar(v, muestra, modelo, calibracion);
        errores.push(Math.abs(valor.em2 / v.em2 - 1));
        soloMediana.push(Math.abs(tipico / v.em2 - 1));
        if (v.em2 >= valor.minimo && v.em2 <= valor.maximo) aciertos++;
      }
    }
    tabla[`${n} pisos`] = { 'error mediano': pct(mediana(errores)), 'solo la mediana del barrio': pct(mediana(soloMediana)), 'dentro del rango': pct(aciertos / errores.length), pruebas: errores.length };
  }
  console.log(`\n${ciudad}, ${grandes.length} barrios`);
  console.table(tabla);
}
