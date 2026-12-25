import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/**
 * Google de mentira: lo justo de Gmail, Hojas de cálculo y Apps Script para
 * ejecutar el recolector ya construido (dist/apps-script/Codigo.gs) de principio
 * a fin. El buzón entiende las búsquedas que usa el recolector.
 */
export function crearGoogle({ correos, red = () => null, fallaAlLeer = () => false }) {
  const hojas = {};
  const propiedades = {};
  const estado = { lecturas: 0, consultas: [], disparadores: [], urls: [], avisos: [], dialogos: [], activa: true };

  const crearPestana = (nombre) => {
    const filas = [];
    const tamano = { filas: 1000, columnas: 26 }; // el de una pestaña nueva
    const pestana = {
      filas,
      getMaxRows: () => tamano.filas,
      getMaxColumns: () => tamano.columnas,
      insertRowsAfter: (_, n) => (tamano.filas += n),
      insertColumnsAfter: (_, n) => (tamano.columnas += n),
      appendRow: (f) => filas.push(f.slice()),
      setFrozenRows() {},
      hideSheet() {
        pestana.oculta = true;
      },
      getLastRow: () => filas.length,
      getLastColumn: () => Math.max(0, ...filas.map((f) => f.length)),
      getRange: (fila, columna, n = 1, m = 1) => {
        if (fila + n - 1 > tamano.filas || columna + m - 1 > tamano.columnas) throw new Error('Las coordenadas del intervalo están fuera de las dimensiones de la hoja.');
        const rango = {
          getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (__, j) => ((filas[fila - 1 + i] || [])[columna - 1 + j] ?? ''))),
          setNumberFormat: () => rango,
          insertCheckboxes: () => rango.setValues(Array.from({ length: n }, () => new Array(m).fill(false))),
          setValue: (v) => rango.setValues([[v]]),
          setValues(valores) {
            if (valores.length !== n || valores.some((f) => f.length !== m)) throw new Error(`El rango es de ${n}×${m} y los datos no`);
            valores.forEach((f, i) => {
              const destino = (filas[fila - 1 + i] = filas[fila - 1 + i] || []);
              f.forEach((v, j) => (destino[columna - 1 + j] = v));
            });
            return rango;
          },
        };
        return rango;
      },
    };
    hojas[nombre] = pestana;
    return pestana;
  };
  const libro = { getId: () => 'LIBRO', getSheetByName: (n) => hojas[n] || null, insertSheet: crearPestana, toast: (t) => estado.avisos.push(t) };

  const texto = (c) => `${c.asunto} ${c.html.replace(/<[^>]+>/g, ' ')}`;
  function buscar(q) {
    const exclusiones = [...q.matchAll(/-(subject:)?"([^"]+)"/g)];
    const resto = q.replace(/-(subject:)?"[^"]+"/g, '');
    const de = resto.match(/from:(\S+)/)[1];
    const asunto = (resto.match(/subject:"([^"]+)"/) || [])[1];
    const frase = (resto.replace(/subject:"[^"]+"/, '').match(/"([^"]+)"/) || [])[1];
    const desde = (resto.match(/after:(\S+)/) || [])[1];
    return correos
      .map((c, i) => [c, `m${i}`])
      .filter(([c]) => c.de.includes(de) && (!asunto || c.asunto.includes(asunto)) && (!frase || texto(c).includes(frase)))
      .filter(([c]) => !/subject:\(favorito/.test(resto) || /favoritos?/.test(c.asunto))
      .filter(([c]) => !desde || c.fecha.slice(0, 10) >= desde.replace(/\//g, '-'))
      .filter(([c]) => !exclusiones.some(([, enAsunto, frase2]) => (enAsunto ? c.asunto : texto(c)).includes(frase2)))
      .map(([, id]) => id)
      .reverse(); // Gmail los da del más nuevo al más antiguo
  }

  const enMadrid = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((p) => [p.type, p.value]));
  const contexto = {
    console, Logger: { log: (t) => estado.avisos.push(String(t)) },
    Utilities: {
      sleep() {},
      formatDate(d, zona, formato) {
        const p = enMadrid(d);
        return formato.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|M|d|H/g, (t, literal) => literal ?? { yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, M: Number(p.month), d: Number(p.day), H: Number(p.hour) }[t]);
      },
      base64DecodeWebSafe: (s) => [...Buffer.from(s, 'base64url')],
      newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => propiedades[k] ?? null, setProperty: (k, v) => (propiedades[k] = v) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ScriptApp: {
      getProjectTriggers: () => estado.disparadores.slice(),
      deleteTrigger: (t) => estado.disparadores.splice(estado.disparadores.indexOf(t), 1),
      newTrigger: (funcion) => {
        const t = { funcion, timeBased: () => t, everyHours: () => t, everyDays: () => t, create: () => estado.disparadores.push(t) };
        return t;
      },
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (estado.activa ? libro : null),
      openById: (id) => (id === 'LIBRO' ? libro : null),
      getUi: () => ({ showModalDialog: (html, titulo) => estado.dialogos.push(titulo), createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }) }),
    },
    HtmlService: { createHtmlOutputFromFile: () => ({ setWidth() { return this; }, setHeight() { return this; }, setTitle() { return this; }, addMetaTag() { return this; } }) },
    UrlFetchApp: {
      fetch(url) {
        estado.urls.push(decodeURIComponent(url));
        const r = red(decodeURIComponent(url));
        return { getResponseCode: () => (r ? 200 : 503), getContentText: () => JSON.stringify(r) };
      },
    },
    Gmail: {
      Users: {
        Messages: {
          list(_, { q, maxResults, pageToken }) {
            estado.consultas.push(q);
            const ids = buscar(q);
            const desde = Number(pageToken || 0);
            const hasta = desde + maxResults;
            return { messages: ids.length ? ids.slice(desde, hasta).map((id) => ({ id })) : undefined, nextPageToken: hasta < ids.length ? String(hasta) : undefined };
          },
          get(_, id) {
            estado.lecturas++;
            if (fallaAlLeer(id)) throw new Error('User-rate limit exceeded');
            const c = correos[Number(id.slice(1))];
            const datos = Buffer.from(c.html, 'utf8');
            // Alterna las dos formas en que el servicio puede entregar el cuerpo
            const cuerpo = estado.lecturas % 2 ? datos.toString('base64url') : [...datos];
            return {
              id, internalDate: String(Date.parse(c.fecha)),
              payload: { mimeType: 'multipart/alternative', headers: [{ name: 'From', value: c.de }, { name: 'Subject', value: c.asunto }], parts: [{ mimeType: 'text/plain', body: { data: Buffer.from('texto').toString('base64url') } }, { mimeType: 'text/html', body: { data: cuerpo } }] },
            };
          },
        },
      },
    },
  };
  vm.createContext(contexto);
  vm.runInContext(readFileSync(new URL('../../dist/apps-script/Codigo.gs', import.meta.url), 'utf8'), contexto, { filename: 'Codigo.gs' });

  const objetos = (nombre) => {
    const [cabecera, ...filas] = hojas[nombre].filas;
    return filas.map((f) => Object.fromEntries(cabecera.map((c, i) => [c, f[i] ?? ''])));
  };
  return { ...contexto, estado, hojas, propiedades, objetos };
}
