import { situarVivienda } from '../../nucleo/callejero.js';
import { normalizarCalle } from '../../nucleo/calles.js';
import { MINIMO_VIVIENDAS } from '../../nucleo/modelo.js';
import { TESTIGOS_MINIMOS } from '../../nucleo/tasacion/comparacion.js';
import { descomponerValor, valorDeReconstruccion } from '../../nucleo/tasacion/coste.js';
import { PORCENTAJE_FINANCIABLE, cuotaMensual, financiar } from '../../nucleo/tasacion/financiacion.js';
import { mediaDeSeisAnios, valorAjustado } from '../../nucleo/tasacion/prudencia.js';
import { valorPorRenta } from '../../nucleo/tasacion/renta.js';
import { valorar } from '../../nucleo/tasacion/valoracion.js';
import { mismoTexto, numeroEscrito } from '../../nucleo/texto.js';
import { advertencias, informeHtml } from '../../salidas/informe.js';
import { anioDe, edificioDe } from '../catastro.js';
import { $, enlaceInterno, esc, ponerValor, tabla, valorDe } from '../dom.js';
import { CIUDAD, barrioOficial } from '../ciudad.js';
import { buscarVivienda, escuchar, estado, referenciasDe, referenciasDelBarrio } from '../estado.js';
import { calleCorta, coeficiente, eur, eurM2, fecha, miles, nombreDeVivienda, num, pct, rasgosDeVivienda } from '../formato.js';
import { barras, franja } from '../graficos.js';
import { barriosDeLaZona } from './lista.js';
import { cabeceraOficial, escrituraOficial, pasosParaInforme, recorridoOficial, valorDelBarrio } from './tasar-oficial.js';

/**
 * Vista «Tasar»: valora una vivienda del mapa o una cualquiera, y enseña cómo. En los
 * barrios de la zona se compara con sus anuncios; en los demás de la ciudad, con los
 * datos oficiales del barrio.
 */

export const CAMPOS_TASAR = ['t-barrio', 't-calle', 't-m2', 't-hab', 't-planta', 't-clase', 't-estado', 't-anio', 't-precio', 't-referencia', 't-asc', 't-ext', 't-garaje', 't-piscina'];

/** Datos que cambian las cuentas, pero no de qué vivienda se habla. */
const SOLO_CUENTAS = ['t-precio', 't-referencia', 't-anio'];

/** Vivienda del mapa que se está tasando; null si se han escrito los datos a mano. */
let deLaLista = null;

export function iniciarTasar() {
  for (const id of CAMPOS_TASAR) {
    $(id).addEventListener('input', () => {
      if (!SOLO_CUENTAS.includes(id)) deLaLista = null;
      if (id === 't-barrio') marcarLoNormal();
      pintarTasar();
    });
  }
  escuchar('zona', () => {
    deLaLista = null;
    const anterior = valorDe('t-barrio');
    $('t-barrio').innerHTML = opcionesDeBarrio();
    $('t-barrio').value = (estado.analisis && barriosDeLaZona()[0]) || '';
    if ([...$('t-barrio').options].some((o) => o.value === anterior)) $('t-barrio').value = anterior;
    const calles = estado.analisis ? Object.values(estado.analisis.callejero.calles) : [];
    const deOtro = (c) => (mismoTexto(c.municipio, estado.zona.municipio) ? '' : ` (${c.municipio})`);
    $('t-calles').innerHTML = calles.map((c) => `<option value="${esc(c.nombre + deOtro(c))}"></option>`).join('');
  });
}

/** Los barrios de la ciudad llevan delante esta marca, para no confundirlos con los de los anuncios. */
const DE_CIUDAD = 'oficial:';

