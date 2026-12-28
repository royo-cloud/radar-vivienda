# Privacidad y aviso legal

## Dónde están tus datos

| Si usas… | El histórico está en… | Lo puede ver… |
| --- | --- | --- |
| El programa | [Una carpeta de tu usuario](instalacion.md#dónde-están-los-datos), en ese ordenador | Quien use tu usuario |
| La página | Ese navegador (IndexedDB) | Quien use ese navegador |
| El recolector | Tu hoja de cálculo de Google | Tú y con quien la compartas |
| La línea de comandos | La carpeta que elijas | Quien tenga acceso a ella |

No hay servidor, ni cuenta, ni estadísticas de uso. Quien mantiene este proyecto no recibe nada.

## Qué sale de tu ordenador

Tus correos, nunca. Solo consultas a estas fuentes, y solo con esto:

- al IGN, el nombre de las calles y el municipio, la calle que busques en Barrios, y la zona del mapa si activas el callejero;
- al Catastro, la calle y el municipio o la referencia de una parcela;
- al INE, nada tuyo;
- al Notariado, si lo aceptas, los códigos postales y el municipio. Su mapa está alojado en ArcGIS, de Esri.

En `radar.html`, cada consulta la inicias tú con un botón, y una política de seguridad impide que el navegador hable con ningún otro sitio, aunque hubiera un fallo en el programa. La página que sirve Google no puede llevar esa política, pero tampoco carga nada de fuera. El recolector consulta por su cuenta al IGN y al INE, y se puede apagar en Ajustes.

Los enlaces a los anuncios y a Google Maps se abren solo si los pulsas.

### El programa

Además de lo anterior, el programa se conecta con dos sitios:

- **Tu servidor de correo**, cifrado, para leer los mensajes de los portales. Abre las carpetas en modo de solo lectura y no sabe enviar, marcar, mover ni borrar. Los mensajes se bajan a tu ordenador, se leen y se tiran: solo queda [lo que se cuenta aquí abajo](#qué-no-se-guarda).
- **GitHub**, al abrirse y una vez al día, para saber si hay una versión nueva. No le dice nada de ti, pero GitHub ve tu dirección IP, como al abrir cualquier web. Se apaga en la pestaña Datos.

El IGN y el INE los consulta solo si dejas marcada la casilla al conectar el correo.

Para volver a entrar guarda en ese ordenador tu dirección y la contraseña de aplicación, esta cifrada con lo que ofrece el sistema: DPAPI en Windows y el Llavero en macOS. Eso protege de quien copie el disco, no de otro programa que ya esté funcionando con tu usuario. No se manda a nadie más que a tu servidor de correo, y nunca si no se puede comprobar quién es.

## Qué no se guarda

Ni el texto de los correos, ni la descripción de los anuncios, ni fotos, ni los enlaces de seguimiento, ni direcciones de correo, ni nombres. De cada aviso quedan la fecha, el número del anuncio, el precio, la dirección que publica el portal y las características de la vivienda.

## Lo que conviene no hacer

- **No publiques tu histórico.** Dice qué casas miras, dónde y por cuánto, y su contenido procede de portales que tienen derechos sobre él. Es para ti.
- **No lo uses para señalar a nadie.** Una vivienda en venta es la casa de alguien.
- **No compartas un correo sin repasarlo**, aunque lo hayas pasado por `anonimizar`.
- **No subas la copia de seguridad a un sitio público.** Lleva tus notas.

## Relación con los portales

El Radar no tiene relación con idealista, Fotocasa, el Notariado, el INE, la Comunidad de Madrid ni ningún otro servicio que menciona. Sus nombres son marcas de sus dueños y aparecen solo para explicar qué correos se saben leer.

No entra en los portales, no los rastrea y no salta ningún control: lee los correos que ellos te han enviado porque se los pediste. No se admiten contribuciones que cambien esto.

## Sin garantías

Las valoraciones son estimaciones hechas con precios de anuncio o con medias oficiales, y los pronósticos, probabilidades: dicen lo que suele pasar, no lo que va a pasar. No son una tasación, ni consejo financiero, fiscal o legal. Comprueba cada dato antes de decidir. El programa se ofrece tal cual, con la [licencia MIT](../LICENSE).
