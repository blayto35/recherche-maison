// Lit les alertes e-mail de leboncoin, PAP et SeLoger (lecture seule, ces expéditeurs uniquement).
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { parse } from 'node-html-parser';
import { champs, texte } from './outils-texte.mjs';
import { communeDansTexte } from './geo.mjs';

const FICHIER = new URL('../data/messagerie.json', import.meta.url);
export const JOURS = 21; // un e-mail ne dit pas quand l'annonce est retirée : on l'oublie après ce délai
export const SITES = {
  leboncoin: { domaine: 'leboncoin.fr', annonce: /leboncoin\.fr\/(?:ad\/[a-z_]+|vi|locations)\/(\d{6,})/i },
  PAP: { domaine: 'pap.fr', annonce: /pap\.fr\/annonces?\/[^?#"\s]*?r(\d{6,})/i },
  SeLoger: { domaine: 'seloger.com', annonce: /seloger\.com\/annonces\/[^?#"\s]*?(\d{6,})(?:\.htm)?/i },
};
const SERVEURS = { 'gmail.com': 'imap.gmail.com', 'googlemail.com': 'imap.gmail.com', 'orange.fr': 'imap.orange.fr', 'wanadoo.fr': 'imap.orange.fr', 'free.fr': 'imap.free.fr',
  'sfr.fr': 'imap.sfr.fr', 'laposte.net': 'imap.laposte.net', 'yahoo.fr': 'imap.mail.yahoo.com', 'yahoo.com': 'imap.mail.yahoo.com', 'icloud.com': 'imap.mail.me.com', 'bbox.fr': 'imap4.bbox.fr' };

// Chiffrement Windows (DPAPI) : le mot de passe n'est lisible que depuis cette session Windows.
function dpapi(sens, donnees) {
  return new Promise((ok, ko) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${sens}($b,$null,'CurrentUser'))`], { windowsHide: true });
    let s = ''; p.stdout.on('data', d => s += d); p.on('error', ko);
    p.on('close', c => c === 0 && s.trim() ? ok(Buffer.from(s.trim(), 'base64')) : ko(new Error('chiffrement Windows indisponible')));
    p.stdin.end(donnees.toString('base64'));
  });
}

let compte = null; // { adresse, serveur, secret }
let motDePasse = null, cache = new Map(), lecture = null;
export let bilan = {};
if (!process.env.EN_LIGNE) try { compte = JSON.parse(fs.readFileSync(FICHIER, 'utf8')); } catch {}
export const configuree = () => !!compte;
export const adresse = () => compte?.adresse ?? null;

function erreurLisible(e) {
  if (e.authenticationFailed) return new Error("adresse ou mot de passe refusé (pour Gmail, il faut un mot de passe d'application)");
  if (/ENOTFOUND|ECONN|ETIMEDOUT|timeout/i.test(`${e.code} ${e.message}`)) return new Error('messagerie injoignable');
  return new Error('messagerie : ' + e.message);
}
async function avecBoite(opt, action) {
  const c = new ImapFlow({ port: 993, secure: true, logger: false, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 60000, ...opt });
  c.on('error', () => {}); // l'échec est déjà remonté par la commande en cours
  try { await c.connect(); await c.mailboxOpen('INBOX', { readOnly: true }); return await action(c); }
  catch (e) { throw erreurLisible(e); }
  finally { try { await c.logout(); } catch { c.close(); } }
}

export async function connecter(mail, mdp) {
  mail = String(mail ?? '').trim().toLowerCase(); mdp = String(mdp ?? '');
  const domaine = mail.split('@')[1] ?? '';
  if (/^(outlook|hotmail|live|msn)\./.test(domaine)) throw new Error("Outlook et Hotmail n'acceptent plus ce type de connexion. Utilisez une adresse Gmail pour vos alertes.");
  const serveur = SERVEURS[domaine];
  if (!serveur) throw new Error('Messagerie non prise en charge. Utilisez Gmail, Orange, Free, SFR, La Poste, Yahoo ou iCloud.');
  if (serveur === 'imap.gmail.com') mdp = mdp.replace(/\s/g, '');
  if (!mdp) throw new Error('Mot de passe manquant.');
  await avecBoite({ host: serveur, auth: { user: mail, pass: mdp } }, async () => {});
  const secret = (await dpapi('Protect', Buffer.from(mdp, 'utf8'))).toString('base64');
  fs.writeFileSync(FICHIER, JSON.stringify({ adresse: mail, serveur, secret }));
  compte = { adresse: mail, serveur, secret }; motDePasse = mdp; cache = new Map(); bilan = {}; lecture = null;
}
export function deconnecter() { fs.rmSync(FICHIER, { force: true }); compte = motDePasse = lecture = null; cache = new Map(); bilan = {}; }

const deDomaine = (a, d) => { const h = (a ?? '').toLowerCase().split('@')[1] ?? ''; return h === d || h.endsWith('.' + d); };
const PRIX = /\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?\s*(?:€|euros?\b)/i;

// Extrait les annonces d'un e-mail : autour de chaque lien d'annonce (à défaut, de chaque loyer),
// on prend le plus petit bloc qui contient à la fois un lien, un loyer et une commune.
export function annoncesDuMail(site, html, date) {
  const { annonce } = SITES[site], doc = parse(html, { comment: false });
  const direct = a => { let h = a.getAttribute('href') ?? ''; try { h = decodeURIComponent(h); } catch {} return h.match(annonce); };
  const liens = doc.querySelectorAll('a[href]').filter(a => /^https:/i.test(a.getAttribute('href')));
  const parId = new Map();
  for (const a of liens) { const m = direct(a); if (m && !parId.has(m[1])) parId.set(m[1], { depart: a, url: 'https://www.' + m[0] }); }
  const ids = n => new Set((n.tagName === 'A' ? [n] : n.querySelectorAll('a[href]')).map(a => direct(a)?.[1]).filter(Boolean)).size;
  let departs = [...parId.entries()].map(([id, d]) => ({ id, ...d })), seul = n => ids(n) <= 1;
  if (!departs.length) {
    const feuilles = doc.querySelectorAll('*').filter(n => PRIX.test(n.text) && !n.childNodes.some(c => c.nodeType === 1 && PRIX.test(c.text)) && champs(texte(n.outerHTML)).prix);
    departs = feuilles.map(depart => ({ depart }));
    seul = n => feuilles.filter(f => { for (let p = f; p; p = p.parentNode) if (p === n) return true; return false; }).length <= 1;
  }
  const res = []; let horsZone = 0;
  for (const d of departs) {
    let bloc = null, lieu = null, c;
    for (const strict of [true, false]) {
      for (let n = d.depart; n && n !== doc && seul(n); n = n.parentNode) {
        const t = texte(n.outerHTML); c = champs(t);
        if (!c.prix || !(n.tagName === 'A' || n.querySelector('a[href]'))) continue;
        if ((lieu = communeDansTexte(t, strict))) { bloc = n; break; }
      }
      if (bloc) break;
    }
    if (!bloc) continue;
    if (lieu === 'hors zone') { horsZone++; continue; }
    // Photo et surface sont parfois dans la cellule voisine.
    const photoDe = n => n.querySelectorAll('img').find(i => /^https:/i.test(i.getAttribute('src') ?? '') && !/logo|pixel|track|spacer|icon|picto|\.gif/i.test(i.getAttribute('src'))
      && !(Number.parseInt(i.getAttribute('width')) < 80))?.getAttribute('src');
    let large = bloc;
    for (let i = 0; i < 3 && (!photoDe(large) || !champs(texte(large.outerHTML)).surface); i++) {
      const p = large.parentNode;
      if (!p || p === doc || p.tagName === 'BODY' || !seul(p)) break;
      large = p;
    }
    const t = texte(large.outerHTML), autres = champs(t);
    if (/appartement|studio|parking|garage à louer|bureau/i.test(t) && !/maison|villa|longère|pavillon/i.test(t)) { horsZone++; continue; }
    const lien = d.url ?? (bloc.tagName === 'A' ? bloc : bloc.querySelector('a[href^="https:"]'))?.getAttribute('href').replace(/&amp;/g, '&');
    if (!lien) continue;
    const morceaux = t.split('|').map(x => x.trim()).filter(x => x.length > 8 && !/€/.test(x));
    res.push({
      cle: `${site}:${d.id ?? [lieu.insee, c.prix, autres.surface ?? c.surface ?? '', autres.pieces ?? ''].join('-')}`,
      url: lien, ville: lieu.nom, cp: lieu.cp[0], ...autres, ...Object.fromEntries(Object.entries(c).filter(x => x[1])),
      photo: photoDe(large)?.replace(/&amp;/g, '&'), titre: 'Maison à louer', description: morceaux.sort((a, b) => b.length - a.length)[0] ?? '',
      publiee: date?.toISOString(), particulier: site === 'PAP' || (site === 'leboncoin' ? null : false), // null : inconnu
    });
  }
  return { annonces: res, horsZone };
}

export async function lireBoite(opt) {
  return avecBoite(opt, async c => {
    const depuis = new Date(Date.now() - JOURS * 864e5), sortie = {}, vus = new Set();
    for (const [site, { domaine }] of Object.entries(SITES)) {
      const uids = await c.search({ from: domaine, since: depuis }, { uid: true }) || [];
      const manquants = uids.slice(-300).filter(u => !cache.has(u));
      if (manquants.length) for await (const m of c.fetch(manquants.join(','), { uid: true, source: true }, { uid: true })) {
        const mail = await simpleParser(m.source, { skipImageLinks: true });
        const auth = [mail.headers.get('authentication-results')].flat().join(' ');
        // Un expéditeur usurpé ne doit pas pouvoir glisser un faux lien dans la liste.
        const fiable = deDomaine(mail.from?.value?.[0]?.address, domaine) && !/dmarc=fail/i.test(auth);
        cache.set(m.uid, fiable ? annoncesDuMail(site, mail.html || mail.textAsHtml || '', mail.date) : null);
      }
      const parCle = new Map(), b = { mails: 0, illisibles: 0 };
      for (const u of uids) {
        vus.add(u);
        const r = cache.get(u); if (!r) continue;
        b.mails++;
        if (!r.annonces.length && !r.horsZone) b.illisibles++;
        for (const a of r.annonces) { const avant = parCle.get(a.cle); parCle.set(a.cle, avant ? { ...a, url: avant.url, publiee: avant.publiee } : a); }
      }
      sortie[site] = [...parCle.values()]; bilan[site] = b;
    }
    for (const u of cache.keys()) if (!vus.has(u)) cache.delete(u);
    return sortie;
  });
}

// Les trois sources partagent une seule connexion.
export async function lireSite(site) {
  if (!lecture) {
    const l = lecture = (async () => {
      motDePasse ??= (await dpapi('Unprotect', Buffer.from(compte.secret, 'base64'))).toString('utf8');
      return lireBoite({ host: compte.serveur, auth: { user: compte.adresse, pass: motDePasse } });
    })();
    const fin = () => setTimeout(() => { if (lecture === l) lecture = null; }, 20000).unref();
    l.then(fin, fin);
  }
  return (await lecture)[site];
}