function opcionesDeBarrio() {
  const opciones = (lista) => lista.map(([valor, nombre]) => `<option value="${esc(valor)}">${esc(nombre)}</option>`).join('');
  const propios = estado.analisis ? barriosDeLaZona() : [];
  const porNombre = CIUDAD.barrios.map((b) => [DE_CIUDAD + b.id, b.nombre]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  return `<optgroup label="${esc(estado.ejemplo ? 'Ciudad inventada' : 'Con tus anuncios')}">${opciones(propios.map((b) => [b, b])) || '<option value="">Sin barrio</option>'}</optgroup>
    <optgroup label="${esc(CIUDAD.nombre)}, con datos oficiales">${opciones(porNombre)}</optgroup>`;
}

/** Barrio de la ciudad elegido en el formulario, o null si es uno de los anuncios. */
function barrioElegido() {
  const elegido = valorDe('t-barrio');
  return elegido.startsWith(DE_CIUDAD) ? CIUDAD.barrios.find((b) => b.id === elegido.slice(DE_CIUDAD.length)) : null;
}

/** Deja elegido un barrio de la ciudad. */
export function tasarEnBarrio(id) {
  deLaLista = null;
  ponerValor('t-barrio', DE_CIUDAD + id);
  marcarLoNormal();
}

/** En Las Tablas casi todo lleva garaje y piscina; en Lavapiés, nada: se marca lo corriente del barrio y el usuario corrige. */
function marcarLoNormal() {
  const barrio = barrioElegido();
  if (!barrio) return;
  for (const [campo, parte] of Object.entries(barrio.normal)) ponerValor(`t-${campo}`, parte >= 0.5);
}

/** Rellena el formulario con una vivienda del mapa. */
export function tasarVivienda(clave) {
  const v = buscarVivienda(clave);
  if (!v) return;
  const oficial = !estado.analisis.modelo && barrioOficial(v.barrio, v.municipio || estado.zona.municipio);
  const campos = {
    't-barrio': oficial ? DE_CIUDAD + oficial.id : v.barrio, 't-calle': v.dir, 't-m2': v.m2, 't-hab': v.hab, 't-planta': v.planta >= 5 ? '5' : String(v.planta == null ? 2 : v.planta),
    't-clase': /tico|plex/i.test(v.clase) ? 'Ático' : 'Piso', 't-estado': /R/.test(v.marcas) ? 'R' : /V/.test(v.marcas) ? 'V' : /C/.test(v.marcas) ? 'C' : '',
    't-anio': anioDe(edificioDe(v)) || '', 't-precio': v.precio, 't-referencia': '', 't-asc': v.asc !== 0, 't-ext': v.ext !== 0, 't-garaje': v.garaje,
  };
  for (const [id, valor] of Object.entries(campos)) ponerValor(id, valor);
  deLaLista = v.clave;
}

function leerFormulario() {
  const v = {
    clave: null, clase: valorDe('t-clase'), barrio: valorDe('t-barrio') || null, m2: numeroEscrito(valorDe('t-m2')), hab: numeroEscrito(valorDe('t-hab')),
    planta: Number(valorDe('t-planta')), marcas: valorDe('t-estado'), asc: valorDe('t-asc') ? 1 : 0, ext: valorDe('t-ext') ? 1 : 0,
    garaje: valorDe('t-garaje') ? 1 : null, piscina: valorDe('t-piscina') ? 1 : null, dir: valorDe('t-calle').trim() || null, silencio: 0,
    municipio: (valorDe('t-calle').match(/\(([^)]+)\)\s*$/) || [null, estado.zona.municipio])[1],
  };
  v.calle = normalizarCalle(v.dir);
  return barrioElegido() ? v : Object.assign(v, situarVivienda(v, estado.analisis.callejero));
}

export function pintarTasar() {
  const salida = $('tasar-resultado');
  const barrio = barrioElegido();
  for (const e of document.querySelectorAll('#vista-tasar .de-zona')) e.hidden = Boolean(barrio);
  for (const e of document.querySelectorAll('#vista-tasar .de-ciudad')) e.hidden = !barrio;
  if (barrio) {
    pintarConDatosOficiales(barrio, salida);
    return;
  }
  if (!estado.analisis) {
    salida.innerHTML = '';
    return;
  }
  const { comparables, modelo, calibracion } = estado.analisis;
  if (!modelo) {
    salida.innerHTML = `<p class="vacio">Para valorar hacen falta ${MINIMO_VIVIENDAS} viviendas comparables en ${esc(estado.zona.nombre)}; ahora hay ${comparables.length}.</p>`;
    return;
  }
  const conocida = deLaLista && buscarVivienda(deLaLista);
  const v = conocida && !conocida.exclusion ? conocida : leerFormulario();
  if (!esRazonable(v)) {
    salida.innerHTML = FALTAN_METROS;
    return;
  }
  const valor = valorar(v, comparables, modelo, calibracion);
  const precio = numeroEscrito(valorDe('t-precio'));
  const r = referenciasDe(estado.zona);
  const caso = { v, valor, precio, r, anio: numeroEscrito(valorDe('t-anio')), total: (em2) => em2 * v.m2, esManual: !conocida };

  salida.innerHTML = [
    cabecera(caso),
    tablaDeTestigos(caso),
    '<div class="columnas">',
    `<div>${delAnuncioALaEscritura(caso)}</div>`,
    `<div>${paraLaHipoteca(caso)}</div>`,
    `<div>${otrasLecturas(caso)}</div>`,
    `<div>${queComprobar(caso)}</div>`,
    '</div>',
    BOTON_DE_INFORME,
  ].join('');
  $('tasar-informe').onclick = () => descargarInforme(caso);
}

