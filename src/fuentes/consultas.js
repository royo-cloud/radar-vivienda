/**
 * Las fuentes externas se escriben como generadores: ceden una dirección y
 * reciben su JSON. Así la misma lógica corre en Google Apps Script, donde las
 * peticiones son síncronas, y en el navegador o Node, donde no lo son. Y se
 * prueban sin red.
 */

/**
 * @template T
 * @param {Generator<any, T, any>} consulta
 * @param {(url: string) => any} pedir
 * @returns {T}
 */
export function resolver(consulta, pedir) {
  let paso = consulta.next();
  while (!paso.done) {
    let respuesta;
    try {
      respuesta = pedir(paso.value);
    } catch (error) {
      paso = consulta.throw(error);
      continue;
    }
    paso = consulta.next(respuesta);
  }
  return paso.value;
}

/**
 * Igual que `resolver`, con peticiones asíncronas.
 *
 * @template T
 * @param {Generator<any, T, any>} consulta
 * @param {(url: string) => Promise<any>} pedir
 * @returns {Promise<T>}
 */
export async function resolverAsincrono(consulta, pedir) {
  let paso = consulta.next();
  while (!paso.done) {
    let respuesta;
    try {
      respuesta = await pedir(paso.value);
    } catch (error) {
      paso = consulta.throw(error);
      continue;
    }
    paso = consulta.next(respuesta);
  }
  return paso.value;
}

/** «https://…» + {a: 1} -> «https://…?a=1». Sin URL ni URLSearchParams, que no existen en Apps Script. */
export function conParametros(base, parametros) {
  const pares = Object.keys(parametros).map((k) => `${k}=${encodeURIComponent(parametros[k])}`);
  return `${base}?${pares.join('&')}`;
}
