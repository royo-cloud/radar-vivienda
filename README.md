<p align="center">
  <img src="docs/imagenes/portada.png" alt="Radar de vivienda. Tus alertas de idealista y Fotocasa guardan la historia de cada piso. Úsala para anticipar." width="100%">
</p>

<p align="center">
  <a href="https://github.com/royo-cloud/radar-vivienda/actions/workflows/ci.yml"><img alt="Pruebas" src="https://github.com/royo-cloud/radar-vivienda/actions/workflows/ci.yml/badge.svg"></a>
  <a href="CHANGELOG.md"><img alt="Versión 1.2.0" src="https://img.shields.io/badge/versi%C3%B3n-1.2.0-0c5a42"></a>
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-0c5a42"></a>
  <a href="docs/arquitectura.md#decisiones"><img alt="Sin paquetes de terceros" src="https://img.shields.io/badge/dependencias-0-0c5a42"></a>
</p>

<p align="center">
  <b><a href="docs/instalacion.md#programa-para-windows-y-mac">Descargar para Windows y Mac</a></b> ·
  <a href="https://royo-cloud.github.io/radar-vivienda/">Probar la demostración</a> ·
  <a href="docs/tasacion.md">Cómo valora</a> ·
  <a href="README.en.md">English</a>
</p>

Los portales no tienen memoria. Un piso se retira, vuelve con otro número y sus días en venta empiezan de cero. La rebaja desaparece y no queda rastro de lo que pedían en marzo.

Tu correo sí se acuerda. **Radar de vivienda** lee las alertas que ya recibes, reconstruye la historia de cada piso y, con ella, **anticipa**: cuáles tienen más papeletas de bajar y en qué fechas, cuáles no conviene dejar pasar y cada cuánto sale uno como el que buscas.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/anticipar-oscuro.png">
  <img src="docs/imagenes/anticipar.png" alt="Lista de pisos con una franja de 30 días que marca cuándo es más fácil que baje cada uno, su probabilidad y el precio en el que se quedaría">
</picture>

Eso no está en ningún portal ni en ninguna estadística: sale de tu propio histórico. Y no se puede reconstruir después, así que cuanto antes empiece, mejor. Si ya tienes alertas, empezó el día que las creaste.

## Qué hace

- **Vigila por ti.** El programa para Windows y Mac lee tu correo cada media hora y te avisa cuando sale o baja un piso a buen precio como el que buscas.
- **Anticipa las rebajas.** Cuenta cada cuánto bajan los pisos de tu zona según los días que llevan con el mismo precio y las veces que ya han bajado, y calcula la probabilidad de cada uno a 30 días. Luego vuelve atrás y comprueba si se cumplió.
- **Dice si hay prisa.** Lo que se ahorra de media por esperar un mes, la probabilidad de que el piso ya no esté y cada cuánto sale otro igual de bueno.
- **Junta los anuncios repetidos.** El mismo piso publicado tres veces cuenta como uno, con todos sus días y todas sus rebajas.
- **Valora cada vivienda y enseña cómo.** Busca los diez pisos más parecidos (los «testigos» de una tasación), corrige sus precios por lo que los distingue y lo contrasta con una regresión. Cada valoración lleva su rango y su fiabilidad.
- **Mide cuánto se equivoca.** Se examina en tu zona con las métricas del Banco de España y de la IAAO, la asociación internacional de valoradores fiscales.
- **Compara lo que se pide con lo que se paga**, con los precios del Notariado y el índice del INE.
- **Sirve desde el primer correo.** Mientras tu histórico es corto parte de lo que ya se sabe: lo que cambia el precio cada rasgo, medido con 147.536 inmuebles, y lo que se publica del mercado. En Madrid, también del precio escriturado de sus 135 barrios.
- **Echa las cuentas.** ITP de tu comunidad, gastos, reforma, lo que prestaría el banco si la tasación sale baja y lo que rentaría en alquiler.
- **Vale para cualquier sitio de España.** Cada alerta es una zona: un barrio, un pueblo o varias alertas juntas.
- **Es solo tuyo.** Sin servidor, sin cuenta, sin paquetes de terceros. No entra en los portales: lee lo que ellos te han mandado.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/tasar-oscuro.png">
  <img src="docs/imagenes/tasar.png" alt="Valoración de un piso con su rango, su fiabilidad y la tabla de testigos con sus coeficientes">
</picture>

<p align="center">
  <img src="docs/imagenes/recorrido.gif" alt="De los pronósticos a la ficha de un piso, y de ahí a su valoración con diez testigos" width="860">
</p>

## Empezar

