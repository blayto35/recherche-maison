import { capt, champs, nombre, texte } from './outils-texte.mjs';
import { dansUrl, deux, fiches, image, jma, lire, pages, parCommune, pause, villeCp } from './lecture.mjs';
import { SOURCES_PLUS } from './sources-plus.mjs';
import { lireSite } from './messagerie.mjs';

// Chaque source renvoie une liste d'annonces brutes :
// { url, ville, cp, prix, surface, pieces, chambres, photo, titre, description, publiee, particulier }
// `fiche` : la date n'est que sur la page de l'annonce ; `max` fiches ouvertes par passage. Ne l'ajouter que si la date
// est fiable : Giboire, Kermarrec et Laforêt y mettent celle du jour, et AVendreALouer refuse la lecture de ses fiches.
async function bienici() {
  const tout = [];
  for (let from = 0; from < 1000; from += 100) {
    if (from) await pause(1500);
    const filters = JSON.stringify({ size: 100, from, filterType: 'rent', propertyType: ['house'], onTheMarket: [true], sortBy: 'publicationDate', sortOrder: 'desc', zoneIdsByTypes: { zoneIds: ['-7465', '-7398', '-7447'] } });
    const j = await (await lire('https://www.bienici.com/realEstateAds.json?filters=' + encodeURIComponent(filters))).json();
    tout.push(...j.realEstateAds);
    if (!j.realEstateAds.length || from + 100 >= j.total) break;
  }
  const un = v => Array.isArray(v) ? v[0] : v;
  return tout.map(a => ({
    url: 'https://www.bienici.com/annonce/' + encodeURIComponent(a.id), ville: a.city, cp: a.postalCode,
    prix: un(a.price), surface: un(a.surfaceArea), pieces: un(a.roomsQuantity), chambres: un(a.bedroomsQuantity),
    photo: a.photos?.[0]?.url_photo ?? a.photos?.[0]?.url, titre: a.title, description: texte('<p>' + (a.description ?? '')).replace(/\| /g, ''),
    publiee: a.publicationDate, particulier: a.adCreatedByPro === false,
  }));
}

function lesiteimmo(html) {
  for (const m of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    const l = j?.mainEntity?.itemListElement;
    if (l) return l.map(({ item: i }) => {
      const o = i.offers?.itemOffered ?? {};
      return {
        url: i.url, ville: o.address?.addressLocality, cp: o.address?.postalCode, prix: nombre(i.offers?.price),
        surface: nombre(o.floorSize?.value), pieces: nombre(o.numberOfRooms), chambres: nombre(o.numberOfBedrooms),
        photo: [i.image].flat()[0], titre: i.name, description: i.description, publiee: i.datePosted,
        particulier: /locservice/i.test(i.offers?.seller?.name ?? ''),
      };
    });
  }
  return [];
}

async function notaires() {
  const l = [];
  for (let p = 1; p <= 5; p++) {
    if (p > 1) await pause(1500);
    const j = await (await lire(`https://www.immobilier.notaires.fr/pub-services/inotr-www-annonces/v1/annonces?offset=${(p - 1) * 12}&page=${p}&parPage=12&typeTransactions=LOCATION&typeBiens=MAI&departements=35,22`)).json();
    const lot = j.annonceResumeDto ?? [];
    l.push(...lot);
    if (lot.length < 12) break;
  }
  return l.map(a => ({ url: a.urlDetailAnnonceFr, ville: a.communeNom, cp: a.codePostal, prix: a.prixAffiche ?? a.prixTotal, surface: a.surface, pieces: a.nbPieces, chambres: a.nbChambres,
    photo: a.urlPhotoPrincipale, titre: 'Maison à louer', description: a.descriptionFr?.replace(/\s+/g, ' '), publiee: a.dateCreation }));
}

const DEPTS = ['ille-et-vilaine', 'cotes-d-armor', 'morbihan'];
const NUM = { 'ille-et-vilaine': '35', 'cotes-d-armor': '22', morbihan: '56' };

