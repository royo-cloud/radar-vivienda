import { createSign, generateKeyPairSync } from 'node:crypto';

/**
 * Un certificado de usar y tirar para «localhost», firmado por sí mismo. Se hace en cada
 * prueba, a mano y sin openssl: así no hay ninguna clave privada en el repositorio.
 */
export function certificadoPropio() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const der = (tipo, ...partes) => {
    const dentro = Buffer.concat(partes);
    const n = dentro.length;
    const largo = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
    return Buffer.concat([Buffer.from([tipo, ...largo]), dentro]);
  };
  const [SECUENCIA, CONJUNTO] = [0x30, 0x31];
  const oid = (hex) => der(6, Buffer.from(hex, 'hex'));
  const fecha = (dias) => der(0x17, Buffer.from(`${new Date(Date.now() + dias * 864e5).toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`));
  const ecdsaConSha256 = der(SECUENCIA, oid('2a8648ce3d040302'));
  const nombre = der(SECUENCIA, der(CONJUNTO, der(SECUENCIA, oid('550403'), der(0x0c, Buffer.from('localhost')))));
  const valePara = der(SECUENCIA, oid('551d11'), der(4, der(SECUENCIA, der(0x82, Buffer.from('localhost')), der(0x87, Buffer.from([127, 0, 0, 1])))));
  const datos = der(
    SECUENCIA,
    der(0xa0, der(2, Buffer.from([2]))), // versión 3
    der(2, Buffer.from([1])),
    ecdsaConSha256,
    nombre,
    der(SECUENCIA, fecha(-1), fecha(2)),
    nombre,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, der(SECUENCIA, valePara)),
  );
  const firma = createSign('SHA256').update(datos).sign(privateKey);
  const entero = der(SECUENCIA, datos, ecdsaConSha256, der(3, Buffer.from([0]), firma));
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${entero.toString('base64').replace(/(.{64})/g, '$1\n')}\n-----END CERTIFICATE-----\n`,
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}
