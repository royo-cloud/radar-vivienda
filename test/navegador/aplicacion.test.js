import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { tablaAObjetos } from '../../src/nucleo/eventos.js';
import { leerCsv } from '../../src/salidas/csv.js';
import { aEml, altaFotocasa, correo, fichaIdealista, rebajaIdealista, altaIdealista } from '../apoyo/correos.js';
import { demo, filasDemo } from '../apoyo/demo.js';
import { hacerZip } from '../apoyo/zip.js';
import { paginaCon } from '../../src/cli/principal.js';

/** Pruebas en un navegador de verdad. Necesitan Playwright; si no está, se saltan. */
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch (error) {
  chromium = null;
}
const opciones = { skip: chromium ? false : 'hace falta Playwright' };
const PAGINA = pathToFileURL(new URL('../../dist/radar.html', import.meta.url).pathname).href;
/** Las que tiene cualquier zona; «Barrios» solo está en la demostración y en Madrid. */
const VISTAS = ['anticipar', 'mapa', 'mercado', 'tasar', 'datos', 'metodo'];

let navegador;
before(async () => {
  if (chromium) navegador = await chromium.launch();
});
after(async () => navegador && navegador.close());

/** Abre la aplicación en un perfil limpio y apunta cualquier error de la página o de su política de seguridad. */
async function abrir({ ancho = 1280, alto = 900, vista = 'mapa', antes } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, acceptDownloads: true });
  const pagina = await contexto.newPage();
  pagina.errores = [];
  pagina.on('pageerror', (e) => pagina.errores.push(e.message));
  pagina.on('console', (m) => m.type() === 'error' && pagina.errores.push(m.text()));
  if (antes) await antes(pagina, contexto);
  await pagina.goto(`${PAGINA}#${vista}`);
  await pagina.waitForFunction(() => !/Cargando/.test(document.getElementById('resumen').textContent));
  return pagina;
}
async function ir(pagina, vista) {
  await pagina.click(`nav a[href="#${vista}"]`);
  await pagina.waitForSelector(`#vista-${vista}`, { state: 'visible' });
}
const archivo = (name, contenido) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(contenido, 'utf8') });

