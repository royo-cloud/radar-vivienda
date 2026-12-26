import { cuantil, mediana } from '../../nucleo/estadistica.js';
import { TRAMOS_DE_TAMANO, indiceMensual, precioNotarialMunicipal, resumenDeGrupo } from '../../nucleo/metro.js';
import { $, enlaceInterno, esc, tabla } from '../dom.js';
import { estado } from '../estado.js';
import { M2_PATRON, cuantos, eur, eurM2, fijo, mesCorto, nombreDeVivienda, num, pct, pctConSigno } from '../formato.js';
import { barras, graficoConEjes, limites, linea, punto } from '../graficos.js';
import { barriosDeLaZona } from './lista.js';

/** Vista «Mercado»: qué pasa en la zona, sin mirar una vivienda concreta. */

const MINIMO = 5;
const COLORES = ['var(--s1)', 'var(--s2)'];

export function pintarMercado() {
  const { comparables } = estado.analisis;
  const hay = comparables.length >= MINIMO;
  $('mercado-contenido').hidden = !hay;
  if (!hay) {
    $('mercado-titulo').textContent = `Todavía no hay mercado que resumir: ${cuantos(comparables.length, 'vivienda comparable', 'viviendas comparables')}`;
    return;
  }
  const barrios = barriosDeLaZona();
  $('mercado-titulo').textContent = `En ${barrios.length === 1 ? barrios[0] : estado.zona.nombre} se piden ${num(mediana(comparables.map((v) => v.em2)))} €/m² de mediana`;
  $('mercado-cifras').innerHTML = cifras(comparables);
  $('mercado-notaria').innerHTML = notaria();
  pintarMeses(comparables);
  pintarRebajas();
  pintarDispersion(comparables, barrios);
  $('mercado-tramos').innerHTML = tramos(comparables);
  $('mercado-metro').innerHTML = porBarrio(comparables, barrios);
  $('mercado-repetidas').innerHTML = repetidas();
}

function cifras(comparables) {
  const { rebaja, viviendas } = estado.analisis;
  const rebajadas = comparables.filter((v) => v.descuento < 0);
  const vueltas = viviendas.filter((v) => v.ids.length > 1).length;
  const lista = [
    [num(comparables.length), 'viviendas comparables en el histórico'],
    [rebaja.sucesos ? pct(rebaja.en(90)) : '–', rebaja.sucesos ? 'como mínimo, baja de precio en sus 90 primeros días' : 'todavía no se ha visto ninguna rebaja desde el alta'],
    [rebajadas.length ? pct(-mediana(rebajadas.map((v) => v.descuento)), 1) : '–', rebajadas.length === 1 ? 'rebaja de la única que ha bajado' : `rebaja mediana de las ${num(rebajadas.length)} que han bajado`],
    [num(vueltas), `${vueltas === 1 ? 'se ha' : 'se han'} anunciado más de una vez con distinto número`],
  ];
  return lista.map(([a, b]) => `<div><b class="grande">${a}</b><span>${b}</span></div>`).join('');
}

