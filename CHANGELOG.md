# Cambios

Este archivo sigue el formato de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/).

## [1.2.0] - 2026-12-28

Un programa para Windows y Mac: se instala, se conecta el correo y se queda vigilando.

`Radar-de-vivienda-Windows.exe` y `Radar-de-vivienda-Mac.dmg` están en los archivos de esta versión. No van firmados, así que el sistema avisa la primera vez: [cómo abrirlos](https://github.com/royo-cloud/radar-vivienda/blob/main/docs/instalacion.md#por-qué-avisa-el-sistema).

### Añadido

- **El programa.** Entra en tu correo con una contraseña de aplicación, sin poder cambiar nada, lee tus alertas desde la primera y después mira cada media hora. Vale para Gmail, iCloud, Yahoo y cualquier correo con IMAP.
- Avisos cuando sale o baja un piso a buen precio y como el que buscas en Anticipar, o cuando cambia uno marcado como «Me interesa». Al pulsarlos se abre su ficha.
- Un icono junto al reloj con los pisos que conviene mirar y las rebajas que se esperan.
- El histórico, en una carpeta de tu ordenador: un CSV, con una copia de cada uno de los últimos diez días que cambió. La contraseña la cifra el sistema.
- Las calles se sitúan solas en el mapa y el índice del INE llega sin pedirlo, si se deja marcado al conectar.
- Los instaladores los hace GitHub a partir del código, se prueban en cada sistema y llevan un certificado de procedencia.

### Cambiado

- Para quien añada un portal: ahora declara también su `dominio`.
- Para quien escriba un anfitrión: ahora lleva también `vaciar`.

## [1.1.0] - 2026-12-27

El histórico sirve para anticipar, y el Radar sirve desde el primer día.

### Añadido

- **Anticipar**, la pestaña con la que se abre. La probabilidad de que cada piso baje de precio en 30 días, en qué fechas es más fácil y en cuánto se quedaría; los que conviene mirar ya, con lo que ahorraría esperar; cada cuánto sale uno como el que buscas; hacia dónde va el precio, y una prueba hacia atrás que dice si se cumple.
- La ficha de cada vivienda cuenta qué puede pasar y hace los números para negociar.
- Decir cómo está un piso, después de ver las fotos: a reformar, normal o reformado. El valor se recalcula al momento.
- **Barrios**: los 135 de Madrid con el precio escriturado del INE, puesto al día. Dónde llega un presupuesto, dónde más ha subido y dónde renta más. Se busca también por calle, y cada barrio tiene su enlace.
- Tasar un piso en cualquier barrio de Madrid sin haber cargado un correo, y ver el cálculo paso a paso.
- Una zona de Madrid tiene valor desde la primera vivienda, con los precios oficiales, y pasa a compararse con sus vecinas cuando hay 15.

### Cambiado

- El modelo parte de lo que cambia el precio cada rasgo en Madrid, Barcelona y Valencia, medido con 147.536 inmuebles. Con 20 viviendas, el error mediano baja del 14,3 % al 12,9 % en los barrios de Madrid.
- Los barrios con pocos anuncios parten de su precio oficial y no del de sus vecinos.
- El examen del modelo se hace ahora con datos abiertos de tres ciudades, y se puede repetir.
- Se reconocen más maneras de decir que un piso está reformado o por reformar.

### Corregido

- «Carga tus alertas» lleva hasta el recuadro, también en el móvil, y explica cómo sacar los correos de Gmail.
- La carga ya no se queda en «Leyendo…»: un CSV sin zona, un correo reenviado o uno arrastrado desde Gmail dicen qué ha pasado y qué hacer.
- Los archivos se pueden soltar en cualquier parte de la página. Antes, fuera del recuadro, el navegador la sustituía por el archivo.
- El selector ya no filtra por extensión: algunos móviles no dejaban elegir un `.eml` o un `.mbox`.
- Un correo dañado dentro de un `.zip` no impide leer los demás.

## [1.0.0] - 2026-12-25

Primera versión pública.

### Incluye

- Lectura de las alertas de idealista y Fotocasa: altas, cambios de precio, retiradas y vueltas, también de favoritos.
- Tres formas de uso: recolector automático en Google Apps Script, página que se abre en el navegador y línea de comandos.
- Lectura directa del `.zip` de Google Takeout, además de `.mbox` y `.eml`, y descargador para cualquier correo con IMAP.
- Agrupación de anuncios repetidos en viviendas, con días en venta y rebajas reales.
- Valoración por comparación y por regresión, con testigos, coeficientes de homogeneización, rango del 80 % y nivel de fiabilidad.
- Métricas de tasación: valor ajustado, coste y suelo residual, renta, media de seis años, hipoteca según la tasación.
- Medida de la calidad del modelo en cada zona con las métricas del Banco de España y de la IAAO, incluido el VEI de 2026.
- Situación de calles con CartoCiudad, portales posibles y datos del edificio con el Catastro, índice del INE y precios del Notariado.
- Exportación a GeoLibre, GeoJSON y CSV, informe imprimible y copia de seguridad completa.
- Ciudad inventada de demostración.

[1.2.0]: https://github.com/royo-cloud/radar-vivienda/releases/tag/v1.2.0
[1.1.0]: https://github.com/royo-cloud/radar-vivienda/releases/tag/v1.1.0
[1.0.0]: https://github.com/royo-cloud/radar-vivienda/releases/tag/v1.0.0