| Quiero… | Qué hay que hacer |
| --- | --- |
| **Que se actualice solo y me avise** | Descarga el programa para [Windows](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/Radar-de-vivienda-Windows.exe) o [Mac](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/Radar-de-vivienda-Mac.dmg) y [conecta tu correo](docs/instalacion.md#programa-para-windows-y-mac) |
| **Ver cómo es** | Abre la [demostración](https://royo-cloud.github.io/radar-vivienda/), o [descarga `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html) y ábrelo |
| **Que funcione con el ordenador apagado** | Con Gmail: una hoja de cálculo de Google y [tres archivos que se pegan](docs/instalacion.md#recolector-para-gmail) |
| **Cargar una copia de mi correo** | [Descarga `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html), ábrelo y [arrastra el `.zip` de Google Takeout](docs/instalacion.md#página-con-una-copia-del-correo), un `.mbox` o los `.eml` |
| **Usarlo desde la terminal** | `npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar`, con Node 22 y Git ([más](docs/instalacion.md#línea-de-comandos)) |

**¿Aún no tienes alertas?** Créalas hoy en idealista y en Fotocasa, una por barrio y con filtros amplios: sin precio máximo, que recorta lo que se aprende. Los correos se van guardando solos aunque no instales nada, y el día que lo conectes el Radar los lee todos.

**¿Buscas en Madrid y no sabes dónde?** La pestaña [Barrios](https://royo-cloud.github.io/radar-vivienda/#barrios) dice en cuáles llega tu presupuesto y si lo que piden por un piso es mucho, sin alertas ni correos.

## Cuánto acierta

**El valor de un piso.** Probado con inmuebles reales de 180 barrios de tres ciudades: se le enseñan unos cuantos del barrio y valora otros que no ha visto. Este es su error mediano.

| Pisos vistos | Madrid | Barcelona | Valencia |
| --- | ---: | ---: | ---: |
| 15 | 13,5 % | 13,3 % | 17,8 % |
| 60 | 11,8 % | 12,2 % | 15,9 % |
| 250 | 10,5 % | 11,1 % | 13,2 % |
| Solo la mediana del barrio | 15,1 % | 14,1 % | 18,3 % |

Cada valor lleva un rango calculado para acertar ocho de cada diez veces; en esta prueba acertó entre el 79 % y el 90 %. Se puede [repetir](docs/metodologia.md#7-cuánto-acierta): los datos son abiertos.

**Las rebajas.** En un histórico real de ocho meses, volviendo a doce fechas pasadas, bajó en 30 días el 15 % de los pisos a los que daba más papeletas y el 8 % de los que menos. Distingue unos de otros, pero no adivina: la mayoría no baja.

Todo es frente a lo que se **pide**, no frente a lo que se paga, y **no es una tasación**: nadie ha visitado el piso. Para un banco no bastaría.

La pestaña Método y el final de Anticipar repiten estos exámenes con tus datos. Las fórmulas están en [metodología](docs/metodologia.md) y las normas y umbrales, en [métricas de tasación](docs/tasacion.md).

## El mercado de tu zona

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/mercado-oscuro.png">
  <img src="docs/imagenes/mercado.png" alt="Precio mediano, rebajas, diferencia entre lo anunciado y lo escriturado, y evolución mes a mes">
</picture>

El mapa se exporta con un botón a [GeoLibre](https://geolibre.app), un visor de mapas libre, con los colores y las fichas ya montados. También a GeoJSON y a CSV.

## Cómo está hecho

```mermaid
flowchart LR
  correo[("Tu correo")] --> portales["Lectores de<br>idealista y Fotocasa"]
  portales --> viviendas["Viviendas<br>anuncios agrupados"]
  viviendas --> valoracion["Valoración<br>testigos y regresión"]
  viviendas --> prevision["Previsión<br>frecuencia y tamaño<br>de las rebajas"]
  fuentes["IGN, INE,<br>Catastro, Notariado"] -.-> valoracion
  valoracion --> app["Pronósticos, mapa,<br>mercado y tasación"]
  prevision --> app
  valoracion --> salidas["GeoLibre,<br>GeoJSON, CSV"]
```

Un solo motor de cálculo en JavaScript, sin paquetes, que corre igual en el navegador, en Node y en el programa de escritorio; el recolector de Google usa los mismos lectores de correo. Para que lea otro portal basta [un archivo](docs/portales.md), y para meterlo en otra aplicación, [un adaptador](docs/arquitectura.md#llevarlo-a-otro-sitio).

| Documentación | |
| --- | --- |
| [Instalación](docs/instalacion.md) | Las cuatro formas de usarlo y los problemas frecuentes |
| [Metodología](docs/metodologia.md) | Del correo al valor, con todas las constantes |
| [Métricas de tasación](docs/tasacion.md) | Qué miran tasadores, bancos y supervisores |
| [Fuentes](docs/fuentes.md) | Qué se consulta, con qué licencia, y la tabla del ITP |
| [Privacidad y aviso legal](docs/privacidad.md) | Dónde están tus datos y qué sale de tu ordenador |
| [Arquitectura](docs/arquitectura.md) y [portales](docs/portales.md) | Para quien quiera ampliarlo |

## Colaborar

Lo que más ayuda es avisar cuando un correo se lea mal: los portales cambian sus plantillas sin decirlo. Mira [cómo colaborar](CONTRIBUTING.md), la lista de [cambios](CHANGELOG.md) y cómo avisar de un [fallo de seguridad](SECURITY.md).

## Licencia

El programa, [MIT](LICENSE). Los datos de Madrid (`src/datos/madrid.js`) derivan en parte de [idealista18](https://github.com/paezha/idealista18) y se distribuyen con la [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/): si los cambias y los publicas, hazlo con la misma licencia. [Quién los hizo](docs/fuentes.md#datos-que-van-dentro). Las tipografías Familjen Grotesk y Hanken Grotesk llevan la [SIL Open Font License](src/web/fuentes/LICENCIA-OFL.txt).

Proyecto independiente, sin relación con idealista, Fotocasa, el Notariado, el INE ni la Comunidad de Madrid. Puerto Quimera, sus calles y sus pisos no existen.
