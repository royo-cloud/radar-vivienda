import { valorarEnCiudad } from '../../nucleo/ciudad.js';
import { CIUDAD } from '../ciudad.js';
import { esc, tabla } from '../dom.js';
import { eur, eurM2, fijo, miles, num, pct } from '../formato.js';
import { barras, franja } from '../graficos.js';

/** Tasar sin alertas: el mismo recorrido, con el precio oficial del barrio en vez de testigos. */

/** @param {object} v vivienda del formulario @param {object} barrio de CIUDAD @param {object} r referencias del barrio */
export function valorDelBarrio(v, barrio, r) {
  const x = valorarEnCiudad(CIUDAD, barrio, v, r.negociacion);
  return { em2: x.em2, minimo: x.minimo, maximo: x.maximo, regresion: x.em2, comparacion: null, nivel: 'orientativa', oficial: x };
}

export function cabeceraOficial({ barrio, valor, precio, total }) {
  const dif = precio ? precio / total(valor.em2) - 1 : null;
  const fuera = precio && (precio < total(valor.minimo) || precio > total(valor.maximo));
  const { n, mdape } = CIUDAD.calidad;
  return `<div class="tasacion"><h2>Por un piso así en ${esc(barrio.nombre)} se piden unos ${miles(total(valor.em2))}</h2>
    <p class="nota">Estimación con datos oficiales y abiertos. No es una tasación ni sirve para pedir una hipoteca.</p>
    ${franja({ minimo: total(valor.minimo), valor: total(valor.em2), maximo: total(valor.maximo), precio, texto: miles })}
    <p>${precio ? `Piden ${eur(precio)}, un <b>${pct(Math.abs(dif))} por ${dif < 0 ? 'debajo' : 'encima'}</b>, ${fuera ? 'fuera' : 'dentro'} de lo habitual. ` : ''}La franja recoge lo que se pide por ocho de cada diez pisos parecidos.</p>
    <p><b>Solo orienta.</b> Al valorar así ${num(n)} inmuebles de Madrid, la mitad de las veces el error no pasó del ${pct(mdape)}: no ve la calle, la reforma ni las vistas. Con los anuncios de una alerta se afina más y se comparan pisos concretos.</p></div>`;
}

/** Del precio oficial al de este piso, paso a paso. */
export function recorridoOficial({ barrio, valor, r }) {
  const { oficial, pasos, pagado } = valor.oficial;
  const anio = CIUDAD.anios[CIUDAD.anios.length - 1];
  let acumulado = oficial;
  const filas = [[`Lo que se pagó por m² en ${esc(barrio.nombre)}, media de ${anio}`, '', num(oficial)]];
  for (const p of pasos) {
    acumulado *= p.factor;
    filas.push([p.nombre, `× ${fijo(p.factor, 2)}`, num(acumulado)]);
  }
  filas.push(['<b>Lo que se acabaría pagando</b>', '', `<b>${num(pagado)}</b>`]);
  filas.push([`Lo que se pide antes de negociar un ${pct(r.negociacion, 1)}`, `÷ ${fijo(1 - r.negociacion, 2)}`, num(valor.em2)]);
  return `<h3>De dónde sale</h3>
    <p>De lo que se firma ante notario en el barrio, corregido por lo que distingue a este piso. Las correcciones se han medido con ${num(CIUDAD.calidad.n)} inmuebles de la ciudad.</p>
    ${tabla(['', '', '€/m²'], filas, '-nn')}`;
}

export function escrituraOficial({ barrio, valor, total, r }) {
  const filas = [
    { nombre: 'Lo que se pediría', valor: total(valor.em2) },
    { nombre: `Tras negociar, un ${pct(r.negociacion, 1)} menos`, valor: total(valor.oficial.pagado), color: 'var(--s3)' },
  ];
  return `<h3>Del anuncio a la escritura</h3>${barras(filas.map((f) => ({ ...f, texto: miles(f.valor) })))}
    <p class="nota">La rebaja al negociar es la media de 2025 según el Grupo Tecnocasa, y se puede cambiar en Datos. En ${esc(barrio.nombreDeDistrito)} se pagan ${eurM2(CIUDAD.distritos[barrio.distrito].em2)} de media (${CIUDAD.trimestre}).</p>`;
}

/** Tabla de pasos para el informe, sin HTML. */
export function pasosParaInforme({ barrio, valor, r }) {
  const { oficial, pasos, pagado } = valor.oficial;
  return [
    [`Precio escriturado medio en ${barrio.nombre}, ${CIUDAD.anios[CIUDAD.anios.length - 1]}`, '', eurM2(oficial)],
    ...pasos.map((p) => [p.nombre, `× ${fijo(p.factor, 2)}`, '']),
    ['Lo que se acabaría pagando', '', eurM2(pagado)],
    [`Antes de negociar un ${pct(r.negociacion, 1)}`, `÷ ${fijo(1 - r.negociacion, 2)}`, eurM2(valor.em2)],
  ];
}
