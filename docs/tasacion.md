# Métricas de tasación

Qué mira un tasador, qué mira un banco y qué mira un supervisor, y cómo lo calcula el Radar. Cada métrica lleva su norma o su fuente.

> **Esto no es una tasación.** Una tasación oficial exige visitar la vivienda, comprobar su superficie, su registro y sus cargas, y la firma de una sociedad homologada. El Radar trabaja con precios de anuncio y no ha visto nada. Sirve para orientarse y negociar, no para pedir una hipoteca.

- [Los pasos, frente a la norma](#los-pasos-frente-a-la-norma)
- [Métricas de una vivienda](#métricas-de-una-vivienda)
- [Métricas de calidad del modelo](#métricas-de-calidad-del-modelo)
- [Qué queda fuera](#qué-queda-fuera)
- [Fuentes](#fuentes)

## Los pasos, frente a la norma

La [Orden ECO/805/2003][eco], cambiada en 2025 por la [Orden ECM/599/2025][ecm], regula las tasaciones hipotecarias en España. Su método de comparación (arts. 20 a 23) tiene unos pasos, y el Radar sigue los que se pueden seguir sin salir de casa:

| La norma pide | El Radar |
| --- | --- |
| Al menos seis transacciones u ofertas comparables (art. 21.1) | Hasta diez testigos. Con menos de seis válidos, la fiabilidad es baja y lo avisa |
| Descartar precios anormales (art. 22.1.c) | Fuera los que se apartan más de 2,5 desviaciones robustas, y nunca por menos de un 17 % |
| Homogeneizar los comparables (art. 22.1.d) | Coeficientes por tamaño, planta, exterior, estado, extras, zona y, con historia suficiente, fecha |
| Justificar los coeficientes y los pesos (art. 22.1.d) | Salen de los datos de la zona, están a la vista y las [fórmulas](metodologia.md#5-comparación) son abiertas |
| Indicar precio de oferta y precio rebajado (art. 75.2) | La negociación se descuenta aparte, y se puede cambiar |
| Visitar el inmueble y comprobar superficie, estado y ocupación | **No lo hace.** Lo recuerda en «Qué comprobar» |

## Métricas de una vivienda

### Valor por comparación

| Métrica | Qué es | Cómo se calcula |
| --- | --- | --- |
| Valor unitario homogeneizado | Lo que costaría el metro del testigo si fuera tu piso | €/m² × producto de coeficientes |
| Coeficiente de homogeneización | Mayor que 1, el testigo es peor; menor, mejor | [Regresión de la zona](metodologia.md#5-comparación), según su evidencia |
| Peso del testigo | Cuánto cuenta en la media | Inverso de su distancia |
| Dispersión | Cuánto discrepan los testigos ya corregidos | Desviación típica ponderada |
| Rango | Donde caen ocho de cada diez pisos parecidos | [Errores fuera de muestra](metodologia.md#6-valor-rango-y-fiabilidad) |
| Fiabilidad | Alta, media o baja | Dispersión más distancia media |

### Del anuncio a la escritura

**Rebaja al negociar.** De partida, un 6,2 %: la media de 2025 según el [Grupo Tecnocasa][tecnocasa]. Es el dato de una red de agencias, no de todo el mercado, y se puede cambiar. El [reglamento de valoraciones][rd1492] permite corregir las ofertas con un coeficiente de entre 0,7 y 1 (art. 24.1).

**Brecha notarial.** Precio medio escriturado en la zona entre precio medio anunciado, menos uno. Se da en bruto y con el tamaño y la fecha igualados.

### Lecturas prudentes

**Valor ajustado.** Valor × 0,90, o × 0,85 si los precios son muy volátiles. Es la reducción que la Orden ECO manda aplicar cuando es probable una caída duradera y no hay datos para calcularla (art. 23). El Radar enseña el 10 %.

**Valor a precios medios de seis años.** Valor × media del índice del INE en 24 trimestres / último dato. Desde 2025, cuando un banco revisa al alza la garantía de una hipoteca, el nuevo valor no puede pasar de la media de los seis últimos años ni del valor inicial, el que sea mayor ([Reglamento (UE) 575/2013, art. 229.1.e][crr]). Dice cuánto de lo que se paga hoy es subida reciente.

### Hipoteca

| Métrica | Fórmula |
| --- | --- |
| Préstamo | 80 % del menor entre precio y tasación, lo habitual para vivienda propia |
| Ahorro necesario | Precio − préstamo + ITP + gastos |
| Cuota | Sistema francés, con el interés y los años que indiques |

Se calcula en tres casos, con la tasación en la parte baja del rango, en el centro y en la alta, siempre con la negociación descontada. Si la tasación sale baja, el banco presta menos y hay que poner más.

El ITP se paga sobre el **valor de referencia** del Catastro cuando supera al precio. [Cualquiera puede consultarlo gratis][catastro] en la Sede del Catastro, identificándose; el Radar no lo trae porque esa consulta es personal. En País Vasco y Navarra, que tienen catastro propio, no se usa.

### Coste y suelo

Fórmulas del [Real Decreto 1492/2011][rd1492]. Hacen falta el año de construcción y un coste de construcción, de partida 1.323 €/m² ([Sociedad de Tasación, septiembre de 2025, citada por OCU][ocu]).

**Depreciación** por edad y estado (art. 18.4 y anexo II), con vida útil residencial de 100 años:

$$\beta = 1 - \left(1 - \frac{a + a^2}{2}\right) C \qquad a = \frac{\text{antigüedad}}{100}$$

$C$ vale 1 en estado normal, 0,85 regular, 0,5 deficiente y 0 en ruina. Un edificio normal de 50 años ha perdido un 37,5 %.

**Suelo residual** (art. 22.2):

$$\text{suelo} = \frac{\text{valor}}{K} - \text{coste}\,(1 - \beta) \qquad K = \text{1,40}$$

$K$ recoge los gastos y el beneficio del promotor, y la norma lo deja entre 1,20 y 1,50. En un piso caro y viejo, casi todo lo que se paga es suelo: reformarlo no cambia lo que vale la ubicación. En zonas baratas puede salir negativo: construir hoy cuesta más de lo que vale el piso, y entonces el Radar lo dice en lugar de dar una cifra.

**Capital para el seguro.** Metros × coste de construcción, sin suelo. Es lo que costaría volver a levantar la vivienda.

### Renta

| Métrica | Fórmula |
| --- | --- |
| Rentabilidad bruta | Alquiler anual / precio |
| Rentabilidad neta | Alquiler anual menos gastos / precio con impuestos y gastos |
| Valor por renta | Alquiler anual menos gastos / rentabilidad que exiges |
| Años de alquiler | Precio / alquiler anual |
| Años de renta del hogar | Precio de un piso de 75 m² / renta anual por hogar |

Para situarlos: en España el [Banco de España][bdeind] calcula 8,4 años de renta por hogar (segundo trimestre de 2026), con la superficie media de lo que se vende y no con 75 m², y una rentabilidad bruta del 2,8 % (tercer trimestre).

### Por metro cuadrado

El €/m² engaña: los pisos pequeños lo tienen más alto. Por eso se acompaña de versiones que quitan lo que distorsiona:

| Métrica | Qué responde |
| --- | --- |
| €/m² igualado | Cuánto costaría el metro si midiera 75 m² |
| €/m² homogéneo | Lo mismo, igualando también planta, ascensor, estado y zona |
| Metros que pagas | Cuántos metros compras por ese dinero al precio que le toca |
| Percentil del barrio | Cuántas viviendas del barrio son más baratas, a igual tamaño |
| Coste real por metro | Con ITP, gastos y, si quieres, reforma |
| Rebaja por metro y mes | A qué ritmo está bajando |
| Metros y euros por habitación | Si el espacio está bien repartido |

## Métricas de calidad del modelo

Se calculan en tu zona, valorando cada vivienda sin contar con ella. $V$ es la estimación, $P$ el precio y $r = V / P$ el ratio.

| Métrica | Fórmula | Referencia | Fuente |
| --- | --- | --- | --- |
| Error mediano (MdAPE) | mediana de $\lvert r - 1 \rvert$ | – | Uso común |
| Error medio (MAPE) | media de $\lvert r - 1 \rvert$ | Normal hasta 10 %; excesivo desde 13 % | [Banco de España, 2019][bdeavm] |
| Ratio mediano | mediana de $r$ | 0,90 a 1,10; inadecuado fuera de 0,85 a 1,15 | [Banco de España, 2019][bdeavm] |
| A menos de un 10 % (PPE10) | parte con $\lvert r - 1 \rvert \le \text{0,10}$ | Al menos la mitad | [Banco de España, 2019][bdeavm] |
| Dispersión (COD) | media de $\lvert r - \tilde r \rvert$ / $\tilde r$ | 5 % a 15 % en vivienda; 4 % a 10 % en zonas homogéneas | [IAAO, 2026][iaao] |
| Caros frente a baratos (VEI) | $(\tilde r_{\text{caros}} - \tilde r_{\text{baratos}}) / \tilde r$ | ±10 %. Negativo, infravalora los caros | [IAAO, 2026][iaao] |
| Sesgo por precio (PRB) | pendiente de $(r - \tilde r)/\tilde r$ sobre $\log_2$ del valor | ±5 % | [IAAO, 2026][iaao] |
| Diferencial por precio (PRD) | media de $r$ / $(\sum V / \sum P)$ | 0,98 a 1,03. Por encima, infravalora los caros | [IAAO, 2026][iaao] |
| Desviación del error (FSD) | desviación robusta de $\ln r$ | – | [EAA, 2022][eaa] |
| Rango | errores que dejan fuera un 10 % por cada lado | Cuanto más estrecho, mejor | [Predicción conforme][conforme] |

$\tilde r$ es el ratio mediano. Para el VEI se ordenan las viviendas de baratas a caras y se comparan los dos grupos de los extremos: mitades hasta 50 viviendas, cuartos hasta 500 y décimos a partir de ahí. Es la medida que prefiere la IAAO, que piensa retirar el PRD en la próxima edición.

VEI y PRB llevan un intervalo del 90 %. Si el valor se sale de su margen pero el intervalo lo toca, la diferencia puede ser casual y la pestaña Método dice «En el límite»; solo dice «Fuera» si todo el intervalo queda al otro lado.

Tres cautelas al leerlas:

- **Los umbrales están pensados para ventas o tasaciones, no para precios de anuncio.** Los estándares europeos no aceptan precios de oferta como vara de medir. Aquí es lo único que hay: la nota dice lo bien que se imita a quien vende.
- **Que el rango acierte ocho de cada diez veces no demuestra nada.** Se construye para eso. Por eso aquí se mide su anchura y no sus aciertos, que solo se pueden comprobar [con viviendas apartadas](metodologia.md#7-cuánto-acierta).
- **Es normal no llegar.** En los [barrios de Madrid](metodologia.md#7-cuánto-acierta), con 250 pisos vistos en cada uno, el error medio es del 15 % y supera el límite que el Banco de España pone a los modelos de las sociedades de tasación. Con fiabilidad alta baja al 13 %; con fiabilidad baja pasa del 20 %. Por eso cada valor lleva su nivel y su rango.

La Orden ECO solo admite modelos automatizados para actualizar el valor de garantías inmobiliarias, hechos por una sociedad de tasación, en inmuebles homogéneos y con un mercado activo (art. 15 bis, desde agosto de 2025).

## Qué queda fuera

Lo que mueve el valor y ningún correo cuenta: estado de instalaciones y estructura, derramas, inspección técnica del edificio, certificado energético, ruido y vistas, cargas y servidumbres, situación urbanística, ocupantes y contratos, amianto, riesgo de inundación. La pestaña Tasar lo recuerda en cada vivienda, y es la lista con la que ir a verla.

## Fuentes

Consultadas en diciembre de 2026.

- [Orden ECO/805/2003][eco], normas de valoración de bienes inmuebles, texto consolidado, y [Orden ECM/599/2025][ecm], que la modifica.
- [Real Decreto 1492/2011][rd1492], reglamento de valoraciones de la Ley de Suelo.
- [Reglamento (UE) 2024/1623][crr], que da nueva redacción al artículo 229 del Reglamento (UE) 575/2013.
- Banco de España: [guía supervisora sobre modelos automatizados de valoración][bdeavm] (2019) e [indicadores del mercado de la vivienda][bdeind].
- IAAO: [Standard on Ratio Studies][iaao], edición de septiembre de 2026, que sustituye a la de 2013.
- European AVM Alliance: [European Standards for Statistical Valuation Methods][eaa], 3.ª edición (2022).
- Barber, Candès, Ramdas y Tibshirani: [Predictive inference with the jackknife+][conforme], *Annals of Statistics*, 2021.

[eco]: https://www.boe.es/buscar/act.php?id=BOE-A-2003-7253
[ecm]: https://www.boe.es/boe/dias/2025/06/12/pdfs/BOE-A-2025-11815.pdf
[rd1492]: https://www.boe.es/buscar/act.php?id=BOE-A-2011-17629
[crr]: https://www.boe.es/doue/2024/1623/L00001-00189.pdf
[bdeavm]: http://app.bde.es/clf_www/leyes.jsp?id=173862&tipoEnt=0
[bdeind]: https://www.bde.es/webbe/es/estadisticas/compartido/datos/pdf/si_1_5.pdf
[iaao]: https://www.iaao.org/wp-content/uploads/Standard_on_Ratio_Studies.pdf
[eaa]: https://www.europeanavmalliance.org/files/eaa/Downloads/EAA_Standards_3rd_Edition.pdf
[conforme]: https://arxiv.org/abs/1905.02928
[catastro]: https://www.catastro.hacienda.gob.es/es-ES/faqs.html
[tecnocasa]: https://www.elespanol.com/alacant/economia/20260218/lazaro-experto-inmobiliario-buen-momento-vender-negociacion-comprador-minimos-trt/1003744135425_0.html
[ocu]: https://www.ocu.org/fincas-y-casas/gestion/gestion-patrimonial/analisis/2026/03/construir-una-vivienda
