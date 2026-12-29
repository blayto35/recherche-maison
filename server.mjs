import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { connecter, deconnecter } from './lib/messagerie.mjs';
import { actualiser, oublierMessagerie, vue } from './lib/annonces.mjs';
import { RACCOURCIS } from './lib/sources.mjs';

const PORT = Number(process.env.PORT) || 3535;
const ADRESSE = `http://localhost:${PORT}`;
const ouvrir = () => process.argv.includes('--ouvrir') && spawn('cmd', ['/c', 'start', '', ADRESSE], { detached: true, stdio: 'ignore' }).unref();
const page = new URL('./public/index.html', import.meta.url);

const serveur = http.createServer(async (req, res) => {
  const json = o => { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  // Refuse les requêtes venues d'autres sites ou d'un autre nom d'hôte.
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'" });
    res.end(fs.readFileSync(page));
  } else if (req.method === 'GET' && req.url === '/api/annonces') json({ ...vue(), raccourcis: RACCOURCIS });
  else if (req.method === 'POST' && req.url === '/api/actualiser' && req.headers['x-recherche'] === '1') { actualiser(true); json({ ok: true }); }
  else if (req.url === '/api/messagerie' && req.headers['x-recherche'] === '1' && ['POST', 'DELETE'].includes(req.method)) {
    try {
      if (req.method === 'DELETE') { deconnecter(); oublierMessagerie(); return json({ ok: true }); }
      let corps = '';
      for await (const m of req) { corps += m; if (corps.length > 5000) throw new Error('Demande trop longue.'); }
      const { adresse, motDePasse } = JSON.parse(corps);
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
