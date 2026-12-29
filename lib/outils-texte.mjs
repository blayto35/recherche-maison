// Extraction de texte et de nombres depuis du HTML.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', bull: '•', hellip: '…', rsquo: '’', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', ccedil: 'ç', sup2: '²' };
export const decoder = s => (s ?? '').replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
export const texte = html => decoder(html
  .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<sup>\s*2\s*<\/sup>/gi, '²')
  .replace(/^[^<>]*>/, ' ')
  .replace(/<(?:"[^"]*"|'[^']*'|[^'">])*>/g, ' | '))
  .replace(/[\s\u00a0\u202f]+/g, ' ').replace(/(\| ?)+/g, '| ').trim();

export const nombre = s => {
  const n = parseFloat(String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
export const capt = (t, re) => nombre(t.match(re)?.[1]);

export function champs(t) {
  return {
    prix: capt(t, /(\d{1,3}(?: \d{3})+(?:[.,]\d+)?|\d{3,5}(?:[.,]\d+)?)\s*(?:\| )?€/),
    surface: capt(t, /(?<![\d.,])(\d{2,3}(?:[.,]\d{1,2})?)\s*m\s*(?:\| )?[²2](?!\d)/),
    pieces: capt(t, /(\d{1,2})\s*pi[èée]ce/i) ?? capt(t, /(?:Maison|Villa)\s+[TF](\d{1,2})\b/i),
    chambres: capt(t, /(\d{1,2})\s*chambre/i),
  };
}
