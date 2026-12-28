# Añadir un portal

Un portal es un archivo en `src/portales/` que sabe leer sus correos. Con él funciona todo lo demás: el programa, el recolector, la página y la línea de comandos. No hace falta tocar nada más.

- [El contrato](#el-contrato)
- [Paso a paso](#paso-a-paso)
- [Lo que devuelve](#lo-que-devuelve)
- [Consejos](#consejos)

En [`demo/correos`](../demo/correos) hay un ejemplo inventado de cada tipo de correo, con la misma estructura que los de verdad.

## El contrato

```js
export const miPortal = {
  id: 'p', // una letra que no use otro portal
  nombre: 'Mi Portal',
  dominio: 'miportal.example', // con él busca sus correos el programa de escritorio

  /** ¿Es suyo este remitente? Con el dominio entero, para que no cuele uno parecido. */
  esSuyo: (de) => /@([\w-]+\.)*miportal\.example(?![\w.-])/i.test(de),

  /** Enlace a un anuncio -> marca que queda en el texto. Lo demás del enlace se tira. */
  marcaDeEnlace(url) {
    const m = url.match(/miportal\.example\/anuncio\/(\d+)/);
    return m ? `⟦P${m[1]}⟧` : null;
  },

  /** Número -> enlace limpio. null si no se puede reconstruir. */
  enlace: (id, ruta) => `https://www.miportal.example/anuncio/${id}`,

  /** Búsquedas de Gmail con las que el recolector encuentra sus correos. */
  gmail: {
    conAlerta: 'from:alertas@miportal.example "Tu búsqueda"', // los que llevan el nombre de una alerta
    deAlerta: (alerta) => `from:alertas@miportal.example "${alerta}"`, // los de una alerta concreta
    sinAlerta: (alerta) => `-"${alerta}"`, // para descartar las que ya se conocen
    favoritos: null, // los de favoritos, si los hay
  },

  /** Nombre de la búsqueda guardada de la que viene el correo, aunque sea de alquiler. null si no lo dice. */
  alertaDe: ({ asunto, texto }) => null,

  /** Un correo -> sus avisos. */
  leer({ asunto, fecha, texto }) {
    return [];
  },
};
```

`texto` es el correo ya limpio: una línea por bloque, sin HTML, sin espacios raros, con las entidades traducidas y con las marcas de los enlaces donde estaban.

## Paso a paso

1. **Consigue correos.** Un alta y una bajada de precio como mínimo. Para ver cómo queda su `texto`, guarda uno como `.eml` y ejecuta `node bin/radar.js anonimizar correo.eml`.
2. **Escribe el módulo.** Copia `src/portales/fotocasa.js`, que es el más corto. En `src/portales/comun.js` están las piezas repetidas: `leerRasgos` entiende «2 hab. 60 m² 3ª planta exterior con ascensor», `leerLugar` trocea «Calle X, 5, Barrio, Municipio», `leerMarcas` busca «a reformar» u «ocupado», y `RE_PRECIO` reconoce un precio de venta.
3. **Añádelo a la lista** de `src/portales/index.js`.
4. **Inventa los correos de prueba** en `test/apoyo/correos.js`, con la estructura de los reales, calles de Puerto Quimera y números entre 900000000 y 900999999. Pon también un ejemplo en `demo/correos`.
5. **Escribe la prueba** en `test/unidad/portales.test.js`. Ya hay una que comprueba el contrato de todos los portales de la lista.
6. `npm run comprobar` y listo.

## Lo que devuelve

Una lista de avisos. La forma completa está en [`src/nucleo/tipos.js`](../src/nucleo/tipos.js).

| Campo | Obligatorio | Qué es |
| --- | --- | --- |
| `portal`, `fecha` | Sí | La letra del portal y la fecha que llega en la entrada, con su hora |
| `tipo` | Sí | `alta`, `precio`, `visto`, `baja` o `vuelve`. En la duda, `visto` |
| `precio` | Sí | Número, sin separadores |
| `id` | Casi siempre | Número del anuncio. `null` si el correo no lo trae |
| `alerta` | Sí | Nombre de la búsqueda guardada. `null` en los de favoritos |
| `antes` | Si lo dice | Precio anterior |
| `m2`, `hab`, `planta`, `asc`, `ext`, `garaje`, `banos` | Si lo dice | Sin el dato, no se pone. Nunca se supone |
| `dir`, `barrio`, `municipio` | Si lo dice | El municipio hace falta para situar la calle. Si el portal no da el barrio, vale el nombre de la alerta: apunta su letra en `PORTALES_SIN_BARRIO` (`src/nucleo/viviendas.js`) |
| `marcas` | Si lo dice | Letras de `leerMarcas` |
| `ruta` | Si hace falta | Camino del enlace, cuando no se puede rehacer solo con el número |

## Consejos

- **Los alquileres no cuentan.** Si el precio es al mes, el aviso se descarta.
- **Cuidado con lo recomendado.** Al pie suelen ir «pisos similares»: son otros anuncios, no una novedad del tuyo. Se apuntan como `visto`.
- **Un correo puede traer varias fichas.** Prueba con tres: cada una tiene que quedarse con su número, y no con el de la vecina.
- **Exige más de una pista.** Una línea es una ficha si lleva cabecera, precio y rasgos. Con una sola, cualquier frase de la descripción parece un piso.
- **Nada de lo que identifica al lector debe sobrevivir.** Los enlaces de los correos llevan parámetros de seguimiento: solo se guarda el número del anuncio.
- **Apps Script no es Node.** Este código también corre allí, así que no uses `URL`, `fetch` ni `Buffer`.
