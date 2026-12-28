import { HORIZONTE, PREVIAS, TRAMOS, calendarioDeRebajas, comprobarPrevision, enVenta, pronosticar, rebajasEsperadas, ritmoDeAltas, tendenciaDeSalida } from '../../nucleo/prevision.js';
import { sumarDias } from '../../nucleo/fechas.js';
import { BUEN_PRECIO, esBuenPrecio } from '../../nucleo/novedades.js';
import { numeroEscrito } from '../../nucleo/texto.js';
import { $, esc, tabla, valorDe } from '../dom.js';
import { emitir, estado } from '../estado.js';
import { cuantos, eur, fecha, miles, nombreDeVivienda, num, pct, pctConSigno, rasgosDeVivienda, textoDiferencia } from '../formato.js';
import { barras } from '../graficos.js';

/**
 * Vista «Anticipar»: lo que el histórico dice de los próximos 30 días. Qué pisos pueden
 * bajar y cuándo, cuáles no esperan, cada cuánto sale uno como el que se busca y hacia
 * dónde va el precio. Y cuánto se ha acertado hasta ahora.
 */

export const CAMPOS_ANTICIPAR = ['a-precio', 'a-m2', 'a-hab', 'a-ascensor'];

const TANDA = 8;
const DIAS_FRESCOS = 30;
/** Con menos rebajas propias pesa más lo que se publica del mercado. */
const POCAS_REBAJAS = 10;

let todas = false;

export function iniciarAnticipar() {
  for (const id of CAMPOS_ANTICIPAR) {
    $(id).addEventListener('input', () => {
      todas = false;
      pintarAnticipar();
    });
  }
  $('vista-anticipar').addEventListener('click', (e) => {
    const boton = e.target.closest('button');
    if (!boton) return;
    if (boton.id === 'anticipar-mas') {
      todas = true;
      pintarAnticipar();
    } else if (boton.dataset.abrir) emitir('abrir', boton.dataset.abrir);
  });
}

/** ¿Es como la que se busca? Lo dicen los campos de esta vista. */
export function busqueda() {
  const [precio, m2] = ['a-precio', 'a-m2'].map((id) => numeroEscrito(valorDe(id)));
  const hab = Number(valorDe('a-hab'));
  const ascensor = valorDe('a-ascensor');
  const pedido = Boolean(precio || m2 || hab || ascensor);
  const cumple = (v, importe) => (!precio || importe <= precio) && (!m2 || v.m2 >= m2) && (v.hab || 0) >= hab && (!ascensor || v.asc === 1);
  return { pedido, ahora: (v) => cumple(v, v.precio), alSalir: (v) => cumple(v, v.precioInicial) };
}

export function pintarAnticipar() {
  const { comparables, prevision } = estado.analisis;
  const busca = busqueda();
  const vivas = enVenta(comparables);
  $('anticipar-titulo').textContent = titular(vivas, prevision);
  $('anticipar-origen').textContent = origen(prevision);
  const suyas = vivas.filter(busca.ahora).map((v) => ({ v, p: pronosticar(v, prevision) })).filter((x) => x.p);
  $('anticipar-rebajas').innerHTML = calendario(suyas, prevision);
  $('anticipar-urgentes').innerHTML = urgentes();
  $('anticipar-altas').innerHTML = altas(busca);
  $('anticipar-cuando').innerHTML = cuandoBajan(prevision);
  $('anticipar-tendencia').innerHTML = tendencia();
  $('anticipar-prueba').innerHTML = prueba();
}

function titular(vivas, prevision) {
  if (!vivas.length) return 'Todavía no hay pisos en venta que seguir';
  const { esperadas } = rebajasEsperadas(vivas, prevision);
  const n = Math.round(esperadas);
  if (!n) return `En los próximos ${HORIZONTE} días no se espera ninguna rebaja entre ${cuantos(vivas.length, 'piso')} en venta`;
  return `En los próximos ${HORIZONTE} días ${n === 1 ? 'bajará de precio uno' : `bajarán de precio unos ${num(n)}`} de los ${num(vivas.length)} pisos en venta`;
}

function origen(prevision) {
  const vivas = enVenta(estado.analisis.comparables);
  const { minimo, maximo } = rebajasEsperadas(vivas, prevision);
  const margen = vivas.length ? `Entre ${num(Math.floor(minimo))} y ${num(Math.ceil(maximo))}. ` : '';
  if (prevision.rebajas < POCAS_REBAJAS) {
    return `${margen}${prevision.rebajas ? `Tu histórico solo ha visto ${cuantos(prevision.rebajas, 'rebaja')}` : 'Tu histórico no ha visto ninguna rebaja'}: de momento pesa más lo que se publica del mercado. Cada correo lo afina.`;
  }
  return `${margen}Es lo que enseñan las ${num(prevision.rebajas)} rebajas que ha visto el histórico.`;
}

