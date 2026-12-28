import { filasDeMensajes, unirFilas } from '../../correo/importar.js';
import { proveedorDe } from '../../correo/proveedores.js';
import { tablaAObjetos } from '../../nucleo/eventos.js';
import { fechaLocal, momentoLocal } from '../../nucleo/fechas.js';
import { cambiosDesde, esBuenPrecio, retrato } from '../../nucleo/novedades.js';
import { enVenta, rebajasEsperadas } from '../../nucleo/prevision.js';
import { completarZonas, zonaDeFila } from '../../nucleo/zonas.js';
import { escribirCsv, leerCsv } from '../../salidas/csv.js';
import { $, esc } from '../dom.js';
import { analisisDe, datosVacios, elegirZona, emitir, escuchar, estado, recalcular, referenciasDe } from '../estado.js';
import { cuantos, eur, fecha, nombreDeVivienda, num, textoDeCambio, textoDiferencia } from '../formato.js';
import { busqueda, convieneMirar } from '../vistas/anticipar.js';
import { RECUADRO_DE_CARGA, anfitrionLocal, datosDeEjemplo, pintarConexion, situarCalles, traerIndice } from './local.js';

/**
 * Anfitrión «programa»: la página dentro del programa de escritorio. Al otro lado,
 * `src/programa` entra en el correo y guarda en el disco; aquí se entienden los mensajes, se
 * calcula y se decide de qué avisar.
 */

const AVISOS_A_LA_VEZ = 3;
/** En la primera lectura, cuántas tandas se juntan para guardar y repintar: hacerlo lleva su tiempo. */
const TANDAS_JUNTAS = 5;
/** Si se corta la primera lectura, que es larga, se vuelve a intentar sin esperar a la siguiente. */
const REINTENTOS = [30, 60, 180];
/** Una lectura suelta que falla no es noticia: el portátil puede haber despertado sin red. */
const FALLOS_SEGUIDOS = 6;
/** El INE lo publica cada trimestre. */
const DIAS_DEL_INDICE = 30;

const suyo = { cuenta: null, completo: false, ajustes: {}, version: '' };
const ultima = { cuando: null, fallos: 0, intentos: 0 };
let leyendo = false;
let conectando = false;
let completando = false;

/** Pide algo al otro lado. Si falla, el error trae un `codigo`. */
async function llamar(orden, ...datos) {
  const { valor, error } = await window.programa.pedir(orden, ...datos);
  if (error) throw Object.assign(new Error(error.texto), { codigo: error.codigo });
  return valor;
}

const esperar = (segundos) => new Promise((r) => setTimeout(r, segundos * 1000));

export const anfitrionPrograma = {
  id: 'programa',
  red: true,
  zonasEditables: true,
  descargar: anfitrionLocal.descargar,

  async cargar() {
    const { partes, historico, cuenta, completo, ajustes, version } = await llamar('cargar');
    Object.assign(suyo, { cuenta, completo, ajustes, version });
    $('aviso-ejemplo').innerHTML = 'Estás viendo una ciudad inventada. <a href="#datos">Conecta tu correo</a> para ver la tuya, o mira <a href="#barrios">los barrios de Madrid</a>.';
    window.programa.alMandar(obedecer);
    setTimeout(alAbrir);
    const eventos = historico ? tablaAObjetos(leerCsv(historico)) : [];
    if (!eventos.length) return datosDeEjemplo();
    const datos = { ...datosVacios(), eventos };
    for (const [parte, valor] of Object.entries(partes)) if (valor) datos[parte] = valor;
    return { datos, ejemplo: false, hoy: fechaLocal(new Date()) };
  },

  async guardar(parte, valor) {
    if (estado.ejemplo) throw new Error('la demostración no se guarda');
    await llamar('guardar', parte, parte === 'eventos' ? escribirCsv(valor) : JSON.parse(JSON.stringify(valor)), estado.hoy);
  },

  vaciar: () => llamar('vaciar'),

  /** Sale del otro lado, que solo deja pasar a las fuentes oficiales. Se va despacio: son servicios públicos. */
  async pedirJson(url) {
    const r = await llamar('pedirJson', url);
    await esperar(0.25);
    return r;
  },

  iniciarConexion(contenedor) {
    contenedor.innerHTML = '<div id="correo"></div><div id="correo-otros"></div>';
    pintarCorreo();
    pintarConexion($('correo-otros'), {
      titulo: 'Añadir correos a mano',
      carga: `<p>Una copia del buzón (<code>.mbox</code>), el <code>.zip</code> de Google Takeout, correos sueltos (<code>.eml</code>), un histórico en <code>.csv</code> o una copia de seguridad.</p>${RECUADRO_DE_CARGA}`,
      conCarga: true,
      fuentes: 'Con la casilla de arriba marcada, las calles y el índice llegan solos; aquí se piden a mano. Solo se envía esto',
      sitio: 'de este ordenador',
    });
  },
};

