# Arquitectura

```mermaid
flowchart LR
  correo[("Correo")] --> portales
  subgraph nucleo ["Núcleo común"]
    portales["Portales<br>leen cada correo"] --> historico["Histórico<br>avisos"]
    historico --> viviendas["Viviendas<br>anuncios agrupados"]
    viviendas --> valoracion["Valoración<br>testigos y regresión"]
    viviendas --> prevision["Previsión<br>frecuencia y tamaño de las rebajas"]
    fuentes["Fuentes<br>IGN, INE, Catastro, Notariado"] -.-> valoracion
    abiertos["Datos de dentro<br>lo que se sabe de antemano"] -.-> valoracion & prevision
  end
  valoracion & prevision --> app["Aplicación<br>pronósticos, mapa, mercado, tasación"]
  valoracion --> salidas["GeoLibre, GeoJSON,<br>CSV, informe"]
```

El cálculo es uno solo y corre igual en el navegador y en Node. En Google Apps Script corren los mismos lectores de correo y las mismas fuentes; allí no se valora nada, porque lo hace la página al abrirse. Lo que cambia es de dónde llega el correo y dónde se guarda.

| Carpeta | Qué hay | Qué no puede hacer |
| --- | --- | --- |
| `src/nucleo` | Histórico, viviendas, modelo, previsión, tasación, métricas | Tocar el navegador, Node, Google o la red |
| `src/portales` | Un lector por portal | Saber quién le pasa el correo |
| `src/correo` | `.eml`, `.mbox`, `.zip` y HTML a texto | – |
| `src/fuentes` | IGN, INE, Catastro, Notariado | Hacer la petición: solo dicen qué hay que pedir |
| `src/salidas` | CSV, GeoJSON, GeoLibre, informe, copia de seguridad | Calcular |
| `src/datos` | ITP, valores de partida, efectos y frecuencias que ya se conocen, y los barrios de Madrid | – |
| `src/web` | La aplicación | Saber dónde se guarda: se lo dice el anfitrión |
| `src/apps-script` | El recolector | Escribir fuera de su hoja |
| `src/programa` | El programa de escritorio: entrar en el correo, guardar en el disco, el icono y los avisos | Cambiar nada en el buzón, ni calcular: lo hace la página |
| `src/cli` | La línea de comandos | – |
| `programa` | Con qué se hacen los instaladores | Llevar código del Radar: lo copia de `src` y `dist` |
| `herramientas` | Construir `dist/`, las imágenes, y rehacer los datos abiertos y su validación | Hacer falta para usar el Radar |

Las formas de los datos están en [`src/nucleo/tipos.js`](../src/nucleo/tipos.js).

## Decisiones

**El aviso es la verdad.** Solo se guarda lo que dijo cada correo. Viviendas, días en venta y valores se recalculan siempre, así que cambiar una fórmula no pide migrar nada.

**Sin paquetes de terceros.** Esto lee tu correo. Cuanto menos código ajeno, menos hay que confiar y menos se rompe solo. Los de desarrollo son para probar, revisar y empaquetar. El programa de escritorio lleva una pieza de fuera, Electron, que hace de navegador; hasta el cliente de correo (`src/programa/imap.js`) está escrito aquí, para que se pueda leer entero lo que se hace con la contraseña.

**El programa enseña la misma página.** `src/programa` hace lo que un navegador no puede: entrar en el correo, escribir en el disco, quedarse junto al reloj. No interpreta los correos ni calcula: se los pasa a `dist/radar.html`, que es la de siempre y que pide las cosas por un puente de dos funciones. Así hay una sola aplicación que mantener y probar.

**Las fuentes son generadores.** Apps Script hace las peticiones de forma síncrona, y el navegador y Node, no. Cada fuente cede una dirección y recibe su JSON; dos funciones de veinte líneas en `src/fuentes/consultas.js` la conducen de una manera u otra. De paso, se prueban sin red.

```js
export function* indiceDePrecios(comunidad) {
  const series = yield 'https://servicios.ine.es/…';
  return series.find((s) => s.Nombre.startsWith(comunidad));
}
```

**Siempre hay un punto de partida.** Ni el valor ni los pronósticos empiezan de cero. Cada modelo parte de lo que se sabe (`src/datos/previos.js`, `src/datos/mercado.js`) con un peso escrito en viviendas o en rebajas, y los datos de la zona lo corrigen. Así sirve con quince pisos y no estorba con quinientos.

