import { existsSync, mkdirSync, openAsBlob, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { importarArchivos } from '../correo/archivos.js';
import { avisosDeMensaje } from '../correo/importar.js';
import { leerMensaje } from '../correo/mensajes.js';
import { comunidadDe } from '../datos/comunidades.js';
import { REFERENCIAS_POR_DEFECTO } from '../datos/referencias.js';
import { callesPorSituar, situarCalle } from '../fuentes/cartociudad.js';
import { resolverAsincrono } from '../fuentes/consultas.js';
import { analizarZona } from '../nucleo/analisis.js';
import { mediana } from '../nucleo/estadistica.js';
import { COLUMNAS, tablaAObjetos } from '../nucleo/eventos.js';
import { fechaLocal } from '../nucleo/fechas.js';
import { sumarZona, zonaDeFila } from '../nucleo/zonas.js';
import { textoDeCorreo } from '../portales/index.js';
import { escribirCsv, leerCsv } from '../salidas/csv.js';
import { aGeoJson } from '../salidas/geojson.js';
import { aProyectoGeolibre } from '../salidas/geolibre.js';
import { anonimizar } from './anonimizar.js';

/** Línea de comandos: para quien no usa Gmail o prefiere tenerlo todo en su disco. */

const PAGINA = new URL('../../dist/radar.html', import.meta.url);
const AYUDA = `Radar de vivienda

  radar-vivienda importar <archivos…>   lee .mbox, .eml, .zip o .csv y crea tu radar
      --salida <carpeta>                dónde lo deja (por defecto, «radar»)
      --situar                          pregunta al IGN dónde está cada calle
      --juntar <nombre>                 une todas las alertas en una sola zona
  radar-vivienda demo [--puerto 4173]   abre la ciudad de ejemplo
  radar-vivienda anonimizar <correo.eml>  quita lo personal de un correo que se lee mal
      --ocultar <palabra>               tapa también esa palabra; se puede repetir
  radar-vivienda ayuda

Si repites «importar» con la misma carpeta, añade lo nuevo a lo que ya había.`;

export async function principal(argumentos) {
  const [orden, ...resto] = argumentos;
  try {
    if (orden === 'importar') return await importar(resto);
    if (orden === 'demo') return demo(resto);
    if (orden === 'anonimizar') return mostrarAnonimo(resto);
    console.log(AYUDA);
    return !orden || /^(ayuda|--help|-h)$/.test(orden) ? 0 : 1;
  } catch (error) {
    console.error(`Error: ${error.message}`);
    return 1;
  }
}

async function importar(argumentos) {
  const { values, positionals } = parseArgs({
    args: argumentos,
    allowPositionals: true,
    options: { salida: { type: 'string', default: 'radar' }, situar: { type: 'boolean', default: false }, juntar: { type: 'string' } },
  });
  if (!positionals.length) throw new Error('di qué archivos hay que leer: .mbox, .eml, .zip o .csv');
  const falta = positionals.find((a) => !existsSync(a) || !statSync(a).isFile());
  if (falta) throw new Error(`no encuentro el archivo ${falta}`);

  const datos = cargarCarpeta(values.salida);
  const archivos = await Promise.all(positionals.map(async (a) => ({ nombre: basename(a), blob: await openAsBlob(a) })));
  const r = await importarArchivos(archivos, datos);
  if (values.juntar) juntarZonas(datos, values.juntar);
  if (r.correos) console.log(`${contar(r.correos, 'correo')}, ${r.dePortales} de portales${r.sinAnuncios ? ` (${r.sinAnuncios} sin anuncios de venta)` : ''}.`);
  if (r.reenviados) console.log(`${contar(r.reenviados, 'correo')} sin leer, por estar reenviados: hace falta el original.`);
  if (r.ilegibles) console.log(`${contar(r.ilegibles, 'correo')} sin leer, por estar dañados.`);
  for (const f of r.fallidos) console.error(`No se ha leído ${f}.`);
  console.log(`${r.nuevos === 1 ? '1 aviso nuevo' : `${r.nuevos} avisos nuevos`}.`);
  if (!datos.eventos.length) throw new Error('no hay ningún anuncio de venta en esos archivos');

  if (values.situar) await situarCalles(datos);
  escribir(values.salida, datos);
  return 0;
}

const contar = (n, cosa) => `${n} ${cosa}${n === 1 ? '' : 's'}`;

/** Lo que haya de una importación anterior. */
function cargarCarpeta(carpeta) {
  const leer = (nombre) => (existsSync(join(carpeta, nombre)) ? readFileSync(join(carpeta, nombre), 'utf8') : null);
  const tabla = (nombre) => tablaAObjetos(leerCsv(leer(nombre) || ''));
  const zonas = leer('zonas.json');
  return { zonas: zonas ? JSON.parse(zonas) : [], eventos: tabla('historico.csv'), calles: tabla('calles.csv') };
}

function juntarZonas(datos, nombre) {
  const anteriores = datos.zonas.splice(0);
  for (const z of anteriores) sumarZona(datos.zonas, nombre, z);
  for (const f of [...datos.eventos, ...datos.calles]) f.zona = nombre;
}

async function situarCalles(datos) {
  const filas = datos.eventos.map((f) => {
    const zona = zonaDeFila(f, datos.zonas);
    return { ...f, zona: zona.nombre, municipio: f.municipio || zona.municipio };
  });
  const pendientes = callesPorSituar(filas, datos.calles);
  const pedir = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await new Promise((s) => setTimeout(s, 250));
    return r.json();
  };
  let bien = 0;
  for (const [i, calle] of pendientes.entries()) {
    if (process.stdout.isTTY) process.stdout.write(`\rSituando calles: ${i + 1} de ${pendientes.length}`);
    try {
      const fila = await resolverAsincrono(situarCalle(calle), pedir);
      datos.calles.push(fila);
      if (fila.lat) bien++;
    } catch (error) {
      console.error(`\nCartoCiudad no ha respondido (${error.message}); vuelve a ejecutarlo para seguir donde se ha quedado.`);
      break;
    }
  }
  if (pendientes.length) console.log(`\r${bien} de ${pendientes.length} calles y portales situados.          `);
}

