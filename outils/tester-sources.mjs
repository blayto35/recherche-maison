// Contrôle de chaque source : nombre d'annonces lues et champs manquants. node outils/tester-sources.mjs [Nom…]
import { SOURCES } from '../lib/sources.mjs';
import { trouverCommune } from '../lib/geo.mjs';
await Promise.all(SOURCES.filter(s => process.argv.length < 3 || process.argv.includes(s.nom)).map(async s => {
  const t0 = Date.now();
  try {
    const l = await s.lire();
    const manque = Object.fromEntries(['ville', 'prix', 'surface', 'pieces', 'photo', 'publiee'].map(k => [k, l.filter(a => !a[k]).length]).filter(x => x[1]));
    const z = l.filter(a => trouverCommune(a.ville, a.cp)?.min <= 30);
    console.log(`\n${s.nom} : ${l.length} lues, ${z.length} à 30 min, ${((Date.now() - t0) / 1000).toFixed(0)} s ; manquants ${JSON.stringify(manque)}`);
    for (const a of (z.length ? z : l).slice(0, 2)) console.log('  ', JSON.stringify({ ...a, description: a.description?.slice(0, 70) }));
  } catch (e) { console.log(`\n${s.nom} : ERREUR ${e.message}`); }
}));
