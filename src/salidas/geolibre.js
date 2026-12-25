import { mediana } from '../nucleo/estadistica.js';
import { aGeoJson, barriosAGeoJson } from './geojson.js';

/**
 * Proyecto de GeoLibre (https://geolibre.app), un SIG libre que funciona en el
 * navegador. Se abre con los colores, los filtros y las fichas ya montados.
 */

/** Los mismos cortes que el mapa de la aplicación: azul por debajo del valor, rojo por encima. */
const CORTES = [
  { value: -60, color: '#1757ac' },
  { value: -22, color: '#6aabf1' },
  { value: -10, color: '#8d9691' },
  { value: 10, color: '#f08a8a' },
  { value: 22, color: '#c22a2c' },
];

const numero = (field, label, sufijo, extra = {}) => ({
  field, label, kind: 'number', ...(sufijo ? { format: { suffix: sufijo } } : {}), ...extra,
});

const FICHA = {
  hover: true,
  titleField: 'direccion',
  fields: [
    numero('precio', 'Precio', ' €', { hover: true }),
    numero('m2', 'm²', '', { hover: true }),
    numero('precio_m2', '€/m²'),
    { field: 'habitaciones' }, { field: 'planta' }, { field: 'ascensor' },
    numero('diferencia_pct', 'Diferencia con su valor', ' %', { hover: true }),
    numero('valor_estimado', 'Valor estimado', ' €'),
    { field: 'fiabilidad' },
    numero('dias_en_venta', 'Días a la venta'),
    numero('rebaja_pct', 'Rebaja', ' %'),
    { field: 'anuncios' }, { field: 'aviso' }, { field: 'primera_fecha' }, { field: 'ultima_senal' }, { field: 'ubicacion' },
    { field: 'enlace', label: 'Anuncio', kind: 'link' },
  ],
};

export function aProyectoGeolibre(analisis) {
  const viviendas = aGeoJson(analisis);
  const barrios = barriosAGeoJson(analisis);
  const puntos = viviendas.features.map((f) => f.geometry.coordinates);
  const centro = analisis.callejero.proyeccion.centro;
  const capas = [];
  if (barrios.features.length) {
    capas.push(capa('Barrios', barrios, { fillColor: '#0c5a42', fillOpacity: 0.08, strokeColor: '#0c5a42', strokeWidth: 2 }));
  }
  capas.push({
    ...capa('Viviendas', viviendas, {
      circleRadius: 7, fillOpacity: 0.85, strokeColor: '#ffffff', strokeWidth: 1,
      vectorStyleMode: 'graduated', vectorStyleProperty: 'diferencia_pct', vectorStyleClassCount: CORTES.length, vectorStyleStops: CORTES,
    }),
    popup: FICHA,
    quickFilters: ['precio', 'm2', 'diferencia_pct'].map((field) => ({ id: `filtro-${field}`, field, kind: 'range' })),
  });
  return {
    version: '0.2.0',
    name: `Radar · ${analisis.zona.nombre}`,
    mapView: {
      center: puntos.length ? [mediana(puntos.map((p) => p[0])), mediana(puntos.map((p) => p[1]))] : [centro.lng, centro.lat],
      zoom: 14.6,
      bearing: 0,
      pitch: 0,
    },
    basemapStyleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    basemapVisible: true,
    basemapOpacity: 1,
    layers: capas,
    styles: {},
    metadata: {},
  };
}

function capa(name, geojson, style) {
  return { id: name.toLowerCase(), name, type: 'geojson', visible: true, opacity: 1, style, metadata: {}, source: { type: 'geojson' }, geojson };
}
