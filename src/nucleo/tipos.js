/**
 * Diccionario de datos: la forma de lo que pasa de un módulo a otro. No tiene
 * código; lo usan las anotaciones y el comprobador de tipos (`npm run tipos`).
 *
 * El camino es: correo -> Aviso -> Fila -> Anuncio -> Vivienda -> Valoracion.
 */

/** @typedef {{x: number, y: number}} Punto metros desde el centro de la zona; `y` crece hacia el sur */
/** @typedef {{lat: number, lng: number}} Grados */
/** @typedef {{clave: string, nombre: string, conTipo: boolean, numero: number|null}} Via calle normalizada, si el anuncio dice que es calle o plaza, y portal */
/** @typedef {{barrio: string, anillo: Grados[]}} Contorno */

/**
 * Lo que un portal lee en un correo. Los campos que faltan valen null o no están.
 *
 * @typedef {object} Aviso
 * @property {'i'|'f'|string} portal
 * @property {string|null} id número del anuncio; los de favoritos retirados llegan sin él
 * @property {string} fecha ISO
 * @property {'alta'|'precio'|'visto'|'baja'|'vuelve'|string} tipo
 * @property {number} precio
 * @property {number|null} antes precio anterior
 * @property {string|null} alerta nombre de la búsqueda guardada
 * @property {string} [clase] tipo de vivienda: «Piso», «Ático», «Chalet adosado»…
 * @property {string|null} [dir]
 * @property {string|null} [barrio]
 * @property {string|null} [municipio]
 * @property {string|null} [corte] trozo de lugar que el portal ha recortado con puntos suspensivos
 * @property {boolean} [dudoso] no se sabe si `barrio` es un barrio o una calle
 */

/**
 * Fila de la hoja o del CSV, con los nombres de columna como claves. Las columnas
 * están en COLUMNAS (eventos.js) y COLUMNAS_CALLES (cartociudad.js).
 *
 * @typedef {Record<string, any>} Fila
 */

/**
 * Todo lo que guarda la aplicación. La línea de comandos solo usa las tres primeras partes.
 *
 * @typedef {object} Datos
 * @property {import('./zonas.js').Zona[]} zonas
 * @property {Fila[]} eventos
 * @property {Fila[]} calles
 * @property {Fila[]} [notariado]
 * @property {Record<string, number[]>} [indices] por comunidad
 * @property {Record<string, object>} [notas] por vivienda
 * @property {Record<string, object>} [referencias] por zona
 * @property {Record<string, Contorno[]>} [poligonos] por zona
 * @property {Record<string, object>} [fincas] por calle o parcela
 */

/**
 * @typedef {object} Suceso algo que se supo de un anuncio en una fecha
 * @property {string} f fecha ISO
 * @property {string} h la misma con la hora, si se sabe
 * @property {'n'|'p'|'v'|'x'|'r'|string} t alta, precio, visto, baja o vuelve
 * @property {number} p precio
 * @property {number|null} a precio anterior
 */

/**
 * Lo que hace falta saber de una vivienda para valorarla. Un dato desconocido es
 * null, que no es lo mismo que cero: `asc: null` es «no lo dice».
 *
 * @typedef {object} Rasgos
 * @property {number} m2 superficie del anuncio, casi siempre construida
 * @property {string} [clase]
 * @property {string|null} [barrio]
 * @property {number|null} [hab]
 * @property {number|null} [planta] -1 sótano, 0 bajo, 0.5 entreplanta
 * @property {number|null} [ext] 1 exterior, 0 interior
 * @property {number|null} [asc] 1 con ascensor, 0 sin él
 * @property {number|null} [garaje]
 * @property {string} [marcas] letras de MARCAS (portales/comun.js)
 * @property {Punto|null} [lugar] desde donde se miden distancias
 * @property {number} [silencio] días desde su última señal
 * @property {string} [clave]
 */

/**
 * @typedef {object} DatosDeAnuncio
 * @property {string} id identificador en el portal, con «F» delante si es de Fotocasa
 * @property {string} [portal]
 * @property {string|null} [dir] calle y número, como los escribe el anuncio
 * @property {Via|null} [calle]
 * @property {Suceso[]} ev
 *
 * @typedef {Rasgos & DatosDeAnuncio} Anuncio
 */

/**
 * @typedef {object} HistoriaDeVivienda
 * @property {string} clave identificador de su primer anuncio
 * @property {string[]} ids todos sus anuncios
 * @property {string[]} portales
 * @property {string|null} dir
 * @property {Via|null} calle
 * @property {number} precio
 * @property {number} em2
 * @property {number} precioInicial
 * @property {number} descuento rebaja acumulada, en tanto por uno y negativa
 * @property {{f: string, p: number}[]} serie precio y fecha de cada cambio
 * @property {Suceso[]} eventos
 * @property {string} inicio primer aviso
 * @property {string} fin último aviso
 * @property {boolean} retirada
 * @property {string} desde fecha estimada en que salió a la venta
 * @property {boolean} desdeMinimo «al menos» desde esa fecha
 * @property {number} dias en venta, sumando todos sus anuncios
 * @property {number} diasUltimoAnuncio los que enseña el portal
 * @property {string|null} [via] clave de su calle en el callejero
 * @property {string|null} exclusion por qué no entra en los cálculos
 * @property {(Punto & {exacto: boolean, refcatastral: string|null})|null} [punto] dónde se dibuja
 * @property {Valoracion|null} [valor]
 * @property {number|null} [diferencia] precio pedido entre valor, menos uno
 * @property {string|null} [sospechosa]
 * @property {object|null} [metro] métricas por m² (metro.js)
 * @property {object[]} [senales] motivos para negociar
 *
 * @typedef {Rasgos & HistoriaDeVivienda} Vivienda
 */