async function alAbrir() {
  escuchar('analisis', pintarBandeja);
  escuchar('zona', pintarBandeja);
  $('vista-anticipar').addEventListener('input', pintarBandeja);
  buscarVersion();
  setInterval(buscarVersion, 24 * 3600 * 1000);
  pintarBandeja();
  if (suyo.cuenta) await leer();
}

/** Lo que manda el otro lado: el reloj, el icono y los avisos. */
function obedecer({ tipo, clave, zona, vista, aMano }) {
  if (tipo === 'leer') {
    if (suyo.cuenta) leer({ aMano, contestar: aMano });
    else if (aMano) location.hash = 'datos';
  } else if (tipo === 'ir') location.hash = vista;
  else if (tipo === 'abrir') {
    if (zona && estado.zona && zona !== estado.zona.id) elegirZona(zona);
    emitir('abrir', clave);
  }
}

/* ---------- Conectar la cuenta ---------- */

function pintarCorreo() {
  if (!$('correo')) return;
  if (suyo.cuenta) pintarCuenta();
  else pintarAlta();
}

function pintarAlta() {
  $('correo').innerHTML = `<h3>Tu correo</h3>
    <p>El Radar busca en él tus alertas de idealista y Fotocasa, las lee desde la primera y después mira cada media hora. Solo lee: no puede marcar, mover, borrar ni enviar nada.</p>
    <form id="correo-alta" autocomplete="off">
      <label>Dirección de correo<input id="correo-usuario" type="email" placeholder="La que recibe las alertas" required></label>
      <div id="correo-pasos"></div>
      <label>Contraseña de aplicación<input id="correo-clave" type="password" required></label>
      <details id="correo-mas"><summary>Servidor</summary><div class="campos">
        <label>Servidor IMAP<input id="correo-servidor" placeholder="imap.gmail.com" spellcheck="false"></label>
        <label>Puerto<input id="correo-puerto" inputmode="numeric" value="993"></label></div></details>
      <label class="casilla"><input id="correo-fuentes" type="checkbox"${suyo.ajustes.fuentes ? ' checked' : ''}>Situar las calles en el mapa y traer el índice de precios. Al IGN se le manda el nombre de cada calle y su municipio; al INE, nada</label>
      <div class="acciones"><button class="principal" id="correo-conectar">Conectar</button></div>
    </form>
    <p class="mensaje" id="correo-mensaje" aria-live="polite"></p>
    <p class="nota">La contraseña se queda en este ordenador, cifrada por el sistema, y solo se usa para entrar en tu correo.</p>`;
  $('correo-usuario').oninput = explicarProveedor;
  $('correo-alta').onsubmit = (e) => {
    e.preventDefault();
    conectar();
  };
  explicarProveedor();
}

