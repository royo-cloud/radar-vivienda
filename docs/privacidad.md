# Privacidad y aviso legal

## Dónde están tus datos

| Si usas… | El histórico está en… | Lo puede ver… |
| --- | --- | --- |
| La página | Ese navegador (IndexedDB) | Quien use ese navegador |
| El recolector | Tu hoja de cálculo de Google | Tú y con quien la compartas |
| La línea de comandos | La carpeta que elijas | Quien tenga acceso a ella |

No hay servidor, ni cuenta, ni estadísticas de uso. Quien mantiene este proyecto no recibe nada.

## Qué sale de tu ordenador

Tus correos, nunca. Solo consultas a estas fuentes, y solo con esto:

- a Gmail, si conectas la página, la búsqueda de tus alertas. Los mensajes van de Google a tu navegador y no pasan por nadie más;
- al IGN, el nombre de las calles y el municipio, y la zona del mapa si activas el callejero;
- al Catastro, la calle y el municipio o la referencia de una parcela;
- al INE, nada tuyo;
- al Notariado, si lo aceptas, los códigos postales y el municipio. Su mapa está alojado en ArcGIS, de Esri.

En `radar.html`, cada consulta la inicias tú con un botón, salvo la lectura de Gmail si pediste recordar el permiso, y una política de seguridad impide que el navegador hable con ningún otro sitio, aunque hubiera un fallo en el programa. La página que sirve Google no puede llevar esa política, pero tampoco carga nada de fuera. El recolector consulta por su cuenta al IGN y al INE, y se puede apagar en Ajustes.

Los enlaces a los anuncios y a Google Maps se abren solo si los pulsas.

## Si conectas la página a Gmail

Google da permiso para leer todo el correo, porque no tiene uno más pequeño que sirva. La página solo pide los mensajes de idealista y de Fotocasa, y de cada uno guarda sus avisos, no el texto.

En ese navegador quedan tu dirección, la llave que creaste y, si marcas «Recordar el permiso», un permiso duradero. Quien pueda usar ese navegador podría aprovecharlo: no lo marques en un ordenador compartido. No van en la copia de seguridad, y **Borrar mis datos** los elimina.

## Qué no se guarda

Ni el texto de los correos, ni la descripción de los anuncios, ni fotos, ni los enlaces de seguimiento, ni las direcciones de correo de los mensajes, ni nombres. De cada aviso quedan la fecha, el número del anuncio, el precio, la dirección que publica el portal y las características de la vivienda.

## Lo que conviene no hacer

- **No publiques tu histórico.** Dice qué casas miras, dónde y por cuánto, y su contenido procede de portales que tienen derechos sobre él. Es para ti.
- **No lo uses para señalar a nadie.** Una vivienda en venta es la casa de alguien.
- **No compartas un correo sin repasarlo**, aunque lo hayas pasado por `anonimizar`.
- **No subas la copia de seguridad a un sitio público.** Lleva tus notas.

## Relación con los portales

El Radar no tiene relación con idealista, Fotocasa, el Notariado ni ningún otro servicio que menciona. Sus nombres son marcas de sus dueños y aparecen solo para explicar qué correos se saben leer.

No entra en los portales, no los rastrea y no salta ningún control: lee los correos que ellos te han enviado porque se los pediste. No se admiten contribuciones que cambien esto.

## Sin garantías

Las valoraciones son estimaciones hechas con precios de anuncio. No son una tasación, ni consejo financiero, fiscal o legal. Comprueba cada dato antes de decidir. El programa se ofrece tal cual, con la [licencia MIT](../LICENSE).
