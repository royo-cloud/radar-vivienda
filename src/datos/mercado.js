/**
 * Cómo se mueve la oferta, según lo que publica idealista cada trimestre y recoge la prensa.
 * Es el punto de partida de los pronósticos: el histórico de cada zona lo corrige en cuanto
 * tiene rebajas que contar. Fuentes, una a una, en docs/fuentes.md.
 */
export const MERCADO = {
  /**
   * Parte de los anuncios publicados en un trimestre que bajaron de precio: media de los tres
   * primeros de 2026. Madrid, 20, 24 y 16 %; Barcelona, 21, 23 y 15 %; España, 14, 16 y 11 %.
   */
  rebajan: { madrid: 0.2, barcelona: 0.2, resto: 0.14 },
  /** Lo que baja el que baja, sobre el precio de salida: entre el 6 y el 7 % los tres trimestres. */
  rebajaMedia: 0.06,
  /** De cada cien viviendas vendidas en el tercer trimestre de 2026, las que seguían anunciadas a los tantos días. */
  permanencia: [[0, 1], [7, 0.92], [30, 0.74], [91, 0.49], [365, 0.11]],
};
