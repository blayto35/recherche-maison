# Maisons à louer autour de Saint-Gilles

Double-cliquer sur `Lancer.bat`, puis laisser la fenêtre noire ouverte. Le site est sur http://localhost:3535.

- `lib/sources.mjs` et `lib/sources-plus.mjs` : lecture de chaque site et liste des raccourcis. `lib/lecture.mjs` contient leurs outils communs.
- `node outils/tester-sources.mjs [Nom]` : contrôle des sites. À lancer si un site affiche une erreur durable.
- `node outils/calculer-trajets.mjs` : recalcul des temps de trajet (sans trafic).
- `data/annonces.json` : annonces enregistrées.
- `lib/messagerie.mjs` : lecture des alertes e-mail (leboncoin, PAP, SeLoger). Le compte est dans `data/messagerie.json`, mot de passe chiffré par Windows.

## Version en ligne

https://blayto35.github.io/recherche-maison/

- `.github/workflows/publier.yml` relit les sites environ toutes les heures en journée et publie la page. Pour le lancer à la main : onglet Actions du dépôt, « Publier le site », Run workflow.
- `outils/publier.mjs` fabrique cette version dans `_site/`.
- Les alertes e-mail (leboncoin, PAP, SeLoger) n'existent que dans la version locale. `data/` n'est jamais envoyé sur GitHub.
- Les favoris et annonces masquées restent dans chaque navigateur.
