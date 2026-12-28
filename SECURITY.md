# Seguridad

El Radar trata correos y datos personales, así que estos fallos importan más que ningún otro:

- que un correo o un anuncio consiga ejecutar código en la página;
- que algún dato salga hacia un sitio que no esté en [docs/privacidad.md](docs/privacidad.md);
- que el recolector pueda hacer más de lo que dicen sus permisos;
- que el programa cambie algo en un buzón, mande la contraseña a otro sitio o la deje sin cifrar.

## Cómo avisar

Usa [«Report a vulnerability»](https://github.com/royo-cloud/radar-vivienda/security/advisories/new), en la pestaña Security. El aviso es privado. Si el botón no aparece, abre una incidencia que solo diga que quieres avisar de un fallo de seguridad, sin contar cuál. No adjuntes correos reales.

## Versiones con soporte

Se corrige la última versión publicada.

## Qué protege hoy

- Todo texto que viene de un correo se escapa antes de pintarse, y hay pruebas con correos maliciosos.
- `radar.html` lleva una política de seguridad estricta: solo ejecuta su propio programa, identificado por su huella, y solo puede hablar con los servicios de [esta lista](docs/privacidad.md#qué-sale-de-tu-ordenador). La versión que sirve Google no la lleva, porque Google añade código suyo a la página.
- El recolector tiene permiso de lectura del correo y acceso a una única hoja de cálculo.
- El programa entra en el correo solo por una conexión cifrada y con el certificado comprobado. No tiene escrita ninguna orden que cambie el buzón, y una prueba vigila las que manda.
- La ventana del programa va aislada: sin acceso a Node ni al disco, sin poder ir a otra página y con la misma política que `radar.html`. Lo que puede pedir está en una lista, en `src/programa/principal.js`.
- Los instaladores los hace GitHub a partir del código y llevan un certificado de procedencia que se puede comprobar. No van firmados con un certificado de pago.
- El código no usa paquetes de terceros. El programa lleva además Electron, que es el navegador que lo enseña: sus fallos de seguridad se corrigen publicando una versión nueva.
