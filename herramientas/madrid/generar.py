#!/usr/bin/env python3
"""
Genera src/datos/madrid.js: lo que se paga en cada barrio de Madrid y cuánto cambia
el precio de un piso según cómo es, todo con datos abiertos.

    pip install rdata numpy pandas shapely
    git clone --depth 1 https://github.com/paezha/idealista18
    python3 herramientas/madrid/generar.py idealista18

Entradas:
  ine.csv          Indicadores Urbanos del INE, por unidad («Aluche-1»…)
  distritos.csv    IPVCM de la Comunidad de Madrid, por distrito
  idealista18      75.000 inmuebles anunciados en 2018, con su situación aproximada

De dónde sale cada columna y cómo se renuevan: LEEME.md, en esta carpeta.
Cómo se hace, y cuánto falla: docs/metodologia.md, apartado «Madrid sin alertas».
"""
import csv
import json
import sys
import unicodedata
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import rdata
import shapely
from shapely.geometry import MultiPolygon, Point, Polygon

AQUI = Path(__file__).resolve().parent
SALIDA = AQUI.parent.parent / 'src' / 'datos' / 'madrid.js'

# Los tres últimos años pesan 0,5, 0,3 y 0,2: el dato de un barrio pequeño baila un 5 % de un año a otro
PESOS = [(2025, 0.5), (2024, 0.3), (2023, 0.2)]
ANIOS = range(2018, 2026)
TRIMESTRE = '3T 2026'
TOLERANCIA = 0.00022  # grados: unos 20 metros
CARPETAS = 5  # validación cruzada

