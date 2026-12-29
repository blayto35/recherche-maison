// Calcule le temps de voiture (sans trafic) entre Saint-Gilles (35) et les communes voisines.
// Le résultat est déjà fourni dans lib/communes.json : à relancer seulement pour changer de point de départ.
import fs from 'node:fs';
const DEPART_INSEE = '35275';
const RAYON_KM = 60, MAX_MIN = 45;
const j = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); };
const toutes = (await Promise.all(['35', '22', '56'].map(d =>
  j(`https://geo.api.gouv.fr/communes?codeDepartement=${d}&fields=nom,code,codesPostaux,mairie,centre`)))).flat();
const pos = c => (c.mairie ?? c.centre).coordinates;
const depart = pos(toutes.find(c => c.code === DEPART_INSEE));
const km = ([a, b], [c, d]) => Math.hypot((a - c) * 111.32 * Math.cos(b * Math.PI / 180), (b - d) * 111.32);
const proches = toutes.filter(c => km(depart, pos(c)) <= RAYON_KM);
const out = [];
for (let i = 0; i < proches.length; i += 80) {
  const lot = proches.slice(i, i + 80);
  const pts = [depart, ...lot.map(pos)].map(p => p.map(x => x.toFixed(5)).join(',')).join(';');
  const r = await j(`https://router.project-osrm.org/table/v1/driving/${pts}?sources=0`);
  lot.forEach((c, k) => {
    const s = r.durations[0][k + 1];
    if (s != null && s <= MAX_MIN * 60) out.push({ nom: c.nom, insee: c.code, cp: c.codesPostaux, min: Math.round(s / 60) });
  });
  await new Promise(r => setTimeout(r, 1200));
}
out.sort((a, b) => a.min - b.min || a.nom.localeCompare(b.nom));
fs.writeFileSync(new URL('../lib/communes.json', import.meta.url), '[\n' + out.map(c => JSON.stringify(c)).join(',\n') + '\n]\n');
console.log(out.length, 'communes à moins de', MAX_MIN, 'min ;', out.filter(c => c.min <= 30).length, 'à moins de 30 min');
