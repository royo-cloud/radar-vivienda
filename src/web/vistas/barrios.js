import { situarCalle } from '../../fuentes/cartociudad.js';
import { resolverAsincrono } from '../../fuentes/consultas.js';
import { normalizarCalle, sinNumero } from '../../nucleo/calles.js';
import { barrioEnPunto, metrosPara, pagoCorriente, perfilDe } from '../../nucleo/ciudad.js';
import { cuantil } from '../../nucleo/estadistica.js';
import { numeroEscrito, sinTildes } from '../../nucleo/texto.js';
import { CIUDAD } from '../ciudad.js';
import { $, esc, tabla, valorDe } from '../dom.js';
import { emitir, estado, referenciasDelBarrio } from '../estado.js';
import { cuantos, eur, eurM2, miles, num, pct, pctConSigno } from '../formato.js';
import { graficoConEjes, limites, linea, punto } from '../graficos.js';
import { crearLienzo, repartirRotulos, rotulo, trazo } from '../lienzo.js';

/**
 * Vista «Barrios»: la ciudad entera con datos oficiales, para elegir dónde poner una
 * alerta y para tener con qué comparar mientras el histórico es corto.
 */

export const CAMPOS_BARRIOS = ['b-presupuesto', 'b-m2', 'b-ver'];

const M2_POR_DEFECTO = 70;
const ANIO_DEL_ALQUILER = 2024;
const [PRIMERO, ULTIMO] = [CIUDAD.anios[0], CIUDAD.anios[CIUDAD.anios.length - 1]];

/** Los mismos colores que en el mapa de viviendas: azul por debajo, gris en su sitio, rojo por encima. */
const ALCANCE = [
  { hasta: -0.22, color: 'var(--b2)', nombre: 'Te sobra más de un 22 %' },
  { hasta: -0.1, color: 'var(--b1)', nombre: 'Te sobra algo' },
  { hasta: 0.1, color: 'var(--n0)', nombre: 'Justo (±10 %)' },
  { hasta: 0.22, color: 'var(--r1)', nombre: 'Te falta algo' },
  { hasta: Infinity, color: 'var(--r2)', nombre: 'Te falta más de un 22 %' },
];
/** Escala de un solo tono, de menos a más. */
const TONOS = [12, 32, 54, 77, 100].map((x) => `color-mix(in oklab, var(--s3) ${x}%, var(--barrio))`);

let lienzo;
/** Calle que se ha buscado: se marca en el mapa. */
let marcado = null;

/** Lo que se mira de cada barrio en cada modo, cómo se ordena y cómo se dice. */
const MODOS = {
  alcance: {
    dato: (b) => b.pago / b.presupuesto - 1,
    // Primero lo mejor a lo que se llega; después, lo que queda fuera, de menos a más
    orden: (b) => (b.pago <= b.presupuesto ? -b.pago : b.pago),
    texto: (b) => (b.pago <= b.presupuesto ? (b.presupuesto - b.pago < 5000 ? 'Te llega justo' : `Te sobran ${miles(b.presupuesto - b.pago)}`) : `Te faltan ${miles(Math.max(1000, b.pago - b.presupuesto))}`),
  },
  precio: { dato: (b) => b.hoy, orden: (b) => b.hoy, texto: (b) => frenteALaCiudad(b.hoy / CIUDAD.hoy - 1), formato: num, unidad: '€/m²' },
  subida: { dato: (b) => b.perfil.desdeElPrincipio, orden: (b) => -(b.perfil.desdeElPrincipio || 0), texto: (b) => (b.perfil.desdeElPrincipio == null ? `Sin dato de ${PRIMERO}` : `${pctConSigno(b.perfil.desdeElPrincipio)} desde ${PRIMERO}`), formato: pctConSigno },
  alquiler: { dato: (b) => b.perfil.rentabilidad, orden: (b) => -(b.perfil.rentabilidad || 0), texto: (b) => (b.perfil.rentabilidad == null ? 'Sin dato' : `Renta un ${pct(b.perfil.rentabilidad, 1)} bruto al año`), formato: (x) => pct(x, 1) },
};

const frenteALaCiudad = (d) => (Math.abs(d) < 0.02 ? 'Como la media de Madrid' : `${pct(Math.abs(d))} ${d < 0 ? 'más barato' : 'más caro'} que la media`);