export const SOURCES = [
  { nom: "Bien'ici", site: 'https://www.bienici.com', lire: bienici },
  { nom: 'LocService', site: 'https://www.locservice.fr', lire: () => deux(d => pages(6,
      p => `https://www.locservice.fr/${d}-${NUM[d]}/location-maison${p > 1 ? '-p' + p : ''}.html`,
      h => fiches(h, new RegExp(`https://www\\.locservice\\.fr/${d}-${NUM[d]}/location-maison-[a-z0-9-]+/\\d+`, 'g'), 'https://www.locservice.fr')
        .map(f => ({ ...champs(f.t), ...villeCp(f.t), url: f.url, photo: image(f.bloc, f.url), titre: f.t.match(/Maison [^|]*/)?.[0], description: f.t.split('/ mois |')[1]?.split('|')[0], particulier: true }))), DEPTS) },
  { nom: 'ParuVendu', site: 'https://www.paruvendu.fr', lire: () => deux(d => pages(1,
      () => `https://www.paruvendu.fr/immobilier/recherche/location/maison/${d}-${NUM[d]}/`,
      h => fiches(h, /\/immobilier\/location\/maison\/\d+A1[A-Z0-9]+/g, 'https://www.paruvendu.fr').map(f => {
        const dt = f.t.match(/(\d\d)\/(\d\d)\/(20\d\d)/);
        return { ...champs(f.t), url: f.url, ville: f.t.match(/\| ([^|]+?) \(\d\d\) \|/)?.[1].replace(/^.*m\s*²\s*/, ''), cp: null, photo: image(f.bloc, f.url),
          titre: 'Maison à louer', description: f.t.match(/\| ([^|]{80,}) \|/)?.[1], publiee: dt && `${dt[3]}-${dt[2]}-${dt[1]}`,
          particulier: /locservice/i.test(f.bloc) || !/immobilier\/pro\//.test(f.bloc) };
      })), DEPTS) },
  // Superimmo limite le débit (429) : une page toutes les 12 s, toutes les 2 h seulement.
  { nom: 'Superimmo', site: 'https://www.superimmo.com', minutes: 120, fiche: { max: 3, delai: 20000, date: h => jma(h.match(/Publiée le (\d\d\/\d\d\/20\d\d)/)?.[1]) }, lire: () => pages(8,
      p => `https://www.superimmo.com/location/maison/bretagne/ille-et-vilaine${p > 1 ? '/p/' + p : ''}`,
      h => fiches(h, /\/annonces\/location-maison-[a-z0-9-]+/g, 'https://www.superimmo.com')
        .map(f => ({ ...champs(f.t), ...villeCp(f.t), url: f.url, photo: image(f.bloc, f.url), titre: f.t.match(/Maison •[^|]*/)?.[0], description: f.t.match(/\(\d{5}\) \| ([^|]{30,})/)?.[1] })), 12000) },
  { nom: 'LeSiteImmo', site: 'https://www.lesiteimmo.com', lire: () => deux(d => pages(6,
      p => `https://www.lesiteimmo.com/louer/maison/${d}-${NUM[d]}${p > 1 ? '?page=' + p : ''}`, lesiteimmo), DEPTS) },
  { nom: 'Blot', site: 'https://www.blot-immobilier.fr', lire: () => pages(1,
      () => 'https://www.blot-immobilier.fr/annonces/immobilier/location/maison/ille-et-vilaine/',
      h => fiches(h, /\/annonces\/immobilier\/location\/maison\/[a-z-]+\/[a-z0-9-]+\/fiche\/[a-z0-9]+\//g, 'https://www.blot-immobilier.fr')
        .map(f => ({ ...champs(f.t), ...villeCp(f.t), url: f.url, photo: image(f.bloc, f.url), titre: 'Maison à louer' }))) },
  { nom: 'Giboire', site: 'https://www.giboire.com', lire: () => pages(1,
      () => 'https://www.giboire.com/recherche-location/maison/',
      h => fiches(h, /https:\/\/www\.giboire\.com\/location\/maison\/[a-z0-9-]+\/[a-z0-9-]+-\d+\//g, 'https://www.giboire.com').map(f => {
        const ref = f.url.match(/(\d+)\/$/)[1]; // la photo précède le lien : on la retrouve par la référence
        const img = html => [...html.matchAll(/<img\b[^>]*>/g)].map(m => m[0]).find(x => x.includes(`(${ref})`))?.match(/\ssrc="([^"]+)"/)?.[1];
        return { ...champs(f.t), ...villeCp(f.t), url: f.url, photo: img(h), titre: f.t.match(/Maison [^|]*/)?.[0], description: f.t.match(/Disponible [^|]*/)?.[0] };
      })) },
  { nom: 'Laforêt', site: 'https://www.laforet.com', lire: () => pages(1,
      () => 'https://www.laforet.com/departement/location-maison-ille-et-vilaine',
      h => fiches(h, /https:\/\/www\.laforet\.com\/agence-immobiliere\/[a-z0-9-]+\/louer\/[a-z0-9-]+\/maison-[a-z0-9-]+/g, 'https://www.laforet.com')
        .map(f => ({ ...champs(f.t), ...villeCp(f.t), url: f.url, photo: image(f.bloc, f.url), titre: 'Maison à louer' }))) },
  { nom: 'Foncia', site: 'https://fr.foncia.com',
    fiche: { max: 10, date: (h, url) => { // la page contient aussi les dates d'annonces voisines
      const ref = url.match(/(\d+)\.htm$/)[1], bloc = h.split(`/location/${ref}.&q;`)[1]?.split('/similar')[0];
      return bloc?.match(/datePublication&q;:&q;([^&]+)/)?.[1] ?? null;
    } }, lire: () => deux(d => pages(1,
      () => `https://fr.foncia.com/location/${d}/maison`,
      h => fiches(h, /\/location\/[a-z0-9-]+\/maison\/\d+\.htm/g, 'https://fr.foncia.com')
        .map(f => ({ ...champs(f.t), ...villeCp(f.t), url: f.url, photo: image(f.bloc, f.url), titre: f.t.match(/Location Maison [^|]*/)?.[0] }))), ['ille-et-vilaine-35', 'cotes-d-armor-22']) },
  { nom: 'Orpi', site: 'https://www.orpi.com', lire: () => pages(1,
      () => 'https://www.orpi.com/location-immobiliere-ille-et-vilaine/louer-maison/',
      h => fiches(h, /\/annonce-location-maison-[a-z0-9-]+\//g, 'https://www.orpi.com').map(f => {
        const ld = f.bloc.match(/"image":"([^"]+)"[\s\S]*?"price":([\d.]+)/);
        const fiche = h.slice(h.lastIndexOf(f.lien)); // le premier lien est dans les métadonnées, la fiche est plus bas
        return { ...champs(texte(fiche.slice(0, 6000))), pieces: capt(f.url, /-t(\d+)-/), ...dansUrl(f.url.replace(/.*-t\d+-/, '/')), url: f.url, prix: nombre(ld?.[2]), photo: ld?.[1], titre: 'Maison à louer' };
      })) },
  { nom: 'Kermarrec', site: 'https://www.kermarrec-habitation.fr', lire: () => pages(8,
      p => `https://www.kermarrec-habitation.fr/location/${p > 1 ? `page/${p}/` : ''}`,
      h => h.split(/<article\b/).slice(1).map(b => { // toutes les catégories sont mêlées ; on trie après la pagination
        const url = b.match(/https:\/\/www\.kermarrec-habitation\.fr\/location\/[a-z-]+\/[a-z0-9-]+\/bien-\d+\//)?.[0];
        return url && { ...champs(texte('<' + b)), ...dansUrl(url), url, photo: image(b, url), titre: 'Maison à louer' };
      }).filter(Boolean)).then(l => l.filter(a => a.url.includes('/location/maison/'))) },
  { nom: 'Notaires', site: 'https://www.immobilier.notaires.fr', lire: notaires },
  { nom: '123loger', site: 'https://www.123loger.com', minutes: 60, lire: () => parCommune(
      ['saint-gilles-35590', 'pace-35740', 'rennes-35000', 'le-rheu-35650', 'mordelles-35310', 'romille-35850', 'montfort-sur-meu-35160', 'montauban-de-bretagne-35360', 'bedee-35137', 'betton-35830', 'bruz-35170', 'melesse-35520'],
      c => `https://www.123loger.com/location/${c}/maison/`,
      h => fiches(h, /\/location\/[a-z0-9-]+-\d{5}\/maison\/[a-z0-9]+\//g, 'https://www.123loger.com')
        .map(f => ({ ...champs(f.t), ...dansUrl(f.url), url: f.url, photo: image(f.bloc, f.url), titre: f.t.match(/\| ([^|]+)/)?.[1] }))) },
  { nom: 'Century 21', site: 'https://www.century21.fr', minutes: 60, lire: () => parCommune(
      ['rennes', 'saint-gilles', 'pace', 'mordelles', 'saint-gregoire', 'montfort-sur-meu', 'betton', 'bruz', 'cesson-sevigne'],
      c => `https://www.century21.fr/annonces/location-maison/v-${c}/`,
      h => fiches(h, /\/trouver_logement\/detail\/\d+\//g, 'https://www.century21.fr')
        .map(f => ({ ...champs(f.t), ville: f.t.match(/\| ([^|]+?) \d\d \|/)?.[1], cp: null, url: f.url, photo: image(f.bloc, f.url), titre: 'Maison à louer', description: f.t.match(/charges comprises \| ([^|]{30,})/)?.[1] }))) },
  ...SOURCES_PLUS,
  // Lus dans les alertes e-mail de l'utilisateur, si une messagerie est connectée.
  ...[['leboncoin', 'https://www.leboncoin.fr'], ['PAP', 'https://www.pap.fr'], ['SeLoger', 'https://www.seloger.com']]
    .map(([nom, site]) => ({ nom, site, mail: true, minutes: 10, lire: () => lireSite(nom) })),
];

// Sites qui refusent la lecture automatique : on les ouvre soi-même, recherche déjà réglée quand c'est possible.
export const RACCOURCIS = [
  { nom: 'leboncoin', type: 'Particuliers et agences', url: 'https://www.leboncoin.fr/recherche?category=10&real_estate_type=1&locations=Saint-Gilles_35590__48.1539_-1.8244_5000_30000&sort=time&order=desc' },
  { nom: 'PAP', type: 'Particuliers', url: 'https://www.pap.fr/annonce/locations-maison-ille-et-vilaine-35-g399' },
  { nom: 'Entreparticuliers', type: 'Particuliers et agences', url: 'https://www.entreparticuliers.com/annonces-immobilieres/location/maison/ille-et-vilaine-35' },
  { nom: 'Facebook Marketplace', type: 'Particuliers', url: 'https://www.facebook.com/marketplace/rennes/propertyrentals' },
  { nom: 'SeLoger', type: 'Agences', url: 'https://www.seloger.com/immobilier/locations/immo-saint-gilles-35/bien-maison/' },
  { nom: 'Logic-Immo', type: 'Agences', url: 'https://www.logic-immo.com/' },
  { nom: 'Ouest-France Immo', type: 'Agences et particuliers', url: 'https://www.ouestfrance-immo.com/louer/maison/ille-et-vilaine-35/' },
  { nom: 'Figaro Immobilier', type: 'Agences', url: 'https://immobilier.lefigaro.fr/annonces/immobilier-location-maison-ille+et+vilaine.html' },
  { nom: 'Citya', type: 'Agence', url: 'https://www.citya.com/annonces/location/maison/ille-et-vilaine-35' },
  { nom: 'idealista', type: 'Agences et particuliers', url: 'https://www.idealista.fr/location-maisons/ille-et-vilaine/' },
  { nom: 'Trovit', type: 'Moteur de recherche', url: 'https://immo.trovit.fr/location-maison-ille-vilaine-35' },
  { nom: 'Gens de Confiance', type: 'Particuliers', url: 'https://gensdeconfiance.com/fr/s/immobilier/locations-immobilieres' },
  { nom: 'Vivastreet', type: 'Particuliers', url: 'https://www.vivastreet.com/immobilier-location/rennes-35000' },
  { nom: 'Pigeault', type: 'Agence', url: 'https://www.pigeaultimmobilier.com/location/maison/rennes/' },
  { nom: 'Cogir', type: 'Agence', url: 'https://www.cogir.fr/location' },
  { nom: 'Neotoa', type: 'Logement social', url: 'https://www.neotoa.fr/recherche/?projet=louer' },
  { nom: 'Espacil', type: 'Logement social', url: 'https://www.espacil.com/louer/biens-disponibles' },
  { nom: 'Zimo', type: 'Moteur de recherche', url: 'https://www.zimo.fr/annonces/immobilier/saint-gilles-35590' },
];