# Zona del portal -> unidades del INE, cuando no se llaman igual. Las unidades son los
# barrios oficiales, y el INE parte los más poblados.
UNIDADES = {
    '12 de Octubre-Orcasur': ['Orcasur'],
    'Aeropuerto': ['Timón-Casco Historico-Aeropuerto'],
    'Alameda de Osuna': ['Alameda de Osuna-Corralejos'],
    'Aluche': ['Aluche-1', 'Aluche-2', 'Aluche-3'],
    'Apóstol Santiago': ['Apostol Santiago'],
    'Aravaca': ['Aravaca-Plantio-Valdemarin'],
    'Arroyo del Fresno': ['Mirasierra'],
    'Atalaya': ['San Juan Bautista-Colina-Atalaya'],
    'Bernabéu-Hispanoamérica': ['Hispanoamérica'],
    'Buena Vista': ['Buenavista-1'],
    'Campo de las Naciones-Corralejos': ['Alameda de Osuna-Corralejos'],
    'Canillas': ['Canillas-1', 'Canillas-2'],
    'Casco Histórico de Barajas': ['Timón-Casco Historico-Aeropuerto'],
    'Casco Histórico de Vallecas': ['Casco Histórico de Vallecas-1'],
    'Casco Histórico de Vicálvaro': ['Ambroz'],
    'Chueca-Justicia': ['Justicia'],
    'Colina': ['San Juan Bautista-Colina-Atalaya'],
    'Conde Orgaz-Piovera': ['Piovera'],
    'Cuatro Vientos': ['Cuatro Vientos-Aguilas'],
    'Cuzco-Castillejos': ['Castillejos'],
    'Delicias': ['Atocha-Delicias'],
    'El Cañaveral - Los Berrocales': ['El Cañaveral'],
    'El Pardo': ['El Goloso-El Pardo-Fuentelarreina'],
    'El Plantío': ['Aravaca-Plantio-Valdemarin'],
    'Ensanche de Vallecas - La Gavia': ['Casco Histórico de Vallecas-2', 'Casco Histórico de Vallecas-3'],
    'Fuentelarreina': ['El Goloso-El Pardo-Fuentelarreina'],
    'Guindalera': ['Guindalera-1', 'Guindalera-2'],
    'Huertas-Cortes': ['Cortes'],
    'Jerónimos': ['Niño Jesús-Jerónimos'],
    'Las Tablas': ['Valverde-1'],
    'Lavapiés-Embajadores': ['Embajadores-1', 'Embajadores-2'],
    'Los Cármenes': ['Cármenes'],
    'Los Ángeles': ['Los Angeles'],
    'Malasaña-Universidad': ['Universidad'],
    'Montecarmelo': ['El Goloso-El Pardo-Fuentelarreina'],
    'Niño Jesús': ['Niño Jesús-Jerónimos'],
    'Nuevos Ministerios-Ríos Rosas': ['Rios Rosas'],
    'Numancia': ['Numancia-1', 'Numancia-2'],
    'Palomeras Bajas': ['Palomeras Bajas-1', 'Palomeras Bajas-2'],
    'Palomeras sureste': ['Palomeras Sureste-1', 'Palomeras Sureste-2'],
    'Pau de Carabanchel': ['Buenavista-2'],
    'Peñagrande': ['Peñagrande-1', 'Peñagrande-2'],
    'Pilar': ['Pilar-1', 'Pilar-2'],
    'Pinar del Rey': ['Pinar del Rey-1', 'Pinar del Rey-2'],
    'Pueblo Nuevo': ['Pueblo Nuevo-1', 'Pueblo Nuevo-2'],
    'Puerta del Ángel': ['Puerta del Angel-1', 'Puerta del Angel-2'],
    'San Andrés': ['San Andrés-1', 'San Andrés-2'],
    'San Cristóbal': ['San Cristobal'],
    'San Diego': ['San Diego-1', 'San Diego-2'],
    'San Juan Bautista': ['San Juan Bautista-Colina-Atalaya'],
    'Sanchinarro': ['Valdefuentes-1'],
    'Timón': ['Timón-Casco Historico-Aeropuerto'],
    'Tres Olivos - Valverde': ['Valverde-2'],
    'Valdebebas - Valdefuentes': ['Valdefuentes-2'],
    'Valdebernardo - Valderribas': ['Casco Histórico de Vicálvaro-1', 'Casco Histórico de Vicálvaro-2'],
    'Valdemarín': ['Aravaca-Plantio-Valdemarin'],
    'Ventas': ['Ventas-1', 'Ventas-2'],
    'Ventilla-Almenara': ['Almenara'],
    'Virgen del Cortijo - Manoteras': ['Apostol Santiago'],
    'Vista Alegre': ['Vista Alegre-1', 'Vista Alegre-2'],
    'Águilas': ['Aguilas-1', 'Aguilas-2'],
}
# Nombres del portal que se leen mejor de otra manera
NOMBRES = {
    'Buena Vista': 'Buenavista', 'Pau de Carabanchel': 'PAU de Carabanchel', 'Palomeras sureste': 'Palomeras Sureste', '12 de Octubre-Orcasur': 'Orcasur',
    'Cuzco-Castillejos': 'Castillejos-Cuzco', 'Pilar': 'Barrio del Pilar', 'Valdebernardo - Valderribas': 'Valdebernardo-Valderrivas',
    'El Cañaveral - Los Berrocales': 'El Cañaveral', 'Tres Olivos - Valverde': 'Tres Olivos-Valverde', 'Valdebebas - Valdefuentes': 'Valdebebas-Valdefuentes',
    'Virgen del Cortijo - Manoteras': 'Virgen del Cortijo-Manoteras', 'Ensanche de Vallecas - La Gavia': 'Ensanche de Vallecas-La Gavia',
}

# Rasgos del piso, con el nombre que llevan en la aplicación. El de referencia tiene 75 m², va de 2ª a 4ª con
# ascensor, es exterior, está en buen estado y no trae garaje ni piscina.
RASGOS = {
    'tamano': lambda d: np.log(d.CONSTRUCTEDAREA / 75),
    'tamano2': lambda d: np.log(d.CONSTRUCTEDAREA / 75) ** 2,
    'sotano': lambda d: d.FLOORCLEAN < 0,
    'bajo': lambda d: d.FLOORCLEAN == 0,
    'primeraSin': lambda d: (d.HASLIFT == 0) & (d.FLOORCLEAN == 1),
    'segundaSin': lambda d: (d.HASLIFT == 0) & (d.FLOORCLEAN == 2),
    'terceraSin': lambda d: (d.HASLIFT == 0) & (d.FLOORCLEAN == 3),
    'cuartaSin': lambda d: (d.HASLIFT == 0) & (d.FLOORCLEAN >= 4),
    'primera': lambda d: (d.HASLIFT == 1) & (d.FLOORCLEAN == 1),
    'quinta': lambda d: (d.HASLIFT == 1) & d.FLOORCLEAN.between(5, 6),
    'septima': lambda d: (d.HASLIFT == 1) & (d.FLOORCLEAN >= 7),
    'interior': lambda d: d.FLATLOCATIONID == 2,
    'reformar': lambda d: d.BUILTTYPEID_2 == 1,
    'nueva': lambda d: d.BUILTTYPEID_1 == 1,
    'garaje': lambda d: d.ISPARKINGSPACEINCLUDEDINPRICE == 1,
    'piscina': lambda d: d.HASSWIMMINGPOOL == 1,
}
# Lo que el anuncio no dice. Se estima para no ensuciar a los demás, pero no sale en la aplicación
SIN_DECIR = {
    'sinPlantaConAscensor': lambda d: (d.HASLIFT == 1) & d.FLOORCLEAN.isna(),
    'sinPlantaNiAscensor': lambda d: (d.HASLIFT == 0) & d.FLOORCLEAN.isna(),
    'sinExterior': lambda d: d.FLATLOCATIONID.isna(),
}