**Otra ciudad.** Para tener lo que tiene Madrid hace falta un archivo como `src/datos/madrid.js`: precio escriturado por barrio, contornos y cómo es el piso medio. `prepararCiudad` (`src/nucleo/ciudad.js`) hace el resto. idealista18 trae también Barcelona y Valencia, y el INE, los precios de todas.

**Un solo archivo.** `dist/radar.html` lleva dentro el programa, los estilos, las letras y la demostración. Se abre con doble clic y se puede guardar o mandar como cualquier archivo. `herramientas/construir.js` une los módulos sin comprimirlos ni transformarlos: lo que pegas en tu cuenta de Google se puede leer.

**Una política de seguridad estricta.** La página lleva la huella de su propio programa y la lista de sitios con los que puede hablar. Aunque un correo malicioso colara código, el navegador no lo ejecutaría ni lo dejaría conectarse a otra parte. La que sirve Google no puede llevarla, porque Google añade código suyo.

**`dist/` está en el repositorio.** Así se puede usar sin instalar nada. La integración continua falla si no corresponde a `src/`.

## Llevarlo a otro sitio

La aplicación recibe un **anfitrión**, un objeto que guarda, descarga y da los datos. Hay tres, en `src/web/anfitriones`: el del navegador (`local.js`), el de Google (`google.js`) y el del programa de escritorio (`programa.js`). Para meterla en otra parte, como una extensión, se escribe otro:

```js
import { arrancar } from './src/web/principal.js';

arrancar({
  id: 'mio',
  red: true, // ¿puede cargar el callejero de fondo?
  zonasEditables: true,

  /** Los datos al abrir. */
  cargar: async () => ({
    datos: { zonas: [], eventos: [], calles: [], notariado: [], indices: {}, notas: {}, referencias: {}, poligonos: {}, fincas: {} },
    ejemplo: false,
    hoy: '2026-12-25',
  }),

  /** Guarda una parte de los datos. `clave` llega cuando solo ha cambiado una entrada. */
  guardar: async (parte, valor, clave) => {},

  /** Entrega un archivo al usuario. */
  descargar: async (nombre, contenido, tipo) => {},

  /** Borra todo lo guardado. */
  vaciar: async () => {},

  /** Pide un JSON a una fuente oficial. */
  pedirJson: async (url) => (await fetch(url)).json(),

  /** Opcional: pinta en la pestaña Datos cómo se añaden correos. */
  iniciarConexion: (contenedor) => {},
});
```

El cálculo también se puede usar suelto, sin aplicación:

```js
import { analizarZona } from './src/nucleo/analisis.js';
import { pronosticar } from './src/nucleo/prevision.js';
import { valorar } from './src/nucleo/tasacion/valoracion.js';

const { viviendas, comparables, modelo, calibracion, prevision } = analizarZona({ filas, zona, hoy: '2026-12-25' });
valorar({ m2: 75, planta: 2, asc: 1, ext: 1, marcas: '' }, comparables, modelo, calibracion);
// { em2, minimo, maximo, nivel, comparacion, regresion }

pronosticar(viviendas[0], prevision);
// { probabilidad, quieto, previas, sigue, seVa, precio, ahorro, ventana }
```

## Pruebas

| Qué | Dónde |
| --- | --- |
| Cada módulo, con casos pequeños | `test/unidad` |
| De una ciudad entera a correos y de vuelta, sin perder nada | `test/unidad/ida-y-vuelta.test.js` |
| El recolector ya construido, dentro de un Google simulado | `test/unidad/apps-script.test.js` |
| Los cálculos, contra otra implementación en Python | `test/referencia` |
| La aplicación en Chromium: cargar, situar, recargar, exportar, restaurar, teclado, móvil | `test/navegador` |
| El lector de correo, contra un servidor de mentira que apunta cada orden | `test/unidad/programa.test.js` |
| El programa de escritorio abierto de verdad, en Windows, macOS y Linux: conectar, leer, cerrar, volver, avisar | `test/programa` |
| Cada instalador, instalado en su sistema | `.github/workflows/programa.yml` |
| Que `dist/` esté al día y que no haya datos reales en el repositorio | `test/unidad/proyecto.test.js` |

La ciudad inventada (`demo/generar.js`) se genera con efectos y frecuencias conocidos, así que también sirve de examen: los modelos tienen que recuperarlos.