/** Los pasos cambian con el proveedor: se ven en cuanto la dirección está escrita. */
function explicarProveedor() {
  const p = proveedorDe($('correo-usuario').value);
  const { pasos = [], imposible, servidor = '', nombre = '' } = p || {};
  $('correo-pasos').innerHTML = imposible
    ? `<p class="recuadro">${esc(imposible)}</p>`
    : pasos.length
      ? `<p>Para entrar en ${esc(nombre)} hace falta una contraseña hecha para el programa, que puedes retirar cuando quieras:</p><ol>${pasos.map((x) => `<li>${x.enlace ? `<a href="${esc(x.enlace)}" target="_blank" rel="noopener noreferrer">${esc(x.texto)}</a>` : esc(x.texto)}.</li>`).join('')}</ol>`
      : '';
  $('correo-conectar').disabled = Boolean(imposible);
  $('correo-servidor').value = servidor;
  $('correo-mas').open = Boolean(p) && !imposible && nombre.includes('.');
}

async function conectar() {
  if (conectando) return;
  conectando = true;
  $('correo-conectar').disabled = true;
  const datos = { usuario: $('correo-usuario').value, clave: $('correo-clave').value, servidor: $('correo-servidor').value, puerto: $('correo-puerto').value };
  $('correo-mensaje').textContent = 'Entrando…';
  try {
    suyo.ajustes = await llamar('ajustar', { fuentes: $('correo-fuentes').checked });
    Object.assign(suyo, await llamar('conectar', datos));
    ultima.fallos = 0;
    ultima.intentos = 0;
    pintarCorreo();
    leer();
  } catch (error) {
    $('correo-mensaje').textContent = motivoDe(error, datos);
    $('correo-conectar').disabled = false;
  }
  conectando = false;
}

/** Qué ha pasado y qué hacer. */
function motivoDe({ codigo, message }, { servidor } = suyo.cuenta || {}) {
  if (codigo === 'clave') {
    const porQue = servidor === 'imap.gmail.com'
      ? 'Google no ha aceptado la contraseña. No vale la de siempre: tiene que ser una de aplicación, de 16 letras. Si has cambiado la de tu cuenta, Google retira las de aplicación y hay que crear otra.'
      : 'El servidor no acepta esa dirección con esa contraseña. Muchos proveedores piden una contraseña de aplicación.';
    return suyo.cuenta ? `${porQue} En Datos, desconecta el correo y vuelve a conectarlo.` : porQue;
  }
  if (codigo === 'cifrado') return `El sistema no ha dejado leer la contraseña guardada.${/Mac/.test(navigator.userAgent) ? ' Cierra el Radar del todo, ábrelo y, cuando pregunte por el Llavero, pulsa «Permitir siempre».' : ''} Si sigue igual, en Datos desconecta el correo y vuelve a conectarlo.`;
  if (codigo === 'certificado') return `No se ha podido comprobar que ${servidor} sea quien dice, así que no se le ha mandado la contraseña. Suele ser un antivirus o una red de empresa que mira el correo.`;
  if (codigo === 'conexion' || codigo === 'tardanza') return `No se ha podido llegar a ${servidor}. Mira si hay internet y si el servidor está bien escrito. Algunas redes de empresa no dejan pasar el correo.`;
  if (codigo === 'servidor') return `${servidor} ha contestado: ${message}`;
  return `No se ha podido: ${message}.`;
}

const AJUSTES = [
  ['avisar', 'Avisarme cuando salga o baje un piso a buen precio como el que busco en Anticipar, o cambie uno que me interesa'],
  ['arranque', 'Abrirse con el ordenador, sin ventana'],
  ['fuentes', 'Situar las calles nuevas y traer el índice del INE sin preguntar'],
  ['novedades', 'Decirme si hay una versión nueva'],
];

