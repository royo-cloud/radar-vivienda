#!/usr/bin/env node
/**
 * Construye lo que se reparte, en dist/:
 *
 *   radar.html               la aplicación en un solo archivo, con la demostración
 *   apps-script/Codigo.gs    el recolector
 *   apps-script/Radar.html   la misma aplicación, servida por Apps Script
 *   apps-script/appsscript.json
 *
 * No usa ningún empaquetador: une los módulos en orden, quita las palabras
 * `import` y `export` y deja el código tal cual, comentarios incluidos. Quien
 * pega el recolector en su cuenta puede leer lo mismo que hay en src/.
 *
 *   node herramientas/construir.js            escribe dist/
 *   node herramientas/construir.js --comprobar  falla si dist/ no está al día
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;

const RE_IMPORT = /^import\s+(?:\{([^}]*)\}\s+from\s+)?'([^']+)';\n/gm;
const RE_EXPORT = /^export\s+(?:async\s+)?(?:function\*?|const|class)\s+([\w$]+)/gm;

const nombresExportados = (codigo) => [...codigo.matchAll(RE_EXPORT)].map((m) => m[1]);

/** Módulos que hacen falta desde una entrada, cada uno detrás de los que usa. */
function ordenar(entrada) {
  const orden = [];
  const situacion = new Map();
  (function visitar(ruta, camino) {
    if (situacion.get(ruta) === 'hecho') return;
    if (situacion.get(ruta) === 'en curso') throw new Error(`Importación circular: ${[...camino, ruta].map((r) => relative(RAIZ, r)).join(' -> ')}`);
    situacion.set(ruta, 'en curso');
    const codigo = readFileSync(ruta, 'utf8');
    const importaciones = [...codigo.matchAll(RE_IMPORT)].map(([, nombres, destino]) => {
      if (!destino.startsWith('.')) throw new Error(`${relative(RAIZ, ruta)} importa «${destino}»: aquí no se usan paquetes`);
      const origen = resolve(dirname(ruta), destino);
      visitar(origen, [...camino, ruta]);
      const pares = (nombres || '').split(',').map((n) => n.trim().split(/\s+as\s+/)).filter(([n]) => n);
      const disponibles = nombresExportados(readFileSync(origen, 'utf8'));
      for (const [n] of pares) if (!disponibles.includes(n)) throw new Error(`${relative(RAIZ, ruta)} importa «${n}», que ${relative(RAIZ, origen)} no exporta`);
      return { origen, pares };
    });
    situacion.set(ruta, 'hecho');
    orden.push({ ruta, codigo, importaciones });
  })(resolve(RAIZ, entrada), []);
  return orden;
}

/** src/nucleo/texto.js -> nucleo_texto */
const nombreDeModulo = (ruta) => relative(join(RAIZ, 'src'), ruta).replace(/\.js$/, '').replace(/[^\w]+/g, '_');

/**
 * Une los módulos en un solo texto. Cada uno queda dentro de su propia función,
 * con el código intacto, y entrega solo lo que exportaba.
 */
export function unir(entrada) {
  return ordenar(entrada)
    .map(({ ruta, codigo, importaciones }) => {
      const usa = importaciones.filter((i) => i.pares.length).map((i) => `const { ${i.pares.map((p) => p.join(': ')).join(', ')} } = ${nombreDeModulo(i.origen)};\n`);
      const limpio = codigo.replace(RE_IMPORT, '').replace(/^export\s+(?=(?:async\s+)?(?:function|const|class)\b)/gm, '').trim();
      if (/^(?:import|export)\b/m.test(limpio)) throw new Error(`${relative(RAIZ, ruta)}: queda un import o export que no se sabe quitar`);
      return `/* ========== ${relative(RAIZ, ruta)} ========== */\nconst ${nombreDeModulo(ruta)} = (() => {\n${usa.join('')}\n${limpio}\n\nreturn { ${nombresExportados(codigo).join(', ')} };\n})();\n`;
    })
    .join('\n');
}

const exportadas = (ruta) => [...readFileSync(join(RAIZ, ruta), 'utf8').matchAll(/(\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?export function (\w+)\(([^)]*)\)/g)];

function fuentes() {
  const carpeta = join(RAIZ, 'src/web/fuentes');
  const cara = (familia, archivo, pesos) =>
    `@font-face { font-family: "${familia}"; font-weight: ${pesos}; font-display: swap; src: url(data:font/woff2;base64,${readFileSync(join(carpeta, archivo)).toString('base64')}) format("woff2"); }`;
  return [cara('Familjen Grotesk', 'familjen-grotesk.woff2', '400 700'), cara('Hanken Grotesk', 'hanken-grotesk.woff2', '100 900')].join('\n');
}

