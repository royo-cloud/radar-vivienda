/**
 * Encuadre de un mapa SVG: se acerca con botones y se arrastra con el dedo o con el
 * ratón. No sabe qué hay dibujado; avisa cuando conviene volver a pintar.
 */

const MARGEN = 1.12;
/** Por debajo de estos píxeles, un arrastre es una pulsación con mal pulso. */
const HOLGURA = 5;

/**
 * @param {SVGElement} svg
 * @param {() => void} pintar se llama al soltar o al cambiar de escala
 */
export function crearLienzo(svg, pintar) {
  let vista = null;
  let inicial = null;
  let arrastre = null;

  const encuadrar = () => svg.setAttribute('viewBox', [vista.x, vista.y, vista.w, vista.h].join(' '));

  svg.addEventListener('pointerdown', (e) => {
    if (vista) arrastre = { x: e.clientX, y: e.clientY, vista: { ...vista }, movido: 0 };
  });
  addEventListener('pointermove', (e) => {
    if (!arrastre || !vista) return;
    const escala = vista.w / svg.clientWidth;
    const [dx, dy] = [e.clientX - arrastre.x, e.clientY - arrastre.y];
    arrastre.movido = Math.max(arrastre.movido, Math.hypot(dx, dy));
    if (arrastre.movido <= HOLGURA) return;
    Object.assign(vista, { x: arrastre.vista.x - dx * escala, y: arrastre.vista.y - dy * escala });
    encuadrar();
  });
  addEventListener('pointerup', () => {
    if (arrastre && arrastre.movido > HOLGURA) pintar();
    // El clic llega después de soltar: hasta entonces hay que saber si era un arrastre
    setTimeout(() => {
      arrastre = null;
    });
  });

  return {
    /** Rectángulo visible en metros, o null si no hay nada que encuadrar. */
    vista: () => vista,
    pixel: () => vista.w / svg.clientWidth,
    arrastrando: () => Boolean(arrastre && arrastre.movido > HOLGURA),
    olvidar() {
      vista = null;
    },
    /** Encuadra unos puntos, con aire alrededor. Solo si no había ya un encuadre. */
    encajar(puntos) {
      if (!vista && puntos && puntos.length) {
        const proporcion = svg.clientWidth / Math.max(1, svg.clientHeight);
        const [x0, x1] = [Math.min(...puntos.map((p) => p.x)), Math.max(...puntos.map((p) => p.x))];
        const [y0, y1] = [Math.min(...puntos.map((p) => p.y)), Math.max(...puntos.map((p) => p.y))];
        let [w, h] = [(x1 - x0) * MARGEN, (y1 - y0) * MARGEN];
        if (w / h < proporcion) w = h * proporcion;
        else h = w / proporcion;
        vista = { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
        inicial = { ...vista };
      }
      if (vista) encuadrar();
      return vista;
    },
    escalar(k) {
      if (!vista) return;
      const w = Math.min(inicial.w * 1.3, Math.max(inicial.w / 9, vista.w * k));
      const f = w / vista.w;
      vista = { x: vista.x + (vista.w * (1 - f)) / 2, y: vista.y + (vista.h * (1 - f)) / 2, w, h: vista.h * f };
      pintar();
    },
  };
}

/** Línea de puntos -> atributo `d` de un trazo. */
export const trazo = (linea) => `M${linea.map((p) => `${p.x.toFixed(0)} ${p.y.toFixed(0)}`).join('L')}`;

/**
 * Reparte rótulos sin que se pisen ni se salgan. Los primeros de la lista tienen preferencia.
 *
 * @template T
 * @param {(T & {texto: string, centro: {x: number, y: number}, cabe: number, fijo?: boolean})[]} rotulos `cabe`: metros de los que dispone
 * @param {{x: number, y: number, w: number, h: number}} vista
 * @param {number} px metros por píxel
 */
export function repartirRotulos(rotulos, vista, px) {
  const puestos = [];
  return rotulos.filter(({ texto, centro, cabe, fijo }) => {
    const ancho = texto.length * 6.6 * px;
    const caja = [centro.x - ancho / 2, centro.y - 8 * px, centro.x + ancho / 2, centro.y + 8 * px];
    const fuera = caja[0] < vista.x || caja[2] > vista.x + vista.w || caja[1] < vista.y || caja[3] > vista.y + vista.h;
    const pisa = puestos.some((q) => caja[0] < q[2] && caja[2] > q[0] && caja[1] < q[3] && caja[3] > q[1]);
    if ((!fijo && cabe < ancho * 0.7) || fuera || pisa) return false;
    puestos.push(caja);
    return true;
  });
}

/** Rótulo de un mapa: siempre del mismo tamaño en pantalla, se acerque lo que se acerque. */
export const rotulo = (texto, { x, y }, px) =>
  `<text x="${x.toFixed(1)}" y="${(y + 4 * px).toFixed(1)}" text-anchor="middle" style="font-size:${12 * px}px;stroke-width:${3 * px}px">${texto}</text>`;