function pintarCuenta() {
  const cuando = ultima.cuando && momentoLocal(ultima.cuando);
  $('correo').innerHTML = `<h3>Tu correo</h3>
    <p>Conectado a <b>${esc(suyo.cuenta.usuario)}</b>. ${cuando ? `Leído ${cuando.slice(0, 10) === estado.hoy ? 'hoy' : `el ${esc(fecha(cuando, estado.hoy))}`} a las ${cuando.slice(11)}.` : ''} Se mira cada media hora.</p>
    <div class="acciones"><button class="principal" id="correo-leer">Leer ahora</button><button id="correo-carpeta">Abrir la carpeta de datos</button><button id="correo-desconectar">Desconectar</button></div>
    <p class="mensaje" id="correo-mensaje" aria-live="polite"></p>
    ${AJUSTES.map(([id, texto]) => `<label class="casilla"><input type="checkbox" data-ajuste="${id}"${suyo.ajustes[id] ? ' checked' : ''}>${texto}</label>`).join('')}
    <p class="nota">Versión ${esc(suyo.version)}</p>`;
  $('correo-leer').disabled = leyendo;
  $('correo-leer').onclick = () => leer({ aMano: true });
  $('correo-carpeta').onclick = () => llamar('abrirCarpeta');
  $('correo-desconectar').onclick = async () => {
    await llamar('desconectar');
    suyo.cuenta = null;
    pintarAviso('');
    pintarCorreo();
    pintarBandeja();
  };
  $('correo').onchange = async (e) => {
    const { ajuste } = e.target.dataset;
    if (!ajuste) return;
    suyo.ajustes = await llamar('ajustar', { [ajuste]: e.target.checked });
    e.target.checked = suyo.ajustes[ajuste];
  };
}

/* ---------- Leer ---------- */

/** Recuadro bajo la cabecera: se ve desde cualquier pestaña. */
function pintarAviso(texto, boton) {
  let aviso = $('aviso-programa');
  if (!aviso) {
    aviso = Object.assign(document.createElement('aside'), { id: 'aviso-programa', className: 'recuadro suelto' });
    aviso.setAttribute('aria-live', 'polite');
    document.querySelector('header').after(aviso);
  }
  aviso.hidden = !texto;
  aviso.replaceChildren(Object.assign(document.createElement('span'), { textContent: texto }));
  if (boton) aviso.append(Object.assign(document.createElement('button'), { textContent: boton.texto, onclick: boton.hacer }));
}

const enElMensaje = (texto) => $('correo-mensaje') && ($('correo-mensaje').textContent = texto);
/** En los dos sitios: quien acaba de conectar está mirando el formulario, más abajo. */
function contarProgreso(texto) {
  pintarAviso(texto);
  enElMensaje(texto);
}

/**
 * Una lectura a la vez: el reloj, el icono y el botón pueden coincidir.
 *
 * @param {{aMano?: boolean, contestar?: boolean}} [como] `aMano`: la ha pedido alguien, así que
 *   se le cuenta cualquier fallo. `contestar`: desde el icono, sin la ventana delante
 */
async function leer({ aMano = false, contestar = false } = {}) {
  if (leyendo || !suyo.cuenta) return;
  leyendo = true;
  if ($('correo-leer')) $('correo-leer').disabled = true;
  let siguiente = null;
  try {
    ponerAlDiaLaFecha();
    const r = await leerTodo();
    Object.assign(ultima, { cuando: new Date(), fallos: 0, intentos: 0 });
    pintarAviso('');
    pintarCorreo();
    enElMensaje(r.nuevos ? `${cuantos(r.nuevos, 'aviso nuevo', 'avisos nuevos')}.` : estado.ejemplo ? SIN_ALERTAS : 'Al día. No hay avisos nuevos.');
    if (r.nuevos && r.primera && estado.vista === 'datos') location.hash = 'anticipar';
    await avisar(r.cambios, contestar && !r.primera).catch(() => {}); // el correo está leído igual
  } catch (error) {
    siguiente = await contarFallo(error, aMano);
  }
  leyendo = false;
  if ($('correo-leer')) $('correo-leer').disabled = false;
  pintarBandeja();
  if (siguiente != null) setTimeout(() => leer(), siguiente * 1000);
  else if (suyo.ajustes.fuentes && !ultima.fallos) await completarConFuentes();
}

