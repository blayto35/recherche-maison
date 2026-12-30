import http from 'node:http';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { connecter, deconnecter } from './lib/messagerie.mjs';
import { actualiser, importer, oublierMessagerie, vue } from './lib/annonces.mjs';
import { estSite } from './lib/import.mjs';
import { RACCOURCIS } from './lib/sources.mjs';

const PORT = Number(process.env.PORT) || 3535;
const ADRESSE = `http://localhost:${PORT}`;
const ouvrir = () => process.argv.includes('--ouvrir') && spawn('cmd', ['/c', 'start', '', ADRESSE], { detached: true, stdio: 'ignore' }).unref();
const page = new URL('./public/index.html', import.meta.url);

// Clé portée par le bouton d'envoi : sans elle, n'importe quel site pourrait envoyer de fausses annonces.
const fichierCle = new URL('./data/cle-import.txt', import.meta.url);
fs.mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
if (!fs.existsSync(fichierCle)) fs.writeFileSync(fichierCle, randomBytes(16).toString('hex'));
const cleImport = fs.readFileSync(fichierCle, 'utf8').trim();
async function lireCorps(req, max) {
  const m = []; let n = 0;
  for await (const b of req) { m.push(b); if ((n += b.length) > max) throw new Error('Demande trop longue.'); }
  return JSON.parse(Buffer.concat(m).toString('utf8'));
}

const serveur = http.createServer(async (req, res) => {
  const json = o => { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  // Refuse les requêtes venues d'autres sites ou d'un autre nom d'hôte.
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'" });
    res.end(fs.readFileSync(page));
  } else if (req.method === 'GET' && req.url === '/api/annonces') json({ ...vue(), raccourcis: RACCOURCIS, cleImport });
  else if (req.method === 'POST' && req.url === '/api/importer' && req.headers['x-recherche'] === '1') {
    try {
      const { cle, site, annonces } = await lireCorps(req, 1e6);
      if (cle !== cleImport) throw new Error("ce bouton n'est plus valable, installez-le à nouveau");
      if (!estSite(site) || !Array.isArray(annonces) || annonces.length > 200) throw new Error('contenu inattendu');
      json(importer(annonces, site));
    } catch (e) { json({ erreur: e.message }); }
  }
  else if (req.method === 'POST' && req.url === '/api/actualiser' && req.headers['x-recherche'] === '1') { actualiser(true); json({ ok: true }); }
  else if (req.url === '/api/messagerie' && req.headers['x-recherche'] === '1' && ['POST', 'DELETE'].includes(req.method)) {
    try {
      if (req.method === 'DELETE') { deconnecter(); oublierMessagerie(); return json({ ok: true }); }
      const { adresse, motDePasse } = await lireCorps(req, 5000);
      await connecter(adresse, motDePasse);
      oublierMessagerie(); actualiser();
      json({ ok: true });
    } catch (e) { json({ erreur: e.message }); }
  } else res.writeHead(404).end();
});

serveur.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Le site tourne déjà : ${ADRESSE}`);
  ouvrir();
});
serveur.listen(PORT, '127.0.0.1', () => {
  console.log(`Recherche de maison : ${ADRESSE}\nLaissez cette fenêtre ouverte. Fermez-la pour arrêter.`);
  actualiser();
  setInterval(() => actualiser(), 60000);
  ouvrir();
});
