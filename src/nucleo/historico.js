import { mismaCalle, normalizarCalle, precisionDeCalle } from './calles.js';
import { comparar } from './fechas.js';

const MARCAS_VALIDAS = /[^RONASCV]/g;

const numeroONulo = (s) => (s === '' || s == null || Number.isNaN(Number(s)) ? null : Number(s));
const textoONulo = (s) => (s == null || s === '' ? null : String(s));

/** Los identificadores de dos portales podrían coincidir: los que no son de idealista llevan prefijo. */
export function claveAnuncio(portal, id) {
  return (portal === 'i' ? '' : portal.toUpperCase()) + id;
}

/**
 * Reconstruye los anuncios a partir de las filas del histórico, sin duplicar
 * avisos aunque el mismo correo se haya importado por dos vías.
 *
 * @param {import('./tipos.js').Fila[]} filas
 * @returns {{anuncios: import('./tipos.js').Anuncio[], eventos: number, sinAsignar: number}}
 */
export function construirHistorico(filas) {
  const porClave = new Map();
  const sueltas = [];
  let eventos = 0;

  const enOrden = filas.slice().sort((a, b) => comparar(String(a.fecha), String(b.fecha)));
  for (const fila of enOrden) {
    if (!/^\d{4}-\d\d-\d\d/.test(fila.fecha) || !numeroONulo(fila.precio)) continue;
    const { evento, rasgos } = separar(fila);
    const id = String(fila.id == null ? '' : fila.id).replace(/\D/g, '');
    if (!id) {
      sueltas.push({ evento, rasgos });
      continue;
    }
    const clave = claveAnuncio(rasgos.portal, id);
    const anuncio = porClave.get(clave);
    if (!anuncio) porClave.set(clave, { id: clave, ev: [], ...rasgos, calle: normalizarCalle(rasgos.dir) });
    else completar(anuncio, rasgos);
    if (anadirEvento(porClave.get(clave), evento)) eventos++;
  }

  const anuncios = [...porClave.values()];
  let sinAsignar = 0;
  for (const { evento, rasgos } of sueltas) {
    const resultado = asignarSuelta(anuncios, evento, rasgos);
    if (resultado === 'asignada') eventos++;
    if (resultado === 'huerfana') sinAsignar++;
  }
  return { anuncios, eventos, sinAsignar };
}

function separar(fila) {
  return {
    evento: {
      f: String(fila.fecha).slice(0, 10),
      h: String(fila.fecha),
      t: /^[npvxr]$/.test(fila.tipo) ? fila.tipo : 'v',
      p: numeroONulo(fila.precio),
      a: numeroONulo(fila.antes),
    },
    rasgos: {
      portal: textoONulo(fila.portal) || 'i',
      clase: textoONulo(fila.clase) || 'Piso',
      dir: textoONulo(fila.dir),
      barrio: textoONulo(fila.barrio),
      municipio: textoONulo(fila.municipio),
      hab: numeroONulo(fila.hab),
      m2: numeroONulo(fila.m2),
      planta: numeroONulo(fila.planta),
      ext: numeroONulo(fila.ext),
      asc: numeroONulo(fila.asc),
      garaje: numeroONulo(fila.garaje),
      banos: numeroONulo(fila.banos),
      ruta: textoONulo(fila.ruta),
      marcas: String(fila.marcas || '').replace(MARCAS_VALIDAS, ''),
    },
  };
}

/** Los avisos posteriores mandan; las marcas («a reformar», «ocupado»…) se acumulan. */
function completar(anuncio, { marcas, dir, ...rasgos }) {
  for (const c of Object.keys(rasgos)) if (rasgos[c] != null) anuncio[c] = rasgos[c];
  anuncio.marcas = [...new Set((anuncio.marcas + marcas).split(''))].join('');
  const nueva = normalizarCalle(dir);
  const { calle } = anuncio;
  // «Calle Mayor» a secas no borra el número que dio un aviso anterior
  if (!dir || (calle && nueva && mismaCalle(calle, nueva) && precisionDeCalle(nueva) < precisionDeCalle(calle))) return;
  Object.assign(anuncio, { dir, calle: nueva });
}

function anadirEvento(anuncio, e) {
  if (anuncio.ev.some((z) => z.f === e.f && z.p === e.p && (z.t === e.t || e.t === 'v'))) return false;
  anuncio.ev.push(e);
  return true;
}

/**
 * «Uno de tus favoritos ya no está publicado» llega sin enlace ni identificador.
 * Se asigna al anuncio que coincide en barrio, metros, habitaciones, planta,
 * calle y precio; si hay varios, al que se vio más recientemente.
 */
function asignarSuelta(anuncios, e, r) {
  const calle = normalizarCalle(r.dir);
  let posibles = anuncios.filter(
    (a) =>
      a.portal === r.portal &&
      a.barrio === r.barrio &&
      a.m2 === r.m2 &&
      a.hab === r.hab &&
      (a.planta == null || r.planta == null || a.planta === r.planta) &&
      (!calle || !a.calle || mismaCalle(a.calle, calle)) &&
      a.ev.some((z) => z.p === e.p && z.f <= e.f),
  );
  if (!posibles.length) return 'huerfana';
  if (posibles.some((a) => a.ev.some((z) => z.t === 'x' && z.f === e.f && z.p === e.p))) return 'repetida';
  // Si se retira y se republica el mismo día, la retirada es del anuncio anterior
  const previos = posibles.filter((a) => a.ev.some((z) => z.f < e.f));
  if (previos.length) posibles = previos;
  const ultimaVez = (a) => a.ev.reduce((m, z) => (z.f > m ? z.f : m), '');
  posibles.sort((a, b) => (ultimaVez(a) < ultimaVez(b) ? 1 : -1));
  posibles[0].ev.push(e);
  return 'asignada';
}
