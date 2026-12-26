import { ULTIMO_NUMERO, portalesCompatibles } from '../../fuentes/catastro.js';
import { mediana } from '../../nucleo/estadistica.js';
import { MINIMO_VIVIENDAS } from '../../nucleo/modelo.js';
import { DIAS_CON_SENAL, HORIZONTE, pronosticar, ritmoDeAltas } from '../../nucleo/prevision.js';
import { portalPorId } from '../../portales/index.js';
import { enlaceDeVivienda } from '../../salidas/geojson.js';
import { anioDe, buscarEdificio, edificioDe, portalesDeLaCalle, sePuedeBuscarEdificio, sePuedenBuscarPortales } from '../catastro.js';
import { $, esc, etiqueta, tabla } from '../dom.js';
import { buscarVivienda, emitir, estado, guardar, recalcular, referenciasDe } from '../estado.js';
import {
  M2_PATRON, colorDeVivienda, cuantos, diasEnVenta, eur, eurCorto, eurM2, fecha, miles, nombreDeVivienda, num, pct, pctConSigno, rasgosDeVivienda,
  textoDeSenal, textoDiferencia,
} from '../formato.js';
import { graficoConEjes, limites, punto } from '../graficos.js';
import { historia, textoDeVentana } from './anticipar.js';

/** Ficha de una vivienda: precio, valor, lo que puede pasar, historia, métricas por metro, ubicación y notas. */

const ESTADOS = ['Me interesa', 'Visitada', 'Descartada'];
/** Cómo está el piso, después de ver las fotos. */
const REFORMA = [['', 'Lo que diga el anuncio'], ['R', 'A reformar'], ['N', 'Normal'], ['V', 'Reformado']];
/** Un vendedor que pide mucho más de lo que vale no llega ahí de una vez. */
const OFERTA_MINIMA = 0.85;
/** Dos pisos son de tamaño parecido si se llevan menos de esto. */
const TAMANO_PARECIDO = 0.2;
const AVISO = { n: 'Anuncio nuevo', p: 'Cambio de precio', v: 'Visto en un correo', x: 'Ya no está publicada', r: 'Vuelve a publicarse' };

export function pintarFicha() {
  const v = buscarVivienda(estado.abierta);
  if (!v) return emitir('cerrar');
  const nota = estado.datos.notas[v.clave] || {};
  $('ficha').innerHTML = [
    '<button class="volver" id="ficha-cerrar">Volver a la lista</button>',
    `<h2>${esc(nombreDeVivienda(v))}</h2>`,
    `<p>${esc(v.clase)} en ${esc([v.barrio, v.municipio].filter(Boolean).join(', '))}: ${esc(rasgosDeVivienda(v))}.</p>`,
    `<p class="precio"><b class="grande">${eur(v.precio)}</b> ${v.em2 ? eurM2(v.em2) : ''}</p>`,
    bloqueDeValor(v),
    bloqueDePronostico(v),
    bloqueDeNegociacion(v),
    '<h3>Precio pedido</h3><svg id="ficha-grafico" class="grafico bajo" role="img" aria-label="Evolución del precio pedido"></svg>',
    tablaPorMetro(v),
    datosDelAnuncio(v),
    bloqueDeUbicacion(v),
    bloqueDeNotas(nota),
    `<details><summary>Todos los avisos (${v.eventos.length})</summary>${tabla(
      ['Fecha', 'Aviso', 'Precio', 'Anuncio'],
      v.eventos.slice().reverse().map((e) => [fecha(e.f, estado.hoy), AVISO[e.t], eur(e.p), esc(e.id)]),
      '--n-',
    )}</details>`,
  ].join('');
  graficoDePrecio(v);

  $('ficha-cerrar').onclick = () => emitir('cerrar');
  $('nota-guardar').onclick = () => guardarNota(v);
  if ($('ficha-estado')) $('ficha-estado').onchange = (e) => ponerEstado(v, e.target.value);
  if ($('ficha-tasar')) $('ficha-tasar').onclick = () => emitir('tasar', v.clave);
  if ($('ficha-catastro')) $('ficha-catastro').onclick = () => preguntarAlCatastro(v, 'ficha-catastro', (avisar) => portalesDeLaCalle(v, avisar), (r) => tablaDePortales(v, r));
  if ($('ficha-edificio')) $('ficha-edificio').onclick = () => preguntarAlCatastro(v, 'ficha-edificio', () => buscarEdificio(v), (r) => resumenDelEdificio(v, r));
  return undefined;
}

