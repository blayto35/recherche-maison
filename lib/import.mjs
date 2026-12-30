// Annonces envoyées par le bouton « Envoyer à ma recherche », depuis une page ouverte par l'utilisateur.
// Ces sites refusent la lecture automatique : rien n'est téléchargé ici.
import { champs } from './outils-texte.mjs';
import { communeDansTexte } from './geo.mjs';
import { dansUrl } from './lecture.mjs';

// Le lien est refait à partir de ces motifs : la page ne peut pas en glisser un autre.
const SITES = {
  leboncoin: { base: 'https://www.leboncoin.fr', chemin: /^\/ad\/[a-z_]+\/(\d{6,15})$/, photo: /(^|\.)leboncoin\.fr$/ },
  PAP: { base: 'https://www.pap.fr', chemin: /^\/annonces\/maison-[a-z0-9-]+-r(\d{6,15})$/, photo: /(^|\.)pap\.fr$/, particulier: true },
  Entreparticuliers: { base: 'https://www.entreparticuliers.com', chemin: /^\/annonces-immobilieres\/maison\/location\/[a-z0-9-]+\/(?!appartement)[a-z0-9-]+\/ref-(\d{6,15})$/, photo: /(^|\.)entreparticuliers\.com$/ },
};
export const estSite = n => Object.hasOwn(SITES, n);

const MOIS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
const deux = n => String(n).padStart(2, '0');
const jourLocal = d => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

// « Aujourd'hui, 14:32 », « Hier », « il y a 3 jours », « 28 déc. 2026 », « 28/12/2026 »
export function dateDansTexte(t, maintenant = new Date()) {
  const s = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/’/g, "'");
  let m = s.match(/(aujourd'hui|\bhier)(?:,| a)?\s*(?:(\d{1,2})\s?[:h]\s?(\d\d))?/);
  if (m) {
    const d = new Date(maintenant);
    if (m[1] === 'hier') d.setDate(d.getDate() - 1);
    if (!m[2]) return jourLocal(d);
    d.setHours(+m[2], +m[3], 0, 0);
    return d.toISOString();
  }
  m = s.match(/il y a (\d+|une?) (min|heure|h\b|jour|semaine|mois)/);
  if (m) {
    const n = /^un/.test(m[1]) ? 1 : +m[1], d = new Date(maintenant);
    if (m[2] === 'min' || m[2][0] === 'h') return new Date(d - n * (m[2] === 'min' ? 6e4 : 36e5)).toISOString();
    if (m[2] === 'mois') d.setMonth(d.getMonth() - n); else d.setDate(d.getDate() - n * (m[2] === 'jour' ? 1 : 7));
    return jourLocal(d);
  }
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/);
  if (m) return `${m[3]}-${deux(m[2])}-${deux(m[1])}`;
  m = s.match(/\b(\d{1,2})(?:er)? (jan|fev|mar|avr|mai|juin|juil|aou|sep|oct|nov|dec)[a-z]*\.?(?: (20\d\d))?/);
  if (!m) return null;
  const mois = MOIS.indexOf(m[2]);
  const an = m[3] ?? maintenant.getFullYear() - (new Date(maintenant.getFullYear(), mois, +m[1]) > maintenant ? 1 : 0);
  return `${an}-${deux(mois + 1)}-${deux(m[1])}`;
}

const chaine = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
const photoSure = (u, hote) => { try { const x = new URL(u); return x.protocol === 'https:' && hote.test(x.hostname) ? x.href : null; } catch { return null; } };

// Renvoie une annonce au format des autres sources, ou null si ce n'est pas une maison à louer.
export function convertir(b, nom) {
  const site = SITES[nom], chemin = String(b?.chemin ?? ''), id = chemin.match(site.chemin)?.[1];
  if (!id) return null;
  const base = { cle: `${nom}:${id}`, url: site.base + chemin, photo: photoSure(b.photo, site.photo) };
  if (typeof b.titre === 'string') { // données complètes de la page
    if (b.categorie && String(b.categorie) !== '10') return null;
    if (b.type ? String(b.type) !== '1' : !/maison|villa|longère|pavillon/i.test(b.titre)) return null;
    const d = new Date(chaine(b.date, 30).replace(' ', 'T'));
    return { ...base, ville: chaine(b.ville, 80), cp: chaine(b.cp, 5) || null, prix: num(b.prix), surface: num(b.surface), pieces: num(b.pieces), chambres: num(b.chambres),
      titre: b.titre.slice(0, 150), description: chaine(b.description, 600).replace(/\s+/g, ' '), publiee: Number.isNaN(+d) ? null : d.toISOString(),
      particulier: b.vendeur === 'private' ? true : b.vendeur === 'pro' ? false : null };
  }
  const t = chaine(b.texte, 3000).split(/\n+/).map(x => x.trim()).filter(Boolean).join(' | ').replace(/[\s\u00a0\u202f]+/g, ' ').replace(/(\d)\.(\d{3})(?=[ |]*€)/g, '$1$2');
  if (nom === 'leboncoin' && !/maison|villa|longère|pavillon/i.test(t)) return null;
  const u = dansUrl(chemin), lieu = u.cp ? { nom: u.ville.replace(/^maison /, ''), cp: [u.cp] } : communeDansTexte(t);
  if (!lieu?.nom) return null;
  return { ...base, ...champs(t), ville: lieu.nom, cp: lieu.cp[0], titre: (t.split(' | ').find(x => /maison|villa|longère|pavillon/i.test(x)) ?? 'Maison à louer').slice(0, 150), description: '',
    publiee: dateDansTexte(t), particulier: site.particulier ?? (/\| pro(fessionnel)? \|/i.test(`${t} |`) ? false : null) };
}
