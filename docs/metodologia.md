# Cómo se calcula

De un correo a una valoración, paso a paso y con todas las constantes. El código sigue el mismo orden y cada apartado dice dónde está. Las métricas de tasación tienen su propia página: [tasacion.md](tasacion.md).

1. [Del correo al aviso](#1-del-correo-al-aviso)
2. [Del aviso a la vivienda](#2-del-aviso-a-la-vivienda)
3. [Qué se compara con qué](#3-qué-se-compara-con-qué)
4. [Regresión](#4-regresión)
5. [Comparación](#5-comparación)
6. [Valor, rango y fiabilidad](#6-valor-rango-y-fiabilidad)
7. [Cuánto acierta](#7-cuánto-acierta)
8. [El mercado](#8-el-mercado)
9. [Lo que no se ve](#9-lo-que-no-se-ve)

## 1. Del correo al aviso

Cada correo contiene uno o varios avisos: «tal día, tal portal dijo que tal anuncio costaba tanto». El aviso es la unidad del histórico y todo lo demás se recalcula a partir de él, así que nunca se pierde nada por cambiar de fórmula.

- De los enlaces solo se guarda el número del anuncio. Los parámetros de seguimiento, que identifican a quien recibe el correo, se descartan.
- De la descripción no se guarda el texto, que tiene autor, sino unas letras: `R` a reformar, `V` reformada, `O` ocupada, `N` nuda propiedad, `A` alquilada, `S` subasta, `C` obra nueva o cooperativa. Las frases que dicen lo contrario, como «desocupado» o «no necesita reforma», no cuentan.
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

- $m$ son los metros. La curvatura ($\beta_2$) entra a partir de 40 viviendas.
- $x_k$ valen 0 o 1: sótano, bajo, sin ascensor de 1ª en adelante, 5ª o más con ascensor, interior, reformada, a reformar, obra nueva, garaje, ático, y cada barrio con 12 viviendas o más frente al más numeroso. Los barrios más pequeños van juntos en un factor propio, para que no muevan la referencia.
- Con historia suficiente entra también la fecha: cuánto cambia el precio por cada año que haya pasado desde la última señal de la vivienda. Hacen falta 240 días entre los precios viejos y los nuevos, del 10 % al 90 % de la muestra, que vienen a ser diez meses de correos.
- Se ajusta por mínimos cuadrados ponderados con pesos de Huber (1,345), para que un anuncio absurdo no mueva el resultado, y penalización ridge ($\lambda = 1$), para que un factor con tres casos no se dispare.

**Se prueban tres versiones**: solo barrio, tamaño y barrio, y completa. Se queda la que menos falla en viviendas que no ha visto. Una versión solo compite si hay cuatro viviendas por cada factor.

**Microzona.** $g$ recoge lo que la regresión no explica y se repite entre vecinos: una plaza tranquila, una avenida ruidosa. Es la media de los residuos cercanos, ponderada por distancia y encogida hacia cero:

$$g = \frac{\sum_i w_i e_i}{\sum_i w_i + 4} \qquad w_i = e^{-d_i / 200\,\text{m}}$$

Es una credibilidad como las de tarificación de seguros: con pocos vecinos apenas pesa, y con cuatro muy próximos llega a la mitad. Cada residuo se acota a ±0,35 y solo cuentan los de menos de 600 m.

`src/nucleo/modelo.js`, `src/nucleo/estadistica.js`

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

**2. Homogeneizar.** El precio de cada testigo se multiplica por un coeficiente por cada cosa que lo distingue. Los coeficientes salen de la regresión de la propia zona, no de una tabla fija, y cada uno se aplica solo en la medida en que los datos lo respaldan:

$$c_k = \exp\big(Z_k\,\beta_k\,(x_k^{\text{vivienda}} - x_k^{\text{testigo}})\big) \qquad Z_k = \frac{t_k^2}{1 + t_k^2}$$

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

**En una zona real.** Una zona urbana con 379 viviendas comparables, valorando cada una como si no se conociera su precio:

| | Viviendas | Error mediano | Rango |
| --- | ---: | ---: | ---: |
| Fiabilidad alta | 181 | 7,3 % | −13 % a +20 % |
| Fiabilidad media | 108 | 10,7 % | −23 % a +34 % |
| Fiabilidad baja | 90 | 19,3 % | −32 % a +51 % |
| **Todas** | **379** | **10,0 %** | |
| Solo con la mediana del barrio | 379 | 13,3 % | |

La mitad de las estimaciones queda a menos de un 10 % del precio. El error medio es mayor, del 15 %, porque lo suben los pisos raros. Como casi todos los modelos de este tipo, tiende a quedarse corto con los pisos caros y a pasarse con los baratos: el VEI es de −7 %, dentro de lo admitido, y el PRB (−7 %) y el PRD (1,04) quedan algo fuera. Qué miden está en [métricas de tasación](tasacion.md#métricas-de-calidad-del-modelo).

**Con pocos datos.** En esa misma zona, estimando con una muestra y probando con viviendas que no estaban en ella:

| Viviendas en la muestra | 15 | 30 | 60 | 90 | 150 | 250 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Error mediano | 14,0 % | 12,6 % | 11,7 % | 11,3 % | 10,8 % | 10,3 % |
| Aciertos del rango | 89 % | 86 % | 84 % | 82 % | 83 % | 81 % |

Con pocas viviendas el rango se ensancha solo, y sigue conteniendo el precio unas ocho de cada diez veces. Son 40 repartos al azar por columna.

**Con la verdad a la vista.** La ciudad inventada se genera con efectos conocidos. En 40 ciudades distintas el modelo los recupera sin sesgo apreciable, salvo el del sótano, que encoge un poco por ser raro. Estimando con media ciudad y probando con la otra media, el rango acierta el 81,5 % de las veces.

**Con otra implementación.** Las pruebas comparan los resultados con un programa independiente en Python y NumPy (`test/referencia`): coinciden hasta el noveno decimal. El VEI, además, reproduce el ejemplo de 54 ventas que publica la norma.

Todo esto mide el error frente al **precio que se pide**, no frente al que se paga. La pestaña Método repite la prueba con tus datos.

## 8. El mercado

- **Precio de salida, mes a mes.** Si un mes se anuncian más áticos, la mediana sube sin que haya subido nada. Aquí se compara cada piso con lo que se esperaría de él y solo cuenta la diferencia.
- **Cuánto tarda en bajar.** Muchas viviendas siguen en venta sin haber bajado, y descartarlas falsearía la cuenta. Se usa el estimador de Kaplan-Meier, que las aprovecha hasta hoy. Es un mínimo: la que se vende o se retira sin avisar cuenta como si siguiera en venta y sin bajar. En las ciudades inventadas, donde se sabe la verdad, dice que a los 90 días ha bajado el 27 %, y lo cierto es un 33 %.
- **Del anuncio a la notaría.** La diferencia entre lo que se pide y lo que se escritura mezcla tres cosas: lo vendido no tiene el mismo tamaño que lo anunciado, el dato notarial es la media de doce meses y, además, se negocia. Se descuentan las dos primeras, con la curva de tamaño de la zona y el índice del INE, y lo que queda se acerca a la negociación.
- **Señales para negociar.** Más de 120 días en venta, una rebaja del 5 % o más, o más de un anuncio de la misma vivienda.

`src/nucleo/metro.js`, `src/nucleo/analisis.js`

## 9. Lo que no se ve

- Son precios pedidos. Lo que se firma se conoce solo por el Notariado, en promedio.
- Con menos de diez meses de historia no se corrige lo que hayan subido los precios. Si la zona sube un 10 % al año, lo recién anunciado parecerá hasta un 4 % más caro de lo que es.
- Que un anuncio deje de dar señales no significa que se haya vendido. La retirada solo se comunica de los favoritos.
- Cada alerta ve lo que pasa sus filtros. Si tiene precio máximo, la muestra está cortada por arriba y los pisos caros parecerán más caros de lo que son.
- Los metros son los del anuncio, casi siempre construidos y a veces con zonas comunes.
- «Reformado» es lo que dice quien vende.
