#!/usr/bin/env python3
"""
Pasa idealista18 (147.000 inmuebles anunciados en Madrid, Barcelona y Valencia en 2018)
a tres archivos JSON que leen previos.js y validar.js.

    pip install rdata numpy pandas shapely
    git clone --depth 1 https://github.com/paezha/idealista18
    python3 herramientas/idealista18/exportar.py idealista18 /tmp/idealista18

Datos: Rey-Blanco, Arbués, López y Páez (2024), https://doi.org/10.1177/23998083241242844, ODbL 1.0.
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import rdata
import shapely
from shapely.geometry import MultiPolygon, Point, Polygon

CIUDADES = ['Madrid', 'Barcelona', 'Valencia']
METROS_POR_GRADO = 110574


def leer(ruta):
    warnings.filterwarnings('ignore')
    objetos = rdata.conversion.convert(rdata.parser.parse_file(ruta), default_encoding='utf8')
    tabla = objetos[list(objetos)[0]]
    tabla.columns = [str(c) for c in tabla.columns]
    return tabla


def poligono(g):
    return MultiPolygon([Polygon(np.asarray(p[0], float), [np.asarray(a, float) for a in p[1:]]) for p in g]).buffer(0)


def entero(x):
    return None if pd.isna(x) else int(x)


def viviendas(datos, ciudad):
    zonas = leer(datos / f'{ciudad}_Polygons.rda')
    nombres = [str(x) for x in zonas.LOCATIONNAME]
    d = leer(datos / f'{ciudad}_Sale.rda').drop(columns='geometry')
    d = d.astype({c: float for c in d.columns if c != 'ASSETID'})
    # El mismo inmueble sale en varios trimestres: se queda el último
    d = d.sort_values('PERIOD', kind='stable').drop_duplicates('ASSETID', keep='last')
    lng, lat = d.LONGITUDE.median(), d.LATITUDE.median()
    cerca = d.LONGITUDE.between(lng - 0.4, lng + 0.4) & d.LATITUDE.between(lat - 0.4, lat + 0.4)
    d = d[cerca & d.CONSTRUCTEDAREA.between(25, 300) & d.UNITPRICE.between(500, 12000)]
    donde = shapely.STRtree([poligono(g) for g in zonas.geometry]).nearest([Point(x, y) for x, y in zip(d.LONGITUDE, d.LATITUDE)])
    for i, (r, z) in enumerate(zip(d.itertuples(), donde)):
        yield {
            'clave': str(i), 'barrio': nombres[z], 'm2': r.CONSTRUCTEDAREA, 'precio': r.PRICE, 'em2': r.PRICE / r.CONSTRUCTEDAREA, 'hab': entero(r.ROOMNUMBER),
            'planta': entero(r.FLOORCLEAN), 'asc': entero(r.HASLIFT), 'ext': None if pd.isna(r.FLATLOCATIONID) else int(r.FLATLOCATIONID != 2),
            'garaje': entero(r.ISPARKINGSPACEINCLUDEDINPRICE), 'marcas': 'R' * (r.BUILTTYPEID_2 == 1) + 'C' * (r.BUILTTYPEID_1 == 1), 'silencio': 0,
            'clase': 'Dúplex' if r.ISDUPLEX == 1 else 'Piso',
            'lugar': {'x': round((r.LONGITUDE - lng) * METROS_POR_GRADO * np.cos(np.radians(lat)), 1), 'y': round((lat - r.LATITUDE) * METROS_POR_GRADO, 1)},
        }


def main():
    origen, destino = Path(sys.argv[1]) / 'data', Path(sys.argv[2])
    destino.mkdir(parents=True, exist_ok=True)
    for ciudad in CIUDADES:
        filas = list(viviendas(origen, ciudad))
        (destino / f'{ciudad}.json').write_text(json.dumps(filas, ensure_ascii=False), encoding='utf8')
        print(f'{ciudad}: {len(filas)} inmuebles')


if __name__ == '__main__':
    main()
