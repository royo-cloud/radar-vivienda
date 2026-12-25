import { anfitrionGoogle } from './anfitriones/google.js';
import { anfitrionLocal } from './anfitriones/local.js';
import { arrancar } from './principal.js';

/** Elige dónde guarda: en la hoja del usuario si la sirve Apps Script; si no, en el navegador. */
const enGoogle = Boolean(window.google && window.google.script && window.google.script.run);
arrancar(enGoogle ? anfitrionGoogle : anfitrionLocal);
