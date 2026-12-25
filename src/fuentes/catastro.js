import { conParametros } from './consultas.js';

/**
 * Servicios libres del Catastro. Acotan en qué portal puede estar un piso cuando
 * el anuncio solo da la calle: se comparan sus metros y su planta con los de
 * cada vivienda del edificio. No cubren País Vasco ni Navarra, con catastro foral.
 */
const API = 'https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/COVCCallejero.svc/json';

/** Comunidades con catastro propio (códigos del INE). */
export const CATASTRO_FORAL = ['15', '16'];

const SIGLAS = {
  CALLE: 'CL', AVENIDA: 'AV', PLAZA: 'PZ', PASEO: 'PS', GLORIETA: 'GL', TRAVESIA: 'TR', RONDA: 'RD', CAMINO: 'CM',
  CARRETERA: 'CR', PASAJE: 'PJ', RAMBLA: 'RB', CARRER: 'CL', AVINGUDA: 'AV', PLACA: 'PZ', PASSEIG: 'PS', PASSATGE: 'PJ',
  RUA: 'CL', PRAZA: 'PZ', URBANIZACION: 'UR', VIA: 'VI', COSTANILLA: 'CT', CUESTA: 'CU', PARQUE: 'PQ',
};

const MARGEN_DE_METROS = 0.15;
/** Cuántos números seguidos sin edificio hacen pensar que la calle se ha acabado. */
const NUMEROS_VACIOS = 12;
/** Una avenida puede pasar de mil: en algún sitio hay que parar. */
export const ULTIMO_NUMERO = 200;

/**
 * Viviendas de un edificio a partir de su referencia de parcela (14 caracteres).
 *
 * @returns {Generator<string, Finca[], any>}
 * @typedef {{referencia: string, escalera: string, planta: string, puerta: string, m2: number, anio: number|null}} Finca
 */
export function* fincasDeParcela(referencia) {
  const r = yield conParametros(`${API}/Consulta_DNPRC`, { RefCat: referencia });
  return leerFincas(r && r.consulta_dnprcResult);
}

/** Viviendas de un portal: calle con su nombre oficial y número. */
export function* fincasDePortal({ provincia, municipio, via, numero }) {
  const [tipo, ...resto] = via.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(' ');
  const sigla = SIGLAS[tipo];
  const parametros = {
    Provincia: provincia.toUpperCase(), Municipio: municipio.toUpperCase(), Sigla: sigla || 'CL',
    Calle: (sigla ? resto : [tipo, ...resto]).join(' '), Numero: numero, Bloque: '', Escalera: '', Planta: '', Puerta: '',
  };
  const r = yield conParametros(`${API}/Consulta_DNPLOC`, parametros);
  return leerFincas(r && r.consulta_dnplocResult);
}

/**
 * Recorre los números de una calle. Se detiene al encontrar muchos seguidos sin edificio.
 *
 * @param {{provincia: string, municipio: string, via: string}} calle
 * @param {(hecho: number) => void} [avisar] progreso
 */
export function* fincasDeCalle({ provincia, municipio, via }, avisar) {
  const portales = {};
  let vacios = 0;
  for (let numero = 1; numero <= ULTIMO_NUMERO && vacios < NUMEROS_VACIOS; numero++) {
    const fincas = yield* fincasDePortal({ provincia, municipio, via, numero });
    if (fincas.length) portales[numero] = fincas;
    vacios = fincas.length ? 0 : vacios + 1;
    if (avisar) avisar(numero);
  }
  return portales;
}

function leerFincas(resultado) {
  const lista = resultado && resultado.lrcdnp && resultado.lrcdnp.rcdnp;
  const unica = resultado && resultado.bico && resultado.bico.bi; // edificio con una sola finca
  const fincas = lista ? [].concat(lista) : unica ? [unica] : [];
  return fincas
    .map((f) => {
      const datos = f.debi || (f.dt && f.dt.debi) || {};
      const urbana = (((f.dt || {}).locs || {}).lous || {}).lourb || {};
      const interior = urbana.loint || {};
      const rc = f.rc || (f.idbi && f.idbi.rc) || {};
      return {
        uso: datos.luso || '',
        referencia: ['pc1', 'pc2', 'car', 'cc1', 'cc2'].map((k) => rc[k] || '').join(''),
        escalera: interior.es || '', planta: interior.pt || '', puerta: interior.pu || '',
        m2: Number(datos.sfc) || 0,
        anio: Number(datos.ant) || null,
      };
    })
    .filter((f) => /residencial/i.test(f.uso) && f.m2 > 0)
    .map(({ uso, ...f }) => f);
}

/** Planta del Catastro -> número: BJ, 00 y PB son bajos; EN, entreplanta; SS, sótano. */
export function leerPlanta(codigo) {
  const c = String(codigo).trim().toUpperCase();
  if (/^(BJ|0?0|B|BA|PB)$/.test(c)) return 0;
  if (/^(EN|EP|PR)$/.test(c)) return 0.5;
  if (/^(SM|SS|ST|S|-1|-2|SO)$/.test(c)) return -1;
  return /^\d+$/.test(c) ? Number(c) : null;
}

/**
 * Portales de la calle con alguna vivienda que encaje en metros (±15 %) y planta
 * (±1), del más parecido al menos. Son candidatos: no confirman nada.
 */
export function portalesCompatibles(vivienda, portales) {
  return Object.keys(portales)
    .map((numero) => {
      let mejor = null;
      for (const finca of portales[numero]) {
        const planta = leerPlanta(finca.planta);
        const deplanta = vivienda.planta == null || planta == null ? 0.5 : Math.abs(planta - vivienda.planta);
        const deMetros = Math.abs(finca.m2 - vivienda.m2) / vivienda.m2;
        if (deplanta > 1 || deMetros > MARGEN_DE_METROS) continue;
        const distancia = deMetros + 0.12 * deplanta;
        if (!mejor || distancia < mejor.distancia) mejor = { numero: Number(numero), finca, distancia };
      }
      return mejor;
    })
    .filter(Boolean)
    .sort((a, b) => a.distancia - b.distancia);
}