const SIN_ALERTAS = 'En este correo no hay alertas de venta de idealista ni de Fotocasa. Si las recibes en otra dirección, desconecta esta y conecta la otra. Si aún no tienes, créalas en los portales: en cuanto llegue la primera, aparecerá aquí.';

/** Un programa que vigila no puede quedarse callado si ya no lee. @returns {Promise<number|null>} segundos hasta el próximo intento */
async function contarFallo(error, aMano) {
  if (!suyo.cuenta) { // se ha desconectado a media lectura
    pintarAviso('');
    return null;
  }
  const motivo = motivoDe(error);
  ultima.fallos++;
  const deRed = error.codigo === 'conexion' || error.codigo === 'tardanza';
  if (deRed && !suyo.completo && ultima.intentos < REINTENTOS.length) {
    const espera = REINTENTOS[ultima.intentos++];
    pintarAviso('Se ha cortado la conexión con tu correo. Lo leído está guardado: se sigue en un momento.');
    return espera;
  }
  // Si es cosa de la red, ya volverá: no hace falta decirlo a la primera
  if (!deRed || aMano || ultima.fallos >= FALLOS_SEGUIDOS) pintarAviso(motivo, { texto: 'Reintentar', hacer: () => leer({ aMano: true }) });
  else pintarAviso('');
  enElMensaje(motivo);
  if (ultima.fallos === (deRed ? FALLOS_SEGUIDOS : 1)) await llamar('avisar', [{ texto: motivo, orden: { tipo: 'ir', vista: 'datos' } }]);
  return null;
}

/** El programa puede llevar días abierto: los plazos se cuentan desde hoy. */
function ponerAlDiaLaFecha() {
  const hoy = fechaLocal(new Date());
  if (estado.ejemplo || hoy === estado.hoy) return;
  estado.hoy = hoy;
  repintar();
}

/** Repintar borraría lo que se está escribiendo: se espera a que se salga del campo. */
let repintadoPendiente = false;
function repintar() {
  const campo = document.activeElement;
  if (campo && campo.matches('main :is(input:not([type=checkbox]), textarea, select)')) {
    if (repintadoPendiente) return;
    repintadoPendiente = true;
    campo.addEventListener('blur', () => setTimeout(() => {
      repintadoPendiente = false;
      repintar();
    }, 400), { once: true });
  } else if (estado.zona) recalcular();
}

/**
 * Lee lo que falte, por tandas. Se guarda antes de darlo por leído: si se corta, no se pierde
 * nada y la próxima vez se sigue ahí.
 */
async function leerTodo() {
  const primera = !suyo.completo;
  if (primera) contarProgreso('Buscando tus alertas…');
  const { total } = await llamar('empezarLectura');
  /** Cómo estaba cada zona antes de que esta lectura la tocara. */
  const antes = new Map();
  /** Mientras no llegue nada propio, en pantalla sigue la ciudad inventada. */
  const deEstreno = datosVacios();
  const losDatos = () => (estado.ejemplo ? deEstreno : estado.datos);
  let [nuevos, sinGuardar, sinZona] = [0, 0, []];
  const guardarLeido = async () => {
    if (sinGuardar) for (const parte of ['zonas', 'eventos']) await anfitrionPrograma.guardar(parte, estado.datos[parte]);
    sinGuardar = 0;
    await llamar('apuntarLeido');
    ultima.intentos = 0; // mientras avance, se puede volver a intentar
  };
  try {
    for (let n = 1; ; n++) {
      const tanda = await llamar('siguienteTanda');
      if (!tanda || !suyo.cuenta) break;
      const datos = losDatos();
      const r = filasDeMensajes(tanda.mensajes, datos.zonas, sinZona);
      ({ sinZona } = r);
      if (r.filas.length) {
        // Los datos propios sustituyen a la ciudad inventada
        if (estado.ejemplo) Object.assign(estado, { datos, ejemplo: false, hoy: fechaLocal(new Date()) });
        if (!primera) for (const z of new Set(r.filas.map((f) => zonaDeFila(f, datos.zonas)))) if (z && !antes.has(z.id)) antes.set(z.id, retrato(analisisDe(z).viviendas));
        const suyos = unirFilas(datos.eventos, r.filas);
        nuevos += suyos;
        sinGuardar += suyos;
      }
      if (primera) contarProgreso(`Leyendo tus alertas: ${num(tanda.hechos)} de ${num(tanda.total)} correos. Puedes seguir usando el Radar.`);
      if (primera && n % TANDAS_JUNTAS !== 1) continue; // la primera se enseña enseguida
      if (primera && sinGuardar) enseñar();
      await guardarLeido();
    }
    await guardarLeido();
  } finally {
    // Se cierra la conexión también si algo ha fallado
    ({ completo: suyo.completo } = await llamar('terminarLectura').catch(() => suyo));
  }
  if (nuevos) enseñar(primera);
  const cambios = [];
  for (const [id, r] of antes) {
    const zona = estado.datos.zonas.find((z) => z.id === id);
    if (zona) cambios.push(...cambiosDesde(r, analisisDe(zona).viviendas).map((c) => ({ ...c, zona: id })));
  }
  return { nuevos, total, primera, cambios };
}

