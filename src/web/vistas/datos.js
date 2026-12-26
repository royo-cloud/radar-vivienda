import { identificador, numeroEscrito, porcentajeEscrito } from '../../nucleo/texto.js';
import { sumarZona, zonaDeFila } from '../../nucleo/zonas.js';
import { escribirCopia } from '../../salidas/copia.js';
import { escribirCsv } from '../../salidas/csv.js';
import { aGeoJson } from '../../salidas/geojson.js';
import { aProyectoGeolibre } from '../../salidas/geolibre.js';
import { $, esc, ponerValor, tabla } from '../dom.js';
import { actualizarReferencias, elegirZona, estado, guardar, referenciasDe } from '../estado.js';
import { eur, fecha, num } from '../formato.js';

/** Vista «Datos»: zonas, conexión, datos externos y exportación. */

/** Campos de la zona. `tanto`: se escribe en tanto por ciento y se guarda en tanto por uno. */
const REFERENCIAS = [
  { id: 'itp', nombre: 'Impuesto de compra, ITP (%)', tanto: true },
  { id: 'gastos', nombre: 'Notaría, registro y gestoría (€)' },
  { id: 'negociacion', nombre: 'Rebaja al negociar (%)', tanto: true },
  { id: 'reforma', nombre: 'Reforma integral (€/m²)' },
  { id: 'costeConstruccion', nombre: 'Coste de construir (€/m²)' },
  { id: 'alquiler', nombre: 'Alquiler (€/m² al mes)' },
  { id: 'gastosAlquiler', nombre: 'Gastos del alquiler (% de la renta)', tanto: true },
  { id: 'rentabilidad', nombre: 'Rentabilidad neta que exiges (%)', tanto: true },
  { id: 'interes', nombre: 'Interés de la hipoteca (%)', tanto: true },
  { id: 'anios', nombre: 'Años de hipoteca' },
  { id: 'renta', nombre: 'Renta anual por hogar (€)' },
];

export function iniciarDatos() {
  $('referencias').innerHTML = REFERENCIAS.map((r) => `<label>${r.nombre}<input id="r-${r.id}" inputmode="decimal"></label>`).join('');
  $('referencias-guardar').onclick = guardarReferencias;
  $('notariado-anadir').onclick = anadirNotariado;
  $('notariado-tabla').addEventListener('click', quitarNotariado);
  $('zonas-tabla').addEventListener('click', usarZona);
  $('exportar-geolibre').onclick = () => exportar(`${estado.zona.id}.geolibre.json`, 'application/json', () => JSON.stringify(aProyectoGeolibre(estado.analisis)));
  $('exportar-geojson').onclick = () => exportar(`${estado.zona.id}.geojson`, 'application/geo+json', () => JSON.stringify(aGeoJson(estado.analisis)));
  $('exportar-csv').onclick = () => exportar('historico.csv', 'text/csv', () => escribirCsv(estado.datos.eventos));
  $('exportar-copia').onclick = () => exportar(`copia-${estado.hoy}.json`, 'application/json', () => escribirCopia(estado.datos, estado.hoy));
  if (estado.anfitrion.iniciarConexion) estado.anfitrion.iniciarConexion($('conexion'));
}

export function pintarDatos() {
  pintarZonas();
  if (!estado.zona) return;
  pintarReferencias();
}

function pintarZonas() {
  const { zonas, eventos } = estado.datos;
  const anuncios = new Map(zonas.map((z) => [z, new Set()]));
  for (const f of eventos) {
    const z = zonaDeFila(f, zonas);
    if (z && f.id) anuncios.get(z).add(f.portal + f.id);
  }
  const editable = estado.anfitrion.zonasEditables && !estado.ejemplo;
  const filas = zonas.map((z) => [
    editable ? `<input value="${esc(z.nombre)}" data-nombre="${esc(z.id)}" aria-label="Nombre de la zona">` : esc(z.nombre),
    esc(z.municipio || '–'), esc(z.alertas.join(', ')), num(anuncios.get(z).size),
    `${z === estado.zona ? 'En pantalla' : `<button data-ver="${esc(z.id)}">Ver</button>`}${editable ? ` <button data-renombrar="${esc(z.id)}">Cambiar nombre</button>` : ''}`,
  ]);
  $('zonas-tabla').innerHTML = filas.length ? tabla(['Zona', 'Municipio', 'Alertas', 'Anuncios', ''], filas, '---n-') : '<p>Todavía no hay ninguna. Se crean solas con tus alertas.</p>';
  $('zonas-nota').textContent = editable && zonas.length > 1 ? 'Si pones a dos zonas el mismo nombre, se juntan.' : '';
}

function usarZona(e) {
  const { ver, renombrar } = e.target.dataset;
  if (ver) elegirZona(ver);
  if (!renombrar) return;
  const zona = estado.datos.zonas.find((z) => z.id === renombrar);
  const nombre = $('zonas-tabla').querySelector(`[data-nombre="${CSS.escape(renombrar)}"]`).value.trim();
  if (!nombre || nombre === zona.nombre) return;
  renombrarZona(zona, nombre);
}