/**
 * @typedef {object} Factor característica que el modelo tiene en cuenta
 * @property {string} id
 * @property {string} nombre
 * @property {(v: Rasgos) => number} valor
 */

/**
 * @typedef {object} Modelo
 * @property {string} tipo versión elegida
 * @property {number} n
 * @property {Factor[]} factores
 * @property {number[]} coef sobre el logaritmo del €/m²
 * @property {(number|null)[]} esperado lo que se esperaba de cada factor antes de ver la zona; null si no se sabía nada
 * @property {number[]} casos viviendas con cada rasgo
 * @property {number[]} t del desvío sobre lo esperado
 * @property {number[]} credibilidad del desvío, entre 0 y 1
 * @property {number[]} aplicado coeficiente con el que se corrigen los testigos
 * @property {number[]} loo error de cada vivienda cuando el modelo no la ha visto
 * @property {Record<string, number>} errorVersiones
 * @property {number} errorMedianaBarrio
 * @property {(v: Rasgos) => number} efectoLugar
 * @property {(v: Rasgos) => number} efectoFecha
 * @property {(v: Rasgos) => number} predecir €/m² esperado
 */

/**
 * @typedef {object} Testigo vivienda parecida con su precio ya corregido
 * @property {Vivienda} vivienda
 * @property {number} distancia
 * @property {Record<string, number>} coeficientes
 * @property {number} total producto de los coeficientes
 * @property {number} bruto suma de los ajustes sin compensar signos
 * @property {number} em2 €/m² homogeneizado
 * @property {boolean} anormal
 * @property {number} peso
 */

/**
 * @typedef {object} Comparacion
 * @property {number} em2
 * @property {Testigo[]} testigos
 * @property {number} validos
 * @property {number} dispersion
 * @property {number} distancia
 * @property {number} incertidumbre
 */

/**
 * @typedef {object} Valoracion todo en €/m²
 * @property {number} em2
 * @property {number} minimo
 * @property {number} maximo
 * @property {'alta'|'media'|'baja'|string} nivel «orientativa» si no sale de comparar anuncios
 * @property {Comparacion|null} comparacion
 * @property {number} regresion
 */

/**
 * @typedef {object} Prevision frecuencia y tamaño de las rebajas de una zona
 * @property {string} hoy
 * @property {{expuesto: number, rebajas: number}[][]} celdas por tramo y rebajas previas
 * @property {number} rebajas las que se han visto
 * @property {number} expuesto días de venta, descontando los que es probable que ya no lo estuviera
 * @property {Record<string, {factor: number, partida: number, error: number}>} efectos
 * @property {(quieto: number, previas: number) => number} tasa rebajas al día
 * @property {{n: number, media: number, bajo: number|null, alto: number|null}} tamano en tanto por uno
 */

/**
 * @typedef {object} Pronostico de una vivienda, a 30 días
 * @property {number} probabilidad de que baje, si sigue en venta
 * @property {number} quieto días que lleva con el mismo precio
 * @property {number} previas rebajas que ya ha hecho
 * @property {number} sigue probabilidad de que hoy siga en venta
 * @property {number} seVa probabilidad de que se retire en el plazo
 * @property {number} precio en el que se quedaría con una rebaja media
 * @property {number} ahorro medio por esperar
 * @property {{desde: string, hasta: string}|null} ventana cuándo es más fácil que baje
 */

/**
 * @typedef {object} Prueba pronósticos hechos con lo que se sabía en el pasado
 * @property {number} fechas
 * @property {number} n
 * @property {number} previsto
 * @property {number} real
 * @property {{nombre: string, n: number, previsto: number, real: number}[]} grupos
 */

/**
 * @typedef {object} Informe textos ya formateados
 * @property {string} titulo
 * @property {string} subtitulo
 * @property {string} valor
 * @property {string} rango
 * @property {[string, string][]} vivienda
 * @property {string} apartado título de la tabla que explica el valor
 * @property {string} explicacion
 * @property {string} origen con qué está hecho: «precios de anuncio»
 * @property {string[]} columnas
 * @property {{anormal: boolean, celdas: string[]}[]} testigos
 * @property {[string, string][]} metodos
 * @property {[string, string][]} advertencias
 * @property {[string, string][]} calidad
 * @property {string} pie
 */

export {};
