import { anfitrionGoogle } from './anfitriones/google.js';
import { anfitrionLocal } from './anfitriones/local.js';
import { anfitrionPrograma } from './anfitriones/programa.js';
import { arrancar } from './principal.js';

/** Elige dónde guarda: en el ordenador si es el programa, en la hoja del usuario si la sirve Apps Script y, si no, en el navegador. */
const enGoogle = Boolean(window.google && window.google.script && window.google.script.run);
arrancar(window.programa && window.programa.pedir ? anfitrionPrograma : enGoogle ? anfitrionGoogle : anfitrionLocal);
