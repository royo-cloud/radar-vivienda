# Colaborar

Gracias por echar una mano. Lo que más ayuda, por este orden:

1. **Avisar de un correo que se lee mal.** Los portales cambian sus plantillas y la única forma de enterarse es que alguien lo cuente. `npx github:royo-cloud/radar-vivienda anonimizar correo.eml` prepara una versión sin datos personales; repásala y pégala en una [incidencia](https://github.com/royo-cloud/radar-vivienda/issues/new?template=correo-mal-leido.yml).
2. **Añadir un portal.** Es un archivo y una prueba: [docs/portales.md](docs/portales.md).
3. **Poner al día los datos de partida**, como el ITP de tu comunidad (`src/datos/comunidades.js`), con su fuente.

## Preparar el entorno

Hacen falta Node 22 o posterior y Python 3. NumPy es opcional: con él, las pruebas contrastan los cálculos con otra implementación.

```bash
git clone https://github.com/royo-cloud/radar-vivienda
cd radar-vivienda
npm install
npx playwright install chromium   # para las pruebas en el navegador
npm run demo          # abre la ciudad inventada
npm run comprobar     # todo lo que pasa la integración continua
```

| Orden | Qué hace |
| --- | --- |
| `npm run construir` | Rehace `dist/` a partir de `src/` |
| `npm test` | Pruebas de unidad y del recolector, con un Google simulado |
| `npm run test:navegador` | La aplicación entera en Chromium |
| `npm run test:programa` | El programa de escritorio, abierto y contra un buzón de mentira. Antes, `npm ci` en `programa/` |
| `npm run test:python` | El descargador de correo por IMAP |
| `npm run lint` y `npm run tipos` | Estilo y tipos |
| `npm run generar-demo` | Rehace la ciudad inventada |
| `npm run imagenes` | Rehace las imágenes de la documentación |

Para abrir el programa de escritorio, `npm ci && npm run abrir` en la carpeta `programa/`; `npm run empaquetar` hace el instalador del sistema en el que estés.

`dist/` va en el repositorio para que se pueda usar sin instalar nada. Si tocas `src/`, construye y sube los dos.

## Reglas del código

- **Nada de datos reales.** Ni correos, ni direcciones de viviendas en venta, ni números de anuncio, ni siquiera en una prueba. Los ejemplos usan Puerto Quimera y números entre 900000000 y 900999999, y hay una prueba que lo vigila. Las calles conocidas solo valen para probar que se entienden sus nombres.
- **Sin paquetes de terceros.** Lo que lee tu correo se tiene que poder leer entero. La única pieza de fuera es Electron, en el programa de escritorio.
- **El buzón no se toca.** El lector de correo no manda ninguna orden que marque, mueva o borre.
- **El núcleo no sabe dónde corre.** `src/nucleo` no toca el navegador, ni Node, ni Google.
- **Ningún número sin fuente.** Un umbral o una fórmula nuevos llevan su referencia en [docs/tasacion.md](docs/tasacion.md) o en [docs/fuentes.md](docs/fuentes.md).
- **No se visitan los portales.** El Radar solo lee lo que ellos han mandado por correo. No se aceptan rastreadores.
- El código y los comentarios están en español, y los comentarios explican por qué, no qué.

## Cambios en la valoración

Si tocas `src/nucleo/modelo.js` o `src/nucleo/tasacion/`, cuenta en la petición cómo cambian el error mediano y la anchura del rango en la demostración y, si puedes, en una zona tuya (solo las cifras, sin decir cuál es). Un modelo más complicado tiene que ganarse el sitio.

Al colaborar aceptas que tu aportación se publique con la [licencia MIT](LICENSE).
