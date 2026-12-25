import { tablaAObjetos } from '../../nucleo/eventos.js';
import { fechaLocal } from '../../nucleo/fechas.js';
import { $ } from '../dom.js';
import { datosVacios, elegirZona, emitir, estado } from '../estado.js';
import { cuantos, num } from '../formato.js';
import { anfitrionLocal } from './local.js';

/**
 * Anfitrión «google»: la página servida por el propio Apps Script del usuario,
 * junto a su hoja de cálculo. Lee y guarda llamando a las funciones del script;
 * no hay ningún servidor de por medio.
 */

/** Llama a una función pública de src/apps-script/recolector.js y espera su respuesta. */
function llamar(nombre, ...argumentos) {
  return new Promise((bien, mal) => {
    window.google.script.run.withSuccessHandler(bien).withFailureHandler(mal)[nombre](...argumentos);
  });
}

async function leerHoja() {
  const hoja = JSON.parse(await llamar('leerDatos'));
  const datos = datosVacios();
  for (const parte of ['zonas', 'eventos', 'calles', 'notariado']) datos[parte] = parte === 'zonas' ? hoja.zonas : tablaAObjetos(hoja[parte]);
  datos.eventos = datos.eventos.filter((f) => /^\d{4}-/.test(f.fecha));
  for (const parte of ['notas', 'referencias', 'indices']) datos[parte] = hoja[parte];
  return { datos, situacion: hoja.situacion };
}

let situacion = null;

export const anfitrionGoogle = {
  id: 'google',
  red: true,
  zonasEditables: false,
  descargar: anfitrionLocal.descargar,
  pedirJson: anfitrionLocal.pedirJson,

  async cargar() {
    const r = await leerHoja();
    situacion = r.situacion;
    return { datos: r.datos, ejemplo: false, hoy: fechaLocal(new Date()) };
  },

  async guardar(parte, valor, clave) {
    if (parte !== 'notas' && parte !== 'referencias') return;
    await llamar('guardarDato', parte, clave, JSON.stringify(valor[clave]));
  },

  iniciarConexion(contenedor) {
    contenedor.innerHTML = `<h3>Recolector</h3><p id="situacion"></p>
      <p>Lee tus alertas cada hora y las apunta en la hoja. Las zonas se eligen allí, en la pestaña «Zonas»: marca la casilla «activa» de las alertas que quieras seguir. Si dos comparten nombre de zona, se analizan juntas.</p>
      <div class="acciones"><button id="sincronizar" class="principal">Leer ahora el correo</button><button id="refrescar">Volver a leer la hoja</button></div>
      <p class="mensaje" id="sincronizar-mensaje" aria-live="polite"></p>`;
    describir();
    $('sincronizar').onclick = () => actualizar('Leyendo el correo; puede tardar unos minutos…', () => llamar('sincronizar'));
    $('refrescar').onclick = () => actualizar('Leyendo la hoja…', () => null);
  },
};

function describir() {
  const { ultima, pendientes, sinActivar } = situacion;
  const partes = [ultima ? `Última lectura: ${ultima}.` : 'Todavía no se ha leído ningún correo.'];
  if (pendientes) partes.push(`${pendientes === 1 ? 'Queda 1 correo' : `Quedan ${num(pendientes)} correos`} del histórico: se leen poco a poco, en cada pasada.`);
  if (sinActivar) partes.push(`Hay ${cuantos(sinActivar, 'alerta')} sin activar en la pestaña «Zonas».`);
  $('situacion').textContent = partes.join(' ');
}

async function actualizar(texto, accion) {
  const salida = $('sincronizar-mensaje');
  salida.textContent = texto;
  $('sincronizar').disabled = true;
  try {
    await accion();
    const antes = estado.datos.eventos.length;
    const r = await leerHoja();
    situacion = r.situacion;
    const zona = estado.zona && estado.zona.id;
    estado.datos = r.datos;
    emitir('datos');
    elegirZona(zona);
    describir();
    salida.textContent = `Hecho: ${cuantos(r.datos.eventos.length - antes, 'aviso nuevo', 'avisos nuevos')}.`;
  } catch (error) {
    salida.textContent = `No se ha podido: ${error.message}`;
  }
  $('sincronizar').disabled = false;
}
