import { numeroEscrito, sinTildes } from '../../nucleo/texto.js';
import { $, esc, etiqueta, valorDe } from '../dom.js';
import { emitir, escuchar, estado } from '../estado.js';
import {
  colorDeVivienda, cuantos, diasEnVenta, eur, eurM2, fecha, nombreDeVivienda, num, pctConSigno, rasgosDeVivienda, textoDiferencia,
} from '../formato.js';
import { mostrarEnMapa, reiniciarMapa } from '../mapa.js';

/** Vista «Mapa»: filtros, lista ordenable y mapa con lo que pasa los filtros. */

export const FILTROS = ['f-barrio', 'f-precio', 'f-m2', 'f-hab', 'f-senal', 'f-orden', 'f-texto', 'f-ascensor', 'f-excluidas'];
const TANDA = 60;
const TODO_EL_HISTORICO = 9999;
let mostradas = TANDA;

const alFinal = 1e9;
/** Criterios de orden: menor primero. Las sospechosas van detrás, salvo cuando se ordena por hechos. */
const ORDEN = {
  valor: (v) => (v.sospechosa ? alFinal : v.valor ? Math.log(v.em2 / v.valor.em2) / Math.max(0.03, anchoDeRango(v.valor)) : alFinal / 2),
  diferencia: (v) => (v.sospechosa ? alFinal : v.diferencia == null ? alFinal / 2 : v.diferencia),
  reciente: (v) => -Date.parse(v.inicio),
  dias: (v) => -v.dias,
  rebaja: (v) => v.descuento,
  precio: (v) => v.precio,
  em2: (v) => v.em2 || alFinal,
  igualado: (v) => (v.metro && v.metro.em2Igualado) || alFinal,
};
const anchoDeRango = (valor) => Math.log(valor.maximo / valor.minimo) / 2;

export function iniciarLista() {
  for (const id of FILTROS) {
    $(id).addEventListener('input', () => {
      mostradas = TANDA;
      emitir('cerrar');
      pintarLista();
    });
  }
  // En el móvil los filtros empiezan plegados: lo primero que se ve es el mapa
  const estrecha = matchMedia('(max-width: 860px)');
  const plegar = () => {
    $('filtros').open = !estrecha.matches;
  };
  estrecha.addEventListener('change', plegar);
  plegar();
  $('lista').addEventListener('click', (e) => {
    const boton = e.target.closest('button');
    if (!boton) return;
    if (boton.id === 'lista-mas') {
      mostradas += TANDA;
      pintarLista();
    } else emitir('abrir', boton.dataset.abrir);
  });
  escuchar('zona', () => {
    reiniciarMapa();
    mostradas = TANDA;
    opcionesDeBarrio();
  });
}

/** Barrios de la zona, del que más viviendas tiene al que menos. */
export function barriosDeLaZona() {
  const cuenta = {};
  for (const v of estado.analisis.viviendas) if (v.barrio) cuenta[v.barrio] = (cuenta[v.barrio] || 0) + 1;
  return Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]);
}

function opcionesDeBarrio() {
  const barrios = estado.analisis ? barriosDeLaZona() : [];
  $('f-barrio').innerHTML = `<option value="">Todos</option>${barrios.map((b) => `<option>${esc(b)}</option>`).join('')}`;
  $('f-barrio').parentElement.hidden = barrios.length < 2;
}

function filtrar() {
  const texto = sinTildes(valorDe('f-texto')).trim();
  const [barrio, hab, senal] = ['f-barrio', 'f-hab', 'f-senal'].map(valorDe);
  const [precio, m2] = ['f-precio', 'f-m2'].map((id) => numeroEscrito(valorDe(id)));
  const pasan = estado.analisis.viviendas.filter((v) => {
    if (barrio && v.barrio !== barrio) return false;
    if (precio && v.precio > precio) return false;
    if (m2 && !(v.m2 >= m2)) return false;
    if ((v.hab || 0) < Number(hab)) return false;
    if (Number(senal) < TODO_EL_HISTORICO && (v.retirada || v.silencio > Number(senal))) return false;
    if (valorDe('f-ascensor') && v.asc !== 1) return false;
    if (!valorDe('f-excluidas') && v.exclusion) return false;
    if (texto) return sinTildes(v.dir).includes(texto) || v.ids.some((id) => id.toLowerCase().includes(texto));
    const nota = estado.datos.notas[v.clave];
    return !(nota && nota.estado === 'Descartada');
  });
  const criterio = ORDEN[valorDe('f-orden')] || ORDEN.valor;
  return pasan.map((v) => [criterio(v), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

/** Los que quitan viviendas de la vista: plegados no se ven, así que se cuentan. */
function filtrosPuestos() {
  const deOrigen = { 'f-hab': '0', 'f-senal': '60' };
  return FILTROS.filter((id) => id !== 'f-orden' && id !== 'f-excluidas' && valorDe(id) && valorDe(id) !== deOrigen[id]).length;
}

export function pintarLista() {
  if (!estado.analisis) return;
  const puestos = filtrosPuestos();
  $('filtros-resumen').textContent = puestos ? `Filtros (${puestos})` : 'Filtros';
  const viviendas = filtrar();
  const sinSitio = viviendas.filter((v) => !v.punto).length;
  $('lista-resumen').textContent =
    cuantos(viviendas.length, 'vivienda') + (sinSitio ? `; ${sinSitio === 1 ? 'una no sale' : `${num(sinSitio)} no salen`} en el mapa porque el anuncio no da la calle o aún no está situada` : '');
  $('lista').innerHTML =
    viviendas.slice(0, mostradas).map(fichaCorta).join('') +
      (viviendas.length > mostradas ? `<button id="lista-mas" class="mas">Ver ${Math.min(TANDA, viviendas.length - mostradas)} más</button>` : '') ||
    `<p class="vacio">${estado.analisis.viviendas.length ? 'Ninguna vivienda pasa estos filtros. Amplía el precio o la fecha de la última señal.' : 'Aquí aparecerán las viviendas de esta zona cuando lleguen sus avisos.'}</p>`;
  mostrarEnMapa(viviendas, valorDe('f-barrio'));
}

function fichaCorta(v) {
  const nota = estado.datos.notas[v.clave];
  const etiquetas = [
    v.descuento < 0 ? etiqueta(`Rebaja ${pctConSigno(v.descuento)}`) : '',
    v.ids.length > 1 ? etiqueta(`${v.ids.length} anuncios`) : '',
    nota && nota.estado ? etiqueta(nota.estado, true) : '',
  ].join('');
  const tiempo = v.retirada ? `retirada el ${fecha(v.fin, estado.hoy)}` : diasEnVenta(v.dias, v.desdeMinimo ? 'más de ' : '');
  return `<button class="vivienda-corta" data-abrir="${esc(v.clave)}">
    <span><b>${esc(nombreDeVivienda(v))}</b><small>${esc(rasgosDeVivienda(v))}</small></span>
    <span class="der"><b>${eur(v.precio)}</b><small>${v.em2 ? eurM2(v.em2) : ''}</small></span>
    <span class="dif"><i style="background:${colorDeVivienda(v)}"></i>${esc(textoDiferencia(v))}</span>
    <span class="der"><small>${tiempo}</small></span>${etiquetas ? `<span class="etiquetas">${etiquetas}</span>` : ''}</button>`;
}