function bloqueDeValor(v) {
  if (v.exclusion) return `<p>${etiqueta(v.exclusion, true)} No se compara con el resto: no equivale a un piso libre y habitable.</p>`;
  if (!v.valor) {
    return `<p>Para valorarla hacen falta ${MINIMO_VIVIENDAS} viviendas comparables en la zona; ahora hay ${estado.analisis.comparables.length}.</p>`;
  }
  const { em2, minimo, maximo, nivel } = v.valor;
  const aviso = v.sospechosa ? `<p>${etiqueta('Revisar', true)} Una diferencia tan grande suele esconder algo: ocupación, nuda propiedad, subasta o una errata.</p>` : '';
  const oficial = nivel === 'orientativa';
  const porQue = oficial ? 'Por el precio oficial de su barrio' : 'Por lo que se pide en la zona';
  const faltan = MINIMO_VIVIENDAS - estado.analisis.comparables.length;
  const reforma = (estado.datos.notas[v.clave] || {}).reforma || '';
  return `<div class="valor"><p class="dif"><i style="background:${colorDeVivienda(v)}"></i>${esc(textoDiferencia(v))}${v.sospechosa ? '' : v.diferencia < 0 || v.diferencia >= 0.02 ? ' de su valor' : ''}</p>
    <p>${porQue}, vale unos <b>${miles(em2 * v.m2)}</b>: entre ${miles(minimo * v.m2)} y ${miles(maximo * v.m2)}${oficial ? '' : `, con fiabilidad ${nivel}`}.${
      oficial ? ` Solo orienta: cuando haya ${cuantos(faltan, 'piso', 'pisos')} más se comparará con sus vecinos.` : ''
    }</p>${aviso}
    <label>¿Cómo está? Una reforma cambia el valor<select id="ficha-estado">${REFORMA.map(([k, nombre]) => `<option value="${k}"${k === reforma ? ' selected' : ''}>${nombre}</option>`).join('')}</select></label>
    <div class="acciones"><button id="ficha-tasar">Ver ${oficial ? '' : 'los testigos y '}el cálculo</button></div></div>`;
}

/** El valor depende de cómo está el piso, y eso solo se ve en las fotos. */
async function ponerEstado(v, reforma) {
  estado.datos.notas[v.clave] = { ...(estado.datos.notas[v.clave] || {}), reforma };
  recalcular();
  if ($('ficha-estado')) $('ficha-estado').focus({ preventScroll: true });
  await guardar('notas', v.clave);
}

/** Lo que el histórico permite anticipar de esta vivienda. */
function bloqueDePronostico(v) {
  if (v.exclusion) return '';
  const p = pronosticar(v, estado.analisis.prevision);
  if (!p) return `<h3>Qué puede pasar</h3><p>Se retiró el ${fecha(v.fin, estado.hoy)}. ${vueltas()}</p>`;
  const cuando = textoDeVentana(p);
  const partes = [
    `<b>Baja en ${HORIZONTE} días: ${pct(p.probabilidad)}.</b> ${historia(p)}${cuando ? `; lo más fácil es que se mueva ${cuando}` : ''}. Con una rebaja como las de la zona se quedaría en ${miles(p.precio)}.`,
    `Que se retire antes: ${pct(p.seVa)}.${v.silencio > DIAS_CON_SENAL ? ` Lleva ${cuantos(v.silencio, 'día')} sin dar señales: puede que ya no esté.` : ''}`,
  ];
  const otros = parecidosYMejores(v);
  if (otros) partes.push(otros);
  return `<h3>Qué puede pasar</h3>${partes.map((x) => `<p>${x}</p>`).join('')}`;
}

/** Cada cuánto sale uno de su tamaño con tanto descuento o más: si es a menudo, no hay prisa. */
function parecidosYMejores(v) {
  if (!v.valor || v.sospechosa || v.diferencia > -0.05) return '';
  const { comparables, hoy } = estado.analisis;
  const r = ritmoDeAltas(comparables, hoy, (x) =>
    x !== v && Boolean(x.valor) && !x.sospechosa && Math.abs(x.m2 / v.m2 - 1) <= TAMANO_PARECIDO && x.precioInicial / (x.valor.em2 * x.m2) - 1 <= v.diferencia);
  if (!r) return '';
  if (!r.n) return `En ${cuantos(r.observado, 'día')} de histórico no ha salido otro de su tamaño a tan buen precio.`;
  return `De su tamaño y a tan buen precio ${r.n === 1 ? 'solo ha salido otro' : `han salido otros ${num(r.n)}`} en ${cuantos(r.observado, 'día')}.`;
}

