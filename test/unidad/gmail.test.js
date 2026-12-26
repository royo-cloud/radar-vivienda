import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { canjear, leerBuzon, leerLlave, leerVuelta, pareceLlave, prepararEntrada, renovar } from '../../src/correo/gmail.js';
import { aEml, altaFotocasa, altaIdealista, rebajaIdealista } from '../apoyo/correos.js';

const VUELTA = 'https://radar.example/';
const llave = { id: '1-a.apps.googleusercontent.com', secreto: 'secreto', proyecto: 'mi-proyecto' };
const archivo = (web) => JSON.stringify({ web: { client_id: llave.id, client_secret: llave.secreto, project_id: llave.proyecto, redirect_uris: [VUELTA], ...web } });
const responder = (datos, status = 200) => new Response(JSON.stringify(datos), { status });

test('la llave se lee del archivo de Google y se dice qué le falta', () => {
  assert.ok(pareceLlave(archivo()));
  assert.ok(!pareceLlave('{"radar":1,"eventos":[]}'));
  assert.deepEqual(leerLlave(archivo(), VUELTA), llave);
  assert.throws(() => leerLlave(archivo({ redirect_uris: ['https://otra.example/'] }), VUELTA), /le falta la dirección https:\/\/radar\.example\//);
  assert.throws(() => leerLlave(archivo({ client_secret: undefined }), VUELTA), /faltan datos/);
  assert.throws(() => leerLlave('{"installed":{"client_id":"1"}}', VUELTA), /Aplicación web/);
});

test('la entrada pide solo leer, con PKCE y un estado que no se repite', async () => {
  const { url, pendiente } = await prepararEntrada({ llave, vuelta: VUELTA, recordar: false });
  const datos = new URL(url).searchParams;
  assert.equal(new URL(url).origin, 'https://accounts.google.com');
  assert.equal(datos.get('scope'), 'https://www.googleapis.com/auth/gmail.readonly');
  assert.equal(datos.get('code_challenge'), createHash('sha256').update(pendiente.verificador).digest('base64url'));
  assert.equal(datos.get('state'), pendiente.estado);
  assert.equal(datos.get('access_type'), 'online');
  assert.ok(pendiente.verificador.length >= 43, 'lo que exige la norma');
  assert.ok(!url.includes(llave.secreto), 'el secreto no viaja en la dirección');

  const otra = await prepararEntrada({ llave, vuelta: VUELTA, recordar: true, cuenta: 'yo@example.com' });
  assert.notEqual(otra.pendiente.estado, pendiente.estado);
  assert.equal(new URL(otra.url).searchParams.get('access_type'), 'offline');
  assert.equal(new URL(otra.url).searchParams.get('login_hint'), 'yo@example.com');
});

test('la vuelta de Google se comprueba', () => {
  assert.equal(leerVuelta('', { estado: 'a' }), null);
  assert.equal(leerVuelta('?utm_source=x', { estado: 'a' }), null);
  assert.deepEqual(leerVuelta('?state=a&code=4%2Fx', { estado: 'a' }), { codigo: '4/x' });
  assert.match(leerVuelta('?state=b&code=x', { estado: 'a' }).error, /no corresponde/);
  assert.match(leerVuelta('?state=a&code=x', null).error, /no corresponde/);
  assert.match(leerVuelta('?state=a&error=access_denied', { estado: 'a' }).error, /No has dado el permiso/);
});

test('el código se cambia por un pase, y cada negativa se explica', async () => {
  const peticiones = [];
  const con = (datos, status) => (url, opciones) => {
    peticiones.push([url, Object.fromEntries(opciones.body)]);
    return Promise.resolve(responder(datos, status));
  };
  const bien = { access_token: 'pase', refresh_token: 'dura', scope: 'https://www.googleapis.com/auth/gmail.readonly' };
  assert.deepEqual(await canjear({ llave, codigo: 'c', verificador: 'v', vuelta: VUELTA, pedir: con(bien) }), { pase: 'pase', duradero: 'dura' });
  assert.deepEqual(peticiones[0], ['https://oauth2.googleapis.com/token', { client_id: llave.id, client_secret: 'secreto', grant_type: 'authorization_code', code: 'c', code_verifier: 'v', redirect_uri: VUELTA }]);
  await assert.rejects(renovar({ llave, duradero: 'd', pedir: con({ error: 'invalid_grant' }, 400) }), (e) => e.caducado && /ha caducado/.test(e.message));
  await assert.rejects(renovar({ llave, duradero: 'd', pedir: con({ error: 'invalid_client' }, 401) }), (e) => e.sinLlave);
  await assert.rejects(canjear({ llave, codigo: 'c', verificador: 'v', vuelta: VUELTA, pedir: con({ ...bien, scope: 'openid' }) }), /Falta el permiso/);
});

/** Un Gmail con esos correos, en páginas de dos. */
function buzon(correos, { tropiezos = [] } = {}) {
  const peticiones = [];
  const pedir = (url, opciones) => {
    const u = new URL(url);
    const ruta = u.pathname.replace('/gmail/v1/users/me', '');
    peticiones.push(ruta + u.search);
    assert.equal(opciones.headers.Authorization, 'Bearer pase');
    if (tropiezos.length) return Promise.resolve(responder(...tropiezos.shift()));
    if (ruta === '/profile') return Promise.resolve(responder({ emailAddress: 'yo@example.com' }));
    if (ruta !== '/messages') return Promise.resolve(responder({ raw: Buffer.from(correos[ruta.split('/')[2]], 'utf8').toString('base64url') }));
    const de = u.searchParams.get('q').match(/from:(\S+)/)[1];
    const suyos = u.searchParams.get('q').includes('favorito') ? [] : Object.keys(correos).filter((id) => correos[id].includes(de) || correos[id] === 'roto' && de.includes('idealista'));
    const i = Number(u.searchParams.get('pageToken') || 0);
    return Promise.resolve(responder(suyos.length ? { messages: suyos.slice(i, i + 2).map((id) => ({ id })), ...(i + 2 < suyos.length ? { nextPageToken: String(i + 2) } : {}) } : { resultSizeEstimate: 0 }));
  };
  return { pedir, peticiones };
}

test('el buzón se lee entero la primera vez, y después solo lo nuevo', async () => {
  const correos = { a: aEml(altaIdealista), b: aEml(rebajaIdealista, { base64: true }), c: aEml({ ...altaIdealista, fecha: '2026-11-25T09:00:00+01:00' }), d: aEml(altaFotocasa) };
  const { pedir, peticiones } = buzon(correos);
  const avance = [];
  const r = await leerBuzon({ pase: 'pase', llave, pedir, alAvanzar: (...x) => avance.push(x) });
  assert.equal(r.correos, 4);
  assert.equal(r.cuenta, 'yo@example.com');
  assert.deepEqual(r.vistos.sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(avance.at(-1), [4, 4]);
  assert.equal(r.avisos.filter((x) => x.portal === 'i').length, 3);
  assert.deepEqual(r.avisos.map((x) => x.fecha), r.avisos.map((x) => x.fecha).sort(), 'en el orden en que llegaron');
  assert.ok(peticiones.every((p) => !p.includes('after')));

  peticiones.length = 0;
  const segunda = await leerBuzon({ pase: 'pase', llave, pedir, desde: '2026-12-20T10:00:00.000Z', vistos: ['a', 'b', 'd'] });
  assert.equal(segunda.correos, 1);
  assert.ok(peticiones.filter((p) => p.startsWith('/messages?')).every((p) => decodeURIComponent(p).includes('after:2026/12/18')));
});

test('lo pasajero se reintenta y lo que puede arreglar el usuario se dice', async () => {
  const uno = { a: aEml(altaIdealista) };
  const lento = [{ error: { message: 'despacio', errors: [{ reason: 'rateLimitExceeded' }] } }, 403];
  assert.equal((await leerBuzon({ pase: 'pase', llave, pausa: 1, pedir: buzon(uno, { tropiezos: [lento, [{}, 503]] }).pedir })).correos, 1);
  await assert.rejects(leerBuzon({ pase: 'pase', llave, pausa: 1, pedir: buzon(uno, { tropiezos: Array(4).fill([{}, 500]) }).pedir }), /500/);
  await assert.rejects(leerBuzon({ pase: 'pase', llave, pedir: buzon(uno, { tropiezos: [[{ error: { message: 'x', details: [{ reason: 'SERVICE_DISABLED' }] } }, 403]] }).pedir }), (e) => /Falta activar Gmail/.test(e.message) && e.enlace.endsWith('project=mi-proyecto'));
  await assert.rejects(leerBuzon({ pase: 'pase', llave, pedir: buzon(uno, { tropiezos: [[{}, 401]] }).pedir }), (e) => e.caducado);
});

test('un correo dañado no detiene la lectura', async () => {
  const r = await leerBuzon({ pase: 'pase', llave, pedir: buzon({ a: aEml(altaIdealista), b: 'roto' }).pedir });
  assert.equal(r.correos, 2);
  assert.equal(r.avisos.length, 1);
});
