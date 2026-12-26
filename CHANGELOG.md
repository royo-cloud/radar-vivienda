# Cambios

Este archivo sigue el formato de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/).

## Sin publicar

### Añadido

- La página se conecta a Gmail sin servidor de por medio: lee solo las alertas, con permiso de solo lectura, y puede ponerse al día sola al abrirla. Cada usuario usa una llave de Google suya, que se crea una vez.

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

[1.0.0]: https://github.com/royo-cloud/radar-vivienda/releases/tag/v1.0.0