const BOTON_DE_INFORME = '<div class="acciones"><button class="principal" id="tasar-informe">Descargar informe para imprimir</button><span class="mensaje" id="tasar-mensaje" aria-live="polite"></span></div>';
const FALTAN_METROS = '<p class="vacio">Escribe entre 15 y 1.000 m².</p>';
const esRazonable = (v) => v.m2 >= 15 && v.m2 <= 1000;

function pintarConDatosOficiales(barrio, salida) {
  const v = { ...leerFormulario(), barrio: barrio.nombre };
  if (!esRazonable(v)) {
    salida.innerHTML = FALTAN_METROS;
    return;
  }
  const r = referenciasDelBarrio(barrio);
  const caso = {
    v, barrio, r, valor: valorDelBarrio(v, barrio, r), precio: numeroEscrito(valorDe('t-precio')), anio: numeroEscrito(valorDe('t-anio')), total: (em2) => em2 * v.m2, esManual: true,
  };
  salida.innerHTML = [
    cabeceraOficial(caso),
    '<div class="columnas">',
    `<div>${recorridoOficial(caso)}</div>`,
    `<div>${escrituraOficial(caso)}${otrasLecturas(caso)}</div>`,
    `<div>${paraLaHipoteca(caso)}</div>`,
    `<div>${queComprobar(caso)}</div>`,
    '</div>',
    BOTON_DE_INFORME,
  ].join('');
  $('tasar-informe').onclick = () => descargarInforme(caso);
}

function cabecera({ v, valor, precio, total, esManual }) {
  const { calibracion } = estado.analisis;
  const nivel = calibracion.calidadPorNivel[valor.nivel];
  const prestado = calibracion.niveles[valor.nivel].prestado;
  const dif = precio ? precio / total(valor.em2) - 1 : null;
  const fuera = precio && (precio < total(valor.minimo) || precio > total(valor.maximo));
  return `<div class="tasacion"><h2>${esManual ? 'Por' : `${esc(nombreDeVivienda(v))}: por`} un piso así se piden unos ${miles(total(valor.em2))}</h2>
    <p class="nota">Estimación con precios de anuncio. No es una tasación ni sirve para pedir una hipoteca.</p>
    ${franja({ minimo: total(valor.minimo), valor: total(valor.em2), maximo: total(valor.maximo), precio, texto: miles })}
    <p>${precio ? `Piden ${eur(precio)}, un <b>${pct(Math.abs(dif))} por ${dif < 0 ? 'debajo' : 'encima'}</b>, ${fuera ? 'fuera' : 'dentro'} de lo habitual. ` : ''}La franja recoge lo que se pide por ocho de cada diez pisos parecidos.</p>
    <p><b>Fiabilidad ${valor.nivel}.</b> ${
      nivel && !prestado
        ? `En las ${num(nivel.n)} viviendas de la zona con este nivel, la mitad de las veces el error no pasó del ${pct(nivel.mdape)}.`
        : `Hay pocas viviendas de este nivel en la zona: el rango es el general, con un error mediano del ${pct(calibracion.calidad.mdape)}.`
    }</p></div>`;
}

