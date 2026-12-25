/** Utilidades de texto y números tal como los escriben los portales. */

export function sinTildes(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Los correos mezclan «355.000 €» y «349,000€»: ambos separadores son de millar. */
export function numero(s) {
  if (s == null) return null;
  return Number(
    String(s)
      .replace(/[.,](?=\d{3}(\D|$))/g, '')
      .replace(',', '.'),
  );
}

const sinUnidades = (s) => String(s == null ? '' : s).replace(/[\s€%]|m²/g, '');
const numeroONulo = (t) => (t === '' || Number.isNaN(Number(t)) ? null : Number(t));

/** Lo que escribe una persona en un formulario: «4.852», «4852,5 €», «250.000». */
export function numeroEscrito(s) {
  const t = sinUnidades(s);
  return numeroONulo(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[.,](?=\d{3}(\D|$))/g, ''));
}

/** Un porcentaje no lleva millares: «3,125 %» son tres y pico, no tres mil. */
export function porcentajeEscrito(s) {
  return numeroONulo(sinUnidades(s).replace(',', '.'));
}

/** «L'Eixample, Barcelona» -> «l-eixample-barcelona» */
export function identificador(s) {
  return sinTildes(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function mismoTexto(a, b) {
  return sinTildes(a) === sinTildes(b);
}

/** «sí», una casilla marcada o su texto en una hoja en español. */
export function esSi(x) {
  return x === true || /^(s[ií]?|true|verdadero|x|1)$/i.test(String(x == null ? '' : x).trim());
}

export function escaparHtml(s) {
  const mapa = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => mapa[c]);
}
