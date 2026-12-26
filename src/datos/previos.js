/**
 * Lo que cambia el precio de un piso según cómo es, antes de haber visto ninguno de la zona:
 * media de Madrid, Barcelona y Valencia, medida con 147.536 inmuebles de 2018. Archivo
 * generado por herramientas/idealista18/previos.js: no lo edites a mano.
 *
 * Son efectos sobre el logaritmo del €/m². Calculados a partir de idealista18 (Rey-Blanco, Arbués,
 * López y Páez, 2024, https://doi.org/10.1177/23998083241242844), base de datos con licencia ODbL 1.0.
 */
export const PREVIOS = {
  tamano: -0.225, // Madrid -0.220, Barcelona -0.153, Valencia -0.302
  tamano2: 0.122, // Madrid 0.103, Barcelona 0.063, Valencia 0.200
  sotano: -0.261, // Madrid -0.343, Barcelona -0.384, Valencia -0.056
  bajo: -0.161, // Madrid -0.191, Barcelona -0.160, Valencia -0.132
  sinAscensor: -0.179, // Madrid -0.162, Barcelona -0.109, Valencia -0.267
  alta: 0.056, // Madrid 0.059, Barcelona 0.042, Valencia 0.068
  interior: -0.075, // Madrid -0.050, Barcelona -0.071, Valencia -0.105
  porReformar: -0.152, // Madrid -0.127, Barcelona -0.137, Valencia -0.192
  obraNueva: 0.215, // Madrid 0.153, Barcelona 0.267, Valencia 0.226
  garaje: 0.146, // Madrid 0.133, Barcelona 0.107, Valencia 0.200
};
