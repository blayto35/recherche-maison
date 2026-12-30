// Outils communs aux lecteurs de sites : téléchargement, pagination, découpage en fiches.
import { decoder, texte } from './outils-texte.mjs';

const UA = 'Mozilla/5.0 (compatible; RechercheMaison/1.0; usage personnel)';
export const pause = ms => new Promise(r => setTimeout(r, ms));

export async function lire(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'fr' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(r.status === 403 ? 'le site refuse la lecture automatique (403)' : r.status === 429 ? 'le site demande de ralentir (429), nouvel essai plus tard' : `réponse ${r.status}`);
  return r;
}

// Découpe une page de résultats : une fiche va du premier lien d'une annonce au premier lien de la suivante.
export function fiches(html, reLien, base) {
  const vus = new Map();
  for (const m of html.matchAll(reLien)) if (!vus.has(m[0])) vus.set(m[0], m.index);
  const l = [...vus].sort((a, b) => a[1] - b[1]);
  return l.map(([lien, i], n) => {
    const bloc = html.slice(i, Math.min(l[n + 1]?.[1] ?? Infinity, i + 25000));
    return { lien, url: new URL(lien, base).href, bloc, t: texte(bloc) };
  });
}
export const image = (bloc, base, re = /<img\b[^>]*?\ssrc="([^"]+)"/g) => {
  for (const m of bloc.matchAll(re)) if (!/^data:|transparent|\.svg|logo|vignette-manquante|novisu/i.test(m[1])) return new URL(decoder(m[1]), base).href;
  return null;
};
export const villeCp = t => { const m = t.match(/([A-ZÀ-Ý][\p{L}'’\- ]+?)\s*\(\s*(\d{5})\s*\)/u); return { ville: m?.[1].trim(), cp: m?.[2] }; };
export const dansUrl = u => { const m = u.match(/([a-z][a-z-]*[a-z])-(\d{5})(?=[-/])/); return { ville: m?.[1].replaceAll('-', ' '), cp: m?.[2] }; };

// 28/12/2026 → 2026-12-28
export const jma = d => d ? d.split('/').reverse().join('-') : null;

export async function pages(max, urlDe, extraire, delai = 1500) {
  const tout = [], vus = new Set();
  for (let p = 1; p <= max; p++) {
    if (p > 1) await pause(delai);
    let html;
    try { html = await (await lire(urlDe(p))).text(); }
    catch (e) { if (p === 1) throw e; tout.partiel = true; break; } // on garde les pages déjà lues
    const nouvelles = extraire(html, p).filter(a => !vus.has(a.url));
    if (!nouvelles.length) break;
    nouvelles.forEach(a => vus.add(a.url));
    tout.push(...nouvelles);
  }
  return tout;
}
export const deux = async (f, valeurs) => {
  const r = [];
  for (const v of valeurs) {
    if (r.length) await pause(1500);
    const l = await f(v);
    r.push(...l);
    if (l.partiel) r.partiel = true;
  }
  return r;
};

// Sites sans page départementale : on interroge les principales communes. 404/410 = rien dans cette commune.
export async function parCommune(communes, urlDe, extraire) {
  const tout = new Map();
  for (const c of communes) {
    if (c !== communes[0]) await pause(1500);
    let html;
    try { html = await (await lire(urlDe(c))).text(); } catch (e) { if (/404|410/.test(e.message)) continue; throw e; }
    for (const a of extraire(html)) tout.set(a.url, a);
  }
  return [...tout.values()];
}

// Variante de fiches() quand chaque annonce a son propre bloc : évite de prendre la photo ou le loyer de la voisine.
export const cartes = (html, separateur, reLien, base) => html.split(separateur).slice(1).map(b => {
  const lien = b.match(reLien)?.[0], bloc = '<' + b.split('</article>')[0];
  return lien && { lien, url: new URL(lien, base).href, bloc, t: texte(bloc.replace(/^[^>]*>/, '')) };
}).filter(Boolean);