/* ---------- Cuándo puede bajar cada uno ---------- */

function calendario(suyas, prevision) {
  if (!suyas.length) return '<p class="vacio">Ninguno de los que siguen en venta es como el que buscas.</p>';
  const orden = suyas.slice().sort((a, b) => b.p.probabilidad - a.p.probabilidad);
  const visibles = todas ? orden : orden.slice(0, TANDA);
  const { hoy } = estado;
  const marcas = [0, 10, 20, 30].map((d) => `<span style="left:${(d / HORIZONTE) * 100}%">${d ? fecha(sumarDias(hoy, d)) : 'hoy'}</span>`).join('');
  return `<div class="parte"><div class="parte-cabeza"><span></span><span class="fechas">${marcas}</span><span class="der">Baja en ${HORIZONTE} días</span></div>
    ${visibles.map((x) => fila(x, prevision)).join('')}
    ${visibles.length < orden.length ? `<button class="mas" id="anticipar-mas">Ver los ${num(orden.length)}</button>` : ''}</div>`;
}

function fila({ v, p }, prevision) {
  const tramos = calendarioDeRebajas(v, prevision)
    .map((t) => `<i style="left:${(t.desde / HORIZONTE) * 100}%;width:${((t.hasta - t.desde) / HORIZONTE) * 100}%;background:color-mix(in oklab, var(--s1) ${Math.round(8 + 92 * t.peso)}%, var(--soft))"></i>`)
    .join('');
  return `<button class="parte-fila" data-abrir="${esc(v.clave)}">
    <span class="quien"><b>${esc(nombreDeVivienda(v))}</b> <span class="cuanto">${eur(v.precio)}</span><small>${esc(rasgosDeVivienda(v))}. ${esc(historia(p))}</small></span>
    <span class="franja-dias" title="${esc(textoDeVentana(p) || 'Sin una fecha más probable que otra')}">${tramos}</span>
    <span class="der"><b>${pct(p.probabilidad)}</b><small>se quedaría en ${miles(p.precio)}</small></span></button>`;
}

/** «Ha bajado dos veces; lleva 9 días con este precio» */
export function historia(p) {
  const veces = p.previas === 1 ? 'Ha bajado una vez' : p.previas ? `Ha bajado ${p.previas} veces` : 'No ha bajado nunca';
  return `${veces}; ${p.quieto ? `lleva ${cuantos(p.quieto, 'día')} con este precio` : 'el precio es de hoy'}`;
}

export function textoDeVentana(p) {
  if (!p.ventana) return '';
  const [desde, hasta] = [p.ventana.desde, p.ventana.hasta].map((f) => fecha(f));
  return p.ventana.desde === estado.hoy ? `hasta el ${hasta}` : `del ${desde} al ${hasta}`;
}

/* ---------- Los que conviene mirar ya ---------- */

/** Los que están a buen precio y son como el que se busca, cada uno con su pronóstico. */
export function convieneMirar() {
  const { comparables, prevision } = estado.analisis;
  const busca = busqueda();
  return enVenta(comparables)
    .filter((v) => esBuenPrecio(v) && v.silencio <= DIAS_FRESCOS && busca.ahora(v))
    .map((v) => ({ v, p: pronosticar(v, prevision) }))
    .filter((x) => x.p)
    .sort((a, b) => a.p.quieto - b.p.quieto) // en los que acaban de salir o de bajar es donde cuentan los días
    .slice(0, 6);
}

function urgentes() {
  const buenas = convieneMirar();
  if (!buenas.length) return `<p>Ahora mismo no hay ninguno un ${pct(-BUEN_PRECIO)} por debajo de su valor con datos fiables.</p>`;
  return `<div class="lista-corta">${buenas
    .map(({ v, p }) => `<button class="vivienda-corta" data-abrir="${esc(v.clave)}">
      <span><b>${esc(nombreDeVivienda(v))}</b><small>${esc(rasgosDeVivienda(v))}</small></span>
      <span class="der"><b>${eur(v.precio)}</b><small>${esc(textoDiferencia(v))}</small></span>
      <small class="entera">${esc(historia(p))}. Esperar ${HORIZONTE} días ahorra de media ${eur(Math.round(p.ahorro / 100) * 100)}. Que para entonces ya no esté: ${pct(1 - p.sigue * (1 - p.seVa))}.</small></button>`)
    .join('')}</div>`;
}

/* ---------- Los que van a salir ---------- */

