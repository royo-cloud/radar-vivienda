/**
 * Dónde está el buzón según la dirección de correo, y qué contraseña hace falta. Casi
 * ningún proveedor deja entrar a un programa con la de siempre: dan una aparte, que se
 * puede retirar cuando se quiera.
 */

/**
 * @typedef {object} Proveedor
 * @property {string} nombre
 * @property {string} [servidor]
 * @property {{texto: string, enlace?: string}[]} [pasos] cómo se consigue la contraseña
 * @property {string} [imposible] por qué no se puede entrar
 */

/** @type {(Proveedor & {dominios: RegExp})[]} */
const PROVEEDORES = [
  {
    nombre: 'Gmail',
    dominios: /^(gmail|googlemail)\.com$/,
    servidor: 'imap.gmail.com',
    pasos: [
      { texto: 'Activa la verificación en dos pasos, si no la tienes', enlace: 'https://myaccount.google.com/security' },
      { texto: 'Crea una contraseña de aplicación y ponle «Radar» de nombre', enlace: 'https://myaccount.google.com/apppasswords' },
      { texto: 'Pega aquí las 16 letras que te enseña' },
    ],
  },
  {
    nombre: 'iCloud',
    dominios: /^(icloud|me|mac)\.com$/,
    servidor: 'imap.mail.me.com',
    pasos: [
      { texto: 'En tu cuenta de Apple, entra en «Inicio de sesión y seguridad» y crea una contraseña para apps', enlace: 'https://account.apple.com' },
      { texto: 'Pégala aquí' },
    ],
  },
  {
    nombre: 'Yahoo',
    dominios: /^(yahoo|ymail|rocketmail)\.[a-z.]+$/,
    servidor: 'imap.mail.yahoo.com',
    pasos: [
      { texto: 'En la seguridad de tu cuenta de Yahoo, genera una contraseña de aplicación', enlace: 'https://login.yahoo.com/account/security' },
      { texto: 'Pégala aquí' },
    ],
  },
  {
    nombre: 'Outlook.com',
    dominios: /^(outlook|hotmail|live|msn)\.[a-z.]+$/,
    imposible: 'Outlook.com y Hotmail ya no dejan entrar a ningún programa con contraseña. Recibe las alertas en otro correo, o guarda los mensajes como .eml y arrástralos más abajo.',
  },
];

/** @param {string} correo @returns {Proveedor|null} null si aún no hay una dirección escrita */
export function proveedorDe(correo) {
  const dominio = (String(correo).trim().toLowerCase().match(/^[^@\s]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/) || [])[1];
  if (!dominio) return null;
  return PROVEEDORES.find((p) => p.dominios.test(dominio)) || {
    nombre: dominio,
    servidor: `imap.${dominio}`,
    pasos: [
      { texto: 'Si tu proveedor lo pide, crea una contraseña de aplicación en los ajustes de la cuenta' },
      { texto: 'Comprueba el servidor. Si el correo de tu dominio lo lleva Google, es imap.gmail.com' },
    ],
  };
}
