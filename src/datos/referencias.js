/**
 * Valores de partida de los datos externos de una zona. Todos se pueden cambiar
 * en la aplicación; las fuentes están en docs/fuentes.md.
 */
export const REFERENCIAS_POR_DEFECTO = {
  /** Rebaja media entre el primer precio pedido y el de venta: 6,2 % en 2025 (Grupo Tecnocasa y UPF). */
  negociacion: 0.062,
  /** Notaría, registro y gestoría, en euros. Orientativo. */
  gastos: 1600,
  /** Coste de construcción sin suelo, €/m²: 1.323 en septiembre de 2025 (Sociedad de Tasación, citado por OCU). */
  costeConstruccion: 1323,
  /** Parte del alquiler que se va en comunidad, IBI, seguro, reparaciones y meses vacíos. Supuesto. */
  gastosAlquiler: 0.25,
};