function notaria() {
  const { contexto: c } = estado.analisis;
  const N = c.notaria;
  if (!N) {
    return '<h3>Del anuncio a la notaría</h3><p>Falta el precio escriturado de tu código postal. Se consulta gratis en el portal del Notariado y se apunta en <a href="#datos">Datos</a>.</p>';
  }
  const municipio = precioNotarialMunicipal(c.referencias.notariado);
  const verde = 'var(--s3)';
  const filas = [{ nombre: 'Lo que se pide', valor: c.oferta }];
  if (c.ofertaIgualada) filas.push({ nombre: `Lo mismo, a ${N.superficie} m²`, valor: c.ofertaIgualada });
  if (c.notariaHoy) filas.push({ nombre: 'Escriturado, a precios de hoy', valor: c.notariaHoy, color: verde });
  filas.push({ nombre: N.fuente === 'INE' ? `Escriturado, media de ${N.fecha.slice(0, 4)}` : 'Escriturado, media de 12 meses', valor: N.em2, color: verde });
  if (municipio) filas.push({ nombre: `Escriturado en ${esc(municipio.ambito)}`, valor: Number(municipio.em2), color: 'var(--n0)' });
  const igualando = [c.ofertaIgualada && 'el tamaño', c.notariaHoy && 'la fecha'].filter(Boolean).join(' y ');
  return `<h3>Del anuncio a la notaría</h3>
    <p class="nota">€/m² medio de lo anunciado en la zona y de lo vendido ante notario: ${esc(N.ambito)}, ${N.fuente === 'INE' ? 'pisos de todo tipo, según el INE' : esc(`${N.tipo}, ${N.construccion}`.toLowerCase())}${N.ventas ? `, ${cuantos(Number(N.ventas), 'venta')}` : ''}${N.estimado === 'sí' ? ', valor estimado por el Notariado' : ''}.</p>
    ${barras(filas)}
    <p>Lo escriturado está un <b>${pct(Math.abs(c.brecha))} por ${c.brecha < 0 ? 'debajo' : 'encima'}</b> de lo anunciado${igualando ? `; igualando ${igualando}, un <b>${pct(Math.abs(c.brechaNeta))}</b>` : ''}. No todo es negociación: ${N.fuente === 'INE' ? 'cada fuente mide los metros a su manera' : 'el Notariado mide sin elementos comunes'}, y lo que se vende no es igual que lo que se anuncia.</p>`;
}

function pintarMeses(comparables) {
  const { modelo, contexto } = estado.analisis;
  const serie = indiceMensual(comparables, modelo, contexto.patron).filter((m) => m.n >= MINIMO).slice(-14);
  const ajustada = Boolean(modelo);
  const valor = (m) => (ajustada ? m.ajustado : m.em2);
  $('mercado-meses-nota').textContent = ajustada
    ? `Lo que se pide al salir por un piso de ${M2_PATRON} m², exterior y con ascensor. Descuenta que unos meses salgan pisos mejores que otros.`
    : 'Mediana de €/m² de las viviendas nuevas de cada mes.';
  if (serie.length < 2) {
    $('mercado-meses').innerHTML = `<text x="10" y="30">Hacen falta dos meses con ${MINIMO} viviendas nuevas.</text>`;
    for (const parte of ['leyenda', 'tabla']) $(`mercado-meses-${parte}`).innerHTML = '';
    return;
  }
  // Un mes sin viviendas suficientes deja su hueco: no se juntan los que tiene a los lados
  const orden = (m) => Number(m.mes.slice(0, 4)) * 12 + Number(m.mes.slice(5, 7));
  const sitios = serie.map((m) => orden(m) - orden(serie[0]));
  const variosAnios = serie[0].mes.slice(0, 4) !== serie[serie.length - 1].mes.slice(0, 4);
  const nombres = serie.map((m) => mesCorto(m.mes) + (variosAnios ? ` ${m.mes.slice(2, 4)}` : ''));
  const y = limites(serie.flatMap((m) => [valor(m), m.em2]));
  graficoConEjes($('mercado-meses'), { x: [-0.3, sitios[sitios.length - 1] + 0.3], y, textoY: (v) => num(v), marcasX: sitios, textoX: (x) => nombres[sitios.indexOf(x)] }, (X, Y) => {
    const sinAjustar = ajustada ? linea(serie.map((m, i) => [X(sitios[i]), Y(m.em2)]), 'var(--n0)', 'stroke-dasharray="4 4"') : '';
    return (
      sinAjustar + linea(serie.map((m, i) => [X(sitios[i]), Y(valor(m))]), 'var(--s1)') +
      serie.map((m, i) => punto(X(sitios[i]), Y(valor(m)), 'var(--s1)', `${nombres[i]}: ${eurM2(valor(m))}, ${m.n} viviendas`)).join('')
    );
  });
  $('mercado-meses-leyenda').innerHTML = ajustada ? '<i style="background:var(--s1)"></i>A igualdad de piso<i class="discontinua"></i>Mediana sin ajustar' : '';
  $('mercado-meses-tabla').innerHTML = tabla(['Mes', 'Viviendas', 'A igualdad de piso', 'Sin ajustar'], serie.map((m, i) => [nombres[i], num(m.n), eurM2(m.ajustado), eurM2(m.em2)]), '-nnn');
}

