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
