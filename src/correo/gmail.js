import { comparar } from '../nucleo/fechas.js';
import { PORTALES } from '../portales/index.js';
import { avisosDeMensaje } from './importar.js';

/**
 * Lee las alertas de Gmail desde el propio navegador, sin servidor de por medio:
 * la página habla con Google con una llave que cada usuario crea en su cuenta.
 * Entrada con código y PKCE, y un único permiso, de solo lectura.
 *
 * https://developers.google.com/identity/protocols/oauth2/web-server
 * https://developers.google.com/workspace/gmail/api/reference/rest
 */

const ENTRAR = 'https://accounts.google.com/o/oauth2/v2/auth';
const CANJEAR = 'https://oauth2.googleapis.com/token';
const RETIRAR = 'https://oauth2.googleapis.com/revoke';
const BUZON = 'https://gmail.googleapis.com/gmail/v1/users/me';
const PERMISO = 'https://www.googleapis.com/auth/gmail.readonly';

/** Página de Google que crea la llave en un paso y activa sus servicios de correo. */
export const CREAR_LLAVE = 'https://console.cloud.google.com/auth/overview/personal?apis=ws&clientType=web';
const activarGmail = (proyecto) => `https://console.cloud.google.com/flows/enableapi?apiid=gmail.googleapis.com${proyecto ? `&project=${encodeURIComponent(proyecto)}` : ''}`;

const POR_PAGINA = 500;
const A_LA_VEZ = 8;
const INTENTOS = 4;

/** @typedef {{id: string, secreto: string, proyecto: string}} Llave */
/** @typedef {(url: string, opciones?: RequestInit) => Promise<Response>} Pedir */

const esperar = (ms) => new Promise((sigue) => setTimeout(sigue, ms));

/** Fallo que el usuario puede arreglar. `enlace` lleva a donde se arregla. */
function fallo(mensaje, extra = {}) {
  return Object.assign(new Error(mensaje), extra);
}

const enBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const alAzar = () => enBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/** ¿Es el archivo que descarga Google al crear una llave? */
export const pareceLlave = (texto) => /^\s*\{\s*"(web|installed)"\s*:/.test(texto);

/**
 * @param {string} texto contenido del archivo client_secret_….json
 * @param {string} vuelta dirección de esta página, a la que Google devuelve
 * @returns {Llave}
 */
export function leerLlave(texto, vuelta) {
  const { web, installed } = JSON.parse(texto);
  if (installed) throw fallo('Esa llave es para una aplicación de escritorio. Crea otra y elige «Aplicación web».');
  if (!web || !web.client_id || !web.client_secret) throw fallo('A ese archivo le faltan datos. Descárgalo otra vez al crear la llave.');
  if (!(web.redirect_uris || []).includes(vuelta)) throw fallo(`A esa llave le falta la dirección ${vuelta}. Añádela en Google, en «URI de redireccionamiento autorizados», y vuelve a descargar el archivo.`);
  return { id: web.client_id, secreto: web.client_secret, proyecto: web.project_id || '' };
}

/**
 * Dirección a la que hay que ir para dar permiso, y lo que se guarda hasta volver.
 *
 * @param {{llave: Llave, vuelta: string, recordar: boolean, cuenta?: string}} p `recordar` pide un permiso que dura; sin él, vale una hora
 */
export async function prepararEntrada({ llave, vuelta, recordar, cuenta }) {
  const [estado, verificador] = [alAzar(), alAzar()];
  const reto = enBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))));
  const datos = {
    client_id: llave.id, redirect_uri: vuelta, response_type: 'code', scope: PERMISO, state: estado,
    code_challenge: reto, code_challenge_method: 'S256', access_type: recordar ? 'offline' : 'online',
    // Google solo da un permiso duradero si pregunta; en lo demás, a quien ya conoce le deja pasar
    ...(recordar ? { prompt: 'consent' } : cuenta ? {} : { prompt: 'select_account' }),
    ...(cuenta ? { login_hint: cuenta } : {}),
  };
  return { url: `${ENTRAR}?${new URLSearchParams(datos)}`, pendiente: { estado, verificador, recordar } };
}

/**
 * Lee la dirección con la que Google devuelve. null si no viene de Google.
 *
 * @param {string} consulta location.search
 * @param {{estado: string}|null} pendiente
 */
export function leerVuelta(consulta, pendiente) {
  const datos = new URLSearchParams(consulta);
  if (!datos.has('state') || !(datos.has('code') || datos.has('error'))) return null;
  if (!pendiente || datos.get('state') !== pendiente.estado) return { error: 'La respuesta de Google no corresponde a esta visita. Vuelve a pulsar «Conectar con Gmail».' };
  if (datos.get('error') === 'access_denied') return { error: 'No has dado el permiso, así que no se ha leído nada.' };
  if (datos.has('error')) return { error: `Google no ha dado paso (${datos.get('error')}).` };
  return { codigo: datos.get('code') };
}

