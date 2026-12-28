#!/usr/bin/env node
/**
 * Dibuja los iconos del programa a partir de los SVG de programa/recursos.
 * Necesita Playwright: npx playwright install chromium
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { RAIZ } from './construir.js';

const CARPETA = join(RAIZ, 'programa/recursos');
/** Tamaños que pide la bandeja de Windows según la escala de la pantalla. */
const TAMANOS_ICO = [16, 20, 24, 32, 40, 48];

/** Un .ico con los dibujos en bruto, que es lo que entienden todas las versiones de Windows. */
function aIco(dibujos) {
  const partes = dibujos.map(({ lado, puntos }) => {
    const cabecera = Buffer.alloc(40);
    cabecera.writeUInt32LE(40, 0);
    cabecera.writeInt32LE(lado, 4);
    cabecera.writeInt32LE(lado * 2, 8); // dibujo y máscara
    cabecera.writeUInt16LE(1, 12);
    cabecera.writeUInt16LE(32, 14);
    const color = Buffer.alloc(lado * lado * 4);
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const [de, a] = [(y * lado + x) * 4, ((lado - 1 - y) * lado + x) * 4]; // de abajo arriba
        color[a] = puntos[de + 2];
        color[a + 1] = puntos[de + 1];
        color[a + 2] = puntos[de];
        color[a + 3] = puntos[de + 3];
      }
    }
    return Buffer.concat([cabecera, color, Buffer.alloc(Math.ceil(lado / 32) * 4 * lado)]);
  });
  const inicio = Buffer.alloc(6 + 16 * partes.length);
  inicio.writeUInt16LE(1, 2);
  inicio.writeUInt16LE(partes.length, 4);
  let donde = inicio.length;
  partes.forEach((p, i) => {
    const e = 6 + 16 * i;
    inicio[e] = dibujos[i].lado;
    inicio[e + 1] = dibujos[i].lado;
    inicio.writeUInt16LE(1, e + 4);
    inicio.writeUInt16LE(32, e + 6);
    inicio.writeUInt32LE(p.length, e + 8);
    inicio.writeUInt32LE(donde, e + 12);
    donde += p.length;
  });
  return Buffer.concat([inicio, ...partes]);
}

const navegador = await chromium.launch();
const pagina = await navegador.newPage();
/** `margen`: en macOS los iconos no llegan al borde. */
const dibujar = (archivo, lado, margen = 0) =>
  pagina.evaluate(async ({ svg, lado: l, margen: m }) => {
    const imagen = new Image();
    imagen.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await imagen.decode();
    const lienzo = Object.assign(document.createElement('canvas'), { width: l, height: l });
    const c = lienzo.getContext('2d');
    c.drawImage(imagen, m, m, l - 2 * m, l - 2 * m);
    return { png: lienzo.toDataURL('image/png').split(',')[1], puntos: [...c.getImageData(0, 0, l, l).data] };
  }, { svg: readFileSync(join(CARPETA, archivo), 'utf8').replace('<svg ', `<svg width="${lado}" height="${lado}" `), lado, margen });

const guardar = (nombre, dato) => {
  writeFileSync(join(CARPETA, nombre), dato);
  console.log(nombre, dato.length);
};
const png = async (nombre, ...como) => guardar(nombre, Buffer.from((await dibujar(...como)).png, 'base64'));

await png('icono.png', 'icono.svg', 1024);
await png('icono-mac.png', 'icono.svg', 1024, 68);
await png('bandeja.png', 'bandeja.svg', 32);
await png('bandejaTemplate.png', 'bandejaTemplate.svg', 18);
await png('bandejaTemplate@2x.png', 'bandejaTemplate.svg', 36);
guardar('bandeja.ico', aIco(await Promise.all(TAMANOS_ICO.map(async (lado) => ({ lado, puntos: (await dibujar('bandeja.svg', lado)).puntos })))));
await navegador.close();
