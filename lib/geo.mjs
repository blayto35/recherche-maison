import fs from 'node:fs';
const communes = JSON.parse(fs.readFileSync(new URL('./communes.json', import.meta.url), 'utf8'));

export const normaliser = s => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint').replace(/[^a-z0-9]+/g, ' ').trim();

const parNom = new Map();
for (const c of communes) {
  const cle = normaliser(c.nom);
  parNom.set(cle, [...(parNom.get(cle) ?? []), c]);
}

// Retrouve la commune (et son temps de trajet) ; null si elle est à plus de 45 min.
export function trouverCommune(ville, cp) {
  const nom = normaliser((ville ?? '').replace(/\(.*?\)/g, ''));
  const candidats = parNom.get(nom) ?? [];
  const exact = candidats.find(c => !cp || c.cp.includes(cp)) ?? candidats.find(c => cp && c.cp[0].slice(0, 2) === cp.slice(0, 2));
  if (exact) return exact;
  // Nom inconnu (quartier, ancienne commune) : on se fie au code postal s'il ne désigne qu'une seule commune.
  const parCp = cp ? communes.filter(c => c.cp.includes(cp)) : [];
  return parCp.length === 1 ? parCp[0] : null;
}

// Cherche une commune dans un texte découpé par « | ». Renvoie 'hors zone' si un code postal désigne un lieu trop éloigné.
// strict : seulement un code postal ou un segment égal au nom d'une commune, pas une simple mention (« proche Rennes »).
export function communeDansTexte(t, strict = true) {
  const plein = ` ${normaliser(t)} `;
  const contenue = l => l.filter(c => plein.includes(` ${normaliser(c.nom)} `)).sort((a, b) => b.nom.length - a.nom.length)[0];
  const cps = [...t.matchAll(/(?<![\d.,])(\d{5})(?![\d.,]|\s*€)/g)].map(m => m[1]).filter(x => /^(0[1-9]|[1-8]\d|9[0-8])/.test(x));
  for (const cp of cps) {
    const l = communes.filter(c => c.cp.includes(cp)), c = contenue(l) ?? l[0];
    if (c) return c;
  }
  if (cps.length) return 'hors zone';
  for (const seg of t.split(/[|,•·()]/)) { const c = parNom.get(normaliser(seg).replace(/ (35|22|56)$/, '')); if (c) return c[0]; }
  return strict ? null : contenue(communes) ?? null;
}