/** Cambia el nombre de una zona; si ya existe otra con ese nombre, las une. */
async function renombrarZona(zona, nombre) {
  const { datos } = estado;
  for (const parte of ['eventos', 'calles', 'notariado']) for (const f of datos[parte]) if (identificador(f.zona) === zona.id) f.zona = nombre;
  datos.zonas.splice(datos.zonas.indexOf(zona), 1);
  const nueva = sumarZona(datos.zonas, nombre, zona);
  for (const parte of ['referencias', 'poligonos']) {
    const suyo = datos[parte][zona.id];
    delete datos[parte][zona.id];
    if (suyo && !datos[parte][nueva.id]) datos[parte][nueva.id] = suyo;
  }
  elegirZona(nueva.id);
  for (const parte of ['zonas', 'eventos', 'calles', 'notariado', 'referencias', 'poligonos']) await guardar(parte);
}

function pintarReferencias() {
  const r = referenciasDe(estado.zona);
  for (const { id, tanto } of REFERENCIAS) ponerValor(`r-${id}`, r[id] == null ? '' : num(tanto ? r[id] * 100 : r[id], tanto ? 3 : 2).replace(/\./g, ''));
  $('referencias-nota').textContent = r.comunidad
    ? `El ITP es el tipo general de ${r.comunidad.nombre}${r.comunidad.itpDesde ? `, que sube a partir de ${eur(r.comunidad.itpDesde)}` : ''}. Mira si te corresponde uno reducido.`
    : 'El ITP depende de tu comunidad: se rellena solo cuando las calles de la zona están situadas.';
  const N = r.notariado.slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  const propias = (estado.datos.referencias[estado.zona.id] || {}).notariado || [];
  $('notariado-tabla').innerHTML = N.length
    ? tabla(
        ['Consulta', 'Ámbito', 'Viviendas', '€/m²', 'Ventas', 'Importe medio', 'm²', ''],
        N.map((n) => [
          fecha(n.fecha, estado.hoy), esc(n.ambito), esc(`${n.tipo}, ${n.construccion.toLowerCase()}`), num(Number(n.em2)), n.ventas ? num(Number(n.ventas)) : '–',
          n.importe ? eur(Number(n.importe)) : '–', n.superficie ? num(Number(n.superficie)) : '–',
          propias.includes(n) ? `<button data-quitar="${propias.indexOf(n)}">Quitar</button>` : esc(n.fuente || 'Automático'),
        ]),
        '---nnnn-',
      )
    : '<p>Todavía no hay ningún precio escriturado en esta zona.</p>';
}

async function cambiarReferencias(cambios, mensaje) {
  const { datos, zona } = estado;
  datos.referencias[zona.id] = { ...(datos.referencias[zona.id] || {}), ...cambios };
  actualizarReferencias();
  pintarReferencias();
  $(mensaje).textContent = await guardar('referencias', zona.id);
}

function guardarReferencias() {
  const cambios = {};
  for (const { id, tanto } of REFERENCIAS) {
    const escrito = $(`r-${id}`).value;
    const n = tanto ? porcentajeEscrito(escrito) : numeroEscrito(escrito);
    cambios[id] = n == null ? '' : tanto ? n / 100 : n;
  }
  return cambiarReferencias(cambios, 'referencias-mensaje');
}

function anadirNotariado() {
  const valor = (id) => $(`n-${id}`).value.trim();
  const em2 = numeroEscrito(valor('em2'));
  if (!(em2 >= 100 && em2 <= 25000)) {
    $('notariado-mensaje').textContent = 'Escribe el precio medio por m², entre 100 y 25.000 €.';
    return undefined;
  }
  const nuevo = {
    fecha: estado.hoy, nivel: 'manual', ambito: valor('ambito') || 'Sin indicar', tipo: valor('tipo'), construccion: valor('construccion'), em2,
    ventas: numeroEscrito(valor('ventas')), importe: numeroEscrito(valor('importe')), superficie: numeroEscrito(valor('superficie')), estimado: 'no',
  };
  const anteriores = (estado.datos.referencias[estado.zona.id] || {}).notariado || [];
  const otro = (n) => n.ambito !== nuevo.ambito || n.tipo !== nuevo.tipo || n.construccion !== nuevo.construccion || n.fecha.slice(0, 7) !== nuevo.fecha.slice(0, 7);
  for (const id of ['em2', 'ventas', 'importe', 'superficie']) $(`n-${id}`).value = '';
  return cambiarReferencias({ notariado: anteriores.filter(otro).concat(nuevo) }, 'notariado-mensaje');
}

function quitarNotariado(e) {
  const i = e.target.dataset.quitar;
  if (i === undefined) return;
  cambiarReferencias({ notariado: estado.datos.referencias[estado.zona.id].notariado.filter((_, j) => j !== Number(i)) }, 'notariado-mensaje');
}

async function exportar(archivo, tipo, contenido) {
  const nombre = `radar-${archivo}`;
  try {
    await estado.anfitrion.descargar(nombre, contenido(), tipo);
    $('exportar-mensaje').textContent = `Descargado: ${nombre}`;
  } catch (error) {
    $('exportar-mensaje').textContent = 'No se ha podido descargar en esta vista.';
  }
}
