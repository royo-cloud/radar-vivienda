import { M2_REFERENCIA } from '../nucleo/modelo.js';

/** Cómo se escriben los números, las fechas y las viviendas en la interfaz. */

const MENOS = '\u2212';
/** Espacio que no parte la línea: «8 %» no debe quedar a medias entre dos renglones. */
const _ = '\u00a0';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function num(x, decimales = 0) {
  if (x == null || Number.isNaN(x)) return '–';
  // useGrouping 'always': en español, sin él, 4852 se escribe sin punto
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: decimales, useGrouping: 'always', signDisplay: 'negative' }).format(x).replace('-', MENOS);
}

/** Siempre con los mismos decimales, para que las columnas se puedan comparar. */
export function fijo(x, decimales) {
  if (x == null) return '–';
  return new Intl.NumberFormat('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(x).replace('-', MENOS);
}

/** «1 vivienda», «1.234 viviendas» */
export const cuantos = (n, uno, varios = `${uno}s`) => `${num(n)} ${n === 1 ? uno : varios}`;
/** Días en venta: «menos de un día», «1 día», «al menos 120 días» */
export const diasEnVenta = (dias, alMenos = '') => (dias ? `${alMenos}${cuantos(dias, 'día')}` : 'menos de un día');

export const eur = (x) => (x == null ? '–' : `${num(x)}${_}€`);
export const eurM2 = (x) => (x == null ? '–' : `${num(x)}${_}€/m²`);
/** Importe redondeado a miles: un valor estimado con céntimos aparenta una precisión que no tiene. */
export const miles = (x) => eur(Math.round(x / 1000) * 1000);
export const pct = (x, decimales = 0) => (x == null ? '–' : `${num(x * 100, decimales)}${_}%`);
export const pctConSigno = (x, decimales = 0) => (x == null ? '–' : `${Number((x * 100).toFixed(decimales)) > 0 ? '+' : ''}${num(x * 100, decimales)}${_}%`);
/** Coeficiente de homogeneización con dos decimales; una raya si no cambia nada. */
export function coeficiente(x) {
  if (Math.abs(x - 1) < 0.005) return '–';
  return fijo(x, 2);
}

/** «3 nov», o «3 nov 2025» si no es de este año. */
export function fecha(iso, hoy) {
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${Number(d)} ${MESES[Number(m) - 1]}${hoy && a !== hoy.slice(0, 4) ? ` ${a}` : ''}`;
}
export const mesCorto = (iso) => MESES[Number(iso.slice(5, 7)) - 1];

export function eurCorto(x) {
  return x >= 1e6 ? `${num(x / 1e6, 2)}${_}M€` : `${num(x / 1000)}${_}mil${_}€`;
}

export function planta(p) {
  if (p == null) return 'planta sin indicar';
  if (p < 0) return 'sótano o semisótano';
  if (p === 0) return 'bajo';
  return p === 0.5 ? 'entreplanta' : `${p}ª planta`;
}

/** «Calle de la Quilla, 5» o «Calle DE LA QUILLA, 5» -> «Quilla, 5» */
export function calleCorta(direccion) {
  const nombre = direccion.replace(/^(calle|carrer|rúa)\s+/i, '');
  const legible = /[a-záéíóúñ]/.test(nombre)
    ? nombre
    : nombre.toLowerCase().replace(/(^|\s)(?!del\b|las\b|los\b)([a-záéíóúñ])(?=[a-záéíóúñ]{2})/g, (todo, antes, letra) => antes + letra.toUpperCase());
  return legible.replace(/^(de\s+)?(la|los|las|el|les|els)\s+|^(del?|do|da|dels)\s+/i, '').replace(/^./, (c) => c.toUpperCase());
}

export function nombreDeVivienda(v) {
  return v.dir ? calleCorta(v.dir) : `${v.clase || 'Piso'} sin calle publicada`;
}

export function rasgosDeVivienda(v) {
  const partes = [v.hab ? `${v.hab}${_}hab.` : null, v.m2 ? `${num(v.m2)}${_}m²` : null, planta(v.planta)];
  if (v.ext === 0) partes.push('interior');
  if (v.asc === 0) partes.push('sin ascensor');
  if (v.garaje) partes.push('con garaje');
  return partes.filter(Boolean).join(', ');
}

/** «12 % por debajo de su valor» */
export function textoDiferencia(v) {
  if (v.exclusion) return v.exclusion.charAt(0).toUpperCase() + v.exclusion.slice(1);
  if (v.diferencia == null) return 'Sin valorar';
  if (v.sospechosa) return 'Demasiado barata: revisar';
  if (Math.abs(v.diferencia) < 0.02) return 'En su valor';
  return `${pct(Math.abs(v.diferencia))} por ${v.diferencia < 0 ? 'debajo' : 'encima'}`;
}

/** «Baja un 4,1 %, a 355.000 €: Brújula, 3 hab., 80 m². 11 % por debajo de su valor.» */
export function textoDeCambio({ v, que, antes }) {
  const piso = `${nombreDeVivienda(v)}, ${rasgosDeVivienda(v).replace(', planta sin indicar', '')}`;
  if (que === 'retirada') return `Se ha retirado uno que te interesa: ${piso}, a ${eur(v.precio)}.`;
  const entrada = que === 'baja' ? `Baja un ${pct(1 - v.precio / antes, 1)}, a` : { sale: 'Sale a', aparece: 'En venta por', vuelve: 'Vuelve a salir a' }[que];
  const diferencia = v.valor && !v.sospechosa && !v.exclusion ? textoDiferencia(v) : '';
  return `${entrada} ${eur(v.precio)}: ${piso}.${diferencia && ` ${diferencia}${diferencia.includes(' por ') ? ' de su valor' : ''}.`}`;
}

/** Color de una vivienda en el mapa y en la lista. */
export function colorDeVivienda(v) {
  const d = v.diferencia;
  if (v.exclusion || d == null || Math.abs(d) < 0.1) return 'var(--n0)';
  if (d < 0) return d <= -0.22 ? 'var(--b2)' : 'var(--b1)';
  return d >= 0.22 ? 'var(--r2)' : 'var(--r1)';
}

export function textoDeSenal(s) {
  if (s.tipo === 'tiempo') return `lleva ${s.minimo ? 'al menos ' : ''}${num(s.dias)} días ${s.estimada ? 'desde que se creó su anuncio' : 'en venta'}`;
  if (s.tipo === 'rebaja') return `ya ha bajado un ${pct(s.rebaja)}`;
  return `se ha anunciado ${s.veces} veces`;
}

export const M2_PATRON = M2_REFERENCIA;
