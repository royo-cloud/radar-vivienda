# Los datos de Madrid

`generar.py` escribe `src/datos/madrid.js` a partir de dos tablas de esta carpeta y de una base de datos que hay que descargar aparte. Qué se hace con ellas está en [metodología](../../docs/metodologia.md#10-madrid-sin-alertas).

```bash
pip install rdata numpy pandas shapely
git clone --depth 1 https://github.com/paezha/idealista18
python3 herramientas/madrid/generar.py idealista18
```

## `ine.csv`

Una fila por unidad de los [Indicadores Urbanos](https://www.ine.es/jaxiT3/Tabla.htm?t=69337) del INE: los barrios oficiales, con los más poblados partidos en dos o tres. Cada columna sale de una consulta a su API, cambiando el número del indicador:

`https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/69337?tv=479:438470&nult=8`

| Columnas | Tabla | Indicador (`tv=479:…`) |
| --- | --- | --- |
| `em2_2018` a `em2_2025`, precio por m² de la vivienda de tipo piso | 69337 | 438470 |
| `precio_medio_2025`, precio medio de una vivienda de tipo piso | 69337 | 438467 |
| `alquiler_anual_m2_2024`, alquiler anual medio por m² | 69337 | 417725 |
| `renta_hogar_2024`, renta neta media por hogar | 69338 | 292650 |

La respuesta trae toda España: valen las series cuyo nombre lleva «(Madrid)». Licencia CC BY 4.0, citando al INE.

## `distritos.csv`

Precio medio estimado por m² construido e índice de cada distrito, del Instituto de Estadística de la Comunidad de Madrid. Cambia el trimestre al final de la dirección:

- `https://iestadis.edatos.io/statistical-resources/v1.0/datasets/IECM/307_000013/~latest.json?fields=-metadata&dim=TIME_PERIOD:2026-Q3`
- `https://iestadis.edatos.io/statistical-resources/v1.0/datasets/IECM/307_000009/~latest.json?fields=-metadata&dim=MEDIDA:INDICE_BASE_2025:TIME_PERIOD:2026-Q3`

Los distritos son los territorios `28079_D01` a `28079_D21`; la ciudad entera, `28079`, aquí con el código 0. Se puede reutilizar citando la fuente y la fecha.

## Al renovarlos

El INE saca una edición al año, y la Comunidad, un trimestre más cada tres meses. Después de cambiar las tablas, ajusta en `generar.py` `PESOS`, `ANIOS`, `TRIMESTRE` y los nombres de columna, y pasa `npm test`: comprueba que están los 135 barrios y que cada distrito cuadra con lo que publica la Comunidad.