/** Qué se corrige en cada testigo. La fecha solo si el modelo ha podido medir cuánto ha subido la zona. */
const ajustes = () => [
  ['Tamaño', 'tamano'], ['Planta', 'planta'], ['Exterior', 'exterior'], ['Estado', 'estado'], ['Extras', 'extras'], ['Zona', 'zona'],
  ...(estado.analisis.modelo.factores.some((f) => f.id === 'fecha') ? [['Fecha', 'fecha']] : []),
];
const columnasDeTestigos = () => ['Testigo', 'm²', 'Precio', '€/m²', ...ajustes().map(([nombre]) => nombre), 'Total', '€/m² igualado', 'Peso'];

const celdasDeTestigo = (t) => [
  num(t.vivienda.m2), eur(t.vivienda.precio), num(t.vivienda.em2),
  ...ajustes().map(([, k]) => coeficiente(t.coeficientes[k])),
  coeficiente(t.total), num(t.em2), t.anormal ? 'anormal' : pct(t.peso),
];

function tablaDeTestigos({ v, valor }) {
  const c = valor.comparacion;
  if (!c) return '';
  const filas = c.testigos.map((t) => ({
    clase: t.anormal ? 'fuera' : '',
    celdas: [`${enlaceInterno(t.vivienda.clave, esc(nombreDeVivienda(t.vivienda)))}<small>${esc(rasgosDeVivienda(t.vivienda))}</small>`, ...celdasDeTestigo(t)],
  }));
  const fuera = c.testigos.length - c.validos;
  return `<h3>Los ${c.testigos.length} testigos más parecidos</h3>
    <p>Cada precio se corrige por lo que distingue al testigo de ${v.clave ? 'esta vivienda' : 'la tuya'}. Un coeficiente mayor que 1 dice que el testigo es peor. Parten de lo que vale cada cosa en general, y los pisos de la zona lo corrigen.${
      fuera ? ` ${fuera === 1 ? 'Uno queda' : `${fuera} quedan`} fuera porque su precio se aparta demasiado del resto.` : ''
    }</p>${tabla(columnasDeTestigos(), filas, `-${'n'.repeat(columnasDeTestigos().length - 1)}`, 'testigos')}`;
}

function delAnuncioALaEscritura({ valor, total, r }) {
  const { contexto } = estado.analisis;
  const filas = [
    { nombre: 'Lo que se pediría', valor: total(valor.em2) },
    { nombre: `Tras negociar, un ${pct(r.negociacion, 1)} menos`, valor: total(valor.em2) * (1 - r.negociacion) },
  ];
  if (contexto.brecha != null) filas.push({ nombre: 'Al nivel de lo escriturado en la zona', valor: total(valor.em2) * (1 + contexto.brecha), color: 'var(--s3)' });
  return `<h3>Del anuncio a la escritura</h3>${barras(filas.map((f) => ({ ...f, texto: miles(f.valor) })))}
    <p class="nota">La rebaja al negociar es la media de 2025 según el Grupo Tecnocasa, y se puede cambiar en Datos.${contexto.brecha == null ? ' Con el precio del Notariado se vería también lo que se firma de verdad.' : ''}</p>`;
}

/** Una tasación descuenta la negociación de los precios de anuncio (ECO, art. 75.2.a). */
function escenariosDeTasacion({ valor, total, r }) {
  return [valor.minimo, valor.em2, valor.maximo].map((em2) => total(em2) * (1 - r.negociacion));
}

function paraLaHipoteca(caso) {
  const { precio, r, valor, total } = caso;
  const compra = precio || Math.round(total(valor.em2) / 1000) * 1000;
  const valorReferencia = numeroEscrito(valorDe('t-referencia'));
  const casos = escenariosDeTasacion(caso).map((tasacion) => ({ tasacion, ...financiar({ precio: compra, tasacion, itp: r.itp || 0, gastos: r.gastos || 0, valorReferencia }) }));
  const filas = [
    ['El banco presta', ...casos.map((c) => miles(c.prestamo))],
    [r.itp == null ? 'Hace falta ahorrado, sin impuestos' : 'Hace falta ahorrado', ...casos.map((c) => `<b>${miles(c.ahorro)}</b>`)],
  ];
  if (r.interes) filas.push([`Cuota a ${r.anios || 30} años al ${pct(r.interes, 2)}`, ...casos.map((c) => eur(cuotaMensual(c.prestamo, r.interes, r.anios || 30)))]);
  return `<h3>Si lo compras por ${eur(compra)} con hipoteca</h3>${tabla(['Si tasan en', ...casos.map((c) => miles(c.tasacion))], filas, '-nnn')}
    <p class="nota">El ${pct(PORCENTAJE_FINANCIABLE)} del menor entre precio y tasación, lo habitual para vivienda propia. Lo ahorrado incluye ${
      r.itp == null ? 'los gastos, pero no el impuesto: indícalo en Datos' : `el ITP (${pct(r.itp, 2)}${valorReferencia > compra ? ', por el valor de referencia, que supera al precio' : ''}) y los gastos`
    }. La tasación parte del valor estimado con la negociación ya descontada.</p>`;
}