/** Cuántas de las retiradas vuelven a anunciarse. */
function vueltas() {
  const retiradas = estado.analisis.comparables.filter((v) => v.eventos.some((e) => e.t === 'x'));
  const vuelven = retiradas.filter((v) => !v.retirada).length;
  return retiradas.length < 10 ? '' : `De ${num(retiradas.length)} retiradas que se han visto, ${num(vuelven)} volvieron a salir.`;
}

/** De lo que piden a lo que se acaba pagando por uno así. Son cuentas, no un consejo. */
function bloqueDeNegociacion(v) {
  if (!v.valor || v.sospechosa || v.retirada) return '';
  const { negociacion } = referenciasDe(estado.zona);
  const cierre = v.valor.em2 * v.m2 * (1 - negociacion);
  const apertura = 2 * cierre - v.precio;
  const base = `Por uno así se acaba pagando sobre <b>${miles(cierre)}</b>: su valor, menos el ${pct(negociacion, 1)} que se rebaja de media al negociar.`;
  const resto =
    cierre >= v.precio
      ? 'Ya piden menos: queda poco que rascar.'
      : apertura >= v.precio * OFERTA_MINIMA
        ? `Si se parte la diferencia, para llegar ahí hay que empezar en ${miles(apertura)}.`
        : `Está un ${pct(1 - cierre / v.precio)} por debajo de lo que piden, más de lo que casi nadie rebaja de una vez.`;
  const aFavor = v.senales.length ? `<p>A favor del comprador: ${v.senales.map((s) => esc(textoDeSenal(s))).join('; ')}.</p>` : '';
  return `<h3>Para negociar</h3><p>${base} ${resto}</p>${aFavor}`;
}

/** Lo único de la ficha que depende del ancho. */
export function pintarGraficoDeFicha() {
  const v = estado.abierta && buscarVivienda(estado.abierta);
  if (v) graficoDePrecio(v);
}

function graficoDePrecio(v) {
  const DIA = 864e5;
  const hasta = Date.parse(v.retirada ? v.fin : estado.hoy);
  const desde = Math.min(Date.parse(v.inicio), hasta - 7 * DIA);
  const valor = v.valor ? v.valor.em2 * v.m2 : null;
  const precios = v.serie.map((s) => s.p).concat(valor || []);
  const opciones = { x: [desde, hasta], y: limites(precios), textoX: (x) => fecha(new Date(x).toISOString(), estado.hoy), textoY: eurCorto };
  graficoConEjes($('ficha-grafico'), opciones, (X, Y) => {
    let camino = '';
    let puntos = '';
    v.serie.forEach((s, i) => {
      const [x, y] = [X(Math.max(desde, Date.parse(s.f))), Y(s.p)];
      camino += i ? `H${x}V${y}` : `M${x} ${y}`;
      puntos += punto(x, y, 'var(--s1)', `${fecha(s.f, estado.hoy)}: ${eur(s.p)}`);
    });
    const guia = valor
      ? `<line x1="${X(desde)}" x2="${X(hasta)}" y1="${Y(valor)}" y2="${Y(valor)}" stroke="var(--sub)" stroke-dasharray="5 4"/><text x="${X(hasta)}" y="${Y(valor) - 6}" text-anchor="end">valor estimado</text>`
      : '';
    return `${guia}<path d="${camino}H${X(hasta)}" fill="none" stroke="var(--s1)" stroke-width="2"/>${puntos}`;
  });
}