/** @param {Pedir} pedir */
async function pedirPase(pedir, llave, datos) {
  const respuesta = await pedir(CANJEAR, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', body: new URLSearchParams({ client_id: llave.id, client_secret: llave.secreto, ...datos }) });
  const r = await respuesta.json();
  if (r.error === 'invalid_grant') throw fallo('El permiso ha caducado o lo has retirado. Vuelve a conectar.', { caducado: true });
  if (r.error === 'invalid_client' || r.error === 'unauthorized_client') throw fallo('Google no reconoce la llave. Crea otra y vuelve a cargarla.', { sinLlave: true });
  if (!respuesta.ok) throw fallo(`Google no ha dado paso (${r.error_description || r.error || respuesta.status}).`);
  if (r.scope && !r.scope.split(' ').includes(PERMISO)) throw fallo('Falta el permiso para leer el correo: márcalo en la pantalla de Google.');
  return { pase: r.access_token, duradero: r.refresh_token || null };
}

/** Cambia el código de un solo uso por un pase de una hora. */
export const canjear = ({ llave, codigo, verificador, vuelta, pedir = fetch }) =>
  pedirPase(pedir, llave, { grant_type: 'authorization_code', code: codigo, code_verifier: verificador, redirect_uri: vuelta });

/** Pase nuevo sin preguntar, con el permiso que se guardó. */
export const renovar = ({ llave, duradero, pedir = fetch }) => pedirPase(pedir, llave, { grant_type: 'refresh_token', refresh_token: duradero });

/** Retira el permiso. Google no deja leer la respuesta desde un navegador, pero la petición le llega. */
export const retirar = ({ duradero, pedir = fetch }) => pedir(RETIRAR, { method: 'POST', mode: 'no-cors', credentials: 'omit', body: new URLSearchParams({ token: duradero }) });

/** Lo pasajero se reintenta, cada vez más despacio. */
async function pedirCorreo(ruta, { pase, llave, pedir, pausa = 1000 }) {
  for (let intento = 1; ; intento++) {
    const respuesta = await pedir(`${BUZON}${ruta}`, { headers: { Authorization: `Bearer ${pase}` }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (respuesta.ok) return respuesta.json();
    const { error = {} } = await respuesta.json().catch(() => ({}));
    const motivo = JSON.stringify(error);
    if (respuesta.status === 401) throw fallo('El permiso ha caducado. Vuelve a conectar.', { caducado: true });
    if (/SERVICE_DISABLED|accessNotConfigured/.test(motivo)) throw fallo('Falta activar Gmail en tu llave. Actívalo, espera un minuto y vuelve a conectar.', { enlace: activarGmail(llave.proyecto) });
    const pasajero = respuesta.status === 429 || respuesta.status >= 500 || /rateLimitExceeded/i.test(motivo);
    if (!pasajero || intento === INTENTOS) throw fallo(`Gmail ha respondido ${respuesta.status}${error.message ? `: ${error.message}` : ''}`);
    await esperar(pausa * 2 ** (intento - 1));
  }
}

/** El mensaje entero llega en base64 para direcciones web; dentro va un .eml. */
const deBase64Url = (texto) => new TextDecoder().decode(Uint8Array.from(atob(texto.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

/**
 * Lee las alertas del buzón. De cada mensaje se queda solo con sus avisos: una
 * copia completa podría no caber en la memoria.
 *
 * @param {object} p
 * @param {string} p.pase
 * @param {Llave} p.llave
 * @param {string|null} [p.desde] fecha ISO de la última lectura: solo busca lo posterior
 * @param {string[]} [p.vistos] mensajes ya leídos, que no hace falta repetir
 * @param {(hechos: number, total: number) => void} [p.alAvanzar]
 * @param {Pedir} [p.pedir]
 * @param {number} [p.pausa] espera antes del primer reintento, en milisegundos
 */
export async function leerBuzon({ pase, llave, desde = null, vistos = [], alAvanzar = () => {}, pedir = fetch, pausa }) {
  const gmail = (ruta) => pedirCorreo(ruta, { pase, llave, pedir, pausa });
  // Gmail cuenta los días con el horario de la cuenta: con dos de margen no se escapa ninguno
  const corte = desde ? ` after:${new Date(Date.parse(desde.slice(0, 10)) - 2 * 86400000).toISOString().slice(0, 10).replace(/-/g, '/')}` : '';
  const encontrados = new Set();
  for (const consulta of PORTALES.flatMap((p) => [p.gmail.conAlerta, p.gmail.favoritos]).filter(Boolean)) {
    let pagina = '';
    do {
      const r = await gmail(`/messages?${new URLSearchParams({ q: consulta + corte, maxResults: String(POR_PAGINA), ...(pagina ? { pageToken: pagina } : {}) })}`);
      for (const m of r.messages || []) encontrados.add(m.id);
      pagina = r.nextPageToken;
    } while (pagina);
  }
  const conocidos = new Set(vistos);
  const pendientes = [...encontrados].filter((id) => !conocidos.has(id));
  const leidos = pendientes.map(() => []);
  let siguiente = 0;
  let hechos = 0;
  let ilegibles = 0;
  const obrero = async () => {
    while (siguiente < pendientes.length) {
      const i = siguiente++;
      const { raw } = await gmail(`/messages/${pendientes[i]}?format=raw`);
      try {
        leidos[i] = avisosDeMensaje(deBase64Url(raw));
      } catch (error) {
        ilegibles++; // un correo dañado no debe impedir que se lean los demás
      }
      alAvanzar(++hechos, pendientes.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, pendientes.length) }, obrero));
  const avisos = leidos.flat().sort((a, b) => comparar(a.fecha, b.fecha));
  return { avisos, correos: pendientes.length, ilegibles, vistos: [...encontrados], cuenta: (await gmail('/profile')).emailAddress || '' };
}
