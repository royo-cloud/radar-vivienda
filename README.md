<p align="center">
  <img src="docs/imagenes/portada.png" alt="Radar de vivienda. Tus alertas de idealista y Fotocasa, convertidas en la memoria del mercado." width="100%">
</p>

<p align="center">
  <a href="https://github.com/royo-cloud/radar-vivienda/actions/workflows/ci.yml"><img alt="Pruebas" src="https://github.com/royo-cloud/radar-vivienda/actions/workflows/ci.yml/badge.svg"></a>
  <a href="CHANGELOG.md"><img alt="Versión 1.0.0" src="https://img.shields.io/badge/versi%C3%B3n-1.0.0-0c5a42"></a>
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-0c5a42"></a>
  <a href="docs/arquitectura.md"><img alt="Sin dependencias en ejecución" src="https://img.shields.io/badge/dependencias-0-0c5a42"></a>
</p>

<p align="center">
  <b><a href="https://royo-cloud.github.io/radar-vivienda/">Probar la demostración</a></b> ·
  <a href="docs/instalacion.md">Instalar</a> ·
  <a href="docs/tasacion.md">Cómo valora</a> ·
  <a href="README.en.md">English</a>
</p>

Los portales no tienen memoria. Un piso se retira, vuelve con otro número y sus días en venta empiezan de cero. La rebaja desaparece y no queda rastro de lo que pedían en marzo.

Tu correo sí se acuerda. **Radar de vivienda** lee las alertas que ya recibes y reconstruye la historia de cada piso: cuánto lleva de verdad en venta, cuánto ha bajado, cuánto se pide por los que se le parecen y cuánto puedes fiarte de esa cifra.

<p align="center">
  <img src="docs/imagenes/recorrido.gif" alt="Del mapa a la ficha de un piso y de ahí a su valoración con diez testigos" width="860">
</p>

## Qué hace

- **Junta los anuncios repetidos.** El mismo piso publicado tres veces cuenta como uno, con todos sus días y todas sus rebajas.
- **Valora cada vivienda y enseña cómo.** Busca los diez pisos más parecidos (los «testigos» de una tasación), corrige sus precios por lo que los distingue y lo contrasta con una regresión. Cada valoración lleva su rango y su fiabilidad.
- **Mide cuánto se equivoca.** Se examina en tu zona con las métricas del Banco de España y de la IAAO, la asociación internacional de valoradores fiscales.
- **Compara lo que se pide con lo que se paga**, con los precios del Notariado y el índice del INE.
- **Echa las cuentas.** ITP de tu comunidad, gastos, reforma, lo que prestaría el banco si la tasación sale baja y lo que rentaría en alquiler.
- **Vale para cualquier sitio de España.** Cada alerta es una zona: un barrio, un pueblo o varias alertas juntas.
- **Es solo tuyo.** Sin servidor, sin cuenta, sin dependencias. No entra en los portales: lee lo que ellos te han mandado.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagenes/tasar-oscuro.png">
  <img src="docs/imagenes/tasar.png" alt="Valoración de un piso con su rango, su fiabilidad y la tabla de testigos con sus coeficientes">
</picture>

## Empezar

| Quiero… | Qué hay que hacer |
| --- | --- |
| **Ver cómo es** | Abre la [demostración](https://royo-cloud.github.io/radar-vivienda/), o [descarga `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html) y ábrelo |
| **Conectar mi Gmail** | Abre la [página](https://royo-cloud.github.io/radar-vivienda/#datos) y pulsa «Conectar con Gmail». La primera vez hay que [crear una llave de Google](docs/instalacion.md#página-conectada-a-gmail) |
| **Que lea el correo aunque no la abra** | Con Gmail: una hoja de cálculo de Google y [tres archivos que se pegan](docs/instalacion.md#recolector-para-gmail) |
| **Cargar una copia de mi correo** | [Descarga `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html), ábrelo y [arrastra el `.zip` de Google Takeout](docs/instalacion.md#página-con-una-copia-del-correo), un `.mbox` o los `.eml` |
| **Usarlo desde la terminal** | `npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar`, con Node 22 y Git ([más](docs/instalacion.md#línea-de-comandos)) |

Si aún no tienes alertas, créalas con filtros amplios. Con 15 viviendas ya valora; a partir de unas 60 acierta más.

## Cuánto acierta

En una zona urbana real, con 379 viviendas comparables y valorando cada una como si no se conociera su precio:

| Fiabilidad | Viviendas | Error mediano |
| --- | ---: | ---: |
| Alta | 181 | 7,3 % |
| Media | 108 | 10,7 % |
| Baja | 90 | 19,3 % |
| **Todas** | **379** | **10,0 %** |

Usar solo la mediana del barrio fallaba un 13,3 %. Cada valor lleva un rango calculado para acertar ocho de cada diez veces; probado con viviendas apartadas, acertó entre el 81 % y el 89 %.

Es el error frente a lo que se **pide**, no frente a lo que se paga, y **no es una tasación**: nadie ha visitado el piso. Para un banco no bastaría. El error medio es del 15 %, y el Banco de España considera excesivo más de un 13 % en los modelos de las tasadoras; con fiabilidad alta baja al 11 %.

La pestaña Método repite este examen con tus datos. Las fórmulas están en [metodología](docs/metodologia.md) y las normas y umbrales, en [métricas de tasación](docs/tasacion.md).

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
  fuentes["IGN, INE,<br>Catastro, Notariado"] -.-> valoracion
  valoracion --> app["Mapa, mercado<br>y tasación"]
  valoracion --> salidas["GeoLibre,<br>GeoJSON, CSV"]
```

Un solo motor de cálculo en JavaScript, sin paquetes, que corre igual en el navegador y en Node; el recolector de Google usa los mismos lectores de correo. Para que lea otro portal basta [un archivo](docs/portales.md), y para meterlo en otra aplicación, [un adaptador](docs/arquitectura.md#llevarlo-a-otro-sitio).

| Documentación | |
| --- | --- |
| [Instalación](docs/instalacion.md) | Las tres formas de usarlo y los problemas frecuentes |
| [Metodología](docs/metodologia.md) | Del correo al valor, con todas las constantes |
| [Métricas de tasación](docs/tasacion.md) | Qué miran tasadores, bancos y supervisores |
| [Fuentes](docs/fuentes.md) | Qué se consulta, con qué licencia, y la tabla del ITP |
| [Privacidad y aviso legal](docs/privacidad.md) | Dónde están tus datos y qué sale de tu ordenador |
| [Arquitectura](docs/arquitectura.md) y [portales](docs/portales.md) | Para quien quiera ampliarlo |

## Colaborar

Lo que más ayuda es avisar cuando un correo se lea mal: los portales cambian sus plantillas sin decirlo. Mira [cómo colaborar](CONTRIBUTING.md), la lista de [cambios](CHANGELOG.md) y cómo avisar de un [fallo de seguridad](SECURITY.md).

## Licencia

[MIT](LICENSE). Las tipografías Familjen Grotesk y Hanken Grotesk llevan la [SIL Open Font License](src/web/fuentes/LICENCIA-OFL.txt).

Proyecto independiente, sin relación con idealista, Fotocasa ni el Notariado. Puerto Quimera, sus calles y sus pisos no existen.
