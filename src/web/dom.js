import { escaparHtml } from '../nucleo/texto.js';

/** Acceso al documento. Todo texto que venga de un correo pasa por `esc` antes de pintarse. */

export const $ = (id) => document.getElementById(id);
export const esc = escaparHtml;

/**
 * Tabla HTML. `alineacion` lleva una letra por columna: 'n' para números.
 * Las celdas ya vienen como HTML; quien llama escapa los datos externos.
 */
export function tabla(cabecera, filas, alineacion = '', clase = '') {
  const c = (i) => (alineacion[i] === 'n' ? ' class="num"' : '');
  const thead = cabecera.some(Boolean) ? `<thead><tr>${cabecera.map((h, i) => (h ? `<th scope="col"${c(i)}>${h}</th>` : '<td></td>')).join('')}</tr></thead>` : '';
  const tbody = filas.map((f) => `<tr${f.clase ? ` class="${f.clase}"` : ''}>${(f.celdas || f).map((x, i) => `<td${c(i)}>${x}</td>`).join('')}</tr>`);
  // Las anchas se desplazan en el móvil: con tabindex también se puede con el teclado
  const desplazable = cabecera.length > 3 ? ' tabindex="0" role="group" aria-label="Tabla"' : '';
  return `<div class="scroll"${desplazable}><table${clase ? ` class="${clase}"` : ''}>${thead}<tbody>${tbody.join('')}</tbody></table></div>`;
}

export const enlaceInterno = (clave, texto) => `<a href="#mapa" data-abrir="${esc(clave)}">${texto}</a>`;
export const etiqueta = (texto, aviso) => `<span class="tag${aviso ? ' aviso' : ''}">${esc(texto)}</span>`;

/** Valor de un campo de formulario por su id. */
export function valorDe(id) {
  const e = $(id);
  return e.type === 'checkbox' ? e.checked : e.value;
}

export function ponerValor(id, valor) {
  const e = $(id);
  if (!e || valor === undefined) return;
  if (e.type === 'checkbox') e.checked = Boolean(valor);
  else e.value = valor == null ? '' : valor;
}