def leer_csv(nombre):
    with open(AQUI / nombre, encoding='utf8') as f:
        return list(csv.DictReader(f))


def leer_rda(ruta):
    warnings.filterwarnings('ignore')
    objetos = rdata.conversion.convert(rdata.parser.parse_file(ruta), default_encoding='utf8')
    tabla = objetos[list(objetos)[0]]
    tabla.columns = [str(c) for c in tabla.columns]
    return tabla


def leer_zonas(carpeta):
    z = leer_rda(carpeta / 'data' / 'Madrid_Polygons.rda')
    poligono = lambda g: MultiPolygon([Polygon(np.asarray(p[0], float), [np.asarray(a, float) for a in p[1:]]) for p in g]).buffer(0)
    zonas = pd.DataFrame({
        'zona': [str(x) for x in z.LOCATIONNAME],
        'distrito': [int(str(x).split('-079-')[1][:2]) for x in z.LOCATIONID],
        'forma': [poligono(g) for g in z.geometry],
    })
    return zonas.sort_values('zona', ignore_index=True)


def leer_anuncios(carpeta, zonas):
    """Un inmueble, una fila: el mismo sale en varios trimestres. Cada uno, en la zona donde cae."""
    d = leer_rda(carpeta / 'data' / 'Madrid_Sale.rda').drop(columns='geometry')
    d = d.astype({c: float for c in d.columns if c != 'ASSETID'})  # sin esto, lo que falta no es comparable
    d = d.sort_values('PERIOD', kind='stable').drop_duplicates('ASSETID', keep='last')
    d = d[d.LONGITUDE.between(-3.9, -3.4) & d.LATITUDE.between(40.3, 40.7) & d.CONSTRUCTEDAREA.between(25, 300) & d.UNITPRICE.between(700, 12000)].copy()
    puntos = [Point(x, y) for x, y in zip(d.LONGITUDE, d.LATITUDE)]
    arbol = shapely.STRtree(list(zonas.forma))
    d['zona'] = arbol.nearest(puntos)  # la situación lleva unas decenas de metros de ruido: los del borde, a la más próxima
    return d.reset_index(drop=True)


def ajustar(X, zona, y, n_zonas):
    """Regresión con un nivel por zona y pesos de Huber, para que un anuncio absurdo no mueva nada."""
    F = np.hstack([X, np.eye(n_zonas)[zona]])
    peso = np.ones(len(y))
    for _ in range(12):
        b = np.linalg.solve((F * peso[:, None]).T @ F + 1e-6 * np.eye(F.shape[1]), (F * peso[:, None]).T @ y)
        e = np.abs(y - F @ b)
        peso = np.minimum(1, 1.345 * (np.median(e) / 0.6745) / np.maximum(1e-9, e))
    return b[: X.shape[1]], b[X.shape[1]:]


def composicion(d, nivel, unidad_de):
    """
    Lo que vale el piso de referencia frente al piso medio de su unidad del INE. En un barrio
    de pisos con piscina, el medio es más caro que el de referencia, y al revés.
    """
    suma = d.assign(u=[unidad_de[z] for z in d.zona]).groupby('u')[['PRICE', 'CONSTRUCTEDAREA']].sum()
    medio = np.log(suma.PRICE / suma.CONSTRUCTEDAREA)
    return np.array([nivel[z] - medio[unidad_de[z]] for z in range(len(nivel))])


