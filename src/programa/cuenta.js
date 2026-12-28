import { ErrorDeCorreo } from './imap.js';

/**
 * La cuenta de correo: dónde está su servidor y cómo se guarda la contraseña. Se cifra con
 * lo que ofrece el sistema (Windows la ata al usuario; macOS la mete en el Llavero), y en el
 * disco solo queda cifrada.
 */

const ARCHIVO = 'cuenta.json';

/** Contraseñas de aplicación de Google: dieciséis letras que enseña en grupos de cuatro. */
const DE_GOOGLE = /^(?:[a-z]{4}\s?){4}$/i;

/** Al copiarla de Google llega con espacios, que no forman parte de ella. */
export const limpiarClave = (clave) => (DE_GOOGLE.test(clave.trim()) ? clave.replace(/\s/g, '') : clave);

/**
 * @param {import('./carpeta.js').Carpeta} carpeta
 * @param {{cifrar: (texto: string) => Promise<Buffer>, descifrar: (dato: Buffer) => Promise<string>}} cifra
 */
export function guardarCuentaEn(carpeta, cifra) {
  return {
    async guardar({ usuario, servidor, puerto, clave }) {
      const cifrada = (await cifra.cifrar(clave)).toString('base64');
      await carpeta.escribirJson(ARCHIVO, { usuario, servidor, puerto, cifrada });
    },

    /** Lo que se puede enseñar: sin la contraseña. */
    async datos() {
      const c = await carpeta.leerJson(ARCHIVO);
      return c && c.cifrada ? { usuario: c.usuario, servidor: c.servidor, puerto: c.puerto } : null;
    },

    /** Con la contraseña, para entrar. No sale del proceso principal. */
    async completa() {
      const { cifrada, ...resto } = (await carpeta.leerJson(ARCHIVO)) || {};
      if (!cifrada) return null;
      try {
        return { ...resto, clave: await cifra.descifrar(Buffer.from(cifrada, 'base64')) };
      } catch (error) {
        // La carpeta viene de otro equipo o de otro usuario, o en macOS se ha negado el Llavero
        throw new ErrorDeCorreo('cifrado', 'no se puede descifrar');
      }
    },

    async olvidar() {
      await carpeta.escribirJson(ARCHIVO, {});
    },
  };
}
