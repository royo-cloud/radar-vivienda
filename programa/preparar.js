#!/usr/bin/env node
/**
 * Reúne en programa/contenido lo que lleva dentro el programa: la página ya construida, el
 * código de src/programa y lo que este usa del núcleo. Todo va tal cual está en el
 * repositorio, sin comprimir ni transformar.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, '..');
const CONTENIDO = join(AQUI, 'contenido');
const COPIAR = [
  ['dist/radar.html', 'dist/radar.html'],
  ...['programa', 'correo', 'fuentes', 'nucleo', 'portales'].map((c) => [`src/${c}`, `src/${c}`]),
  ['LICENSE', 'LICENSE'],
  ...['icono.png', 'bandeja.png', 'bandeja.ico', 'bandejaTemplate.png', 'bandejaTemplate@2x.png'].map((f) => [`programa/recursos/${f}`, `recursos/${f}`]),
];

rmSync(CONTENIDO, { recursive: true, force: true });
for (const [de, a] of COPIAR) {
  mkdirSync(dirname(join(CONTENIDO, a)), { recursive: true });
  cpSync(join(RAIZ, de), join(CONTENIDO, a), { recursive: true });
}