def main():
    carpeta = Path(sys.argv[1] if len(sys.argv) > 1 else 'idealista18')
    ine = {f['unidad']: f for f in leer_csv('ine.csv')}
    distritos = leer_csv('distritos.csv')
    zonas = leer_zonas(carpeta)
    unidades = [UNIDADES.get(z, [z]) for z in zonas.zona]
    faltan = {u for us in unidades for u in us} - set(ine)
    assert not faltan, f'el INE no tiene {faltan}'
    sobran = set(ine) - {u for us in unidades for u in us} - {'Madrid'}
    assert not sobran, f'nadie usa {sobran}'

    def media(us, columna):
        v = [float(ine[u][columna]) for u in us if ine[u][columna]]
        return np.mean(v) if v else None

    d = leer_anuncios(carpeta, zonas)
    y = np.log(d.UNITPRICE.to_numpy(float))
    zona = d.zona.to_numpy()
    X = np.column_stack([np.asarray(f(d), float) for f in {**RASGOS, **SIN_DECIR}.values()])
    unidad_de = ['+'.join(us) for us in unidades]

    # Cuánto falla: se parte del precio oficial de 2018 y 2019, y se valoran anuncios que el ajuste no ha visto
    oficial = np.log([np.mean([media(us, f'em2_{a}') or np.nan for a in (2018, 2019)]) for us in unidades])
    grupo = np.random.default_rng(1).integers(0, CARPETAS, len(d))
    error = np.full(len(d), np.nan)
    for g in range(CARPETAS):
        visto, nuevo = grupo != g, grupo == g
        b, nivel = ajustar(X[visto], zona[visto], y[visto], len(zonas))
        base = oficial + composicion(d[visto], nivel, unidad_de)
        estima = lambda q: X[q] @ b + base[zona[q]]
        error[nuevo] = y[nuevo] - estima(nuevo) - np.nanmedian(y[visto] - estima(visto))
    error = error[~np.isnan(error)]
    a_medias = np.abs(np.exp(error) - 1)
    calidad = {
        'n': int(len(error)), 'mdape': round(float(np.median(a_medias)), 3), 'menosDel10': round(float(np.mean(a_medias < 0.1)), 2),
        'inferior': round(float(np.quantile(error, 0.1)), 3), 'superior': round(float(np.quantile(error, 0.9)), 3),
    }

    b, nivel = ajustar(X, zona, y, len(zonas))
    encaje = composicion(d, nivel, unidad_de)
    indice = {int(f['codigo']): float(f['indice_2026T3']) / 100 for f in distritos}
    ciudad = {a: float(ine['Madrid'][f'em2_{a}']) for a in ANIOS}

    # Lo que es cada barrio respecto a la ciudad, con los tres últimos años, y a precios de hoy con el índice de su distrito
    hoy = []
    for z, us in zip(zonas.itertuples(), unidades):
        relativo = [(p, np.log(media(us, f'em2_{a}') / ciudad[a])) for a, p in PESOS if media(us, f'em2_{a}')]
        hoy.append(ciudad[2025] * np.exp(sum(p * r for p, r in relativo) / sum(p for p, _ in relativo)) * indice[z.distrito])
    # El INE y la Comunidad no miden igual los metros: se pasa todo a los de la Comunidad, que son los construidos,
    # como en los anuncios. De paso, un distrito contrasta con otro: son dos fuentes que no comparten el cálculo.
    normal = d.assign(asc=d.HASLIFT == 1, garaje=d.ISPARKINGSPACEINCLUDEDINPRICE == 1, piscina=d.HASSWIMMINGPOOL == 1).groupby('zona')[['asc', 'garaje', 'piscina']].mean()
    metros = d.groupby('zona').CONSTRUCTEDAREA.sum().reindex(range(len(zonas)), fill_value=0).to_numpy()
    cociente = {}
    for f in distritos:
        suyos = (zonas.distrito == int(f['codigo'])).to_numpy()
        if suyos.any():
            cociente[f['distrito']] = float(f['em2_2026T3']) / np.average(np.array(hoy)[suyos], weights=metros[suyos])
    escala = float(np.median(list(cociente.values())))
    contraste = float(np.median([abs(c / escala - 1) for c in cociente.values()]))
    print('Comunidad / INE por distrito:', {k: round(v, 2) for k, v in cociente.items()}, '| escala', round(escala, 3), '| diferencia mediana', round(contraste, 3))

    formas = shapely.coverage_simplify(list(zonas.forma), TOLERANCIA)
    barrios = []
    for i, z in zonas.iterrows():
        us = unidades[i]
        serie = [media(us, f'em2_{a}') for a in ANIOS]
        partes = [p for p in getattr(formas[i], 'geoms', [formas[i]]) if p.area > 2e-6]
        barrios.append({
            'nombre': NOMBRES.get(z.zona, z.zona), 'portal': z.zona, 'distrito': int(z.distrito), 'unidades': us,
            'serie': [None if v is None else round(v) for v in serie], 'hoy': round(float(hoy[i] * escala)), 'encaje': round(float(np.exp(encaje[i])), 3),
            'precioMedio': round(media(us, 'precio_medio_2025')), 'alquiler': round(media(us, 'alquiler_anual_m2_2024') / 12, 2), 'renta': round(media(us, 'renta_hogar_2024')),
            'normal': {c: round(float(normal.loc[i, c]), 2) for c in normal.columns},
            'contorno': [' '.join(f'{round((x + 3.7) * 1e5)},{round((lat - 40.4) * 1e5)}' for x, lat in p.exterior.coords[:-1]) for p in partes],
        })

    barrios.sort(key=lambda b: unicodedata.normalize('NFD', b['nombre']))

    def linea(b):
        return '    ' + json.dumps(b, ensure_ascii=False, separators=(',', ':'))

    texto = f'''/**
 * Madrid, barrio a barrio, con datos abiertos. Archivo generado por
 * herramientas/madrid/generar.py: no lo edites a mano.
 *
 * Fuentes:
 *   - Precio escriturado por m², precio medio, alquiler y renta: INE, Indicadores Urbanos, edición 2026. CC BY 4.0.
 *   - Precio e índice por distrito, {TRIMESTRE}: Instituto de Estadística de la Comunidad de Madrid, IPVCM base 2025.
 *     Reutilización libre citando la fuente. Consultados el 26 de diciembre de 2026.
 *   - Contornos, coeficientes y encaje: derivados de idealista18 (Rey-Blanco, Arbués, López y Páez, 2024,
 *     https://doi.org/10.1177/23998083241242844), con licencia ODbL 1.0.
 *
 * Por esa última fuente, este archivo se distribuye con la Open Database License 1.0
 * (https://opendatacommons.org/licenses/odbl/1-0/), no con la MIT del programa.
 * Ni el INE, ni la Comunidad de Madrid, ni idealista participan en este proyecto ni lo respaldan.
 */
export const MADRID = {{
  nombre: 'Madrid',
  municipio: 'Madrid',
  comunidad: '13',
  trimestre: '{TRIMESTRE}',
  /** Día al que corresponden los precios de `hoy`. */
  fecha: '2026-09-30',
  anios: {json.dumps(list(ANIOS))},
  /** €/m² escriturado en toda la ciudad, cada año. */
  serie: {json.dumps([round(ciudad[a]) for a in ANIOS])},
  indice: {round(float(indice[0]), 4)},
  /** €/m² en toda la ciudad a la fecha de `trimestre`. */
  hoy: {next(f['em2_2026T3'] for f in distritos if f['codigo'] == '0')},
  media: {{ precioMedio: {ine['Madrid']['precio_medio_2025']}, alquiler: {round(float(ine['Madrid']['alquiler_anual_m2_2024']) / 12, 2)}, renta: {ine['Madrid']['renta_hogar_2024']} }},
  distritos: {{
{chr(10).join(f"    {f['codigo']}: {{ nombre: '{f['distrito']}', em2: {f['em2_2026T3']}, indice: {round(float(f['indice_2026T3']) / 100, 4)} }}," for f in distritos if f['codigo'] != '0')}
  }},
  /** Efecto de cada rasgo sobre el logaritmo del €/m². */
  coeficientes: {{
{chr(10).join(f'    {k}: {round(float(v), 4)},' for k, v in zip(RASGOS, b))}
  }},
  /** Errores al valorar {calidad['n']} inmuebles de 2018 que el modelo no había visto, a partir de los precios oficiales de entonces. */
  calidad: {json.dumps(calidad)},
  /** Diferencia mediana, por distrito, entre estos precios y los que publica la Comunidad de Madrid. */
  contraste: {round(contraste, 3)},
  /** `normal`: parte de los pisos del barrio con ascensor, garaje incluido y piscina. Contornos en cienmilésimas de grado desde 3,7° O, 40,4° N. */
  origen: {{ lng: -3.7, lat: 40.4 }},
  barrios: [
{(',' + chr(10)).join(linea(b) for b in barrios)},
  ],
}};
'''
    SALIDA.write_text(texto, encoding='utf8')
    print(f'{SALIDA.name}: {len(barrios)} barrios, {len(texto.encode()) // 1024} KB; {calidad}')
    print({k: round(float(np.exp(v) - 1), 3) for k, v in zip(RASGOS, b)})


if __name__ == '__main__':
    main()