function pintarRebajas() {
  const { rebaja } = estado.analisis;
  if (!rebaja.sucesos) {
    $('mercado-rebajas').innerHTML = '<text x="10" y="30">Aún no se ha visto ninguna rebaja desde el alta.</text>';
    $('mercado-rebajas-tabla').innerHTML = '';
    return;
  }
  const maximo = Math.max(30, Math.min(200, rebaja.curva[rebaja.curva.length - 1][0] + 10));
  const curva = rebaja.curva.filter(([t]) => t <= maximo);
  const hitos = [30, 90, 180].filter((d) => d <= maximo);
  const techo = Math.max(0.05, ...curva.map(([, p]) => p)) * 1.18;
  const marcasX = [0, 30, 60, 90, 120, 150, 180].filter((d) => d <= maximo);
  graficoConEjes($('mercado-rebajas'), { x: [0, maximo], y: [0, techo], marcasX, textoY: (v) => pct(v), textoX: (d) => (d ? num(d) : '0 días') }, (X, Y) => {
    const camino = curva.map(([t, p], i) => (i ? `H${X(t)}V${Y(p)}` : `M${X(0)} ${Y(0)}`)).join('');
    return (
      `<path d="${camino}H${X(maximo)}" fill="none" stroke="var(--s1)" stroke-width="2"/>` +
      hitos.map((d) => `${punto(X(d), Y(rebaja.en(d)), 'var(--s1)', `A los ${d} días: ${pct(rebaja.en(d))}`)}<text x="${X(d)}" y="${Y(rebaja.en(d)) - 11}" text-anchor="middle" class="destacado">${pct(rebaja.en(d))}</text>`).join('')
    );
  });
  $('mercado-rebajas-tabla').innerHTML = tabla(['Días desde el alta', 'Han bajado'], [15, 30, 60, 90, 120, 180].filter((d) => d <= maximo).map((d) => [d, pct(rebaja.en(d))]), '-n') +
    `<p class="nota">Viviendas vistas desde su alta: ${num(rebaja.n)}; con rebaja, ${num(rebaja.sucesos)}. Las que no han bajado cuentan hasta hoy (Kaplan-Meier). Descontando las que ya no estarán en venta, a los 90 días sería un ${pct(aLosNoventa())}.</p>`;
}

/** Lo mismo con el modelo de los pronósticos, que no cuenta como quieta a la que se vende sin avisar. */
function aLosNoventa() {
  let acumulada = 0;
  for (let d = 0; d < 90; d++) acumulada += estado.analisis.prevision.tasa(d, 0);
  return 1 - Math.exp(-acumulada);
}

