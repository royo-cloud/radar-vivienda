# Fuentes de datos

Todo lo que el Radar consulta fuera de tu correo, qué se le envía y con qué permiso.

| Fuente | Para qué | Qué se envía | Licencia |
| --- | --- | --- | --- |
| [CartoCiudad][cartociudad], IGN | Situar calles y portales, códigos postales | Calle y municipio | CC BY 4.0 «scne.es» |
| [Mapa base][ign], IGN | Callejero de fondo, si lo pides | La zona del mapa que miras | CC BY 4.0 «scne.es» |
| [Catastro][catastro] | Acotar el portal cuando el anuncio solo da la calle, y el año y las viviendas del edificio cuando lo da | Calle y municipio, o referencia de la parcela | Servicio libre |
| [INE][ine], tabla 80270 | Índice de precios de vivienda usada de tu comunidad | Nada que te identifique | Libre citando la fuente |
| [Portal del Notariado][notariado], en ArcGIS | Precio medio de lo escriturado, si lo pides | Código postal y municipio | Uso personal. Ver abajo |

Las consultas van despacio, con una pausa entre una y otra, y nunca se repiten para lo que ya se sabe.

## Datos que van dentro

No se consultan: viajan con el programa, y por eso las pestañas Barrios y Tasar funcionan sin conexión.

| Datos | Para qué | De quién son | Licencia |
| --- | --- | --- | --- |
| [Indicadores Urbanos][urbanos], edición 2026 | Precio escriturado por m² de 2018 a 2025, precio medio, alquiler y renta de cada barrio de Madrid | INE | CC BY 4.0 |
| [Índice de precios de vivienda de segunda mano][ipvcm], base 2025 | Precio e índice de cada distrito, tercer trimestre de 2026 | Instituto de Estadística de la Comunidad de Madrid | Reutilización libre citando la fuente y la fecha |
| [idealista18][idealista18] | Lo que cambia el precio cada rasgo en Madrid, Barcelona y Valencia, el piso medio de cada barrio de Madrid y su contorno | Rey-Blanco, Arbués, López y Páez, [2024][articulo18] | [ODbL 1.0][odbl] |

- `src/datos/madrid.js` mezcla las tres. Por la última se distribuye con la ODbL 1.0, y no con la licencia MIT del programa.
- `src/datos/previos.js` son diez medias calculadas con idealista18, que se cita aquí y en el archivo.
- Consultados el 26 de diciembre de 2026. Cómo se renuevan: [`herramientas/madrid`](../herramientas/madrid/LEEME.md).

idealista18 es una base de datos académica con los anuncios de 2018, que idealista cedió a sus autores con la situación y el precio ligeramente alterados. De aquel año solo se toma **cuánto se diferencian** unos pisos de otros; el nivel de precios es el oficial, y el de hoy. Ninguna de estas entidades participa en el proyecto ni lo respalda.

## Cómo se mueve la oferta