/** Todo lo que se puede decir de una vivienda en relación con sus metros. */
function tablaPorMetro(v) {
  const m = v.metro;
  if (!m) return '';
  const { contexto, comparables } = estado.analisis;
  const vecinas = comparables.filter((x) => (x.barrio || '') === (v.barrio || ''));
  const tipica = (f, formato) => {
    const valores = vecinas.map((x) => f(x.metro)).filter((x) => x != null);
    return valores.length >= 5 ? formato(mediana(valores)) : '–';
  };
  const filas = [['Precio por m²', eurM2(m.em2), tipica((x) => x.em2, eurM2), '']];
  const anadir = (condicion, fila) => condicion && filas.push(fila());

  anadir(m.em2Igualado, () => [
    `Igualado a ${M2_PATRON} m²`, eurM2(m.em2Igualado), tipica((x) => x.em2Igualado, eurM2),
    m.percentil == null ? '' : `más cara que el ${pct(m.percentil)} del barrio`,
  ]);
  anadir(m.em2Homogeneo, () => ['Igualado en todo', eurM2(m.em2Homogeneo), eurM2(contexto.patron), 'como si fuera un 2º exterior con ascensor']);
  anadir(m.metrosPagados, () => {
    const dif = v.m2 - m.metrosPagados;
    return ['Metros por tu dinero', `${dif >= 0 ? '+' : ''}${num(dif)} m²`, '–', `pagas lo que valen ${num(m.metrosPagados)} m²`];
  });
  anadir(m.frenteANotaria != null, () => [
    'Frente a lo escriturado', pctConSigno(m.frenteANotaria), tipica((x) => x.frenteANotaria, pctConSigno), `${eurM2(contexto.notaria.em2)} en ${esc(contexto.notaria.ambito)}`,
  ]);
  anadir(m.rebajaM2, () => ['Rebaja por m²', eurM2(m.rebajaM2), '–', m.rebajaM2Mes ? `${num(m.rebajaM2Mes)} €/m² al mes` : '']);
  anadir(m.m2PorHabitacion, () => ['m² por habitación', num(m.m2PorHabitacion), tipica((x) => x.m2PorHabitacion, num), `${eur(m.precioPorHabitacion)} por habitación`]);
  anadir(m.conGastos, () => [
    'Con impuestos y gastos', eurM2(m.conGastos), tipica((x) => x.conGastos, eurM2), m.conReforma ? `con reforma integral, ${eurM2(m.conReforma)}` : '',
  ]);
  anadir(m.alquiler, () => ['Rentabilidad bruta', pct(m.alquiler.bruta, 1), tipica((x) => x.alquiler.bruta, (x) => pct(x, 1)), `neta, ${pct(m.alquiler.neta, 1)}`]);
  anadir(m.aniosDeRenta, () => [`${M2_PATRON} m² en años de renta`, num(m.aniosDeRenta, 1), tipica((x) => x.aniosDeRenta, (x) => num(x, 1)), 'renta media por hogar']);
  return `<h3>En relación con sus metros</h3>${tabla(['', 'Esta vivienda', v.barrio ? 'Lo normal en el barrio' : 'Lo normal', ''], filas, '-nn-')}`;
}