function pintarDispersion(comparables, barrios) {
  const [m2Max, precioMax] = [cuantil(comparables.map((v) => v.m2), 0.98) * 1.08, cuantil(comparables.map((v) => v.precio), 0.98) * 1.08];
  const visibles = comparables.filter((v) => v.m2 <= m2Max && v.precio <= precioMax);
  const m2Min = Math.max(0, Math.min(...visibles.map((v) => v.m2)) - 10);
  const color = (v) => (barrios.length ? COLORES[barrios.indexOf(v.barrio)] || 'var(--n0)' : COLORES[0]);
  const muestra = (c, nombre) => `<i class="circulo" style="background:${c}"></i>${esc(nombre)}`;
  $('mercado-nube-leyenda').innerHTML = barrios.slice(0, 2).map((b, i) => muestra(COLORES[i], b)).join('') + (barrios.length > 2 ? muestra('var(--n0)', 'Otros barrios') : '');
  const opciones = {
    x: [m2Min, m2Max], y: [0, precioMax], textoX: (x) => `${num(x)} m²`,
    textoY: (y) => (y >= 1e6 ? `${num(y / 1e6, 1)} M€` : y ? `${num(y / 1000)} mil` : '0'),
    marcasX: [25, 50, 75, 100, 150, 200, 300, 400].filter((x) => x > m2Min + 5 && x < m2Max * 0.97),
  };
  graficoConEjes($('mercado-nube'), opciones, (X, Y) =>
    visibles
      .map((v) => `<circle class="vivienda" data-abrir="${esc(v.clave)}" data-ayuda="${esc(`${nombreDeVivienda(v)}: ${eur(v.precio)}, ${num(v.m2)} m²`)}" cx="${X(v.m2)}" cy="${Y(v.precio)}" r="4.5" fill="${color(v)}" fill-opacity="0.75" stroke="var(--bg)"/>`)
      .join(''),
  );
}

function tramos(comparables) {
  const filas = TRAMOS_DE_TAMANO.map((t) => ({ ...t, viviendas: comparables.filter((v) => v.m2 >= t.desde && v.m2 < t.hasta) })).filter((t) => t.viviendas.length >= MINIMO);
  if (!filas.length) return `<p>Hacen falta ${MINIMO} viviendas por tramo.</p>`;
  return barras(filas.map((t) => ({ nombre: `${t.nombre} <small>(${t.viviendas.length})</small>`, valor: mediana(t.viviendas.map((v) => v.em2)) })));
}

function porBarrio(comparables, barrios) {
  const { contexto } = estado.analisis;
  let grupos = barrios.map((b) => ({ nombre: b, viviendas: comparables.filter((v) => v.barrio === b) })).filter((g) => g.viviendas.length >= MINIMO).slice(0, 5);
  if (!grupos.length) grupos = [{ nombre: estado.zona.nombre, viviendas: comparables }];
  const resumen = grupos.map((g) => resumenDeGrupo(g.viviendas));
  const fila = (nombre, f) => [nombre, ...resumen.map((r) => f(r))];
  const filas = [
    fila('Precio por m²', (r) => eurM2(r.em2)),
    fila(`Igualado a ${M2_PATRON} m²`, (r) => eurM2(r.em2Igualado)),
    ...(contexto.notaria ? [fila('Frente a lo escriturado', (r) => pctConSigno(r.em2 / contexto.notaria.em2 - 1))] : []),
    fila('Distancia entre caras y baratas', (r) => pct(r.dispersion)),
    fila('Viviendas rebajadas', (r) => pct(r.rebajadas)),
    fila('Rebaja por m², cuando la hay', (r) => eurM2(r.rebajaM2)),
    fila('Lo que cae cada m² al mes', (r) => eurM2(r.desgaste)),
    fila('m² por habitación', (r) => num(r.m2PorHabitacion)),
    fila('Anuncios por vivienda', (r) => fijo(r.anunciosPorVivienda, 2)),
  ];
  return tabla(['', ...grupos.map((g) => `${esc(g.nombre)} (${g.viviendas.length})`)], filas, `-${'n'.repeat(grupos.length)}`);
}

function repetidas() {
  const lista = estado.analisis.viviendas.filter((v) => v.ids.length > 1).sort((a, b) => b.ids.length - a.ids.length || b.dias - a.dias);
  if (!lista.length) return '<p>Ninguna por ahora.</p>';
  const filas = lista.slice(0, 9).map((v) => [
    enlaceInterno(v.clave, `${esc(nombreDeVivienda(v))}, ${num(v.m2)}\u00a0m²`), v.ids.length, num(v.dias), num(v.diasUltimoAnuncio),
    v.descuento < 0 ? pctConSigno(v.descuento) : '–', eur(v.precio),
  ]);
  return tabla(['Vivienda', 'Anuncios', 'Días', 'En el portal', 'Rebaja', 'Precio'], filas, '-nnnnn');
}
