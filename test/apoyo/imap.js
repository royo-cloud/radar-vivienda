import net from 'node:net';
import tls from 'node:tls';

/**
 * Un servidor IMAP de mentira, con lo que usa el lector y nada más. Apunta todas las órdenes
 * que recibe, para comprobar que ninguna cambia nada del buzón.
 */

const deRango = (texto, ultimo) => {
  const tramos = texto.split(',').map((t) => t.split(':').map((n) => (n === '*' ? ultimo : Number(n))));
  // Como en los de verdad, «n:*» incluye siempre el último aunque n sea mayor
  return (uid) => tramos.some(([a, b = a]) => uid >= Math.min(a, b) && uid <= Math.max(a, b));
};
const remitente = (texto) => (texto.match(/^From:.*$/im) || [''])[0].toLowerCase();

/**
 * @param {object} opciones
 * @param {string} opciones.usuario
 * @param {string} opciones.clave
 * @param {Record<string, {marcas?: string, validez?: number, mensajes: string[]}>} opciones.carpetas
 * @param {boolean} [opciones.sinPlain] solo admite LOGIN
 * @param {boolean} [opciones.sinUidnext] no dice qué número llevará el próximo mensaje
 * @param {'entiende'|'protesta'} [opciones.gmail] se presenta como Gmail, y entiende o no su búsqueda
 * @param {{cert: string, key: string}} [opciones.certificado] para hablar cifrado
 */
export async function servirCorreo({ usuario, clave, carpetas, sinPlain = false, sinUidnext = false, gmail, certificado }) {
  const estado = { ordenes: [], carpetas, cortarTras: Infinity, clave };
  const enchufes = new Set();
  const atenderEnchufe = (s) => {
    enchufes.add(s);
    s.on('close', () => enchufes.delete(s));
    s.on('error', () => {});
    let pendiente = '';
    let abierta = null;
    let esperaClave = null;
    const decir = (...lineas) => s.write(lineas.map((l) => `${l}\r\n`).join(''));
    decir('* OK Hola');

    const entrar = (etiqueta, bien) => decir(bien ? `${etiqueta} OK dentro` : `${etiqueta} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)`);
    const atender = (linea) => {
      if (esperaClave) {
        const [, u, c] = Buffer.from(linea, 'base64').toString('utf8').split('\0');
        entrar(esperaClave, u === usuario && c === estado.clave);
        esperaClave = null;
        return;
      }
      const [, etiqueta, orden, resto] = linea.match(/^(\S+) ((?:UID )?\S+) ?(.*)$/s);
      estado.ordenes.push(orden === 'LOGIN' ? 'LOGIN' : `${orden} ${resto}`.trim());
      const carpeta = abierta && estado.carpetas[abierta];
      if (orden === 'CAPABILITY') decir(`* CAPABILITY IMAP4rev1${gmail ? ' X-GM-EXT-1' : ''}${sinPlain ? '' : ' AUTH=PLAIN'}`, `${etiqueta} OK`);
      else if (orden === 'AUTHENTICATE') {
        esperaClave = etiqueta;
        decir('+ ');
      } else if (orden === 'LOGIN') {
        const [u, c] = [...resto.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
        entrar(etiqueta, u === usuario && c === estado.clave);
      } else if (orden === 'LIST') {
        for (const [nombre, { marcas = '' }] of Object.entries(estado.carpetas)) {
          if (/ñ/.test(nombre)) decir(`* LIST (${marcas}) "/" {${Buffer.byteLength(nombre)}}`, nombre);
          else decir(`* LIST (${marcas}) "/" "${nombre.replace(/[\\"]/g, '\\$&')}"`);
        }
        decir(`${etiqueta} OK`);
      } else if (orden === 'EXAMINE') {
        abierta = resto.slice(1, -1).replace(/\\(.)/g, '$1');
        const c = estado.carpetas[abierta];
        if (!c) return decir(`${etiqueta} NO no existe`);
        decir(`* ${c.mensajes.length} EXISTS`, `* OK [UIDVALIDITY ${c.validez || 1}] válidos`, ...(sinUidnext ? [] : [`* OK [UIDNEXT ${c.mensajes.length + 1}] siguiente`]), `${etiqueta} OK [READ-ONLY] abierta`);
      } else if (orden === 'UID SEARCH' && gmail === 'protesta' && resto.includes('X-GM-RAW')) decir(`${etiqueta} BAD Could not parse command`);
      else if (orden === 'UID SEARCH') {
        const dentro = deRango((resto.match(/^UID (\S+)/) || [])[1] || '1:*', carpeta.mensajes.length);
        // El de Gmail solo contesta a su búsqueda: así se ve si se usa
        const dominios = gmail === 'entiende' ? (resto.match(/X-GM-RAW "from:\(([^)]+)\)"/) || ['', ''])[1].split(' OR ').filter(Boolean) : [...resto.matchAll(/FROM "([^"]+)"/g)].map((m) => m[1]);
        const van = carpeta.mensajes.map((m, i) => [i + 1, remitente(m)]).filter(([uid, de]) => dentro(uid) && dominios.some((d) => de.includes(d)));
        decir(`* SEARCH${van.map(([uid]) => ` ${uid}`).join('')}`, `${etiqueta} OK`);
      } else if (orden === 'UID FETCH') {
        const dentro = deRango(resto.split(' ')[0], carpeta.mensajes.length);
        for (const [i, m] of carpeta.mensajes.entries()) {
          if (!dentro(i + 1)) continue;
          if (estado.cortarTras-- <= 0) return s.destroy();
          decir(`* ${i + 1} FETCH (UID ${i + 1} BODY[] {${Buffer.byteLength(m)}}`, `${m})`);
        }
        decir(`${etiqueta} OK`);
      } else if (orden === 'LOGOUT') {
        decir('* BYE', `${etiqueta} OK`);
        s.end();
      } else decir(`${etiqueta} BAD no sé qué es eso`);
      return undefined;
    };
    s.on('data', (d) => {
      pendiente += d.toString('utf8');
      for (let i = pendiente.indexOf('\r\n'); i >= 0; i = pendiente.indexOf('\r\n')) {
        const linea = pendiente.slice(0, i);
        pendiente = pendiente.slice(i + 2);
        atender(linea);
      }
    });
  };
  const servidor = certificado ? tls.createServer(certificado, atenderEnchufe) : net.createServer(atenderEnchufe);
  servidor.on('tlsClientError', () => {}); // quien no se fía, cuelga
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  return Object.assign(estado, {
    puerto: /** @type {net.AddressInfo} */ (servidor.address()).port,
    cerrar: () => new Promise((r) => {
      for (const s of enchufes) s.destroy();
      servidor.close(r);
    }),
  });
}