export function iniciarBarrios() {
  lienzo = crearLienzo($('barrios-mapa'), pintarMapaDeBarrios);
  $('barrios-acercar').onclick = () => lienzo.escalar(0.62);
  $('barrios-alejar').onclick = () => lienzo.escalar(1.6);
  $('barrios-todo').onclick = () => {
    lienzo.olvidar();
    pintarMapaDeBarrios();
  };
  $('barrios-mapa').addEventListener('click', (e) => {
    const id = e.target.dataset && e.target.dataset.barrio;
    if (id && !lienzo.arrastrando()) abrir(id);
  });
  for (const id of [...CAMPOS_BARRIOS, 'b-texto']) {
    $(id).addEventListener('input', () => {
      marcado = null;
      if (id === 'b-texto') cerrar();
      pintarBarrios();
    });
  }
  $('barrios-lista').addEventListener('click', (e) => {
    const boton = e.target.closest('button');
    if (!boton) return;
    if (boton.id === 'b-buscar') buscarCalle(boton);
    else abrir(boton.dataset.barrio);
  });
}

/** Lo que ha pedido el usuario, con el modo que corresponde. */
function peticion() {
  const presupuesto = numeroEscrito(valorDe('b-presupuesto'));
  const m2 = Math.min(500, Math.max(15, numeroEscrito(valorDe('b-m2')) || M2_POR_DEFECTO));
  const pedido = valorDe('b-ver');
  return { presupuesto, m2, modo: pedido === 'alcance' && !presupuesto ? 'precio' : MODOS[pedido] ? pedido : 'alcance' };
}

const medir = ({ presupuesto, m2 }) => (b) => ({ ...b, presupuesto, m2, pago: pagoCorriente(CIUDAD, b, m2), perfil: perfilDe(b, CIUDAD.anios) });

export function pintarBarrios() {
  const p = peticion();
  const modo = MODOS[p.modo];
  const barrios = CIUDAD.barrios.map(medir(p)).sort((a, b) => modo.orden(a) - modo.orden(b));
  const texto = sinTildes(valorDe('b-texto')).trim();
  const visibles = barrios.filter((b) => !texto || sinTildes(`${b.nombre} ${b.nombreDeDistrito} ${b.unidades.join(' ')}`).includes(texto));

  $('barrios-titulo').innerHTML = titular(p, barrios);
  $('barrios-resumen').textContent = `Lo que se acaba pagando por un piso corriente de ${num(p.m2)} m² en cada barrio, sin impuestos.`;
  $('barrios-leyenda').innerHTML = leyenda(p, modo, barrios); // antes que la lista: fija la escala de colores
  $('barrios-lista').innerHTML = visibles.map((b) => fichaCorta(b, modo)).join('') || sinBarrio(texto);
  pintarMapaDeBarrios();
  if (estado.barrio) pintarFichaDeBarrio();
}

function titular({ presupuesto, m2, modo }, barrios) {
  const n = barrios.length;
  if (modo === 'subida') return `Dónde más ha subido la vivienda en Madrid desde ${PRIMERO}`;
  if (modo === 'alquiler') return 'Dónde renta más un piso alquilado en Madrid';
  if (modo === 'precio') return `Lo que cuesta un piso de ${num(m2)} m² en los ${n} barrios de Madrid`;
  const llega = barrios.filter((b) => b.pago <= presupuesto).length;
  const [dinero, piso] = [eur(presupuesto), `un piso de ${num(m2)} m²`];
  if (!llega) return `Con ${dinero} no llega para ${piso} en ningún barrio de Madrid`;
  return llega === n ? `Con ${dinero} llega para ${piso} en todo Madrid` : `Con ${dinero} llega para ${piso} en ${llega} de los ${n} barrios de Madrid`;
}

function fichaCorta(b, modo) {
  return `<button class="vivienda-corta" data-barrio="${esc(b.id)}">
    <span><b>${esc(b.nombre)}</b><small>${esc(b.nombreDeDistrito)}</small></span>
    <span class="der"><b>${miles(b.pago)}</b><small>${eurM2(b.pago / b.m2)}</small></span>
    <span class="dif"><i style="background:${colorDe(b)}"></i>${esc(modo.texto(b))}</span></button>`;
}

/* ---------- Colores ---------- */

/** Cortes de la escala de un tono: cinco partes con los mismos barrios. */
let cortes = [];
let modoActual = MODOS.alcance;

function colorDe(b) {
  const x = modoActual.dato(b);
  if (x == null || Number.isNaN(x)) return 'var(--line)';
  if (modoActual === MODOS.alcance) return ALCANCE.find((t) => x <= t.hasta).color;
  return TONOS[cortes.filter((c) => x > c).length];
}

