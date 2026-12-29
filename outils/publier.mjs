// Fabrique la version en ligne dans _site/ : la page et les annonces du moment. Lancé par GitHub Actions.
// URL_SITE : adresse du site déjà publié, d'où l'on reprend les annonces connues.
import fs from 'node:fs';
const RACINE = new URL('../', import.meta.url), SITE = new URL('_site/', RACINE), ETAT = new URL('etat.json', SITE);
process.env.EN_LIGNE = '1'; // la messagerie n'est jamais lue ici
process.env.FICHIER_ANNONCES = ETAT.href;
fs.rmSync(SITE, { recursive: true, force: true });
fs.mkdirSync(SITE);

if (process.env.URL_SITE) {
  const r = await fetch(`${process.env.URL_SITE.replace(/\/$/, '')}/etat.json?t=${Date.now()}`);
  if (r.ok) fs.writeFileSync(ETAT, JSON.stringify(await r.json()));
  else if (r.status !== 404) throw new Error(`état précédent illisible (${r.status})`); // 404 : première publication
}

const { actualiser, vue } = await import('../lib/annonces.mjs');
const { RACCOURCIS } = await import('../lib/sources.mjs');
await actualiser(true);

// Pas de coordonnées dans une page publique, et rien d'un site illisible depuis plus de 3 jours.
const sansContact = s => (s ?? '').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]').replace(/(?<!\d)(?:(?:\+|00)33[\s.\-]?(?:\(0\)\s?)?|0)[1-9](?:[\s.\-\/]?\d\d){4}(?!\d)/g, '[téléphone]');
const nettoyer = l => l.map(a => ({ ...a, titre: sansContact(a.titre), description: sansContact(a.description) }));
const limite = Date.now() - 3 * 864e5;
const etat = JSON.parse(fs.readFileSync(ETAT, 'utf8'));
etat.annonces = Object.fromEntries(Object.entries(etat.annonces).filter(([, a]) => a.vue > limite)
  .map(([k, a]) => [k, nettoyer([a])[0]]));
const gardees = new Set(Object.values(etat.annonces).map(a => a.url));
const v = vue();
v.annonces = nettoyer(v.annonces.map(a => ({ ...a, liens: a.liens.filter(l => gardees.has(l.url)) })).filter(a => a.liens.length));
fs.writeFileSync(ETAT, JSON.stringify(etat));
fs.writeFileSync(new URL('annonces.json', SITE), JSON.stringify({ ...v, raccourcis: RACCOURCIS }));

let page = fs.readFileSync(new URL('public/index.html', RACINE), 'utf8');
for (const [avant, apres] of [
  ['const EN_LIGNE = false;', 'const EN_LIGNE = true;'],
  ['<meta charset="utf-8">', `<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="content-security-policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'">`],
]) {
  if (!page.includes(avant)) throw new Error('page inattendue : ' + avant);
  page = page.replace(avant, apres);
}
fs.writeFileSync(new URL('index.html', SITE), page);

for (const s of v.sources) console.log(`${s.nom} : ${s.nombre ?? 0} annonces${s.erreur ? ` ; ERREUR ${s.erreur}` : ''}${s.partiel ? ' ; lecture incomplète' : ''}`);
console.log(`${v.annonces.length} maisons publiées`);
if (!v.annonces.length) throw new Error('aucune annonce : publication annulée');