function datosDelAnuncio(v) {
  const enlace = estado.zona.ficticia ? '' : enlaceDeVivienda(v);
  const portal = portalPorId(v.portales[v.portales.length - 1]);
  const filas = [
    ['En venta', `${diasEnVenta(v.dias, v.desdeMinimo ? 'al menos ' : '')}${v.desde < v.inicio ? ' desde que se creó el anuncio, según su número' : ' desde el primer aviso'}${v.ids.length > 1 ? `; el último anuncio, solo ${num(v.diasUltimoAnuncio)}` : ''}`],
    ['Última señal', `${fecha(v.fin, estado.hoy)}${v.retirada ? ', retirada' : v.silencio > 30 ? ': puede haberse vendido, compruébalo' : ''}`],
    ['Anuncio', enlace ? `<a href="${esc(enlace)}" target="_blank" rel="noopener noreferrer">Abrir en ${esc(portal.nombre)}</a>` : esc(v.ids.join(', '))],
  ];
  if (v.ids.length >= 5) filas.push(['Ojo', 'con tantos anuncios pueden ser varias viviendas iguales de una promoción']);
  return `<dl>${filas.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
}

function bloqueDeUbicacion(v) {
  const conocida = v.punto && v.punto.exacto;
  const partes = ['<h3>Dónde está</h3>'];
  if (conocida) {
    partes.push(`<p>Portal conocido${v.punto.refcatastral ? `, con referencia catastral <code>${esc(v.punto.refcatastral)}</code>` : ''}.</p>`);
    const edificio = edificioDe(v);
    if (edificio) partes.push(resumenDelEdificio(v, edificio));
    else if (sePuedeBuscarEdificio(v)) partes.push('<button id="ficha-edificio">Ver el edificio en el Catastro</button><div id="ficha-portales" aria-live="polite"></div>');
  } else {
    partes.push(`<p>${v.dir ? 'El anuncio solo da la calle.' : 'El anuncio no da la calle.'}</p>`);
    if (sePuedenBuscarPortales(v)) partes.push('<button id="ficha-catastro">Buscar portales que encajen en el Catastro</button><div id="ficha-portales" aria-live="polite"></div>');
  }
  if (v.dir && !estado.zona.ficticia) {
    const lugar = encodeURIComponent(`${v.dir.replace(/,?\s*s\/n$/i, '')}, ${v.municipio || estado.zona.municipio}`);
    partes.push(`<p><a href="https://www.google.com/maps/search/?api=1&query=${lugar}" target="_blank" rel="noopener noreferrer">Ver la calle en Google Maps</a> para comparar la fachada con las fotos.</p>`);
  }
  return partes.join('');
}

const filaDeFinca = (portal) => (p) => [
  ...(portal ? [`Nº ${p.numero}`] : []), esc([p.finca.escalera, p.finca.planta, p.finca.puerta].filter(Boolean).join(' ')) || '–', `${num(p.finca.m2)} m²`, p.finca.anio || '–',
];

function resumenDelEdificio(v, fincas) {
  if (!fincas.length) return '<p class="nota">El Catastro no tiene viviendas en esa parcela.</p>';
  const metros = fincas.map((f) => f.m2);
  const [menor, mayor] = [Math.min(...metros), Math.max(...metros)];
  const anio = anioDe(fincas);
  const posibles = fincas.flatMap((finca) => portalesCompatibles(v, { 0: [finca] })).sort((a, b) => a.distancia - b.distancia);
  return `<p>Edificio${anio ? ` de ${anio}` : ''} con ${fincas.length === 1 ? 'una vivienda' : `${num(fincas.length)} viviendas`}, ${menor === mayor ? `de ${num(menor)}` : `de ${num(menor)} a ${num(mayor)}`} m² según el Catastro.</p>${
    posibles.length
      ? `${tabla(['Puede ser', 'Superficie', 'Año'], posibles.slice(0, 5).map(filaDeFinca(false)), '-nn')}<p class="nota">Por metros y planta. No confirma cuál es.</p>`
      : '<p class="nota">Ninguna encaja en metros y planta con el anuncio: pregunta por la superficie.</p>'
  }`;
}

/** Pregunta al Catastro con el botón desactivado y el resultado a la vista. */
async function preguntarAlCatastro(v, boton, pregunta, pintar) {
  const salida = $('ficha-portales');
  $(boton).disabled = true;
  salida.textContent = 'Consultando…';
  let respuesta;
  try {
    respuesta = await pregunta((n) => {
      salida.textContent = `Consultando el número ${n}…`;
    });
  } catch (error) {
    salida.textContent = 'El Catastro no ha respondido. Prueba más tarde.';
    if ($(boton)) $(boton).disabled = false;
    return;
  }
  // Mientras tanto se puede haber abierto otra vivienda
  if (estado.abierta === v.clave) salida.innerHTML = pintar(respuesta);
}

function tablaDePortales(v, fincas) {
  const portales = portalesCompatibles(v, fincas);
  const hasta = Math.max(0, ...Object.keys(fincas).map(Number));
  if (!portales.length) return `<p class="nota">Ningún portal encaja en metros y planta${hasta >= ULTIMO_NUMERO ? `; se ha mirado hasta el ${ULTIMO_NUMERO}` : ''}.</p>`;
  return `${tabla(['Portal', 'Piso', 'Superficie', 'Año'], portales.slice(0, 8).map(filaDeFinca(true)), '--nn')}
    <p class="nota">${portales.length > 8 ? `Hay ${portales.length} posibles; estos son los más parecidos. ` : ''}Son candidatos por metros y planta, no una confirmación.</p>`;
}

function bloqueDeNotas(nota) {
  return `<h3>Mis notas</h3><div class="campos"><label>Estado<select id="nota-estado"><option value="">Sin marcar</option>${ESTADOS.map(
    (e) => `<option${nota.estado === e ? ' selected' : ''}>${e}</option>`,
  ).join('')}</select></label><label>Portal confirmado<input id="nota-portal" inputmode="numeric" value="${esc(nota.portal || '')}"></label></div>
  <label>Nota<textarea id="nota-texto" rows="2">${esc(nota.texto || '')}</textarea></label>
  <div class="acciones"><button class="principal" id="nota-guardar">Guardar</button><span class="mensaje" id="nota-mensaje" aria-live="polite"></span></div>`;
}

async function guardarNota(v) {
  const anterior = estado.datos.notas[v.clave] || {};
  const nota = { ...anterior, estado: $('nota-estado').value, portal: Number($('nota-portal').value) || null, texto: $('nota-texto').value.trim() };
  estado.datos.notas[v.clave] = nota;
  $('nota-mensaje').textContent = 'Guardando…';
  const resultado = await guardar('notas', v.clave);
  if (nota.portal !== (anterior.portal || null)) recalcular();
  if ($('nota-mensaje')) $('nota-mensaje').textContent = resultado;
}
