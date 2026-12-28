import js from '@eslint/js';
import globals from 'globals';

/** Servicios que existen dentro de Google Apps Script. */
const APPS_SCRIPT = ['Gmail', 'HtmlService', 'LockService', 'Logger', 'PropertiesService', 'ScriptApp', 'SpreadsheetApp', 'UrlFetchApp', 'Utilities'];

export default [
  { ignores: ['dist/', 'programa/contenido/', 'programa/salida/'] },
  js.configs.recommended,
  {
    rules: {
      'array-callback-return': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-shadow': 'error',
      'no-unused-vars': ['error', { caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-var': 'error',
      'object-shorthand': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
    },
  },
  // El núcleo funciona en cualquier sitio: no puede tocar ni el navegador ni Node
  { files: ['src/**/*.js'], languageOptions: { globals: { ...globals['shared-node-browser'] } } },
  { files: ['src/web/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['src/apps-script/**/*.js'], languageOptions: { globals: Object.fromEntries(APPS_SCRIPT.map((n) => [n, 'readonly'])) } },
  { files: ['src/cli/**/*.js', 'src/programa/**/*.{js,cjs}', 'programa/*.js', 'bin/**/*.js', 'herramientas/**/*.js', 'demo/**/*.js', 'test/**/*.js', '*.js'], languageOptions: { globals: globals.node } },
  // Mezclan Node con funciones que se ejecutan dentro de la página
  { files: ['test/navegador/**/*.js', 'test/programa/**/*.js', 'herramientas/imagenes.js', 'herramientas/iconos.js'], languageOptions: { globals: globals.browser } },
];
