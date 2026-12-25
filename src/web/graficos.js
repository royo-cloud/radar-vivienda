import { num } from './formato.js';

/** Gráficos SVG sin librerías. Cada función escribe dentro de un <svg> ya colocado. */

/** Ancho de una letra de los ejes, en píxeles, con algo de aire. */
const LETRA = 7;

/**
 * Dibuja los ejes y deja que `dibujar(X, Y)` pinte los datos con las escalas. Sin
 * `marcasX`, el eje horizontal lleva tres: principio, mitad y final.
 *
 * @param {SVGElement} svg
 * @param {{x: number[], y: number[], textoX: Function, textoY: Function, marcasX?: number[]}} opciones
 */
export function graficoConEjes(svg, { x, y, textoX, textoY, marcasX }, dibujar) {
  const ancho = svg.clientWidth || 420;
  const alto = svg.clientHeight || 260;
  const margen = { izquierda: 68, derecha: 12, arriba: 14, abajo: 26 };
  const X = (v) => redondo(margen.izquierda + ((v - x[0]) / (x[1] - x[0])) * (ancho - margen.izquierda - margen.derecha));
  const Y = (v) => redondo(alto - margen.abajo - ((v - y[0]) / (y[1] - y[0])) * (alto - margen.arriba - margen.abajo));

  const paso = pasoLegible((y[1] - y[0]) / 4);
  let fondo = '';
  for (let v = Math.ceil(y[0] / paso) * paso; v <= y[1] + 1e-9; v += paso) {
    fondo += `<line x1="${margen.izquierda}" x2="${ancho - margen.derecha}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/>`;
    fondo += `<text x="${margen.izquierda - 8}" y="${Y(v) + 4}" text-anchor="end">${textoY(v)}</text>`;
  }
  const marcas = marcasX || [x[0], (x[0] + x[1]) / 2, x[1]];
  let ocupado = -Infinity;
  marcas.forEach((v, i) => {
    const ancla = marcasX ? 'middle' : i === 0 ? 'start' : i === marcas.length - 1 ? 'end' : 'middle';
    const texto = textoX(v);
    // Si la anterior no deja sitio, esta se queda sin nombre
    const mitad = (texto.length * LETRA) / 2;
    if (marcasX && X(v) - mitad < ocupado) return;
    ocupado = X(v) + mitad;
    fondo += `<text x="${X(v)}" y="${alto - 6}" text-anchor="${ancla}">${texto}</text>`;
  });
  svg.setAttribute('viewBox', `0 0 ${ancho} ${alto}`);
  svg.innerHTML = fondo + dibujar(X, Y);
}

const redondo = (v) => Math.round(v * 10) / 10;

/** 1, 2, 2,5, 5 o 10 por una potencia de diez. */
function pasoLegible(minimo) {
  const magnitud = 10 ** Math.floor(Math.log10(minimo));
  return [1, 2, 2.5, 5, 10].map((m) => m * magnitud).find((p) => p >= minimo) || minimo;
}

/** Límites del eje con algo de aire arriba y abajo. */
export function limites(valores) {
  const [min, max] = [Math.min(...valores), Math.max(...valores)];
  const aire = Math.max((max - min) * 0.18, max * 0.03);
  return [min - aire, max + aire];
}

export const linea = (puntos, color, extra = '') =>
  `<path d="M${puntos.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${color}" stroke-width="2" ${extra}/>`;

export const punto = (x, y, color, ayuda, r = 5) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="var(--bg)" stroke-width="2" data-ayuda="${ayuda}"/>`;

/**
 * Barras horizontales con su valor al final.
 *
 * @param {{nombre: string, valor: number, texto?: string, color?: string}[]} filas `nombre` y `texto` son HTML
 */
export function barras(filas) {
  const maximo = Math.max(...filas.map((f) => f.valor));
  return `<div class="barras">${filas
    .map(
      (f) =>
        `<div><span>${f.nombre}</span><span class="pista"><i style="width:${(f.valor / maximo) * 100}%;background:${f.color || 'var(--s1)'}"></i></span><b>${f.texto || num(f.valor)}</b></div>`,
    )
    .join('')}</div>`;
}

/** Franja con el rango de un valor, el valor central y, si se da, el precio que se pide. */
export function franja({ minimo, valor, maximo, precio, texto }) {
  const desde = Math.min(minimo, precio || minimo) * 0.96;
  const hasta = Math.max(maximo, precio || maximo) * 1.04;
  const x = (v) => `${((v - desde) / (hasta - desde)) * 100}%`;
  return `<div class="franja" role="img" aria-label="Rango de ${texto(minimo)} a ${texto(maximo)}, valor ${texto(valor)}${precio ? `, piden ${texto(precio)}` : ''}">
    <i class="rango" style="left:${x(minimo)};right:calc(100% - ${x(maximo)})"></i>
    <i class="centro" style="left:${x(valor)}"></i>${precio ? `<i class="pedido" style="left:${x(precio)}"></i><small class="piden" style="left:${x(precio)}">piden</small>` : ''}
    <small style="left:${x(minimo)}">${texto(minimo)}</small><small class="fin" style="right:calc(100% - ${x(maximo)})">${texto(maximo)}</small></div>`;
}
