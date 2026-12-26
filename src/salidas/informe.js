import { TESTIGOS_MINIMOS } from '../nucleo/tasacion/comparacion.js';
import { escaparHtml } from '../nucleo/texto.js';

/**
 * Avisos de una valoración, con la lógica de los condicionantes y advertencias
 * de la Orden ECO/805/2003: qué habría que comprobar antes de fiarse del número.
 *
 * @param {import('../nucleo/tipos.js').Rasgos & {punto?: any}} vivienda
 * @param {import('../nucleo/tipos.js').Valoracion|null} valor
 * @returns {{titulo: string, texto: string}[]}
 */
export function advertencias(vivienda, valor, { esManual = false, sinTestigos = false } = {}) {
  const lista = [];
  const anadir = (condicion, titulo, texto) => condicion && lista.push({ titulo, texto });
  const testigos = valor && valor.comparacion ? valor.comparacion.validos : 0;
  anadir(sinTestigos, 'Sin testigos', `Sale del precio del barrio, no de pisos concretos. Una tasación compara con al menos ${TESTIGOS_MINIMOS} (ECO, art. 21).`);
  anadir(!sinTestigos && testigos < TESTIGOS_MINIMOS, 'Pocos testigos', `Una tasación exige al menos ${TESTIGOS_MINIMOS} (ECO, art. 21); aquí los válidos son ${testigos}.`);
  anadir(valor && valor.nivel === 'baja', 'Fiabilidad baja', 'La vivienda se parece poco a las que hay en venta. Toma el rango, no el valor central.');
  anadir(/O/.test(vivienda.marcas || ''), 'Ocupada', 'El anuncio lo da a entender. Sin posesión, el valor de comparación no sirve.');
  anadir(/A/.test(vivienda.marcas || ''), 'Alquilada', 'Una tasación se condiciona a ver el contrato y se limita por la renta (ECO, arts. 10 y 45).');
  anadir(/N/.test(vivienda.marcas || ''), 'Nuda propiedad', 'Se vende sin el uso. Se valora con la edad del usufructuario, no por comparación.');
  anadir(/C/.test(vivienda.marcas || ''), 'Obra nueva', 'No tributa por ITP, sino por IVA y AJD, y se compara con otras promociones.');
  anadir(vivienda.asc === 0 && vivienda.planta >= 3, 'Sin ascensor', 'Comprueba si la comunidad ha aprobado instalarlo y quién lo paga.');
  anadir(!esManual && vivienda.punto && !vivienda.punto.exacto, 'Portal sin confirmar', 'Se ha situado en su calle, no en su portal.');
  lista.push(
    { titulo: 'Metros', texto: 'Los portales suelen dar metros construidos. La norma prioriza la superficie útil comprobada (ECO, arts. 4 y 71): mídela o pide la nota simple y la ficha catastral.' },
    { titulo: 'Valor de referencia', texto: 'Consúltalo gratis en la Sede del Catastro. Si supera al precio, el ITP se paga por él. No se usa en País Vasco ni en Navarra.' },
    { titulo: 'Estado', texto: 'Nadie ha visitado la vivienda ni el edificio: instalaciones, derramas, inspección técnica y certificado energético pueden mover el valor.' },
  );
  return lista;
}

/**
 * Informe imprimible de una valoración. Lleva a la vista, y en cada página, que
 * no es una tasación oficial ni sirve para pedir una hipoteca.
 *
 * @param {import('../nucleo/tipos.js').Informe} d datos ya formateados como texto; este módulo no calcula nada
 */
export function informeHtml(d) {
  const e = escaparHtml;
  const filas = (lista) => lista.map(([a, b]) => `<tr><th>${e(a)}</th><td>${e(b)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Estimación de valor: ${e(d.titulo)}</title><style>
  @page{size:A4;margin:16mm 14mm}*{box-sizing:border-box}
  body{font:12pt/1.45 system-ui,sans-serif;color:#17201c;max-width:190mm;margin:0 auto;padding:8mm 4mm}
  h1{font-size:20pt;line-height:1.15;margin:0 0 2mm}h2{font-size:13pt;margin:7mm 0 2mm;break-after:avoid}p{margin:0 0 2mm}
  .no-oficial{border:1.5pt solid #a4262c;color:#7d1a20;padding:2.5mm 3.5mm;margin-bottom:6mm;font-weight:600}
  .valor{font-size:24pt;font-weight:700;margin:1mm 0}table{border-collapse:collapse;width:100%;font-size:10pt}th,td{text-align:left;padding:1.4mm 2mm 1.4mm 0;border-bottom:.4pt solid #c9d1cc;vertical-align:top;font-variant-numeric:tabular-nums}
  thead th{font-weight:600;color:#56625c}.datos th{width:52mm;font-weight:400;color:#56625c}.testigos{font-size:8.5pt}.testigos td+td,.testigos th+th{text-align:right}.testigos .fuera{color:#8d9691;text-decoration:line-through}
  tr{break-inside:avoid}footer{margin-top:7mm;font-size:9pt;color:#56625c}
  .marca{font-size:8.5pt;color:#7d1a20;text-align:center;margin:0}@media screen{.marca{display:none}}@media print{body{padding-bottom:12mm}.marca{position:fixed;bottom:0;left:0;right:0}}</style></head><body>
  <p class="no-oficial">Estimación orientativa hecha con ${e(d.origen)}. No es una tasación oficial (Orden ECO/805/2003), no la firma un tasador y no sirve para pedir una hipoteca.</p>
  <h1>${e(d.titulo)}</h1><p>${e(d.subtitulo)}</p>
  <h2>Valor estimado</h2><p class="valor">${e(d.valor)}</p><p>${e(d.rango)}</p>
  <h2>La vivienda</h2><table class="datos">${filas(d.vivienda)}</table>
  <h2>${e(d.apartado)}</h2><p>${e(d.explicacion)}</p>
  <table class="testigos"><thead><tr>${d.columnas.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead><tbody>${d.testigos
    .map((t) => `<tr${t.anormal ? ' class="fuera"' : ''}>${t.celdas.map((c) => `<td>${e(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>
  <h2>Contraste con otros métodos</h2><table class="datos">${filas(d.metodos)}</table>
  <h2>Qué comprobar</h2><table class="datos">${filas(d.advertencias)}</table>
  <h2>Calidad del modelo en esta zona</h2><table class="datos">${filas(d.calidad)}</table>
  <footer>${e(d.pie)}</footer><p class="marca">Estimación orientativa con ${e(d.origen)}. No es una tasación oficial.</p></body></html>`;
}
