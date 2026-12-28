/** ¿Es «v1.10.0» posterior a «1.9.3»? */
export function esPosterior(etiqueta, actual) {
  const [a, b] = [etiqueta, actual].map((v) => String(v).replace(/^v/, '').split('.').map(Number));
  if (![a, b].every((v) => v.length === 3 && v.every(Number.isInteger))) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
