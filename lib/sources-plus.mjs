// Portails, réseaux et agences ajoutés en complément. Même format d'annonce que sources.mjs.
// Seules des pages que le robots.txt de chaque site laisse libres sont lues.
import { capt, champs, decoder, nombre, texte } from './outils-texte.mjs';
import { communeDansTexte } from './geo.mjs';
import { cartes, dansUrl, deux, fiches, image, jma, lire, pages, parCommune, pause, villeCp } from './lecture.mjs';

const TROIS = ['ille-et-vilaine-35', 'cotes-d-armor-22', 'morbihan-56'];
const MAISON = 'Maison à louer';
const longue = t => t.split('|').map(x => x.trim()).filter(x => x.length > 30).join(' ');
const slug = s => s?.replaceAll('-', ' ');
const cpVille = t => { const m = t.match(/\b(\d{5}),? ([A-ZÀ-Ý][\p{L}'’\- ]+)/u); return { cp: m?.[1], ville: m?.[2].trim() }; };

const donnees = h => [...h.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)].flatMap(m => { try { return [JSON.parse(m[1])].flat(); } catch { return []; } });

async function noovimo() {
  const tout = new Map();
  let url = 'https://www.noovimo.fr/bien-a-louer';
  for (let p = 0; url && p < 8; p++) { // liste nationale ; le lien « page suivante » change de nom à chaque refonte
    if (p) await pause(1500);
    const h = await (await lire(url)).text(), avant = tout.size;
    for (const f of fiches(h, /\/bien-a-louer\/\d+-maison[a-z0-9-]+/g, url)) {
      const m = f.t.match(/\| ([^|]+) \| , \| (\d{5}) \| ([\d., ]+) \| €/), d = f.t.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/);
      if (m) tout.set(f.url, { url: f.url, ville: m[1], cp: m[2], prix: nombre(m[3]), pieces: capt(f.t, /(\d+) \| pièces/), chambres: capt(f.t, /(\d+) \| Chambres/), surface: capt(f.t, /([\d.]+) \| m²/),
        photo: image(f.bloc, f.url, /<img\b[^>]*?\ssrc="([^"]+-photo_[^"]+)"/g), titre: f.t.match(/maison\/villa \| ([^|]+)/)?.[1] ?? MAISON, publiee: d && `${d[3]}-${d[1].padStart(2, '0')}-${d[2].padStart(2, '0')}` });
    }
    const suite = [...h.matchAll(/href="(\?[a-z0-9]+_page=(\d+))"[^>]*aria-label="Next Page"/g)].map(m => m[1]).at(-1);
    url = suite && (tout.size > avant || !p) ? new URL(suite, 'https://www.noovimo.fr/bien-a-louer').href : null;
  }
  return [...tout.values()];
}

// Nestoria relaie idealista. Ses fiches n'ont pas d'adresse stable : le lien mène à la liste de la commune.
const nestoria = () => parCommune(
  ['rennes', 'montfort-sur-meu', 'mordelles', 'le-rheu', 'pace_ille-et-vilaine', 'betton', 'bruz', 'melesse', 'romille', 'montauban-de-bretagne', 'bedee', 'breal-sous-montfort', 'guichen', 'cesson-sevigne', 'liffre', 'tinteniac', 'ille-et-vilaine'],
  c => `https://www.nestoria.fr/${c}/maison/location`,
  h => {
    const page = h.match(/rel="canonical" href="([^"]+)"/)?.[1] ?? 'https://www.nestoria.fr/ille-et-vilaine/maison/location';
    return h.split('<article class="property-snippet').slice(1).map(b => {
      if (b.match(/source-name">([^<]*)/)?.[1] !== 'idealista') return null;
      const id = b.match(/data-retis-id="([^"]+)"/)?.[1], t = texte('<' + b), titre = decoder(b.match(/property-title">([^<]*)/)?.[1] ?? ''), description = decoder(b.match(/property-description-full">([^<]*)/)?.[1] ?? '');
      const lieu = communeDansTexte(`${titre.split(',').at(-1)} | ${description}`);
      return id && lieu?.cp && { ...champs(t), cle: 'nestoria:' + id, url: `${page}#${id}`, ville: lieu.nom, cp: lieu.cp[0], photo: b.match(/<img[^>]*src="([^"]+)"/)?.[1], titre, description, particulier: null };
    }).filter(Boolean);
  });

export const SOURCES_PLUS = [
  // Même groupe que leboncoin, dont il reprend les annonces professionnelles.
  { nom: 'AVendreALouer', site: 'https://www.avendrealouer.fr', minutes: 60, lire: () => deux(([d, n]) => pages(16,
      p => `https://www.avendrealouer.fr/location/maison/${d}/loc-3-${n}${p > 1 ? '?page=' + p : ''}`,
      h => cartes(h, '<article', /\/location\/maison\/[a-z0-9/-]+\/fd-\d+/, 'https://www.avendrealouer.fr').map(f => {
        const img = f.bloc.match(/_next\/image\?url=([^&"]+)/)?.[1];
        return { ...champs(f.t), ...dansUrl(f.url.replace(/.*\/(?=[^/]+\/loc-)/, '/')), url: f.url, photo: img && decodeURIComponent(img), titre: MAISON, description: longue(f.t), particulier: false };
      })), [['ille-et-vilaine', 35], ['cotes-d-armor', 22]]) },
  { nom: 'Locamoi', site: 'https://locamoi.fr', minutes: 60, lire: () => deux(d => pages(12,
      p => `https://locamoi.fr/location/maison/${d}${p > 1 ? '?page=' + p : ''}`,
      h => donnees(h).flatMap(j => j.itemListElement ?? j.mainEntity?.itemListElement ?? []).filter(e => e.item?.offers).map(({ item: i }) => {
        const o = i.offers.itemOffered ?? {}, adr = o.address ?? {};
        return { url: i.url, ville: adr.addressLocality, cp: adr.streetAddress?.match(/\b(\d{5})\b/)?.[1], prix: nombre(i.offers.price), surface: nombre(o.floorSize?.value), pieces: null, chambres: null, // le site confond pièces et chambres
         
          photo: [i.image].flat()[0], titre: i.name, description: i.description, publiee: i.offers.validFrom, particulier: null };
      })), ['ille-et-vilaine', 'cotes-d-armor']) },
  { nom: 'FNAIM', site: 'https://www.fnaim.fr', minutes: 60, lire: () => pages(12,
      p => `https://www.fnaim.fr/liste-annonces-immobilieres/18-location-maison-bretagne${p > 1 ? '-page-' + p : ''}.htm`,
      h => fiches(h, /\/annonce-immobiliere\/\d+\/18-[a-z0-9-]+\.htm/g, 'https://www.fnaim.fr').map(f => {
        const m = f.t.match(/m² ([^|]+?) (\d{5}) \|/);
        return { ...champs(f.t), ville: m?.[1], cp: m?.[2], url: f.url, photo: image(f.bloc, f.url), titre: MAISON, description: longue(f.t) };
      })) },
  { nom: 'Square Habitat', site: 'https://www.squarehabitat.fr', lire: () => deux(d => pages(6,
      p => `https://www.squarehabitat.fr/annonces/location/bien/maison/immobilier/bretagne/${d}${p > 1 ? '?page=' + p : ''}`,
      h => cartes(h, 'class="card-top-img"', /\/square-habitat-[a-z-]+\/annonces\/biens\/location\/maison\/[a-z0-9-]+\/[0-9a-f-]{36}/, 'https://www.squarehabitat.fr').map(f => {

        return { ...champs(f.t), ...villeCp(f.t), surface: capt(f.bloc, /alt="[^"]*?([\d.]+)m²/), prix: capt(f.t, /\(par mois\) \| ([\d ]+(?:[.,]\d+)?)/), url: f.url, photo: image(f.bloc, f.url, /\ssitemap-src="([^"]+)"/g), titre: MAISON, description: f.t.match(/\| cc \| ([^|]+)/)?.[1] ?? '' };
      })), TROIS) },
  { nom: 'Nestoria (idealista)', site: 'https://www.nestoria.fr', minutes: 120, lire: nestoria },
  { nom: 'iad France', site: 'https://www.iadfrance.fr', fiche: { max: 10, date: h => jma(h.match(/"validFrom":"(\d\d\/\d\d\/20\d\d)"/)?.[1]) }, lire: () => deux(d => pages(2,
      p => `https://www.iadfrance.fr/annonces/${d}/location/maison${p > 1 ? '?page=' + p : ''}`,
      h => cartes(h, '<article', /\/annonce\/maison-location[a-z0-9-]+\/r\d+/, 'https://www.iadfrance.fr')
        .map(f => ({ ...champs(f.t), ...villeCp(f.t.replace(/Maison à /, '| ')), url: f.url, photo: image(f.bloc, f.url, /\ssrc="([^"]+\/(?:property|photos)\/[^"]+)"/g), titre: MAISON }))), TROIS) },
  { nom: 'Nestenn', site: 'https://nestenn.com', lire: () => deux(d => pages(1,
      () => `https://nestenn.com/location/maison/${d}`,
      h => fiches(h, /(?<=href=")(?:https:\/\/nestenn\.com\/)?[a-z0-9-]+-ref-\d+/g, 'https://nestenn.com/').map(f => ({ ...champs(f.t), ...cpVille(f.t), url: f.url, photo: image(f.bloc, f.url, /data-lazy-bg="url\('([^']+)'/g), titre: MAISON }))), TROIS) },
  { nom: "L'Adresse", site: 'https://www.ladresse.com', lire: () => pages(6,
      p => `https://www.ladresse.com/recherche/location/maison/bretagne${p > 1 ? '?page=' + p : ''}`,
      h => fiches(h, /\/annonce\/location\/maison\/[a-z0-9-]+\/\d+/g, 'https://www.ladresse.com').map(f => ({ ...champs(f.t), ...dansUrl(f.url), url: f.url, photo: image(f.bloc, f.url), titre: MAISON }))) },
  { nom: 'Noovimo', site: 'https://www.noovimo.fr', minutes: 60, lire: noovimo },
  { nom: 'Arthurimmo', site: 'https://www.arthurimmo.com', minutes: 60, lire: () => deux(d => pages(1,
      () => `https://www.arthurimmo.com/recherche,basic.htm?transactions=louer&localization=${d}&types=maison`,
      h => fiches(h, /https:\/\/www\.arthurimmo\.com\/annonces\/location\/maison\/[a-z0-9-]+\/\d+\.htm/g, 'https://www.arthurimmo.com').map(f => ({ ...champs(f.t), ...dansUrl(f.url), url: f.url, photo: decoder(h.match(new RegExp(`https://media\\.studio-net\\.fr/biens/${f.url.match(/(\d+)\.htm/)[1]}/[^"'\\s)]+`))?.[0] ?? ''), titre: MAISON, description: f.t.match(/\| Réf : [^|]+\| ([^|]+)/)?.[1] }))), ['Ille-et-Vilaine', 'Bretagne']) },
  { nom: 'La Française Immobilière', site: 'https://www.la-francaise-immobiliere.fr',
    // Le 10/11/2026 est le jour où le site a été refait : ce n'est pas une date d'annonce.
    fiche: { max: 10, date: h => { const d = h.match(/"datePublished":"([^"]+)"/)?.[1]; return d > '2026-11-11' ? d : null; } }, lire: () => pages(6,
      p => `https://www.la-francaise-immobiliere.fr/location/maison/${p > 1 ? `page/${p}/` : ''}`,
      h => fiches(h, /https:\/\/www\.la-francaise-immobiliere\.fr\/location\/location-maison-[a-z0-9-]+\//g, 'https://www.la-francaise-immobiliere.fr')
        .map(f => ({ ...champs(f.t), ville: slug(f.url.match(/-t\d+-([a-z-]+)-\d+\/$/)?.[1]), cp: null, pieces: capt(f.url, /-t(\d+)-/), url: f.url, photo: image(f.bloc, f.url), titre: MAISON, louee: /déjà louée/i.test(f.bloc) }))).then(l => l.filter(a => !a.louee)) },
  { nom: 'Guenno', site: 'https://www.guenno.com', lire: () => pages(1,
      () => 'https://www.guenno.com/biens/location/maison',
      h => cartes(h, '<article', /https:\/\/www\.guenno\.com\/biens\/location\/maison\/[a-z0-9-]+\/T?\d*\/\d+/, 'https://www.guenno.com')
        .map(f => ({ ...champs(f.t), surface: capt(f.t, /([\d.,]+) M2/i), pieces: capt(f.url, /\/T(\d+)\//), ville: slug(f.url.split('/maison/')[1].split('/')[0]), cp: null, url: f.url, photo: image(f.bloc, f.url, /data-background-image="([^"]+)"/g), titre: MAISON }))) },
  { nom: 'Cabinet Chateaubriand', site: 'https://www.cabinetchateaubriand.com', lire: () => pages(1,
      () => 'https://www.cabinetchateaubriand.com/annonces-location/',
      h => fiches(h, /https:\/\/www\.cabinetchateaubriand\.com\/bien\/maison-location-[a-z0-9-]+\//g, 'https://www.cabinetchateaubriand.com').map(f => {
        const m = f.url.match(/-location-(\d{5})-([a-z-]+?)-ref/);
        return { ...champs(f.t), surface: capt(f.t, /([\d.,]+) m2/), pieces: capt(f.t, /(\d+) pièce/), prix: capt(f.t, /([\d ]+)€/), cp: m?.[1], ville: slug(m?.[2]), url: f.url, photo: image(f.bloc, f.url, /src="(https:[^"]+\/uploads\/[^"]+)"/g), titre: MAISON };
      })) },
  { nom: 'Ineo Habitat', site: 'https://www.ineohabitat.com', lire: () => pages(6,
      p => `https://www.ineohabitat.com/location${p > 1 ? '?page=' + (p - 1) : ''}`,
      h => fiches(h, /\/location\/[a-z-]+\/[a-z-]+\/louer-[a-z0-9-]+/g, 'https://www.ineohabitat.com')
        .map(f => ({ ...champs(f.t), surface: capt(f.url, /-(\d+)-m2/), ville: slug(f.url.split('/')[4]), cp: null, url: f.url, titre: MAISON,
          photo: decoder([...h.matchAll(/src="([^"]+\/immobilier\/photos\/[^"]+)"/g)].find(m => m[1].includes('ref-' + f.url.match(/-ref-(\d+)/)?.[1]))?.[1] ?? '') }))).then(l => l.filter(a => a.url.includes('/maison/'))) },
  { nom: 'CIMM', site: 'https://cimm.com', minutes: 60, lire: () => pages(8,
      p => `https://cimm.com/search?operation=location&type=maison&country=FR${p > 1 ? '&page=' + p : ''}`,
      h => fiches(h, /https:\/\/cimm\.com\/bien\/[a-z0-9-]+-p\d+/g, 'https://cimm.com').map(f => ({ ...champs(f.t), ...cpVille(f.t), url: f.url, photo: image(f.bloc, f.url), titre: MAISON }))) },
  { nom: 'RepImmo', site: 'https://www.repimmo.com', minutes: 60, fiche: { max: 10, date: h => h.match(/"datePosted":\s*"(\d{4}-\d\d-\d\d)/)?.[1] ?? null }, lire: () => pages(1,
      () => 'https://www.repimmo.com/annonces-immobilieres-gratuites-bretagne/location-maison-ille-et-vilaine-35/',
      h => fiches(h, /\/petite_annonces_immobiliere\/\d+\/maison-location-[a-z0-9-]+\.php/g, 'https://www.repimmo.com')
        .map(f => ({ prix: champs(f.t).prix, surface: capt(f.t, /pi.ces (\d+) m/), pieces: capt(f.t, /(\d+) pi.ces/), chambres: champs(f.t).chambres, ville: slug(f.url.match(/maison-location-([a-z-]+)-\d+\.php/)?.[1]), cp: null, url: f.url, photo: image(f.bloc, f.url, /src="(\/upload\/[^"]+)"/g), titre: MAISON }))) },
];
