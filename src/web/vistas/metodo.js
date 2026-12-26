import { ITP_VIGENTE } from '../../datos/comunidades.js';
import { UMBRALES, juzgar } from '../../nucleo/calidad.js';
import { MINIMO_VIVIENDAS } from '../../nucleo/modelo.js';
import { NIVELES } from '../../nucleo/tasacion/valoracion.js';
import { CIUDAD } from '../ciudad.js';
import { $, esc, tabla } from '../dom.js';
import { estado } from '../estado.js';
import { fijo, num, pct, pctConSigno } from '../formato.js';

/** Vista «Método»: cómo se calcula, cuánto se equivoca en esta zona y qué no se ve. */

const DOCUMENTACION = 'https://github.com/royo-cloud/radar-vivienda/blob/main/docs';
const JUICIO = { bien: 'Dentro', regular: 'En el límite', mal: 'Fuera' };

export function pintarMetodo() {
  $('metodo-calidad').innerHTML = calidad();
  $('metodo-factores').innerHTML = factores();
  $('metodo-itp').textContent = ITP_VIGENTE;
  $('metodo-trimestre').textContent = CIUDAD.trimestre;
  $('metodo-inmuebles').textContent = num(CIUDAD.calidad.n);
  $('metodo-error').textContent = pct(CIUDAD.calidad.mdape);
}

function calidad() {
  const { calibracion, modelo, comparables } = estado.analisis || {};
  if (!modelo) return `<p>Aquí se verá cuánto se equivoca el modelo en tu zona. Hacen falta ${MINIMO_VIVIENDAS} viviendas comparables; hay ${comparables ? comparables.length : 0}.</p>`;
  const q = calibracion.calidad;
  const fila = (nombre, explicacion, valor, metrica, umbral) => [
    `<b>${nombre}</b><small>${explicacion}</small>`, valor, umbral || '–', (metrica && JUICIO[juzgar(metrica, q[metrica])]) || '–',
  ];
  const [malo, bueno] = [UMBRALES.mape.limite[1], UMBRALES.mape.bien[1]];
  const filas = [
    fila('Error mediano', 'la mitad de las veces se falla menos que esto', pct(q.mdape, 1)),
    fila('Error medio (MAPE)', 'lo suben los pisos raros', pct(q.mape, 1), 'mape', `hasta ${pct(bueno)}; excesivo desde ${pct(malo)}`),
    fila('A menos de un 10 %', 'estimaciones que se quedan cerca del precio', pct(q.ppe10, 1), 'ppe10', 'al menos 50 %'),
    fila('Ratio mediano', 'si no es 1, valora siempre de más o de menos', fijo(q.ratioMediana, 2), 'ratioMediana', '0,90 a 1,10'),
    fila('Dispersión (COD)', 'cuánto varía el acierto de un piso a otro', pct(q.cod, 1), 'cod', '5 % a 15 %'),
    fila('Caros frente a baratos (VEI)', 'negativo si infravalora los caros', q.vei ? pctConSigno(q.vei.valor, 1) : '–', 'vei', '±10 %'),
    fila('Sesgo por precio (PRB)', 'qué cambia la estimación al duplicarse el precio', q.prb ? pctConSigno(q.prb.valor, 1) : '–', 'prb', '±5 %'),
    fila('Diferencial por precio (PRD)', 'por encima de 1 infravalora los caros', fijo(q.prd, 2), 'prd', '0,98 a 1,03'),
  ];
  const niveles = NIVELES.map((k) => [k, calibracion.calidadPorNivel[k]]).filter(([, c]) => c).map(([k, c]) => [
    k.charAt(0).toUpperCase() + k.slice(1), num(c.n), pct(c.mdape, 1), pct(c.ppe10), rango(calibracion.niveles[k]),
  ]);
  return `<p>Se valora cada una de las ${num(q.n)} viviendas de ${esc(estado.zona.nombre)} como si no se supiera su precio, y se compara con lo que piden. Usar solo la mediana del barrio fallaría un ${pct(modelo.errorMedianaBarrio, 1)} de mediana.</p>
    ${tabla(['Medida', 'Aquí', 'Referencia', ''], filas, '-n--', 'calidad')}
    <p class="nota">Las referencias son del Banco de España (guía de modelos automatizados, 2019) y de la IAAO, la asociación internacional de valoradores fiscales (2026), y se miden contra ventas o tasaciones. Aquí se mide contra el precio que se pide: dice lo bien que se imita a quien vende, no lo que se acaba pagando.</p>
    <h3>Por nivel de fiabilidad</h3>${tabla(['Fiabilidad', 'Viviendas', 'Error mediano', 'A menos de un 10 %', 'Rango'], niveles, '-nnnn')}
    <p class="nota">Alta: los testigos se parecen mucho entre sí y a la vivienda. Baja: hay pocos o son distintos. El rango dice cuánto se aparta el precio del valor en ocho de cada diez viviendas; cuanto más estrecho, mejor.</p>`;
}

/** Efectos que no son un sí o un no: el tamaño lleva una curva, y el precio oficial de un barrio, una escala. */
const APARTE = ['tamano', 'tamano2', 'nivel'];

/** «−12 % a +15 %» */
const rango = ({ inferior, superior }) => `${pctConSigno(Math.exp(inferior) - 1)} a ${pctConSigno(Math.exp(superior) - 1)}`;

function factores() {
  const { modelo } = estado.analisis || {};
  if (!modelo) return '';
  const nombres = { barrio: 'solo el barrio', tamaño: 'el tamaño y el barrio', completo: 'todas las características' };
  const efecto = (x) => (x == null ? '–' : pctConSigno(Math.exp(x) - 1));
  const filas = modelo.factores
    .map((f, i) => [f, i])
    .filter(([f, i]) => i && !APARTE.includes(f.id))
    .map(([f, i]) => [esc(f.nombre), num(modelo.casos[i]), efecto(modelo.esperado[i]), efecto(modelo.aplicado[i])]);
  const probadas = Object.entries(modelo.errorVersiones).map(([k, e]) => `${nombres[k]}, ${pct(e, 1)}`).join('; ');
  return `<p>Se prueban varias versiones y se queda la que menos falla en viviendas que no ha visto. Error mediano de cada una: ${probadas}.</p>
    ${filas.length ? tabla(['Efecto en €/m²', 'Pisos', 'De partida', 'Aquí'], filas, '-nnn') : ''}
    <p class="nota">«De partida» es lo que vale cada cosa en tres ciudades; los pisos de la zona lo corrigen, más cuantos más hay y más de acuerdo están. El tamaño se corrige con una curva. Se añade un efecto de microzona: lo que tienen en común las viviendas de las calles de alrededor. <a href="${DOCUMENTACION}/metodologia.md" target="_blank" rel="noopener noreferrer">Fórmulas y fuentes</a>.</p>`;
}