function otrasLecturas({ v, valor, r, anio, total, barrio }) {
  const contexto = barrio ? {} : estado.analisis.contexto;
  const filas = [
    ...(barrio ? [] : [['Solo por comparación', valor.comparacion ? miles(total(valor.comparacion.em2)) : '–'], ['Solo por regresión', miles(total(valor.regresion))]]),
    ['Ajustado a la baja, un 10 % (ECO, art. 23)', miles(valorAjustado(total(valor.em2)))],
  ];
  const seis = mediaDeSeisAnios(r.ipv);
  if (seis && seis.trimestres === 24) filas.push(['A precios medios de seis años', miles(total(valor.em2) * seis.cociente)]);
  if (r.alquiler) {
    const bruta = (r.alquiler * 12) / valor.em2;
    filas.push(['Rentabilidad bruta por alquiler', pct(bruta, 1)]);
    if (r.rentabilidad) filas.push([`Para rentar un ${pct(r.rentabilidad, 1)} neto`, miles(total(valorPorRenta({ rentaM2: r.alquiler, gastos: r.gastosAlquiler, rentabilidad: r.rentabilidad })))]);
  }
  if (r.costeConstruccion) {
    if (anio) {
      const antiguedad = Number(estado.hoy.slice(0, 4)) - anio;
      const conservacion = /R/.test(v.marcas) ? 'regular' : 'normal';
      const partes = descomponerValor({ em2: valor.em2, coste: r.costeConstruccion, antiguedad, conservacion });
      filas.push(['Suelo, dentro del valor', partes.suelo > 0 ? `${eurM2(partes.suelo)}, el ${pct(partes.pesoSuelo)}` : 'nada: construir hoy cuesta más de lo que vale']);
      filas.push(['Construcción, descontada la antigüedad', eurM2(partes.construccion)]);
    }
    filas.push(['Reconstruirla, para el seguro', miles(valorDeReconstruccion(v.m2, r.costeConstruccion))]);
  }
  if (contexto.oferta) filas.push(['Media de la zona', eurM2(contexto.oferta)]);
  return `<h3>Otras lecturas del valor</h3>${tabla(['', ''], filas, '-n')}${anio || !r.costeConstruccion ? '' : '<p class="nota">Indica el año de construcción para separar el suelo de la construcción.</p>'}`;
}

function queComprobar({ v, valor, esManual, barrio }) {
  return `<h3>Qué comprobar</h3><ul class="avisos">${advertencias(v, valor, { esManual, sinTestigos: Boolean(barrio) })
    .map((a) => `<li><b>${esc(a.titulo)}.</b> ${esc(a.texto)}</li>`)
    .join('')}</ul>`;
}

