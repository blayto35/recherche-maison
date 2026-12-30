import fs from 'node:fs';
import { SOURCES } from './sources.mjs';
import { trouverCommune } from './geo.mjs';
import { adresse, bilan, configuree } from './messagerie.mjs';

// La version en ligne range ses annonces ailleurs (outils/publier.mjs).
const FICHIER = new URL(process.env.FICHIER_ANNONCES ?? '../data/annonces.json', import.meta.url);
const JOUR = 864e5;
export const MAX_MIN = 45;

let etat = { annonces: {}, sources: {} };
try { etat = JSON.parse(fs.readFileSync(FICHIER, 'utf8')); } catch (e) {
  if (e.code !== 'ENOENT') { fs.renameSync(FICHIER, new URL('annonces-illisible.json', FICHIER)); }
}
const enCours = new Set();

function enregistrer() {
  const tmp = new URL('annonces.tmp', FICHIER);
  fs.writeFileSync(tmp, JSON.stringify(etat));
  fs.renameSync(tmp, FICHIER);
}

const estHttps = u => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

// Chambre louée dans une maison partagée, et non maison entière.
export function estColocation(a) {
  const t = `${a.titre ?? ''} ${a.description ?? ''}`;
  if (a.surface && a.surface <= 25) return true;
  if (/co-?living|chambres? (?:meubl[ée]e? )?(?:à louer|disponibles?|en colocation|dans (?:une |cette )?(?:maison|colocation))/i.test(t)) return true;
  if (a.surface >= 60 && a.prix && a.prix <= 600 && /chambres? meubl|(?:lou[ée]r|location)\b.{0,60}\b\d ?chambre/i.test(t)) return true;
  return /coloc/i.test(t) && a.surface >= 80 && a.prix < 700;
}

async function lireSource(s) {
  const info = etat.sources[s.nom] ??= {};
  const maintenant = Date.now();
  const premierPassage = !info.succes;
  enCours.add(s.nom);
  info.essai = maintenant;
  try {
    const lues = await s.lire();
    const connues = Object.values(etat.annonces).filter(a => a.source === s.nom);
    if (s.mail && !configuree()) return; // déconnectée pendant la lecture
    if (!lues.length && !s.mail) throw new Error('aucune annonce lue : la page du site a peut-être changé');
    const presentes = new Set();
    for (const a of lues) {
      const c = trouverCommune(a.ville, a.cp);
      if (!c || !a.url || !estHttps(a.url)) continue;
      // Les liens d'e-mail changent à chaque envoi : on retrouve l'annonce par sa clé et on garde son premier lien.
      const cle = a.cle ?? a.url;
      presentes.add(cle);
      const avant = etat.annonces[cle];
      const publiee = Date.parse(a.publiee ?? '');
      etat.annonces[cle] = {
        cle, url: avant?.url ?? a.url, source: s.nom, commune: c.nom, insee: c.insee, min: c.min,
        prix: a.prix ?? null, surface: a.surface ? Math.round(a.surface) : null, pieces: a.pieces ?? null, chambres: a.chambres ?? null,
        photo: estHttps(a.photo) ? a.photo : null, titre: (a.titre ?? '').trim().slice(0, 150), description: (a.description ?? '').trim().slice(0, 600),
        particulier: a.particulier === null ? null : !!a.particulier, colocation: estColocation(a),
        publiee: Number.isFinite(publiee) ? Math.min(publiee, maintenant) : null,
        dateSeule: /^\d{4}-\d\d-\d\d$/.test(a.publiee ?? ''),
        reperee: avant?.reperee ?? maintenant,
        initiale: avant ? avant.initiale : premierPassage, // déjà en ligne avant la première lecture : âge inconnu
        vue: maintenant,
      };
    }
    // Lecture complète : ce qui n'y figure plus a été retiré. Lecture partielle : on attend 3 jours.
    for (const a of connues) if (!presentes.has(a.cle ?? a.url) && (!lues.partiel || maintenant - a.vue > 3 * JOUR)) delete etat.annonces[a.cle ?? a.url];
    Object.assign(info, { succes: maintenant, erreur: null, partiel: !!lues.partiel, nombre: presentes.size });
  } catch (e) {
    info.erreur = e.name === 'TimeoutError' ? 'le site ne répond pas' : e.message === 'fetch failed' ? 'connexion impossible' : e.message;
  } finally {
    enCours.delete(s.nom);
    enregistrer();
  }
}

export function oublierMessagerie() {
  for (const s of SOURCES.filter(s => s.mail)) {
    delete etat.sources[s.nom];
    for (const [k, a] of Object.entries(etat.annonces)) if (a.source === s.nom) delete etat.annonces[k];
  }
  enregistrer();
}

export function actualiser(force = false) {
  const lectures = [];
  for (const s of SOURCES) {
    if (s.mail && !configuree()) continue;
    const age = Date.now() - (etat.sources[s.nom]?.essai ?? 0);
    const info = etat.sources[s.nom];
    const attente = (info?.erreur ? 30 : s.minutes ?? (force ? 3 : 30)) * 60000;
    if (!enCours.has(s.nom) && age >= attente - 5000) lectures.push(lireSource(s));
  }
  return Promise.all(lectures);
}

const date = a => a.publiee ?? (a.initiale ? 0 : a.reperee);
const proche = (a, b) => a.insee === b.insee && a.prix && b.prix && a.surface && b.surface
  && Math.abs(a.prix - b.prix) <= Math.max(a.prix, b.prix) * 0.015 && Math.abs(a.surface - b.surface) <= 1
  && (!a.pieces || !b.pieces || a.pieces === b.pieces);

// Réunit une même maison diffusée sur plusieurs sites. Deux annonces d'un même site restent toujours séparées.
export function regrouper(liste) {
  const groupes = [];
  for (const a of [...liste].sort((x, y) => date(y) - date(x) || x.url.localeCompare(y.url))) {
    const g = groupes.find(g => g.every(b => b.source !== a.source && proche(a, b)));
    if (g) g.push(a); else groupes.push([a]);
  }
  return groupes.map(g => {
    const premier = k => g.find(a => a[k])?.[k] ?? null;
    const dates = g.filter(a => a.publiee).sort((x, y) => x.publiee - y.publiee);
    const nouvelles = g.every(a => !a.initiale);
    return {
      id: g[0].url, commune: g[0].commune, min: g[0].min, prix: g[0].prix, surface: g[0].surface,
      pieces: premier('pieces'), chambres: premier('chambres'), photo: premier('photo'), titre: premier('titre'),
      description: g.map(a => a.description).sort((x, y) => y.length - x.length)[0],
      particulier: g.some(a => a.particulier) || (g.every(a => a.particulier === null) ? null : false), colocation: g.some(a => a.colocation),
      publiee: dates[0]?.publiee ?? null, dateSeule: dates[0]?.dateSeule ?? false,
      reperee: nouvelles ? Math.min(...g.map(a => a.reperee)) : null,
      liens: g.map(a => ({ source: a.source, url: a.url })),
    };
  });
}

export const vue = () => ({
  annonces: regrouper(Object.values(etat.annonces)),
  messagerie: adresse(),
  sources: SOURCES.filter(s => !s.mail || configuree()).map(s => ({ nom: s.nom, site: s.site, mail: s.mail ? bilan[s.nom] ?? {} : undefined, enCours: enCours.has(s.nom), ...etat.sources[s.nom] })),
});
