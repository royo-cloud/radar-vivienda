# Cómo se calcula

De un correo a una valoración y a un pronóstico, paso a paso y con todas las constantes. El código sigue el mismo orden y cada apartado dice dónde está. Las métricas de tasación tienen su propia página: [tasacion.md](tasacion.md).

1. [Del correo al aviso](#1-del-correo-al-aviso)
2. [Del aviso a la vivienda](#2-del-aviso-a-la-vivienda)
3. [Qué se compara con qué](#3-qué-se-compara-con-qué)
4. [Regresión](#4-regresión)
5. [Comparación](#5-comparación)
6. [Valor, rango y fiabilidad](#6-valor-rango-y-fiabilidad)
7. [Cuánto acierta](#7-cuánto-acierta)
8. [Anticipar](#8-anticipar)
9. [El mercado](#9-el-mercado)
10. [Madrid sin alertas](#10-madrid-sin-alertas)
11. [Lo que no se ve](#11-lo-que-no-se-ve)

## 1. Del correo al aviso

Cada correo contiene uno o varios avisos: «tal día, tal portal dijo que tal anuncio costaba tanto». El aviso es la unidad del histórico y todo lo demás se recalcula a partir de él, así que nunca se pierde nada por cambiar de fórmula.

- De los enlaces solo se guarda el número del anuncio. Los parámetros de seguimiento, que identifican a quien recibe el correo, se descartan.
- De la descripción no se guarda el texto, que tiene autor, sino unas letras: `R` a reformar, `V` reformada, `O` ocupada, `N` nuda propiedad, `A` alquilada, `S` subasta, `C` obra nueva o cooperativa. Las frases que dicen lo contrario, como «desocupado» o «no necesita reforma», no cuentan. El correo solo trae el principio de la descripción y casi nunca dice cómo está el piso: por eso se puede indicar en su ficha, después de ver las fotos, y el valor se recalcula.
- La fecha lleva su hora: si el mismo día llegan un alta y una rebaja, se sabe cuál fue antes.
- Un dato que el anuncio no da se queda vacío. No saber si hay ascensor no es lo mismo que no tenerlo.

`src/correo`, `src/portales`

## 2. Del aviso a la vivienda

Un piso puede anunciarse varias veces, con números distintos y en dos portales. Dos anuncios son la misma vivienda si:

- están en el mismo municipio y tienen las mismas habitaciones y los mismos metros, con un margen de 1 m²;
- no se contradicen en calle, portal, planta ni en si es exterior. La calle Mayor y la plaza Mayor son dos vías, pero «Mayor, 5» a secas puede ser cualquiera de las dos. El barrio y el ascensor solo se comparan dentro del mismo portal inmobiliario, porque cada uno los describe a su manera;
- su precio difiere un 15 % como mucho. Si no se sabe la planta, un 3 %. Si falta la calle, hace falta la misma planta y un precio casi idéntico (1 %).

Un anuncio entra en un grupo solo si encaja con todos los que ya están en él. Es una regla escrita, no una caja negra: si se equivoca, se ve por qué. En las ciudades inventadas, donde se sabe la verdad, un 3 % de los grupos mezcla dos casas. Pasa más cuantos más pisos iguales haya en una calle, como en una promoción nueva.

**Días en venta.** Van del primer anuncio al último, no del último número como en el portal. Si el primer correo no fue el del alta, la fecha se estima por el número del anuncio, que en idealista crece con el tiempo: se compara con los de altas de fecha conocida. Cuando es anterior a todo lo visto, se dice «al menos».

**Retiradas.** El aviso de que un favorito ya no está publicado llega sin enlace. Se asigna al anuncio que coincide en barrio, metros, habitaciones, planta, calle y precio.

`src/nucleo/viviendas.js`, `src/nucleo/historico.js`

## 3. Qué se compara con qué

Cada zona se analiza sola. Quedan fuera de los cálculos los chalets y casas, las viviendas ocupadas o alquiladas, las nudas propiedades, las subastas y los precios por debajo del 40 % de la mediana de la zona, que casi siempre son erratas. Se siguen viendo si se pide, pero no influyen en nada.

## 4. Regresión

Se estima el logaritmo del precio por metro cuadrado:

$$\ln p = \beta_0 + \beta_1 \ln\frac{m}{75} + \beta_2 \left(\ln\frac{m}{75}\right)^2 + \sum_k \beta_k x_k + g(\text{lugar}) + \varepsilon$$

- $m$ son los metros.
- $x_k$ valen 0 o 1: sótano, bajo, sin ascensor de 1ª en adelante, 5ª o más con ascensor, interior, reformada, a reformar, obra nueva, garaje, ático, y cada barrio con 12 viviendas o más frente al más numeroso. Los barrios más pequeños van juntos en un factor propio, para que no muevan la referencia.
- En las zonas de Madrid con varios barrios entra también el logaritmo del precio oficial de cada uno ([apartado 10](#10-madrid-sin-alertas)): así, un barrio con dos anuncios parte de su sitio y no del de sus vecinos.
- Con historia suficiente entra también la fecha: cuánto cambia el precio por cada año que haya pasado desde la última señal de la vivienda. Hacen falta 240 días entre los precios viejos y los nuevos, del 10 % al 90 % de la muestra, que vienen a ser diez meses de correos.
- Se ajusta por mínimos cuadrados ponderados con pesos de Huber (1,345), para que un anuncio absurdo no mueva el resultado, y penalización ridge.

**No se empieza de cero.** Que un bajo valga menos que un cuarto se sabe antes de ver la zona. La penalización no tira de cada efecto hacia cero, sino hacia el que se espera:

$$\min_\beta \sum_i w_i\,(y_i - x_i^\top \beta)^2 + \sum_k \lambda_k\,(\beta_k - \beta_k^{0})^2$$

Con $\lambda = 5$, lo que se sabe de antemano pesa como cinco viviendas con ese rasgo: es una credibilidad, y con treinta ya manda la zona. Los efectos que no se conocen de antemano (reformada, ático, cada barrio, la fecha) van con $\beta^0 = 0$ y $\lambda = 1$. Los de partida son la media de Madrid, Barcelona y Valencia, medida con los 147.536 inmuebles de [idealista18](fuentes.md#datos-que-van-dentro), con un nivel por barrio y pesos de Huber:

| Efecto en €/m² | Madrid | Barcelona | Valencia | De partida |
| --- | ---: | ---: | ---: | ---: |
| Sótano o semisótano | −29 % | −32 % | −5 % | −23 % |
| Bajo | −17 % | −15 % | −12 % | −15 % |
| Sin ascensor, de 1ª en adelante | −15 % | −10 % | −23 % | −16 % |
| 5ª o más, con ascensor | +6 % | +4 % | +7 % | +6 % |
| Interior | −5 % | −7 % | −10 % | −7 % |
| A reformar | −12 % | −13 % | −17 % | −14 % |
| Obra nueva | +17 % | +31 % | +25 % | +24 % |
| Garaje incluido | +14 % | +11 % | +22 % | +16 % |

Con 20 viviendas, esto baja el error mediano del 14,3 % al 12,9 % en los barrios de Madrid y del 18,7 % al 16,9 % en los de Valencia, también si los efectos se toman solo de las otras dos ciudades. A partir de unas cien ya no se nota.

**Se prueban tres versiones**: solo barrio, tamaño y barrio, y completa. Se queda la que menos falla en viviendas que no ha visto. Una versión solo compite si hay cuatro viviendas por cada factor del que no se sabía nada.

**Microzona.** $g$ recoge lo que la regresión no explica y se repite entre vecinos: una plaza tranquila, una avenida ruidosa. Es la media de los residuos cercanos, ponderada por distancia y encogida hacia cero:

$$g = \frac{\sum_i w_i e_i}{\sum_i w_i + 4} \qquad w_i = e^{-d_i / 200\,\text{m}}$$

Es una credibilidad como las de tarificación de seguros: con pocos vecinos apenas pesa, y con cuatro muy próximos llega a la mitad. Cada residuo se acota a ±0,35 y solo cuentan los de menos de 600 m.

`src/nucleo/modelo.js`, `src/nucleo/estadistica.js`, `src/datos/previos.js`

## 5. Comparación

Es el método que usa un tasador para una vivienda, automatizado.

**1. Elegir testigos.** Se mide lo distinta que es cada vivienda de la que se valora, en puntos que equivalen más o menos a tanto por uno de precio, y se toman las diez más próximas:

| Diferencia | Puntos |
| --- | --- |
| Tamaño | $\lvert \ln(m_t / m_v) \rvert$ |
| Sótano, bajo o en altura | 0,10 |
| Ascensor, en pisos en altura | 0,10 |
| Exterior o interior | 0,05 |
| Estado, por escalón (a reformar, normal, reformada) | 0,03 |
| Obra nueva | 0,20 |
| Ático o dúplex | 0,08 |
| Garaje | 0,05 |
| Cada habitación | 0,02 |
| Otro barrio | 0,10 |
| Cada 100 m de lejanía, hasta 0,15 | 0,02 |
| No se sabe dónde está alguna de las dos | 0,08 |
| Cada mes desde la última señal del testigo | 0,005 |

**2. Homogeneizar.** El precio de cada testigo se multiplica por un coeficiente por cada cosa que lo distingue. Los coeficientes salen de la regresión, y lo que la zona se aparta de lo esperado cuenta solo en la medida en que sus datos lo respaldan:

$$c_k = \exp\Big(\big(\beta_k^{0} + Z_k\,(\beta_k - \beta_k^{0})\big)\,(x_k^{\text{vivienda}} - x_k^{\text{testigo}})\Big) \qquad Z_k = \frac{t_k^2}{1 + t_k^2}$$

donde $t_k$ mide si ese desvío se distingue del azar.

**3. Descartar los anormales.** Fuera los que, ya corregidos, se apartan de la mediana más de 2,5 desviaciones típicas robustas, y nunca por menos de un 17 %. Se enseñan tachados.

**4. Ponderar.** Media geométrica con pesos $1 / (\text{0,05} + d)$: cuanto más parecido, más cuenta.

`src/nucleo/tasacion/comparacion.js`

## 6. Valor, rango y fiabilidad

El valor es la **media geométrica de comparación y regresión**. Se equivocan en cosas distintas y juntas fallan menos que por separado.

**Fiabilidad.** La incertidumbre es la dispersión de los testigos más su distancia media. Hasta 0,25 es alta; hasta 0,35, media; por encima, o con menos de seis testigos válidos, baja.

**Rango.** No se supone que los errores sigan una campana. Se valora cada vivienda de la zona sin contar con ella, se ordenan los errores y se toman los que dejan un 10 % a cada lado. Se hace por separado en cada nivel de fiabilidad; si uno tiene menos de 20 viviendas usa el general. Es la idea de la predicción conforme con jackknife ([Barber, Candès, Ramdas y Tibshirani, 2021](https://arxiv.org/abs/1905.02928)), con el error «dejando una fuera» calculado por la fórmula del apalancamiento en vez de reestimar.

Que el rango acierte ocho de cada diez veces es un promedio de la zona, no una garantía para cada piso. Tampoco es mérito del modelo, porque se construye para eso: un modelo malo también acertaría, con un rango enorme. Lo que lo distingue es lo estrecho que sale, y la pestaña Método lo enseña por nivel.

`src/nucleo/tasacion/valoracion.js`

## 7. Cuánto acierta

**En tres ciudades.** Los inmuebles de idealista18 son reales, de 2018, y cualquiera puede descargarlos. En cada barrio con 290 o más se toma una muestra, se estima con ella y se valoran 40 que no estaban:

| Pisos en la muestra | 15 | 30 | 60 | 120 | 250 | Solo la mediana del barrio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Madrid, 94 barrios | 13,5 % | 12,5 % | 11,8 % | 10,9 % | 10,5 % | 15,1 % |
| Barcelona, 47 barrios | 13,3 % | 12,2 % | 12,2 % | 11,5 % | 11,1 % | 14,1 % |
| Valencia, 39 barrios | 17,8 % | 17,2 % | 15,9 % | 14,7 % | 13,2 % | 18,3 % |
| Aciertos del rango | 89 a 90 % | 80 a 83 % | 80 a 82 % | 79 a 82 % | 80 a 83 % | |

Es el error mediano. Con pocas viviendas el rango se ensancha solo, y sigue conteniendo el precio unas ocho de cada diez veces. Para repetirlo:

```bash
git clone --depth 1 https://github.com/paezha/idealista18
pip install rdata numpy pandas shapely
python3 herramientas/idealista18/exportar.py idealista18 /tmp/idealista18
node herramientas/idealista18/validar.js /tmp/idealista18
```

La prueba es algo más dura que el uso real, porque la situación de cada inmueble y su precio llevan un ruido añadido para que no se puedan identificar (de 30 a 60 metros y hasta un 2,5 %). Y tiene una ventaja: los efectos de partida salen de esas mismas ciudades, aunque tomándolos de las otras dos sale lo mismo.

**Con la verdad a la vista.** La ciudad inventada se genera con efectos conocidos. En 40 ciudades distintas el modelo los recupera: el de un bajo, que es −0,140 en logaritmos, sale −0,145; el del ascensor, −0,170, sale −0,174. Estimando con media ciudad y probando con la otra media, el rango acierta el 81 % de las veces.

**Con otra implementación.** Las pruebas comparan los resultados con un programa independiente en Python y NumPy (`test/referencia`): coinciden hasta el noveno decimal. El VEI, además, reproduce el ejemplo de 54 ventas que publica la norma.

Todo esto mide el error frente al **precio que se pide**, no frente al que se paga. La pestaña Método repite la prueba con tus datos.

## 8. Anticipar

Un piso que baja de precio es un siniestro: tiene una frecuencia y un tamaño. Se tratan igual que en un seguro.

**Frecuencia.** Los días en que cada piso ha estado a tiro de bajar se reparten en casillas según lo que llevaba quieto su precio y las rebajas que ya había hecho, y en cada casilla se cuentan las rebajas. Con eso se ajusta una regresión de Poisson:

$$\ln \lambda = \alpha + \tau_{\text{tramo}} + \gamma_{\text{previas}} \qquad N \sim \text{Poisson}(\lambda \cdot \text{días expuestos})$$

**Lo expuesto.** De un piso que se vende no llega ningún aviso: contarlo hasta hoy como si siguiera en venta y sin bajar haría parecer que se baja poco. Desde su última señal, cada día cuenta lo que es probable que siga anunciado, según lo que duran los anuncios (el 74 % sigue a los 30 días; el 49 %, a los tres meses; el 11 %, al año). En las ciudades inventadas, donde se sabe la verdad, un 32 % ha bajado a los 90 días si sigue en venta. Así sale un 30 %; sin descontar nada, un 25 %.

**De dónde se parte.** Tampoco aquí se empieza de cero. La frecuencia base es la que se publica: en los tres primeros trimestres de 2026 bajó de precio el 20 % de los anuncios de Madrid y el 14 % de los de España ([fuentes](fuentes.md#cómo-se-mueve-la-oferta)). Como un anuncio está publicado de media unos 57 de los 91 días de un trimestre, eso son un 11 % y un 8 % al mes. Pesa como diez rebajas: cuando tu histórico ha visto otras diez, cada cosa cuenta la mitad. Los efectos de partida, que pesan como cuatro, se midieron en un histórico real de ocho meses:

| | Multiplica la frecuencia por |
| --- | ---: |
| Primera semana con ese precio | 1,1 |
| Segunda y tercera semana | 1,8 |
| De tres semanas a tres meses | 1 |
| Más de tres meses | 0,45 |
| Ya ha bajado una vez | 1,3 |
| Ya ha bajado dos o más | 1,5 |

Dos cosas llaman la atención. Un precio que lleva meses quieto casi nunca se mueve: quien iba a bajar ya ha bajado. Y estar caro **no** anuncia una rebaja: se probó la diferencia con el valor como un efecto más y no se distinguía de cero.

**Tamaño.** La rebaja media, con la misma credibilidad: diez rebajas del 6 % que se publica y las que haya visto el histórico.

**Pronóstico.** Se suma la frecuencia de cada uno de los 30 días siguientes, que cambia según se cumplen semanas: $P = 1 - e^{-\sum \lambda_d}$. La franja de Anticipar dibuja esos $\lambda_d$. Lo que ahorra de media esperar es $P$ por la rebaja media por el precio, y se compara con la probabilidad de que el anuncio ya no esté.

**¿Se cumple?** Se vuelve a doce fechas repartidas por el histórico. En cada una se estima con lo que se sabía ese día, se pronostican los 30 siguientes y se mira qué pasó. En el histórico real, sin usar los efectos de partida, que salieron de él:

| Pisos, por pronóstico | Pronosticado | Bajaron |
| --- | ---: | ---: |
| El tercio con menos papeletas | 6 % | 8 % |
| El de en medio | 9 % | 11 % |
| El tercio con más | 14 % | 15 % |

Son 1.393 pronósticos sobre 379 viviendas, con 140 rebajas. Separa a unos de otros, el doble entre los extremos, y se queda un poco corto. No adivina: hasta de los que más papeletas tienen, la mayoría no baja en un mes.

**Cada cuánto sale uno así.** Los pisos vistos desde su alta que cumplen lo que buscas, entre los días de histórico. La probabilidad de que salga otro en el plazo supone que llegan al azar y que el ritmo se conoce a medias: $1 - \big(\tfrac{T}{T + 30}\big)^{n + 1/2}$, con $n$ vistos en $T$ días.

**Hacia dónde va el precio.** Cada alta se compara con lo que se esperaría de un piso así, y se mira si esa diferencia crece con los meses. El margen es del 90 %. Hacen falta 40 altas y tres meses.

`src/nucleo/prevision.js`, `src/datos/mercado.js`

## 9. El mercado

- **Precio de salida, mes a mes.** Si un mes se anuncian más áticos, la mediana sube sin que haya subido nada. Aquí se compara cada piso con lo que se esperaría de él y solo cuenta la diferencia.
- **Cuánto tarda en bajar.** Muchas viviendas siguen en venta sin haber bajado, y descartarlas falsearía la cuenta. Se usa el estimador de Kaplan-Meier, que las aprovecha hasta hoy. Es un mínimo: la que se vende o se retira sin avisar cuenta como si siguiera en venta y sin bajar. Los pronósticos sí lo descuentan.
- **Del anuncio a la notaría.** La diferencia entre lo que se pide y lo que se escritura mezcla tres cosas: lo vendido no tiene el mismo tamaño que lo anunciado, el dato notarial es la media de doce meses y, además, se negocia. Se descuentan las dos primeras, con la curva de tamaño de la zona y el índice del INE, y lo que queda se acerca a la negociación. En Madrid, si no has traído el del Notariado, se usa el precio escriturado del barrio que publica el INE.
- **A favor del comprador.** Más de 120 días en venta, una rebaja del 5 % o más, o más de un anuncio de la misma vivienda.
- **Para negociar.** Por un piso así se acaba pagando su valor menos la rebaja media al negociar. Si comprador y vendedor parten la diferencia, para acabar ahí la primera oferta es el doble de esa cifra menos lo que piden.

`src/nucleo/metro.js`, `src/nucleo/analisis.js`

## 10. Madrid sin alertas

Para los 135 barrios de Madrid hay datos abiertos suficientes para valorar un piso sin haber leído un correo. Se usan en las pestañas Barrios y Tasar, y en una zona de Madrid mientras no llega a 15 viviendas.

$$\text{pagado} = \underbrace{\text{INE}_{2025} \cdot \frac{\text{hoy}}{\text{INE}_{2025}}}_{\text{barrio, a precios de hoy}} \cdot \underbrace{\text{encaje}}_{\text{de su piso medio a uno normal}} \cdot \; e^{\sum_k \beta_k x_k} \qquad \text{se pide} = \frac{\text{pagado}}{1 - \text{rebaja al negociar}}$$

1. **El precio oficial.** Lo que se escrituró de media por metro cuadrado en cada barrio, según los [Indicadores Urbanos del INE](fuentes.md#datos-que-van-dentro). En un barrio pequeño baila un 5 % de un año a otro, así que se promedian los tres últimos, respecto a la ciudad, con pesos 0,5, 0,3 y 0,2.
2. **A hoy.** Con el índice de precios de segunda mano de su distrito que publica la Comunidad de Madrid, tercer trimestre de 2026. El INE y la Comunidad no cuentan igual los metros: se pasa todo a los de la Comunidad, que son construidos como los de los anuncios, multiplicando por 1,026.
3. **El encaje.** El piso medio de Las Tablas tiene garaje y piscina; el de Lavapiés, no. Se lleva el precio medio del barrio al de un piso normal: 75 m², de 2ª a 4ª con ascensor, exterior, en buen estado y sin extras.
4. **Cómo es el piso.** Los mismos efectos del apartado 4, medidos solo en Madrid y con más detalle en las plantas sin ascensor.

**Cuánto falla.** Con los precios oficiales de 2018 y 2019 se valoraron 73.781 inmuebles anunciados en 2018, cada uno sin que el ajuste lo hubiera visto. Error mediano, **12,8 %**; el 40 % quedó a menos de un 10 %, y ocho de cada diez, entre un 22 % por debajo y un 30 % por encima. Los precios por distrito que salen de los barrios difieren un 2,1 % de mediana de los que publica la Comunidad, que es otra fuente.

Los contornos son los barrios de un portal, que no siempre coinciden con los oficiales. Donde el INE junta varios, como Aravaca, El Plantío y Valdemarín, todos llevan el mismo precio.

`src/nucleo/ciudad.js`, `src/datos/madrid.js`, `herramientas/madrid`

## 11. Lo que no se ve

- Son precios pedidos. Lo que se firma se conoce solo por las fuentes oficiales, en promedio.
- Un pronóstico no sabe por qué vende cada uno: una herencia, una mudanza o una oferta que está a punto de cerrarse.
- Con menos de diez meses de historia no se corrige lo que hayan subido los precios. Si la zona sube un 10 % al año, lo recién anunciado parecerá hasta un 4 % más caro de lo que es.
- Que un anuncio deje de dar señales no significa que se haya vendido. La retirada solo se comunica de los favoritos.
- Cada alerta ve lo que pasa sus filtros. Si tiene precio máximo, la muestra está cortada por arriba y los pisos caros parecerán más caros de lo que son.
- Los metros son los del anuncio, casi siempre construidos y a veces con zonas comunes.
- «Reformado» es lo que dice quien vende.
