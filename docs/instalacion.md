# Instalación

Hay cuatro maneras de usar el Radar, además de la demostración. El histórico se exporta en CSV y se puede cargar en la página y en la línea de comandos.

| | Se actualiza solo | Vale para | Hace falta |
| --- | --- | --- | --- |
| [Página conectada a Gmail](#página-conectada-a-gmail) | Sí, al abrirla | Gmail | Un navegador y una llave de Google |
| [Recolector para Gmail](#recolector-para-gmail) | Sí, cada hora | Gmail | Una cuenta de Google |
| [Página con una copia del correo](#página-con-una-copia-del-correo) | No | Cualquier correo | Un navegador |
| [Línea de comandos](#línea-de-comandos) | Si lo programas | Cualquier correo con IMAP | Node 22 y Git |

Antes de nada, crea tus alertas en idealista y en Fotocasa con **filtros amplios**. El Radar aprende de lo que llega: si la alerta solo deja pasar pisos de tres habitaciones por menos de 200.000 €, no sabrá si 200.000 € es caro. Para valorar hacen falta 15 viviendas comparables, y a partir de unas 60 [acierta más](metodologia.md#7-cuánto-acierta).

Para ver cómo es sin instalar nada, abre la [demostración](https://royo-cloud.github.io/radar-vivienda/). Enseña Puerto Quimera, una ciudad inventada.

## Página conectada a Gmail

La [página](https://royo-cloud.github.io/radar-vivienda/#datos) lee tus alertas directamente de Gmail y las guarda en tu navegador. No hay ningún servidor de por medio, así que Google pide que la conexión use una **llave tuya**. Es gratis y se crea una vez:

1. En la pestaña **Datos**, pulsa **Conectar con Gmail** y abre **Crear mi llave en Google** con la cuenta que recibe las alertas. Es el [modo personal](https://support.google.com/cloud/answer/15544987) de Google: la llave solo sirve para esa cuenta y no pasa por ninguna revisión.
2. Elige **Aplicación web** y, en **URI de redireccionamiento autorizados**, pega la dirección que te da la página.
3. Acepta las condiciones, pulsa **Continuar** y descarga el archivo **JSON**.
4. Lleva ese archivo a la página y pulsa **Conectar con Gmail**.

Si marcas **Recordar el permiso**, la página se pone al día sola cada vez que la abres. Si no, vuelve a preguntar a Google en cada lectura.

Pide un solo permiso, el de leer el correo (`gmail.readonly`): no puede enviar, borrar ni marcar nada. **Desconectar** lo retira; también se puede quitar en [tu cuenta de Google](https://myaccount.google.com/connections).

Funciona en cualquier sitio que sirva `radar.html` por https, también en una copia tuya del repositorio. Abierto con doble clic no: Google solo devuelve el permiso a una dirección de internet.

## Recolector para Gmail

Es un programa que se queda en tu cuenta de Google, lee las alertas cada hora y las apunta en una hoja de cálculo tuya. Nadie más interviene.

1. Crea una hoja en [sheets.new](https://sheets.new) y ponle un nombre.
2. Abre **Extensiones → Apps Script**.
3. En `Código.gs`, borra lo que haya y pega el contenido de [`Codigo.gs`](../dist/apps-script/Codigo.gs). En GitHub, el botón «Copy raw file», arriba a la derecha del archivo, lo copia entero.
4. Junto a «Archivos», pulsa **+ → HTML**, llámalo `Radar` y pega [`Radar.html`](../dist/apps-script/Radar.html) en lugar de lo que trae.
5. En **Configuración del proyecto** (la rueda dentada), marca **Mostrar el archivo de manifiesto "appsscript.json" en el editor**. Vuelve al editor, ábrelo y pega [`appsscript.json`](../dist/apps-script/appsscript.json).
6. Guarda, elige la función **instalar** y pulsa **Ejecutar**.
7. Google pide permiso. Como el programa es tuyo y no ha pasado por su revisión, avisa de que no está verificado: entra en la configuración avanzada y continúa. Los permisos están [explicados abajo](#qué-permisos-pide).
8. Vuelve a la hoja. En la pestaña **Zonas** están tus alertas: marca la casilla **activa** de las que quieras seguir.
9. Recarga la hoja y, en el menú **Radar**, pulsa **Leer ahora el correo**. Después, **Abrir el radar**.

Para que dos alertas se analicen juntas, ponles el mismo nombre en la columna «zona». Para no leer correos antiguos, escribe una fecha en «desde»: `2026-03-01` o `1/3/2026`.

> El histórico se lee por tandas de 60 correos cada hora, para no molestar a Gmail. Mil correos tardan unas 17 horas en cargarse solos; el menú «Leer ahora el correo» adelanta una tanda. La velocidad se cambia en la pestaña «Ajustes».

### Qué permisos pide

| Permiso | Para qué |
| --- | --- |
| Leer el correo (`gmail.readonly`) | Buscar y leer las alertas. No permite enviar, borrar ni marcar nada |
| Esta hoja de cálculo (`spreadsheets.currentonly`) | Apuntar los avisos. No da acceso a otras hojas ni a Drive |
| Ejecutarse sin que estés delante (`script.scriptapp`) | La lectura de cada hora |
| Conectarse a un servicio externo (`script.external_request`) | Preguntar al IGN y al INE, y al Notariado si lo activas |
| Mostrar contenido en la hoja (`script.container.ui`) | El menú y la ventana del Radar |

Para quitarlo, menú **Radar → Parar la lectura automática** y retira el acceso en [los permisos de tu cuenta](https://myaccount.google.com/permissions).

### Abrirlo en su propia dirección

Con **Implementar → Nueva implementación → Aplicación web**, ejecutada como tú y con acceso solo para ti, el Radar tiene su dirección y se puede abrir desde el móvil. Una aplicación web no está «dentro» de la hoja, así que antes hay que cambiar en `appsscript.json` el permiso `spreadsheets.currentonly` por `spreadsheets`, que da acceso a todas tus hojas.

### Desde la terminal

Con [clasp](https://github.com/google/clasp), la herramienta oficial, y la [API de Apps Script](https://script.google.com/home/usersettings) activada:

```bash
git clone https://github.com/royo-cloud/radar-vivienda && cd radar-vivienda
npx @google/clasp login
npx @google/clasp create-script --type sheets --title "Radar de vivienda" --rootDir dist/apps-script
npm run construir          # el paso anterior sustituye el manifiesto; esto lo recupera
npx @google/clasp push --force
```

Sigue en el paso 6. Para actualizar, repite los dos últimos.

### Actualizar

Pega la versión nueva de `Codigo.gs` y de `Radar.html` y ejecuta **instalar** otra vez. El histórico se conserva y se añaden las columnas que falten.

## Página con una copia del correo

[Descarga `radar.html`](https://github.com/royo-cloud/radar-vivienda/releases/latest/download/radar.html), ábrelo con doble clic y, en la pestaña **Datos**, arrastra tus correos. Se leen en tu navegador y ahí se quedan. Vale repetir: lo que ya estaba no se duplica.

Cómo sacar la copia:

- **Gmail.** Crea una etiqueta con las alertas. En [Google Takeout](https://takeout.google.com) quita todo menos Correo y elige solo esa etiqueta. Llega un `.zip`: arrástralo tal cual, sin descomprimirlo.
- **Apple Mail.** Elige el buzón y **Buzón → Exportar buzón**. Sale un paquete `.mbox`; ábrelo con «Mostrar contenido del paquete» y arrastra el archivo `mbox` que hay dentro.
- **Thunderbird.** Selecciona los mensajes y **Archivo → Guardar como → Archivo**. Salen archivos `.eml`.
- **Outlook.** Selecciona el mensaje y **Más acciones → Guardar como**. Tiene que salir un `.eml`; el Outlook clásico de Windows guarda `.msg`, que el Radar no sabe leer.

Después, en la misma pestaña:

1. **Situar las calles** pregunta al IGN dónde está cada una. Se envía el nombre de la calle y el municipio, nada más.
2. **Traer el índice de precios** pide al INE el de tu comunidad.
3. **Traer los precios escriturados** consulta al Notariado los de tus códigos postales, si aceptas sus condiciones.

Los datos se guardan en ese navegador, y un navegador puede borrarlos si se limpia. Descarga la **copia de seguridad** de vez en cuando: lleva los avisos, las notas, los costes y las calles situadas, y se recupera arrastrándola al mismo sitio que los correos. También sirve para pasar a otro ordenador. El CSV lleva solo los avisos.

## Línea de comandos

Con [Node](https://nodejs.org) 22 o posterior y [Git](https://git-scm.com), sin instalar nada más:

```bash
npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar
```

Lee `.mbox`, `.eml`, `.csv` y el `.zip` de Takeout. Crea la carpeta `radar` con:

| Archivo | Qué es |
| --- | --- |
| `radar.html` | La aplicación con tus datos dentro |
| `historico.csv` | Todos los avisos |
| `zonas.json` | Tus zonas y las alertas de cada una |
| `calles.csv` | Las calles situadas, si usas `--situar` |
| `<zona>.geolibre.json`, `<zona>.geojson` | El mapa para GeoLibre u otro programa, si hay calles situadas |

Repetirlo con correos nuevos y la misma carpeta añade lo que falte. `--juntar "Mi zona"` une todas las alertas en una, y `--salida` cambia la carpeta.

### Con cualquier correo, por IMAP

[`correo_imap.py`](../herramientas/correo_imap.py) baja solo los mensajes de los portales. Usa Python 3.9 o posterior sin paquetes, abre el buzón en modo de solo lectura y no guarda la contraseña:

```bash
curl -O https://raw.githubusercontent.com/royo-cloud/radar-vivienda/main/herramientas/correo_imap.py
python3 correo_imap.py --servidor imap.example.com --usuario yo@example.com
npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar
```

Muchos proveedores piden una «contraseña de aplicación». Outlook.com y Hotmail ya no admiten ninguna, así que con ellos no funciona.

La segunda vez solo baja lo nuevo. Para que se haga solo, pon las dos últimas órdenes en un programador de tareas y la contraseña en la variable de entorno `RADAR_CLAVE`: sin ella, la pide por teclado.

## Problemas frecuentes

**No encuentra mis alertas.** Se buscan los correos de `noresponder@idealista.com` y `enviosfotocasa@fotocasa.es` que llevan una búsqueda guardada de venta, en español. Mira que no estén en la papelera o en spam: ahí no se busca.

**No hay viviendas para valorar.** Hacen falta 15 comparables en la zona. Junta alertas vecinas con el mismo nombre o amplía sus filtros.

**Una calle no sale en el mapa.** O el anuncio no la dice, o CartoCiudad no la reconoce. En la pestaña «Calles» de la hoja, o en `calles.csv`, aparece como «no encontrada»; puedes escribir ahí su latitud y su longitud.

**Se lee mal un correo.** Los portales cambian sus plantillas. Prepara una copia sin datos personales con `npx github:royo-cloud/radar-vivienda anonimizar correo.eml`, repásala y [abre una incidencia](https://github.com/royo-cloud/radar-vivienda/issues/new?template=correo-mal-leido.yml).

**Google corta la lectura.** Una cuenta gratuita tiene 90 minutos diarios de ejecución automática. Baja «correos por pasada» en Ajustes; lo que falte se lee en la siguiente hora.

**Un piso aparece dos veces.** Sus anuncios se contradicen en algo: metros, habitaciones, planta o calle. La regla está en [Del aviso a la vivienda](metodologia.md#2-del-aviso-a-la-vivienda).