function escribir(carpeta, datos) {
  mkdirSync(carpeta, { recursive: true });
  const guardar = (nombre, contenido) => writeFileSync(join(carpeta, nombre), contenido);
  guardar('historico.csv', escribirCsv(datos.eventos));
  guardar('zonas.json', `${JSON.stringify(datos.zonas, null, 2)}\n`);
  if (datos.calles.length) guardar('calles.csv', escribirCsv(datos.calles, Object.keys(datos.calles[0])));
  guardar('radar.html', paginaCon(datos));

  const hoy = fechaLocal(new Date());
  for (const zona of datos.zonas) {
    const calles = datos.calles.filter((c) => zonaDeFila(c, datos.zonas) === zona);
    const comunidad = comunidadDe(calles, hoy);
    const analisis = analizarZona({
      filas: datos.eventos.filter((f) => zonaDeFila(f, datos.zonas) === zona), zona, hoy, calles,
      referencias: { ...REFERENCIAS_POR_DEFECTO, ...(comunidad ? { itp: comunidad.itp } : {}) },
    });
    if (calles.length) {
      guardar(`${zona.id}.geojson`, JSON.stringify(aGeoJson(analisis)));
      guardar(`${zona.id}.geolibre.json`, JSON.stringify(aProyectoGeolibre(analisis)));
    }
    console.log(`  ${resumir(zona, analisis)}`);
  }
  console.log(`\nAbre ${join(carpeta, 'radar.html')} en el navegador.`);
}

/** La aplicación con los datos dentro: un archivo que se abre con doble clic. */
export function paginaCon({ zonas, eventos, calles }) {
  const contenido = JSON.stringify({ zonas, columnas: COLUMNAS, eventos: eventos.map((f) => COLUMNAS.map((c) => (f[c] == null ? '' : f[c]))), calles });
  const vacio = '<script type="application/json" id="datos-incluidos"></script>';
  const pagina = readFileSync(PAGINA, 'utf8');
  if (!pagina.includes(vacio)) throw new Error('dist/radar.html no está completo: ejecuta «npm run construir»');
  return pagina.replace(vacio, () => vacio.replace('></', () => `>${contenido.replace(/</g, '\\u003c')}</`));
}

function resumir(zona, { viviendas, comparables, calibracion }) {
  const partes = [`${zona.nombre}: ${contar(viviendas.length, 'vivienda')}`];
  if (comparables.length) partes.push(`mediana ${Math.round(mediana(comparables.map((v) => v.em2)))} €/m²`);
  partes.push(calibracion ? `error mediano al valorar ${(calibracion.calidad.mdape * 100).toFixed(0)} %` : 'pocas para valorar');
  return partes.join(', ');
}

function demo(argumentos) {
  const { values } = parseArgs({ args: argumentos, options: { puerto: { type: 'string', default: '4173' } } });
  const pagina = readFileSync(PAGINA);
  const servidor = createServer((_, respuesta) => {
    respuesta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    respuesta.end(pagina);
  });
  servidor.listen(Number(values.puerto), '127.0.0.1', () => console.log(`Abierto en http://127.0.0.1:${servidor.address().port} (Ctrl+C para cerrar)`));
  return 0;
}

function mostrarAnonimo(argumentos) {
  const { values, positionals } = parseArgs({ args: argumentos, allowPositionals: true, options: { ocultar: { type: 'string', multiple: true } } });
  if (!positionals.length) throw new Error('di qué correo hay que anonimizar');
  const original = readFileSync(positionals[0], 'utf8');
  const m = leerMensaje(original);
  const avisos = avisosDeMensaje(original);
  const entendido = avisos.length ? `${contar(avisos.length, 'anuncio')}\n${JSON.stringify(avisos, null, 1)}` : 'ningún anuncio';
  console.log(anonimizar(`De: ${m.de}\nAsunto: ${m.asunto}\n\n${textoDeCorreo(m.cuerpo)}\n\nLo que entiende el Radar: ${entendido}`, { avisos, ocultar: values.ocultar }));
  console.error(`\nRevísalo antes de compartirlo${avisos.length ? '' : ': como no se ha entendido el correo, puede quedar algún nombre a la vista'}. Para tapar algo más, añade --ocultar "palabra".`);
  return 0;
}