test('la demostración se ve entera, sin errores ni desbordes, en ordenador y en móvil', opciones, async () => {
  for (const ancho of [1280, 390]) {
    const p = await abrir({ ancho, vista: '' });
    assert.ok(await p.isVisible('#vista-anticipar'), 'se abre por lo que viene');
    assert.ok(await p.isVisible('#aviso-ejemplo'));
    for (const v of [...VISTAS, 'barrios']) {
      await ir(p, v);
      const [contenido, ventana] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.ok(contenido <= ventana, `${v} se sale a lo ancho a ${ancho} px`);
      const vacios = await p.$$eval(`#vista-${v} svg.grafico`, (l) => l.filter((s) => !s.innerHTML).length);
      assert.equal(vacios, 0, `gráficos vacíos en ${v}`);
      assert.doesNotMatch(await p.innerText('main'), /undefined|NaN|\[object/, v);
    }
    // En el móvil, el mapa va antes que los filtros, que dicen cuántos hay puestos
    await ir(p, 'mapa');
    assert.equal(await p.isVisible('#f-precio'), ancho > 860);
    if (ancho < 860) {
      await p.click('#filtros-resumen');
      await p.fill('#f-precio', '200000');
      assert.equal(await p.innerText('#filtros-resumen'), 'Filtros (1)');
    }
    assert.deepEqual(p.errores, []);
    await p.context().close();
  }
});

test('de la lista a la ficha, y de la ficha a sus testigos', opciones, async () => {
  const p = await abrir();
  const primera = await p.innerText('#lista button >> nth=0 >> b >> nth=0');
  await p.click('#lista button >> nth=0');
  assert.equal(await p.innerText('#ficha h2'), primera);
  await p.click('#ficha-tasar');
  await p.waitForSelector('.testigos');
  assert.match(await p.innerText('#tasar-resultado h2'), new RegExp(`^${primera.replace(/[()]/g, '\\$&')}: por un piso así se piden unos [\\d.]+\\s€$`));
  assert.match(await p.innerText('.tasacion'), /No es una tasación/);
  assert.equal(await p.locator('.testigos tbody tr').count(), 10);
  const valor = await p.innerText('#tasar-resultado h2');
  // Al cambiar un dato deja de ser esa vivienda y pasa a ser «un piso así»
  await p.fill('#t-m2', '60');
  assert.match(await p.innerText('#tasar-resultado h2'), /^Por un piso así se piden/);
  assert.notEqual(await p.innerText('#tasar-resultado h2'), valor);
  await p.fill('#t-anio', '1968');
  assert.match(await p.innerText('#tasar-resultado'), /Suelo, dentro del valor\s+[\d.]+\s€\/m², el \d+\s%/);
  await p.fill('#t-precio', '100000');
  assert.doesNotMatch(await p.innerText('#tasar-resultado'), /valor de referencia, que supera/);
  await p.fill('#t-referencia', '150.000');
  assert.match(await p.innerText('#tasar-resultado'), /por el valor de referencia, que supera al precio/);
  for (const mal of ['3', '', 'muchos']) {
    await p.fill('#t-m2', mal);
    assert.match(await p.innerText('#tasar-resultado'), /entre 15 y 1\.000/, mal);
  }
  await p.fill('#t-m2', '60');
  await p.click('.testigos a >> nth=0');
  await p.waitForSelector('#ficha h2', { state: 'visible' });
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('anticipar: quién puede bajar, cada cuánto sale uno y si se cumple', opciones, async () => {
  const p = await abrir({ vista: '' });
  assert.match(await p.innerText('#anticipar-titulo'), /^En los próximos 30 días bajarán de precio unos \d+ de los \d+ pisos en venta$/);
  assert.match(await p.innerText('#anticipar-origen'), /^Entre \d+ y \d+\. Es lo que enseñan las \d+ rebajas/);
  const probabilidades = async () => (await p.locator('.parte-fila .der b').allInnerTexts()).map((t) => parseInt(t, 10));
  const primeras = await probabilidades();
  assert.equal(primeras.length, 8);
  assert.deepEqual(primeras, primeras.slice().sort((a, b) => b - a), 'primero, los que más papeletas tienen');
  await p.click('#anticipar-mas');
  const todos = await probabilidades();
  assert.ok(todos.length > 20 && Math.max(...todos) > 1.5 * Math.min(...todos), 'distingue unos de otros');

  // Lo que se busca cambia los tres apartados
  const [ritmo] = [await p.innerText('#anticipar-altas')];
  await p.fill('#a-precio', '200.000');
  await p.check('#a-ascensor');
  assert.ok((await p.locator('.parte-fila').count()) < todos.length);
  assert.match(await p.innerText('#anticipar-altas'), /Uno como el que buscas sale cada \d+ días/);
  assert.notEqual(await p.innerText('#anticipar-altas'), ritmo);
  await p.fill('#a-precio', '1');
  assert.match(await p.innerText('#anticipar-rebajas'), /Ninguno de los que siguen en venta es como el que buscas/);
  assert.match(await p.innerText('#anticipar-altas'), /Todavía no ha salido ninguno así/);
  await p.fill('#a-precio', '');
  await p.uncheck('#a-ascensor');
  assert.equal(await p.locator('#anticipar-prueba tbody tr').count(), 4);

  // De ahí a la ficha, que cuenta lo mismo
  const [nombre, suya] = [await p.innerText('.parte-fila >> nth=0 >> .quien b'), (await probabilidades())[0]];
  await p.click('.parte-fila >> nth=0');
  assert.equal(await p.innerText('#ficha h2'), nombre);
  assert.match(await p.innerText('#ficha'), new RegExp(`Baja en 30 días: ${suya}\\s%`));
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('decir cómo está un piso cambia su valor y se recuerda', opciones, async () => {
  const p = await abrir();
  await p.click('#lista button >> nth=2');
  const valor = async () => Number((await p.innerText('.valor')).match(/vale unos ([\d.]+)/)[1].replace(/\./g, ''));
  await p.selectOption('#ficha-estado', 'N');
  const normal = await valor();
  await p.selectOption('#ficha-estado', 'R');
  const porReformar = await valor();
  assert.ok(porReformar < 0.95 * normal && porReformar > 0.75 * normal, `${normal} -> ${porReformar}`);
  await p.fill('#nota-texto', 'Cocina de los setenta');
  await p.click('#nota-guardar');
  assert.equal(await p.inputValue('#ficha-estado'), 'R', 'guardar la nota no borra el estado');
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('Madrid sin alertas: del presupuesto al barrio, y del barrio a un piso concreto', opciones, async () => {
  const p = await abrir({ vista: 'barrios' });
  const llega = async () => Number((await p.innerText('#barrios-titulo')).match(/en (\d+) de los 135 barrios/)[1]);
  await p.fill('#b-presupuesto', '250.000');
  await p.fill('#b-m2', '60');
  const pocos = await llega();
  await p.fill('#b-presupuesto', '400.000');
  assert.ok((await llega()) > pocos && pocos > 0);
  assert.equal(await p.locator('#barrios-lista button').count(), 135);
  for (const modo of ['precio', 'subida', 'alquiler', 'alcance']) {
    await p.selectOption('#b-ver', modo);
    assert.doesNotMatch(await p.innerText('#vista-barrios'), /undefined|NaN|\[object/, modo);
    const colores = await p.$$eval('#barrios-lista .dif i', (l) => new Set(l.map((i) => i.style.background)).size);
    assert.ok(colores >= 3, `${modo}: la lista lleva los colores del mapa`);
  }
  await p.fill('#b-texto', 'lavapies');
  assert.equal(await p.locator('#barrios-lista button').count(), 1);
  await p.click('#barrios-lista button');
  assert.match(await p.innerText('#barrio-ficha h2'), /Lavapiés/);
  const enlace = await p.evaluate(() => location.hash);
  assert.match(enlace, /^#barrios\/lavapies/);
  await p.click('#barrio-tasar');
  await p.fill('#t-m2', '55');
  await p.fill('#t-precio', '330.000');
  assert.match(await p.innerText('#tasar-resultado h2'), /^Por un piso así en Lavapiés-Embajadores se piden unos [\d.]+\s€$/);
  assert.match(await p.innerText('#tasar-resultado'), /Solo orienta/);
  assert.equal(await p.isVisible('#t-calle'), false, 'no se pide lo que no se usa');

  // El enlace a un barrio se puede mandar
  await p.goto(`${PAGINA}${enlace}`);
  await p.reload();
  await p.waitForSelector('#barrio-ficha h2', { state: 'visible' });
  await p.click('#barrio-cerrar');
  assert.equal(await p.evaluate(() => location.hash), '#barrios');
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('girar el móvil no borra lo que se está escribiendo, y el teclado no se pierde', opciones, async () => {
  const p = await abrir({ ancho: 390, alto: 800 });
  await p.focus('#lista button >> nth=2');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#ficha h2', { state: 'visible' });
  assert.equal(await p.evaluate(() => document.activeElement.id), 'ficha');
  await p.fill('#nota-texto', 'La vecina habla de una derrama');
  const antes = await p.getAttribute('#ficha-grafico', 'viewBox');
  await p.setViewportSize({ width: 800, height: 390 });
  await p.waitForFunction((v) => document.getElementById('ficha-grafico').getAttribute('viewBox') !== v, antes);
  assert.equal(await p.inputValue('#nota-texto'), 'La vecina habla de una derrama');
  await p.focus('#ficha-cerrar');
  await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('#lista button')].indexOf(document.activeElement)), 2, 'vuelve a la vivienda de la que venía');

  await ir(p, 'datos');
  await p.fill('#r-alquiler', '9,5');
  await p.setViewportSize({ width: 390, height: 800 });
  await p.waitForTimeout(300);
  assert.equal(await p.inputValue('#r-alquiler'), '9,5');
  await p.fill('#r-interes', '3,125');
  await p.click('#referencias-guardar');
  assert.equal(await p.inputValue('#r-interes'), '3,125');
  await ir(p, 'tasar');
  assert.match(await p.innerText('#tasar-resultado'), /Cuota a 30 años al 3,13\s%\s+[\d.]+\s€/);
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('los filtros filtran y las notas descartan', opciones, async () => {
  const p = await abrir();
  const cuantas = async () => Number((await p.innerText('#lista-resumen')).match(/^[\d.]+/)[0].replace('.', ''));
  const todas = await cuantas();
  await p.fill('#f-precio', '200000');
  const baratas = await cuantas();
  assert.ok(baratas > 0 && baratas < todas);
  await p.fill('#f-precio', '200.000 €');
  assert.equal(await cuantas(), baratas, 'como se escribe en España');
  await p.fill('#f-precio', '1');
  assert.match(await p.innerText('#lista'), /Ninguna vivienda pasa estos filtros/);
  await p.fill('#f-precio', '');
  await p.click('#lista button >> nth=0');
  await p.selectOption('#nota-estado', 'Descartada');
  await p.click('#nota-guardar');
  await p.click('#ficha-cerrar');
  await p.selectOption('#f-orden', 'precio');
  assert.equal(await cuantas(), todas - 1);
  await p.context().close();
});

/** Una zona con viviendas suficientes para valorar, en correos sueltos y en una copia del buzón. */
const buzon = () => {
  const altas = Array.from({ length: 24 }, (_, i) =>
    correo(
      '¡Nuevo piso en tu búsqueda: Pisos Zamora!',
      fichaIdealista({
        id: 900002000 + i * 10,
        cabecera: `Piso en Calle ${['Real', 'del Ancla', 'Mayor'][i % 3]}, ${i + 1}, Centro, Zamora`,
        lineas: [`${120 + ((i * 7) % 40)}.000 €`, `2 hab. ${60 + i} m² ${1 + (i % 4)}ª planta exterior con ascensor`, 'x'],
      }),
      { fecha: new Date(Date.now() - (30 - i) * 864e5).toISOString() },
    ),
  );
  return altas.map((c) => `From 1@xxx Tue Nov 03 10:00:00 +0000 2026\n${aEml(c)}\n`).join('');
};

test('cargar mis correos, situar las calles, recargar y borrar', opciones, async () => {
  const pedidas = [];
  const p = await abrir({
    antes: (pagina, contexto) =>
      contexto.route(/^https:/, (ruta) => {
        const url = decodeURIComponent(ruta.request().url());
        pedidas.push(url);
        const json = (datos) => ruta.fulfill({ json: datos, headers: { 'access-control-allow-origin': '*' } });
        if (url.includes('/candidates')) {
          const [, calle, n] = url.match(/q=(Calle [^,]+)(?:, (\d+))?, Zamora/);
          const comun = { muni: 'Zamora', province: 'Zamora', comunidadAutonomaCode: '07', postalCode: '49001' };
          const i = calle.length;
          return json([n ? { ...comun, type: 'portal', address: `${calle} ${n}, Zamora`, portalNumber: Number(n), lat: 41.5 + i / 1e4, lng: -5.74 + n / 1e4, refCatastral: '0000000AA0000A' } : { ...comun, type: 'callejero', id: calle, address: `${calle}, Zamora`, lat: 0, lng: 0 }]);
        }
        if (url.includes('/find')) {
          const lat = 41.5 + url.match(/id=([^&]+)/)[1].length / 1e4;
          return json({ lat, lng: -5.74, geom: `LINESTRING(-5.74 ${lat}, -5.737 ${lat})` });
        }
        if (url.includes('ine.es')) return json([{ Nombre: 'Castilla y León. Vivienda segunda mano. Índice. ', Data: Array.from({ length: 24 }, (_, i) => ({ Anyo: 2021 + Math.floor(i / 4), FK_Periodo: 19 + (i % 4), Valor: 100 + i })) }]);
        if (url.includes('ovc.catastro')) {
          const n = Number((url.match(/Numero=(\d+)/) || [])[1]);
          const finca = (pt, sfc) => ({ rc: { pc1: '0000000', pc2: 'AA0000A' }, dt: { locs: { lous: { lourb: { loint: { pt, pu: 'A' } } } } }, debi: { luso: 'Residencial', sfc, ant: '1970' } });
          const lista = { lrcdnp: { rcdnp: [finca('02', '62'), finca('03', '74'), finca('02', '86')] } };
          return json(url.includes('Consulta_DNPRC') ? { consulta_dnprcResult: lista } : { consulta_dnplocResult: n === 3 ? lista : {} });
        }
        return ruta.abort();
      }),
  });
  await ir(p, 'datos');
  await p.setInputFiles('#archivos', [archivo('mbox', buzon()), archivo('otra.eml', aEml(altaIdealista)), archivo('rota.csv', 'nada')]);
  await p.waitForFunction(() => /avisos nuevos/.test(document.getElementById('archivos-mensaje').textContent));
  const mensaje = await p.innerText('#archivos-mensaje');
  assert.match(mensaje, /25 avisos nuevos/);
  assert.match(mensaje, /Zonas nuevas: Pisos Zamora, Pisos Puerto Quimera/);
  assert.match(mensaje, /No se ha leído rota\.csv, no tiene avisos del Radar\./);
  assert.equal(await p.isVisible('#aviso-ejemplo'), false, 'la ciudad inventada desaparece');
  assert.equal(pedidas.length, 0, 'cargar correos no manda nada a ningún sitio');

  await p.click('#situar');
  await p.waitForFunction(() => /situadas\.$/.test(document.getElementById('fuentes-mensaje').textContent), null, { timeout: 60000 });
  assert.equal(await p.innerText('#fuentes-mensaje'), '27 de 27 situadas.');
  assert.ok(pedidas.every((u) => u.startsWith('https://www.cartociudad.es/')));
  assert.equal(await p.inputValue('#r-itp'), '8', 'el ITP de Castilla y León, por sus calles');
  await p.click('#traer-ine');
  await p.waitForFunction(() => /24 trimestres/.test(document.getElementById('fuentes-mensaje').textContent));

  await ir(p, 'mapa');
  assert.equal(await p.locator('#mapa-svg circle').count(), 24);
  const recargar = async () => {
    await p.reload();
    await p.waitForFunction(() => /24 viviendas/.test(document.getElementById('resumen').textContent));
  };
  await recargar();
  assert.equal(await p.locator('#mapa-svg circle').count(), 24, 'todo sigue después de recargar');
  await ir(p, 'tasar');
  assert.match(await p.innerText('#tasar-resultado'), /A precios medios de seis años/);
  assert.equal(pedidas.filter((u) => u.includes('ign.es')).length, 0, 'el callejero de fondo no se carga si no se pide');

  // Con el portal conocido, el Catastro dice cómo es el edificio, y su año pasa a la tasación
  await ir(p, 'mapa');
  await p.click('#lista button >> nth=0');
  await p.click('#ficha-edificio');
  await p.waitForSelector('#ficha-portales p');
  assert.match(await p.innerText('#ficha-portales'), /Edificio de 1970 con 3 viviendas, de 62 a 86 m²/);
  await p.click('#ficha-tasar');
  await p.waitForSelector('.testigos');
  assert.equal(await p.inputValue('#t-anio'), '1970');
  assert.match(await p.innerText('#tasar-resultado'), /Suelo, dentro del valor/);

  // Lo que se pregunta al Catastro se recuerda
  const buscarPortal = async () => {
    await ir(p, 'mapa');
    await p.fill('#f-texto', 'ancla');
    await p.click('#lista button >> nth=0');
    await p.click('#ficha-catastro');
    await p.waitForSelector('#ficha-portales table', { timeout: 20000 });
    return p.innerText('#ficha-portales');
  };
  const alCatastro = () => pedidas.filter((u) => u.includes('catastro')).length;
  // Con un portal situado no hace falta buscarlo: se quitan para la prueba
  await p.evaluate(() => new Promise((listo) => {
    indexedDB.open('radar-vivienda', 1).onsuccess = (e) => {
      const almacen = e.target.result.transaction('partes', 'readwrite').objectStore('partes');
      almacen.get('calles').onsuccess = (r) => {
        almacen.put(r.target.result.filter((c) => c.precision !== 'portal'), 'calles').onsuccess = () => {
          e.target.result.close();
          listo();
        };
      };
    };
  }));
  await recargar();
  assert.match(await buscarPortal(), /Nº 3\s+0\d A\s+\d\d m²\s+1970/);
  const consultas = alCatastro();
  assert.ok(consultas > 3);
  await recargar();
  await buscarPortal();
  assert.equal(alCatastro(), consultas);
  await p.fill('#f-texto', '');

  // Repetir la carga no duplica; una segunda zona se puede unir cambiándole el nombre
  await ir(p, 'datos');
  await p.setInputFiles('#archivos', [archivo('otra.eml', aEml(altaIdealista)), archivo('baja.eml', aEml(rebajaIdealista)), archivo('foto.eml', aEml(altaFotocasa))]);
  await p.waitForFunction(() => /avisos nuevos/.test(document.getElementById('archivos-mensaje').textContent));
  assert.match(await p.innerText('#archivos-mensaje'), /^2 avisos nuevos/);
  await p.fill('[data-nombre="los-astilleros"]', 'Pisos Puerto Quimera');
  await p.click('[data-renombrar="los-astilleros"]');
  assert.equal(await p.locator('#zonas-tabla tbody tr').count(), 2);
  assert.match(await p.innerText('#resumen'), /^2 viviendas/);

  await p.click('summary:has-text("Más opciones")');
  await p.click('#vaciar');
  await p.click('#vaciar-confirmar');
  await p.waitForFunction(() => !document.getElementById('aviso-ejemplo').hidden);
  assert.equal(await p.evaluate(() => localStorage.getItem('radar-vivienda:vista')), null, 'tampoco quedan los filtros ni la calle que se tasaba');
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('la carga lleva al recuadro y siempre dice qué ha pasado', opciones, async () => {
  const p = await abrir({ ancho: 390, alto: 760 });
  const mensaje = () => p.innerText('#archivos-mensaje');
  const cargar = async (...archivos) => {
    await p.evaluate(() => (document.getElementById('archivos-mensaje').textContent = ''));
    await p.setInputFiles('#archivos', archivos);
    await p.waitForFunction(() => /\.$/.test(document.getElementById('archivos-mensaje').textContent));
    return mensaje();
  };
  await p.click('#aviso-ejemplo a');
  await p.waitForFunction(() => {
    const { height, top, bottom } = document.getElementById('soltar').getBoundingClientRect();
    return height > 0 && top >= 0 && bottom <= innerHeight;
  });
  assert.ok(await p.isVisible('text=Descargar mensaje'), 'explica cómo conseguir los archivos');

  // Un correo arrastrado desde Gmail es un enlace, no un archivo
  const soltar = (selector) =>
    p.evaluate((s) => {
      const suceso = new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true });
      document.querySelector(s).dispatchEvent(suceso);
      return suceso.defaultPrevented;
    }, selector);
  assert.ok(await soltar('header'), 'fuera del recuadro, el navegador no cambia de página');
  assert.match(await mensaje(), /no es un archivo/);

  const reenviado = { ...altaIdealista, de: 'Ana <ana@example.com>', asunto: `Fwd: ${altaIdealista.asunto}`, html: `<p>De: idealista &lt;noresponder@idealista.com&gt;</p>${altaIdealista.html}` };
  assert.match(await cargar(archivo('a.eml', aEml(reenviado))), /reenviado.*original.*ciudad inventada/);
  assert.match(await cargar(archivo('h.csv', 'fecha,portal,id,tipo,precio,dir,m2\n2026-01-01,i,1,n,100000,Calle A,50\n')), /columna «zona»/);
  assert.match(await cargar({ name: 'c.zip', mimeType: 'application/zip', buffer: hacerZip({ 'rota.eml': 'nada', 'buena.eml': `\r\n\r\n${aEml(altaIdealista)}` }) }), /^1 aviso nuevo\..*rota\.eml/);
  assert.ok(await p.isHidden('#aviso-ejemplo'));
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('con un solo correo todas las pestañas se entienden', opciones, async () => {
  const p = await abrir();
  await ir(p, 'datos');
  await p.setInputFiles('#archivos', archivo('una.eml', aEml(altaIdealista)));
  await p.waitForFunction(() => /^1 aviso nuevo\./.test(document.getElementById('archivos-mensaje').textContent));
  assert.match(await p.innerText('#resumen'), /^1 vivienda detrás de 1 anuncio, del \d+ \w+( \d{4})?$/);
  for (const vista of VISTAS) {
    await ir(p, vista);
    const texto = await p.innerText('main');
    assert.doesNotMatch(texto, /\b1 (viviendas|anuncios|días|avisos|correos|testigos|ventas|no salen)\b|NaN|undefined|Infinity|\[object/, vista);
  }
  await ir(p, 'mapa');
  await p.selectOption('#f-senal', '9999');
  await p.click('#lista button >> nth=0');
  assert.match(await p.innerText('#ficha'), /hacen falta 15 viviendas comparables en la zona; ahora hay 1/);
  const ejes = await p.locator('#ficha-grafico text').allInnerTexts();
  assert.ok(ejes.length > 2);
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

test('la copia de seguridad pasa todo a otro navegador, y el .zip de Takeout se lee tal cual', opciones, async () => {
  const uno = await abrir();
  await ir(uno, 'datos');
  await uno.setInputFiles('#archivos', { name: 'takeout.zip', mimeType: 'application/zip', buffer: hacerZip({ 'Takeout/Correo/Alertas.mbox': buzon() }) });
  await uno.waitForFunction(() => /24 avisos nuevos/.test(document.getElementById('archivos-mensaje').textContent));
  await uno.setInputFiles('#archivos', archivo('otra.eml', aEml(altaIdealista)));
  await uno.waitForFunction(() => /^1 aviso nuevo\./.test(document.getElementById('archivos-mensaje').textContent));
  await uno.fill('#r-reforma', '999');
  await uno.click('#referencias-guardar');
  await ir(uno, 'mapa');
  await uno.click('#lista button >> nth=0');
  await uno.fill('#nota-texto', 'Llamar el lunes');
  await uno.click('#nota-guardar');
  await uno.waitForFunction(() => document.getElementById('nota-mensaje').textContent === 'Guardado.');
  await ir(uno, 'datos');
  const [csv] = await Promise.all([uno.waitForEvent('download'), uno.click('#exportar-csv')]);
  assert.deepEqual([...new Set(tablaAObjetos(leerCsv(readFileSync(await csv.path(), 'utf8'))).map((f) => f.zona))].sort(), ['Pisos Puerto Quimera', 'Pisos Zamora'], 'el CSV lleva todas las zonas');
  const [copia] = await Promise.all([uno.waitForEvent('download'), uno.click('#exportar-copia')]);
  const contenido = readFileSync(await copia.path(), 'utf8');
  await uno.context().close();

  const dos = await abrir();
  await ir(dos, 'datos');
  await dos.setInputFiles('#archivos', archivo(copia.suggestedFilename(), contenido));
  await dos.waitForFunction(() => /25 avisos nuevos/.test(document.getElementById('archivos-mensaje').textContent));
  await dos.reload();
  await dos.waitForFunction(() => /24 viviendas/.test(document.getElementById('resumen').textContent));
  await ir(dos, 'datos');
  assert.equal(await dos.inputValue('#r-reforma'), '999');
  assert.equal(await dos.locator('#zonas-tabla tbody tr').count(), 2);
  await ir(dos, 'mapa');
  await dos.click('#lista button >> nth=0');
  assert.equal(await dos.inputValue('#nota-texto'), 'Llamar el lunes');
  assert.deepEqual(dos.errores, []);
  await dos.context().close();
});

test('la página que crea la línea de comandos trae los datos dentro y guarda lo suyo aparte', opciones, async () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'radar-'));
  const [zona] = demo.zonas;
  writeFileSync(join(carpeta, 'uno.html'), paginaCon({ zonas: [zona], eventos: filasDemo, calles: demo.calles }));
  writeFileSync(join(carpeta, 'otro.html'), paginaCon({ zonas: [{ ...zona, nombre: 'Otra' }], eventos: filasDemo.slice(0, 5), calles: [] }));
  const p = await abrir();
  const cargada = () => p.waitForFunction(() => !/Cargando/.test(document.getElementById('resumen').textContent));
  await p.goto(pathToFileURL(join(carpeta, 'uno.html')).href);
  await cargada();
  assert.equal(await p.isVisible('#aviso-ejemplo'), false);
  await ir(p, 'mapa');
  await p.selectOption('#f-senal', '9999');
  assert.ok((await p.locator('#mapa-svg circle').count()) > 200);
  await ir(p, 'datos');
  assert.match(await p.innerText('#conexion'), /repite importar con la misma carpeta/);
  assert.equal(await p.locator('#archivos').count(), 0);
  await p.fill('#r-reforma', '999');
  await p.click('#referencias-guardar');
  await p.waitForFunction(() => document.getElementById('referencias-mensaje').textContent === 'Guardado.');
  await p.reload();
  await cargada();
  await ir(p, 'datos');
  assert.equal(await p.inputValue('#r-reforma'), '999');
  await p.goto(pathToFileURL(join(carpeta, 'otro.html')).href);
  await cargada();
  await ir(p, 'datos');
  assert.notEqual(await p.inputValue('#r-reforma'), '999', 'cada archivo guarda lo suyo');
  assert.deepEqual(p.errores, []);
  await p.context().close();
  rmSync(carpeta, { recursive: true });
});

test('un correo malicioso no ejecuta nada', opciones, async () => {
  const p = await abrir();
  const ataque = correo('¡Nuevo piso en tu búsqueda: <img src=x onerror=window.roto=1>!', fichaIdealista({ id: 900003000, cabecera: 'Piso en Calle &lt;img src=x onerror=window.roto=1&gt;, Centro, Zamora', lineas: ['100.000 €', '2 hab. 60 m²', 'x'] }));
  await ir(p, 'datos');
  await p.setInputFiles('#archivos', [archivo('a.eml', aEml(ataque)), archivo('b.csv', 'fecha,portal,id,tipo,precio,dir,m2,zona\n2026-01-01,i,1,n,1000,"<svg onload=window.roto=1>",50,"</script><script>window.roto=1</script>"\n')]);
  await p.waitForFunction(() => /avisos nuevos/.test(document.getElementById('archivos-mensaje').textContent));
  for (const v of VISTAS) await ir(p, v);
  await p.selectOption('#f-senal', '9999').catch(() => {});
  assert.equal(await p.evaluate(() => window.roto), undefined);
  assert.equal(await p.locator('main img').count(), 0);
  await p.context().close();
});

test('exportar: el CSV, el proyecto de GeoLibre y el informe se descargan', opciones, async () => {
  const p = await abrir();
  const descargar = async (boton) => {
    const [d] = await Promise.all([p.waitForEvent('download'), p.click(boton)]);
    return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')];
  };
  await ir(p, 'datos');
  const [nombreCsv, csv] = await descargar('#exportar-csv');
  assert.equal(nombreCsv, 'radar-historico.csv');
  assert.ok(tablaAObjetos(leerCsv(csv)).length > 500);
  const [, geolibre] = await descargar('#exportar-geolibre');
  assert.equal(JSON.parse(geolibre).layers.at(-1).name, 'Viviendas');
  const [, geojson] = await descargar('#exportar-geojson');
  assert.equal(JSON.parse(geojson).type, 'FeatureCollection');
  await ir(p, 'tasar');
  const [, informe] = await descargar('#tasar-informe');
  assert.match(informe, /No es una tasación oficial/);
  assert.doesNotMatch(informe, /undefined|NaN/);
  assert.deepEqual(p.errores, []);
  await p.context().close();
});

/** Google de mentira: responde a google.script.run con los datos de la demostración y apunta lo que se le pide. */
const simularGoogle = (d) => {
  window.llamadas = [];
  const datos = { zonas: d.zonas, eventos: [d.columnas, ...d.eventos], calles: [Object.keys(d.calles[0]), ...d.calles.map((c) => Object.values(c))], notariado: [], notas: {}, referencias: d.referencias, indices: {}, situacion: { ultima: '1/12/2026 a las 9:05', pendientes: 12, sinActivar: 1 } };
  const ejecutar = (bien) => new Proxy({}, { get: (_, nombre) => (...args) => {
    window.llamadas.push([nombre, ...args]);
    setTimeout(() => bien(nombre === 'leerDatos' ? JSON.stringify(datos) : undefined));
  } });
  window.google = { script: { run: { withSuccessHandler: (bien) => ({ withFailureHandler: () => ejecutar(bien) }) } } };
};

test('servida por Apps Script, dentro de su marco, lee y guarda en la hoja', opciones, async () => {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const responder = (contentType, body) => (ruta) => ruta.fulfill({ contentType, body });
  // Google sirve la página en un marco aislado, con estos permisos y en otro dominio
  const marcoDeGoogle = '<iframe style="width:100%;height:860px" sandbox="allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts" src="https://n-abc-script.googleusercontent.com/userCodeAppPanel"></iframe>';
  await contexto.route('https://script.google.com/**', responder('text/html', marcoDeGoogle));
  await contexto.route('https://n-abc-script.googleusercontent.com/**', responder('text/html; charset=utf-8', readFileSync(new URL('../../dist/apps-script/Radar.html', import.meta.url), 'utf8')));
  await contexto.addInitScript(simularGoogle, demo);
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  const deFuera = [];
  pagina.on('request', (r) => !/^(data:|https:\/\/(script\.google|n-abc-script\.googleusercontent)\.com)/.test(r.url()) && deFuera.push(r.url()));
  await pagina.goto('https://script.google.com/macros/s/x/exec');
  const p = pagina.frames().find((f) => f.url().includes('userCodeAppPanel'));
  await p.waitForSelector('#anticipar-rebajas button');
  assert.equal(await p.isVisible('#aviso-ejemplo'), false);
  assert.equal(await p.isVisible('nav a[href="#barrios"]'), false, 'los barrios de Madrid no salen en otra ciudad');

  for (const v of VISTAS) await ir(p, v);
  assert.equal(contexto.pages().length, 1, 'las pestañas de la aplicación no abren ventanas');
  await ir(p, 'datos');
  assert.match(await p.innerText('#situacion'), /Última lectura: 1\/12\/2026 a las 9:05\. Quedan 12 correos.*Hay 1 alerta sin activar/);
  await p.click('#sincronizar');
  await p.waitForFunction(() => /^Hecho/.test(document.getElementById('sincronizar-mensaje').textContent));
  await p.fill('#r-itp', '7,5');
  await p.click('#referencias-guardar');
  await p.waitForFunction(() => document.getElementById('referencias-mensaje').textContent === 'Guardado.');
  const llamadas = await p.evaluate(() => window.llamadas);
  assert.deepEqual(llamadas.map((l) => l[0]), ['leerDatos', 'sincronizar', 'leerDatos', 'guardarDato']);
  assert.deepEqual(llamadas[3].slice(1, 3), ['referencias', 'puerto-quimera']);
  assert.equal(JSON.parse(llamadas[3][3]).itp, 0.075);
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), p.click('#exportar-csv')]);
  assert.equal(descarga.suggestedFilename(), 'radar-historico.csv');
  assert.deepEqual(errores, []);
  assert.deepEqual(deFuera, [], 'no carga nada de ningún otro sitio');
  await contexto.close();
});