async function descargarInforme(caso) {
  const { v, valor, precio, r, total, barrio } = caso;
  const [baja, media, alta] = escenariosDeTasacion(caso);
  const nombre = barrio ? `Piso en ${barrio.nombre}` : caso.esManual ? `Piso en ${v.dir ? calleCorta(v.dir) : v.barrio || estado.zona.nombre}` : nombreDeVivienda(v);
  const html = informeHtml({
    titulo: nombre,
    subtitulo: `${barrio ? `${barrio.nombreDeDistrito}, ${CIUDAD.nombre}` : [v.barrio, v.municipio || estado.zona.municipio].filter(Boolean).join(', ')}. Fecha de la estimación: ${fecha(estado.hoy)} ${estado.hoy.slice(0, 4)}.`,
    valor: miles(total(valor.em2)),
    rango: `Entre ${miles(total(valor.minimo))} y ${miles(total(valor.maximo))} (ocho de cada diez pisos parecidos). ${eurM2(valor.em2)}. ${barrio ? 'Solo orienta' : `Fiabilidad ${valor.nivel}`}.${precio ? ` Precio pedido: ${eur(precio)}.` : ''}`,
    vivienda: [['Características', rasgosDeVivienda(v)], ['Superficie considerada', `${num(v.m2)} m², los del anuncio; sin comprobar`], ['Estado', ESTADOS_DE_INFORME[valorDe('t-estado')]]],
    advertencias: advertencias(v, valor, { esManual: caso.esManual, sinTestigos: Boolean(barrio) }).map((a) => [a.titulo, a.texto]),
    ...(barrio ? cuerpoOficial(caso) : cuerpoDeTestigos(caso)),
    metodos: [
      ...(barrio ? [] : [['Comparación', valor.comparacion ? miles(total(valor.comparacion.em2)) : 'Sin testigos suficientes'], ['Regresión', miles(total(valor.regresion))]]),
      ['Valor de venta probable', `${miles(media)}, tras una negociación del ${pct(r.negociacion, 1)} (entre ${miles(baja)} y ${miles(alta)})`],
      ['Valor ajustado (ECO, art. 23)', miles(valorAjustado(total(valor.em2)))],
    ],
  });
  try {
    await estado.anfitrion.descargar('estimacion-de-valor.html', html, 'text/html');
    $('tasar-mensaje').textContent = 'Descargado. Ábrelo e imprímelo desde el navegador.';
  } catch (error) {
    $('tasar-mensaje').textContent = 'No se ha podido descargar en esta vista.';
  }
}

const ESTADOS_DE_INFORME = { '': 'Sin indicar', V: 'Reformada, según el anuncio', R: 'A reformar, según el anuncio', C: 'Obra nueva' };

/** Lo propio de un informe que sale de comparar anuncios. */
function cuerpoDeTestigos({ valor }) {
  const { calibracion, modelo } = estado.analisis;
  const c = valor.comparacion;
  const q = calibracion.calidad;
  return {
    apartado: 'Testigos y homogeneización',
    explicacion: `Precios de anuncio de la zona, corregidos con coeficientes estimados con ${modelo.n} viviendas. Se tachan los testigos con precio anormal. Mínimo que exige una tasación: ${TESTIGOS_MINIMOS}.`,
    columnas: columnasDeTestigos(),
    testigos: c ? c.testigos.map((t) => ({ anormal: t.anormal, celdas: [nombreDeVivienda(t.vivienda), ...celdasDeTestigo(t)] })) : [],
    calidad: [['Viviendas comparables', num(q.n)], ['Error mediano', pct(q.mdape, 1)], ['Error medio', pct(q.mape, 1)], ['A menos de un 10 % del precio', pct(q.ppe10)]],
    origen: 'precios de anuncio',
    pie: 'Hecho con Radar de vivienda, software libre con licencia MIT. Los errores se miden sobre viviendas de la zona que el modelo no había visto y contra su precio de anuncio, no el de venta.',
  };
}

/** Lo propio de un informe con datos oficiales. */
function cuerpoOficial(caso) {
  const { n, mdape, menosDel10 } = CIUDAD.calidad;
  return {
    apartado: 'De dónde sale',
    explicacion: `Precio escriturado del barrio, puesto al día y corregido por lo que distingue al piso con coeficientes medidos en ${num(n)} inmuebles de la ciudad.`,
    columnas: ['Paso', 'Factor', 'Resultado'],
    testigos: pasosParaInforme(caso).map((celdas) => ({ anormal: false, celdas })),
    calidad: [['Inmuebles de prueba', `${num(n)}, anunciados en 2018`], ['Error mediano', pct(mdape, 1)], ['A menos de un 10 % del precio', pct(menosDel10)]],
    origen: 'datos oficiales y abiertos',
    pie: `Hecho con Radar de vivienda, software libre con licencia MIT. Fuentes: INE, Indicadores Urbanos 2026; Instituto de Estadística de la Comunidad de Madrid, IPVCM ${CIUDAD.trimestre}; idealista18 (Rey-Blanco y otros, 2024), ODbL 1.0.`,
  };
}