function altas(busca) {
  const { comparables, hoy } = estado.analisis;
  const como = ritmoDeAltas(comparables, hoy, busca.alSalir);
  if (!como || !como.n) return '<p>Todavía no ha salido ninguno así desde que empezó el histórico.</p>';
  const baratas = ritmoDeAltas(comparables, hoy, (v) => busca.alSalir(v) && Boolean(v.valor) && !v.sospechosa && v.precioInicial / (v.valor.em2 * v.m2) - 1 <= BUEN_PRECIO);
  const hace = (v) => (v.inicio === hoy ? 'hoy' : `hace ${cuantos(Math.round((Date.parse(hoy) - Date.parse(v.inicio)) / 864e5), 'día')}`);
  const cada = (r) => (r.cadaCuanto < 1.5 ? 'cada día' : `cada ${cuantos(Math.round(r.cadaCuanto), 'día')}`);
  const nombre = busca.pedido ? 'Uno como el que buscas' : 'Un piso nuevo';
  return `<p><b class="grande">${como.cadaCuanto < 1.5 ? 'A diario' : `Cada ${num(Math.round(como.cadaCuanto))} días`}</b></p>
    <p>${nombre} sale ${cada(como)}: ${num(como.n)} en ${num(como.observado)} días. ${
      baratas.n
        ? `Y al menos un ${pct(-BUEN_PRECIO)} por debajo de su valor, <b>${cada(baratas)}</b>; el último, ${hace(baratas.ultima)}. Que salga otro así antes de un mes: ${pct(Math.min(0.99, baratas.otraEnElPlazo))}.`
        : `Ninguno salió un ${pct(-BUEN_PRECIO)} por debajo de su valor.`
    }</p>
    <p class="nota">Cuenta los vistos desde su alta. Lo que tu alerta no deja pasar no está aquí.</p>`;
}

/* ---------- Cómo se baja en la zona ---------- */

function cuandoBajan(prevision) {
  const alMes = (quieto, previas) => 1 - Math.exp(-HORIZONTE * prevision.tasa(quieto, previas));
  const filas = TRAMOS.map((t) => ({ nombre: t.nombre, valor: alMes(t.desde, 0), texto: pct(alMes(t.desde, 0)) }));
  const { una, varias } = prevision.efectos;
  const { media, bajo, alto } = prevision.tamano;
  const veces = (e) => num(e.factor, 1);
  return `<p>Probabilidad de bajar en un mes de un piso que aún no lo ha hecho, según lo que lleva quieto su precio.</p>${barras(filas)}
    <p>${PREVIAS[1].nombre.replace('Ha', 'Si ya ha')}, se multiplica por ${veces(una)}; si dos o más, por ${veces(varias)}. Cada rebaja es de un ${pct(media, 1)} de media${bajo ? `, y la mitad están entre el ${pct(bajo, 1)} y el ${pct(alto, 1)}` : ''}.</p>`;
}

function tendencia() {
  const { comparables, modelo } = estado.analisis;
  const t = tendenciaDeSalida(comparables, modelo);
  if (!t) return '<p>Hacen falta tres meses de correos y 40 pisos vistos desde su alta.</p>';
  const claro = Math.abs(t.alMes) > t.margen;
  const desde = fecha(t.desde, estado.hoy);
  const frase = !claro ? 'Plano' : t.alMes > 0 ? 'Subiendo' : 'Bajando';
  return `<p><b class="grande">${frase}</b></p>
    <p>A igualdad de piso, el precio con el que salen se mueve un ${pctConSigno(t.alMes, 1)} al mes desde el ${desde}, con un margen de ${num(t.margen * 100, 1)} puntos.${claro ? '' : ' No se distingue de cero.'}</p>
    <p class="nota">Lo ves según sale cada anuncio. El índice oficial del INE se conoce más de dos meses después de cerrar el trimestre.</p>`;
}

/* ---------- ¿Acierta? ---------- */

const pruebas = new WeakMap();
/** Es lo único que tarda: se hace una vez por histórico. */
function hacerPrueba() {
  const { historico, comparables, hoy, zona } = estado.analisis;
  if (!pruebas.has(historico)) pruebas.set(historico, comprobarPrevision(comparables, hoy, zona.municipio));
  return pruebas.get(historico);
}

function prueba() {
  const q = hacerPrueba();
  if (!q) return '<p>Se podrá comprobar cuando el histórico tenga cuatro meses: se vuelve atrás, se pronostica con lo que se sabía ese día y se mira qué pasó.</p>';
  const filas = q.grupos.map((g) => [g.nombre, pct(g.previsto), `<b>${pct(g.real)}</b>`]);
  filas.push(['Todos', pct(q.previsto), `<b>${pct(q.real)}</b>`]);
  return `<p>Se vuelve a ${q.fechas} fechas pasadas, se pronostica con lo que se sabía ese día y se mira cuántos bajaron en los ${HORIZONTE} siguientes.</p>
    ${tabla(['Pisos, por pronóstico', 'Pronosticado', 'Bajaron'], filas, '-nn')}
    <p class="nota">Dice quién tiene más papeletas, no quién va a bajar: la mayoría no baja. El que se vende sin avisar cuenta como que no bajó.</p>`;
}