function leyenda({ modo }, m, barrios) {
  modoActual = m;
  const muestra = (color, nombre) => `<span><i style="background:${color}"></i>${nombre}</span>`;
  if (modo === 'alcance') {
    cortes = [];
    return ALCANCE.map((t) => muestra(t.color, t.nombre)).join('');
  }
  const datos = barrios.map(m.dato).filter((x) => x != null);
  cortes = [0.2, 0.4, 0.6, 0.8].map((q) => cuantil(datos, q));
  const [min, max] = [Math.min(...datos), Math.max(...datos)];
  const bordes = [min, ...cortes, max];
  return TONOS.map((t, i) => muestra(t, `${m.formato(bordes[i])} a ${m.formato(bordes[i + 1])}${m.unidad ? ` ${m.unidad}` : ''}`)).join('');
}

/* ---------- Mapa ---------- */

/** La Casa de Campo, El Pardo o el aeropuerto son enormes: se encuadra donde vive la gente. */
const encuadre = () => CIUDAD.barrios.map((b) => b.centro);

export function pintarMapaDeBarrios() {
  const svg = $('barrios-mapa');
  if (!svg.clientWidth) return;
  const vista = lienzo.encajar(encuadre());
  const px = lienzo.pixel();
  const barrios = CIUDAD.barrios.map(medir(peticion()));
  const abierto = estado.barrio;
  const formas = barrios
    .sort((a, b) => (a.id === abierto) - (b.id === abierto)) // el abierto, encima
    .map((b) => {
      const destacado = b.id === abierto;
      return `<path class="vivienda" data-barrio="${esc(b.id)}" data-ayuda="${esc(`${b.nombre}, ${b.nombreDeDistrito}: ${miles(b.pago)} por ${num(b.m2)} m². ${modoActual.texto(b)}`)}" d="${b.anillos.map((a) => `${trazo(a)}Z`).join('')}" fill="${colorDe(b)}" stroke="var(--${destacado ? 'ink' : 'bg'})" stroke-width="${destacado ? 3 : 1.2}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
    });
  const nombres = CIUDAD.barrios
    .map((b) => ({ texto: b.nombre, centro: b.centro, cabe: anchoDe(b), fijo: b.id === abierto }))
    .sort((a, b) => Number(b.fijo) - Number(a.fijo) || b.cabe - a.cabe);
  const cruz = marcado
    ? `<circle cx="${marcado.x}" cy="${marcado.y}" r="${8 * px}" fill="var(--s2)" stroke="var(--bg)" stroke-width="${2.5 * px}" data-ayuda="${esc(marcado.nombre)}"/>`
    : '';
  svg.innerHTML = formas.join('') + repartirRotulos(nombres, vista, px).map((r) => rotulo(esc(r.texto), r.centro, px)).join('') + cruz;
}

/** Ancho del barrio a la altura de su rótulo, más o menos. */
const anchoDe = (b) => {
  const xs = b.anillos.reduce((a, c) => (c.length > a.length ? c : a)).map((p) => p.x);
  return Math.max(...xs) - Math.min(...xs);
};

/* ---------- Ficha ---------- */

export function abrir(id) {
  if (!CIUDAD.barrios.some((b) => b.id === id)) return;
  estado.barrio = id;
  apuntarEnlace(`#barrios/${id}`);
  $('barrios-panel').hidden = true;
  $('barrio-ficha').hidden = false;
  pintarFichaDeBarrio();
  pintarMapaDeBarrios();
  $('barrio-ficha').scrollTop = 0;
  $('barrio-ficha').focus({ preventScroll: true });
  if (matchMedia('(max-width: 860px)').matches) $('barrio-ficha').scrollIntoView({ block: 'start' });
}

/** La dirección lleva el barrio, para poder guardarla o mandarla. No añade pasos al botón de atrás. */
function apuntarEnlace(ancla) {
  try {
    history.replaceState(null, '', ancla);
  } catch (error) {
    // En algunos visores no se puede tocar la dirección: no pasa nada
  }
}

function cerrar() {
  const id = estado.barrio;
  if (!id) return;
  const desdeLaFicha = $('barrio-ficha').contains(document.activeElement);
  estado.barrio = null;
  apuntarEnlace('#barrios');
  $('barrios-panel').hidden = false;
  $('barrio-ficha').hidden = true;
  pintarMapaDeBarrios();
  const enLaLista = desdeLaFicha && $('barrios-lista').querySelector(`[data-barrio="${CSS.escape(id)}"]`);
  if (enLaLista) enLaLista.focus();
}

export function pintarFichaDeBarrio() {
  const p = peticion();
  const b = CIUDAD.barrios.map(medir(p)).find((x) => x.id === estado.barrio);
  if (!b) return;
  const r = referenciasDelBarrio(b);
  const conGastos = b.pago * (1 + r.itp) + r.gastos;
  const metros = p.presupuesto && metrosPara(CIUDAD, b, p.presupuesto);
  const alcance = !p.presupuesto
    ? ''
    : metros
      ? `<p>Con ${eur(p.presupuesto)} te da para <b>${num(Math.round(metros))} m²</b>.</p>`
      : `<p>Con ${eur(p.presupuesto)} no te da ni para un estudio.</p>`;
  $('barrio-ficha').innerHTML = `<button class="volver" id="barrio-cerrar">Volver a la lista</button>
    <h2>${esc(b.nombre)}</h2><p>${esc(b.nombreDeDistrito)}, ${esc(CIUDAD.nombre)}${marcado ? `. Aquí está ${esc(marcado.nombre)}` : ''}.</p>
    <p class="precio"><b class="grande">${miles(b.pago)}</b> por un piso corriente de ${num(b.m2)} m²</p>
    <div class="valor">${alcance}<p>En los portales lo verás por unos <b>${miles(b.pago / (1 - r.negociacion))}</b>: al negociar se rebaja un ${pct(r.negociacion)} de media.</p>
    <p>Pagándolo a ${miles(b.pago)}, con el ITP (${pct(r.itp, 1)}) y los gastos son <b>${miles(conGastos)}</b>.</p>
    <button class="principal" id="barrio-tasar">Mirar si un piso está caro</button></div>
    <h3>Lo que se paga por m²</h3><p class="leyenda-lineas"><i style="background:var(--s1)"></i>${esc(b.nombre)}<i class="discontinua"></i>Todo Madrid</p>
    <svg id="barrio-grafico" class="grafico bajo" role="img" aria-label="Precio escriturado por metro cuadrado, por año"></svg>
    ${comparado(b)}
    <h3>Sigue sus pisos uno a uno</h3>
    <p>Crea en idealista o en Fotocasa una alerta de venta para ${esc(b.nombre)}. Con los correos que te lleguen, el Radar guarda la historia de cada piso, junta los repetidos y dice cuáles están por debajo de su valor. <a href="#datos">Carga tus alertas</a>.</p>
    <p class="nota">Precio: INE, notarías, ${b.unidades.length > 1 ? `media de ${b.unidades.length} áreas` : `área «${esc(b.unidades[0])}»`}; al día con el índice de la Comunidad de Madrid para ${esc(b.nombreDeDistrito)} (${CIUDAD.trimestre}).</p>`;
  graficoDelBarrio(b);
  $('barrio-cerrar').onclick = cerrar;
  $('barrio-tasar').onclick = () => emitir('tasar-en', b.id);
}

function comparado(b) {
  const [suyo, ciudad] = [b.perfil, perfilDe(MADRID_ENTERO, CIUDAD.anios)];
  const filas = [
    ['Precio por m², hoy', eurM2(suyo.hoy), eurM2(ciudad.hoy)],
    [`Subida en ${ULTIMO}`, pctConSigno(suyo.ultimoAnio), pctConSigno(ciudad.ultimoAnio)],
    [`Subida desde ${PRIMERO}`, pctConSigno(suyo.desdeElPrincipio), pctConSigno(ciudad.desdeElPrincipio)],
    [`Piso medio vendido en ${ULTIMO}`, `${miles(suyo.precioMedio)}<small>${num(suyo.m2Medio)} m²</small>`, `${miles(ciudad.precioMedio)}<small>${num(ciudad.m2Medio)} m²</small>`],
    [`Alquiler de ${num(b.m2)} m², contratos en vigor`, `${eur(Math.round(suyo.alquiler * b.m2))}/mes`, `${eur(Math.round(ciudad.alquiler * b.m2))}/mes`],
    ['Rentabilidad bruta del alquiler', pct(suyo.rentabilidad, 1), pct(ciudad.rentabilidad, 1)],
    ['Renta media por hogar', eur(suyo.renta), eur(ciudad.renta)],
    [`Años de esa renta para comprar ${num(b.m2)} m²`, num(b.pago / suyo.renta, 1), num(pagoCorriente(CIUDAD, MADRID_ENTERO, b.m2) / ciudad.renta, 1)],
  ];
  return `${tabla(['', esc(b.nombre), 'Madrid'], filas, '-nn')}<p class="nota">Alquiler, renta y rentabilidad son de ${ANIO_DEL_ALQUILER}. El alquiler es la media de todos los contratos, también los antiguos: los nuevos piden más.</p>`;
}

/** La ciudad con la misma forma que un barrio, para compararlos. */
const MADRID_ENTERO = { serie: CIUDAD.serie, hoy: CIUDAD.hoy, ...CIUDAD.media };

function graficoDelBarrio(b) {
  const anios = CIUDAD.anios;
  const ahora = ULTIMO + 1.25; // el último trimestre publicado, a la derecha del último año completo
  const serie = (s) => anios.map((a, i) => [a, s[i]]).filter(([, v]) => v);
  const [suya, ciudad] = [[...serie(b.serie), [ahora, b.hoy]], [...serie(CIUDAD.serie), [ahora, CIUDAD.hoy]]];
  const opciones = {
    x: [PRIMERO - 0.3, ahora + 0.3], y: limites([...suya, ...ciudad].map((p) => p[1])), textoY: (v) => num(v),
    marcasX: [...anios.filter((a) => (ULTIMO - a) % 2 === 1), ahora], textoX: (x) => (x === ahora ? 'hoy' : String(x)),
  };
  graficoConEjes($('barrio-grafico'), opciones, (X, Y) =>
    linea(ciudad.map(([x, y]) => [X(x), Y(y)]), 'var(--n0)', 'stroke-dasharray="5 4"') + linea(suya.map(([x, y]) => [X(x), Y(y)]), 'var(--s1)') +
    suya.map(([x, y]) => punto(X(x), Y(y), 'var(--s1)', `${x === ahora ? CIUDAD.trimestre : x}: ${eurM2(y)}`)).join(''));
}

/** Lo que depende del ancho. */
export function redibujarBarrios() {
  pintarMapaDeBarrios();
  if (estado.barrio) pintarFichaDeBarrio();
}

/* ---------- Buscar por calle ---------- */

function sinBarrio(texto) {
  const via = normalizarCalle(texto);
  if (!via || texto.length < 4 || !estado.anfitrion.pedirJson) return '<p class="vacio">Ningún barrio se llama así.</p>';
  return `<div class="vacio"><p>Ningún barrio se llama así. Si es una calle, te digo en cuál está.</p>
    <button class="principal" id="b-buscar">Buscar la calle</button>
    <p class="nota" id="b-mensaje" aria-live="polite">Se pregunta al callejero del Instituto Geográfico Nacional, y solo se le manda el nombre.</p></div>`;
}

async function buscarCalle(boton) {
  const escrito = valorDe('b-texto').trim();
  const { clave, numero } = normalizarCalle(escrito);
  boton.disabled = true;
  const pedir = (calle) => resolverAsincrono(situarCalle({ zona: '', municipio: CIUDAD.municipio, ...calle }), estado.anfitrion.pedirJson);
  let fila;
  try {
    fila = await pedir({ clave: numero ? `${clave} ${numero}` : clave, dir: escrito, numero });
    if (numero && !fila.lat) fila = await pedir({ clave, dir: sinNumero(escrito), numero: null });
  } catch (error) {
    fila = null;
  }
  if (!$('b-mensaje')) return; // mientras tanto se ha escrito otra cosa
  boton.disabled = false;
  const sitio = fila && fila.lat ? { lat: Number(fila.lat), lng: Number(fila.lng) } : null;
  const barrio = sitio && barrioEnPunto(CIUDAD, sitio);
  if (!barrio) {
    $('b-mensaje').textContent = fila ? `No hay ninguna calle con ese nombre en ${CIUDAD.nombre}. Prueba con el nombre completo.` : 'El callejero no ha respondido. Prueba más tarde o elige el barrio en el mapa.';
    return;
  }
  marcado = { ...CIUDAD.proyeccion.aMetros(sitio), nombre: enTitulo(fila.nombre || escrito) };
  abrir(barrio.id);
}

const enTitulo = (s) => s.toLowerCase().replace(/(^|\s)(?!(?:de|del|la|las|los|el|y)\b)(\p{L})/gu, (_, antes, letra) => antes + letra.toUpperCase());

/** Texto de la cabecera mientras se mira esta vista. */
export const resumenDeCiudad = () => `${CIUDAD.nombre}: ${cuantos(CIUDAD.barrios.length, 'barrio')} con lo que se paga ante notario, ${CIUDAD.trimestre}`;
