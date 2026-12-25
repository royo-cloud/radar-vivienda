import { sinTildes } from '../nucleo/texto.js';
import { conParametros } from './consultas.js';

/**
 * Índice de Precios de Vivienda del INE (tabla 80270), por comunidad autónoma.
 * Reutilización libre citando la fuente.
 */
const TABLA = 'https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/80270';

/** Índice trimestral de la vivienda de segunda mano, del más antiguo al más reciente. */
export function* indiceDePrecios(nombreIne, trimestres = 24) {
  const series = yield conParametros(TABLA, { nult: trimestres });
  const buscado = sinTildes(`${nombreIne}. Vivienda segunda mano. Índice.`);
  const serie = (series || []).find((s) => sinTildes(s.Nombre).trim() === buscado);
  if (!serie) return [];
  return serie.Data.filter((d) => d.Valor != null)
    .sort((a, b) => a.Anyo - b.Anyo || a.FK_Periodo - b.FK_Periodo)
    .map((d) => d.Valor);
}