De aquí parten los [pronósticos](metodologia.md#8-anticipar) mientras el histórico tiene pocas rebajas. Son cifras que idealista publica cada trimestre y recoge la prensa.

| Dato | Valor | De dónde sale |
| --- | --- | --- |
| Anuncios que bajan de precio en un trimestre, Madrid | 20, 24 y 16 % en los tres primeros de 2026 | idealista/news: [primero][rebaja1], [segundo][rebaja2]; [elEconomista][rebaja3], tercero |
| Lo mismo, Barcelona | 21, 23 y 15 % | Las mismas |
| Lo mismo, España | 14, 16 y 11 % | Las mismas |
| Lo que baja el que baja | Del 6 al 7 % del precio de salida | Las mismas |
| Días hasta venderse, tercer trimestre de 2026, España | 8 % en menos de una semana, 18 % hasta el mes, 25 % hasta los tres meses, 38 % hasta el año, 11 % más | [idealista/news][duracion] |

## Detalles que conviene saber

**CartoCiudad** responde con lo más parecido aunque no sea lo que se pide: a «Pino» puede contestar «Vino». Por eso solo se acepta una calle si su nombre coincide entero, en cualquiera de las lenguas del país.

**Catastro.** Se comparan los metros (±15 %) y la planta (±1) del anuncio con los de cada vivienda de la calle. Da portales posibles, no el portal. No cubre País Vasco ni Navarra, que tienen catastro propio.

**Notariado.** Sus [condiciones][legal] permiten el uso personal y no comercial, y no la reproducción ni la difusión de sus datos. Por eso viene desactivado, hay que aceptarlas, y el resultado no sale de tu hoja o de tu navegador. No publiques ese dato.

El Radar lee la misma capa que dibuja el mapa del portal, que no se ofrece como servicio para programas: puede cambiar, cerrarse o prohibirse. Si prefieres no usarla, copia el dato a mano de su mapa, que es gratuito, y apúntalo en la pestaña Datos.

El Notariado mide la superficie registral sin elementos comunes, y los portales suelen dar metros construidos: parte de la diferencia entre los dos precios viene de ahí.

**GeoLibre.** El proyecto que se exporta se abre en [web.geolibre.app](https://web.geolibre.app) (Project → Open From → File) o en la aplicación de escritorio. Al abrirlo carga un mapa base de OpenFreeMap. Tus datos van en el archivo y no se suben a ninguna parte.

## Valores de partida

Se cambian en la pestaña Datos, uno a uno y para cada zona.

| Dato | Valor | De dónde sale |
| --- | --- | --- |
| Rebaja al negociar | 6,2 % | Media de 2025 según el [Grupo Tecnocasa][tecnocasa] |
| Coste de construcción | 1.323 €/m² | [Sociedad de Tasación, citada por OCU][ocu], septiembre de 2025 |
| Notaría, registro y gestoría | 1.600 € | Orientativo, sin fuente oficial |
| Gastos del alquiler | 25 % de la renta | Supuesto: comunidad, IBI, seguro, reparaciones y meses vacíos |
| ITP | Según la comunidad | La tabla siguiente |

### ITP

Tipo general para vivienda usada, sin bonificaciones, comprobado en diciembre de 2026 con el documento de [tributación autonómica de 2026][itp] del Ministerio de Hacienda. Los importes desde los que sube son los que recoge [idealista/news][itptramos]. Cada comunidad tiene tipos reducidos por edad, familia, discapacidad o vivienda habitual que el Radar no aplica. Los cambios ya aprobados entran en vigor solos el día que toca.

| Comunidad | Tipo | Sube a partir de |
| --- | ---: | ---: |
| Andalucía | 7 %; [6,75 % desde el 1 de enero de 2027][andalucia] | |
| Aragón | 8 % | 400.000 € |
| Asturias | 8 % | 300.000 € |
| Canarias | 6,5 % | |
| Cantabria | 9 % | |
| Castilla-La Mancha | 9 % | |
| Castilla y León | 8 % | 250.000 € |
| Cataluña | 10 % | 600.000 € |
| Ceuta y Melilla | 6 % | |
| Comunidad de Madrid | 6 % | |
| Comunitat Valenciana | 9 % | 1.000.000 € |
| Extremadura | 8 % | 360.000 € |
| Galicia | 8 % | |
| Illes Balears | 8 % | 400.000 € |
| La Rioja | 7 % | |
| Navarra | 6 % | |
| País Vasco | 4 % | |
| Región de Murcia | 7,75 % | |

Si ha cambiado el de la tuya, corrígelo en `src/datos/comunidades.js` y [mándalo](../CONTRIBUTING.md).

[urbanos]: https://www.ine.es/jaxiT3/Tabla.htm?t=69337
[ipvcm]: https://web.comunidad.madrid/iestadis/fijas/coyuntu/economicos/descarga/indice_precios_vivienda_segunda_mano_nt.pdf
[idealista18]: https://github.com/paezha/idealista18
[articulo18]: https://doi.org/10.1177/23998083241242844
[odbl]: https://opendatacommons.org/licenses/odbl/1-0/
[rebaja1]: https://www.idealista.com/news/node/898937
[rebaja2]: https://www.idealista.com/news/boletines/web/915584
[rebaja3]: https://www.eleconomista.es/vivienda-inmobiliario/noticias/14034644/12/26/una-de-cada-diez-viviendas-a-la-venta-rebaja-su-precio-con-un-descuento-medio-de-casi-28000-euros.html
[duracion]: https://www.idealista.com/en/news/node/926358
[cartociudad]: https://www.cartociudad.es
[ign]: https://www.ign.es
[catastro]: https://www.catastro.hacienda.gob.es/ayuda/servicios_web.htm
[ine]: https://www.ine.es/jaxiT3/Tabla.htm?t=80270
[notariado]: https://penotariado.com/inmobiliario/buscador-precio-vivienda
[legal]: https://penotariado.com/inmobiliario/legal
[tecnocasa]: https://www.elespanol.com/alacant/economia/20260218/lazaro-experto-inmobiliario-buen-momento-vender-negociacion-comprador-minimos-trt/1003744135425_0.html
[ocu]: https://www.ocu.org/fincas-y-casas/gestion/gestion-patrimonial/analisis/2026/03/construir-una-vivienda
[itp]: https://www.hacienda.gob.es/SGFAL/FinanciacionTerritorial/Autonomica/Capitulo-I-Tributacion-Autonomica-2026.pdf
[itptramos]: https://www.idealista.com/news/node/819047
[andalucia]: https://www.elmira.es/articulo/andalucia/hoy-andalucia-ha-recuperado-confianza-carolina-espana-celebra-presupuesto-2027-aprobado-votos-pp-vox/20261222140130636762.html
