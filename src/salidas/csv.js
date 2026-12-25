import { COLUMNAS } from '../nucleo/eventos.js';

/** CSV con comas y comillas dobles (RFC 4180). La marca inicial hace que Excel lea bien los acentos. */
export function escribirCsv(filas, columnas = COLUMNAS) {
  const celda = (x) => {
    const s = x == null ? '' : String(x);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [columnas.join(',')].concat(filas.map((f) => columnas.map((c) => celda(f[c])).join(',')));
  return `\ufeff${lineas.join('\n')}\n`;
}

/** CSV -> tabla de cadenas. Admite comas o puntos y coma, que es lo que exporta Excel en español. */
export function leerCsv(texto) {
  const s = texto.replace(/^\ufeff/, '');
  const primera = s.slice(0, (s.indexOf('\n') + 1 || s.length + 1) - 1);
  const separador = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ',';
  const tabla = [];
  let fila = [];
  let celda = '';
  let entreComillas = false;
  const cerrarFila = () => {
    fila.push(celda);
    if (fila.length > 1 || fila[0]) tabla.push(fila);
    fila = [];
    celda = '';
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (entreComillas) {
      if (c !== '"') celda += c;
      else if (s[i + 1] === '"') {
        celda += '"';
        i++;
      } else entreComillas = false;
    } else if (c === '"') entreComillas = true;
    else if (c === separador) {
      fila.push(celda);
      celda = '';
    } else if (c === '\n') cerrarFila();
    else if (c !== '\r') celda += c;
  }
  if (celda || fila.length) cerrarFila();
  return tabla;
}