/** Dentro de <script>, «</script» y «<!--» cerrarían la etiqueta antes de tiempo. */
export const paraScript = (texto) => texto.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

/** La página solo puede hablar con estos servicios. El navegador bloquea cualquier otra salida. */
const SERVICIOS = [
  'https://www.cartociudad.es', 'https://ovc.catastro.meh.es', 'https://servicios.ine.es', 'https://services-eu1.arcgis.com',
  'https://oauth2.googleapis.com', 'https://gmail.googleapis.com', // solo si conectas tu Gmail
];

export function pagina({ programa, cabecera, datos = '' }) {
  return readFileSync(join(RAIZ, 'src/web/index.html'), 'utf8')
    .replace('<!-- cabecera -->', () => `${cabecera}<style>\n${readFileSync(join(RAIZ, 'src/web/estilos.css'), 'utf8')}</style>`)
    .replace('<!-- datos -->', () => datos)
    .replace('<!-- programa -->', () => `<script>${programa}</script>`);
}

export function construir() {
  const programa = paraScript(`\n(() => {\n'use strict';\n\n${unir('src/web/arranque.js')}\n})();\n`);
  const huella = createHash('sha256').update(programa).digest('base64');
  const politica = [
    "default-src 'none'", `script-src 'sha256-${huella}'`, "style-src 'unsafe-inline'", 'font-src data:', 'img-src data: https://www.ign.es',
    `connect-src ${SERVICIOS.join(' ')}`, "base-uri 'none'", "form-action 'none'",
  ].join('; ');
  const demo = readFileSync(join(RAIZ, 'demo/datos.json'), 'utf8').trim();

  const recolector = unir('src/apps-script/recolector.js');
  const publicas = exportadas('src/apps-script/recolector.js').map(([, comentario, nombre, parametros]) => ({ comentario: comentario || '', nombre, parametros }));
  const codigo = `/**
 * Radar de vivienda ${VERSION} · recolector para Google Apps Script
 * https://github.com/royo-cloud/radar-vivienda · Licencia MIT
 *
 * Lee tus alertas inmobiliarias de Gmail con permiso de solo lectura y las apunta
 * en esta hoja de cálculo. No visita los portales, no puede borrar ni mandar
 * correos y no los envía a nadie. Para situar las calles manda su nombre y su
 * municipio al Instituto Geográfico Nacional; se apaga en la pestaña «Ajustes».
 * Instrucciones: docs/instalacion.md
 *
 * Archivo generado a partir de src/: no lo edites aquí.
 */

const Radar_ = (() => {
'use strict';

${recolector}
return apps_script_recolector;
})();

/* ===== Funciones que se ven en el menú de Apps Script ===== */

${publicas.map((p) => `${p.comentario}function ${p.nombre}(${p.parametros}) {\n  return Radar_.${p.nombre}(${p.parametros.replace(/\s*=\s*[^,]+/g, '')});\n}`).join('\n\n')}
`;

  const letras = `<style>\n${fuentes()}\n</style>\n`;
  const archivos = {
    'dist/radar.html': pagina({
      programa,
      cabecera: `<meta http-equiv="Content-Security-Policy" content="${politica}">\n<meta name="referrer" content="no-referrer">\n${letras}`,
      datos: `<script type="application/json" id="datos-incluidos"></script>\n<script type="application/json" id="datos-demo">${paraScript(demo)}</script>`,
    }),
    'dist/apps-script/Codigo.gs': codigo,
    'dist/apps-script/Radar.html': pagina({ programa, cabecera: letras }),
    'dist/apps-script/appsscript.json': readFileSync(join(RAIZ, 'src/apps-script/appsscript.json'), 'utf8'),
  };
  for (const [nombre, texto] of [['radar.html', programa], ['Codigo.gs', codigo]]) new vm.Script(texto, { filename: nombre }); // sintaxis
  return archivos;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const comprobar = process.argv.includes('--comprobar');
  let atrasados = 0;
  for (const [ruta, contenido] of Object.entries(construir())) {
    const destino = join(RAIZ, ruta);
    if (comprobar) {
      if (existsSync(destino) && readFileSync(destino, 'utf8') === contenido) continue;
      console.error(`${ruta} no está al día: ejecuta «npm run construir»`);
      atrasados++;
      continue;
    }
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, contenido);
    console.log(`${ruta}  ${Math.round(Buffer.byteLength(contenido) / 1024)} KB`);
  }
  process.exitCode = atrasados ? 1 : 0;
}