function enseñar(elegir) {
  const { datos } = estado;
  completarZonas(datos);
  if (elegir || !datos.zonas.includes(estado.zona)) elegirZona(laQueMasTiene(datos).id);
  else repintar();
  emitir('datos');
}

/** Con varias alertas se empieza por la que más anuncios trae. */
function laQueMasTiene({ zonas, eventos }) {
  const cuenta = new Map(zonas.map((z) => [z, 0]));
  for (const f of eventos) {
    const z = zonaDeFila(f, zonas);
    if (z) cuenta.set(z, cuenta.get(z) + 1);
  }
  return [...cuenta].sort((a, b) => b[1] - a[1])[0][0];
}

/* ---------- Mapa e índice, sin preguntar cada vez ---------- */

async function completarConFuentes() {
  const { datos } = estado;
  if (estado.ejemplo || completando) return;
  completando = true;
  const zonas = [estado.zona, ...datos.zonas.filter((z) => z !== estado.zona)];
  let situadas = 0;
  try {
    for (const zona of zonas) {
      const { bien } = await situarCalles(zona, (t) => pintarAviso(`${t.replace(/…$/, '')}. Solo se pregunta una vez por cada calle.`));
      situadas += bien;
      const { comunidad } = referenciasDe(zona);
      if (comunidad && tocaPedirIndice(comunidad.codigo)) {
        await traerIndice(zona);
        apuntarIndice(comunidad.codigo);
      }
      if (bien && zona === estado.zona) repintar();
    }
    enElMensaje(situadas ? `${cuantos(situadas, 'calle situada', 'calles situadas')} en el mapa.` : $('correo-mensaje') ? $('correo-mensaje').textContent : '');
  } catch (error) {
    enElMensaje(`El servicio de mapas no ha respondido (${error.message}). Se volverá a probar en la próxima lectura.`);
    if (situadas) repintar();
  }
  completando = false;
  pintarAviso('');
}

/** Cuándo se pidió el índice de cada comunidad. Si se pierde, se vuelve a pedir y ya está. */
const PEDIDOS = 'radar-vivienda:indices';
function indicesPedidos() {
  try {
    return JSON.parse(localStorage.getItem(PEDIDOS)) || {};
  } catch (error) {
    return {};
  }
}
const tocaPedirIndice = (codigo) => Date.now() - (indicesPedidos()[codigo] || 0) > DIAS_DEL_INDICE * 864e5;
const apuntarIndice = (codigo) => localStorage.setItem(PEDIDOS, JSON.stringify({ ...indicesPedidos(), [codigo]: Date.now() }));

