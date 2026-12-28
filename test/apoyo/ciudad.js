import { FOTOCASA, aEml, correo, fichaIdealista } from './correos.js';

/** Los avisos de la ciudad inventada, escritos como los correos con los que habrían llegado. */

const euros = (n) => `${String(n).replace(/\B(?=(\d{3})+$)/g, '.')} €`;
const FRASES = { R: 'Piso para reformar', V: 'Vivienda reformada', O: 'Se encuentra ocupado', N: 'Venta de nuda propiedad', S: 'Procede de subasta' };
const describir = (marcas) => [...marcas].map((l) => FRASES[l]).join('. ');

function planta(f) {
  if (f.planta === '') return '';
  const cual = f.planta === -1 ? 'Sótano' : f.planta === 0 ? 'Bajo' : `${f.planta}ª planta`;
  return ` ${cual} ${f.ext ? 'exterior' : 'interior'} ${f.asc ? 'con' : 'sin'} ascensor`;
}

const ASUNTO_IDEALISTA = {
  n: '¡Nuevo piso en tu búsqueda: Pisos Puerto Quimera!',
  p: '¡Bajada de precio en tu búsqueda: Pisos Puerto Quimera!',
  v: 'Tus anuncios de hoy en tu búsqueda: Pisos Puerto Quimera',
  x: 'Uno de tus favoritos ya no está publicado',
};
const ASUNTO_FOTOCASA = { n: 'Nuevo · Piso en tu búsqueda', p: 'Bajada de precio · Piso en tu búsqueda', v: 'Tienes 1 anuncio en tu búsqueda' };

/** Un aviso -> el correo que lo habría traído. */
export function escribirCorreo(f) {
  const fecha = `${f.fecha}T11:00:00+01:00`;
  if (f.portal === 'f' && f.tipo !== 'x') {
    const html = `<p>${euros(f.precio)}${f.antes ? ` ${euros(f.antes)}` : ''}</p><p>${f.clase.toLowerCase()} · ${f.dir}, ${f.municipio}</p>
      <p>${f.hab ? `${f.hab} habs · ` : ''}${f.m2} m² · ${f.banos} baño${f.banos > 1 ? 's' : ''}</p><p><a href="https://www.fotocasa.es${f.ruta}?token=SECRETO">Ver anuncio</a></p>
      <p>Resumen de tu búsqueda</p><p>QUIMERA Venta Vivienda</p>`;
    return correo(ASUNTO_FOTOCASA[f.tipo], html, { de: FOTOCASA, fecha });
  }
  const rasgos = `${f.garaje ? 'Garaje incluido ' : ''}${f.hab ? `${f.hab} hab. ` : ''}${f.m2} m²${planta(f)}`;
  const ficha = fichaIdealista({
    id: f.tipo === 'x' ? null : f.id,
    cabecera: `${f.clase} en ${[f.dir, f.barrio, f.municipio].filter(Boolean).join(', ')}`,
    lineas: [`${euros(f.precio)} ${euros(Math.round(f.precio / f.m2))}/m²`, rasgos, describir(f.marcas) || 'Con encanto'],
  });
  return correo(ASUNTO_IDEALISTA[f.tipo], `${f.antes ? `<p>El precio de este anuncio ha bajado de ${euros(f.antes)} a ${euros(f.precio)}</p>` : ''}${ficha}`, { fecha });
}

/** Un aviso -> su archivo .eml. Se alternan las dos codificaciones que usan los portales. */
export const comoEml = (f, i = 0) => aEml(escribirCorreo(f), { base64: i % 2 === 0 });