/* ---------- Avisos e icono ---------- */

/** Los que salen o bajan a buen precio y son como el que se busca, y todo lo que les pase a los que interesan. */
async function avisar(cambios, contestar) {
  const { ahora } = busqueda();
  const vistos = new Set();
  const lista = [];
  for (const c of cambios) {
    const interesa = (estado.datos.notas[c.v.clave] || {}).estado === 'Me interesa';
    if (!interesa && !(esBuenPrecio(c.v) && ahora(c.v))) continue;
    if (c.v.ids.some((id) => vistos.has(id))) continue; // el mismo anuncio puede llegar por dos alertas
    for (const id of c.v.ids) vistos.add(id);
    lista.push({ ...c, interesa });
  }
  lista.sort((a, b) => Number(b.interesa) - Number(a.interesa) || b.v.fin.localeCompare(a.v.fin));
  const avisos = lista.map((c) => ({ texto: textoDeCambio(c), orden: { tipo: 'abrir', clave: c.v.clave, zona: c.zona } }));
  if (avisos.length > AVISOS_A_LA_VEZ) avisos.splice(AVISOS_A_LA_VEZ - 1, Infinity, { texto: `Y ${num(avisos.length - AVISOS_A_LA_VEZ + 1)} más. Están en el Radar.`, orden: { tipo: 'ir', vista: 'anticipar' } });
  if (!avisos.length && contestar) avisos.push({ texto: 'Al día. No hay nada nuevo a buen precio.', orden: { tipo: 'ir', vista: 'anticipar' } });
  if (avisos.length) await llamar('avisar', avisos);
}

/** De un vistazo, los que conviene mirar. Si el icono falla, la ventana funciona igual. */
const pintarBandeja = () => void llamar('bandeja', contenidoDeLaBandeja()).catch(() => {});
function contenidoDeLaBandeja() {
  if (estado.ejemplo || !estado.analisis) return { resumen: suyo.cuenta ? 'Radar de vivienda. Buscando tus alertas' : 'Radar de vivienda. Sin correo conectado', lineas: [] };
  const { comparables, prevision } = estado.analisis;
  const vivas = enVenta(comparables);
  const bajaran = Math.round(rebajasEsperadas(vivas, prevision).esperadas);
  const buenas = convieneMirar();
  const leido = ultima.cuando ? `. Correo leído a las ${momentoLocal(ultima.cuando).slice(11)}` : '';
  return {
    resumen: `${cuantos(vivas.length, 'piso')} en venta${leido}`,
    lineas: [
      { texto: bajaran ? `En 30 días bajarán unos ${num(bajaran)} de ${num(vivas.length)}` : 'No se esperan rebajas en 30 días', orden: { tipo: 'ir', vista: 'anticipar' } },
      { texto: `${buenas.length ? 'A buen precio' : 'Ninguno a buen precio'}${busqueda().pedido ? ', como el que buscas' : ' ahora mismo'}` },
      ...buenas.map(({ v }) => ({ texto: `${eur(v.precio)}  ${nombreDeVivienda(v)}, ${num(v.m2)} m², ${textoDiferencia(v)}`, orden: { tipo: 'abrir', clave: v.clave, zona: estado.zona.id } })),
    ],
  };
}

/* ---------- Versiones ---------- */

async function buscarVersion() {
  try {
    const nueva = await llamar('buscarVersion');
    if (!nueva || $('aviso-version')) return;
    const aviso = Object.assign(document.createElement('aside'), { id: 'aviso-version', className: 'recuadro suelto' });
    aviso.innerHTML = `<span>Hay una versión nueva del Radar, la ${esc(nueva.version)}. <a href="${esc(nueva.enlace)}" target="_blank" rel="noopener noreferrer">Descargarla</a></span><button>Ahora no</button>`;
    aviso.querySelector('button').onclick = () => aviso.remove();
    document.querySelector('header').after(aviso);
  } catch (error) {
    // Sin red: se mira mañana
  }
}
