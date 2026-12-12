# FestiVilar — Front

Site statique (HTML / CSS / JS vanilla) servi par le back Node.js (branche `back`).
Jusqu'au 20 février 2027, il sert d'abord à **prendre les inscriptions pour la MDL's Winter Party**.

| Page | Fichier | Données |
|---|---|---|
| `/home` | `home.html` | `/api/content/home` + `/api/featured` |
| `/reservation` | `reservation.html` | `/api/featured` → widget HelloAsso |
| `/about` | `about.html` | `/api/content/about` |
| 404 | `404.html` | — |

Le JS commun est `assets/site.js`. Les textes s'éditent dans l'admin du back (`/admin/` → Contenu) : chaque clé remplit l'élément `data-block="<clé>"`. Le contrat complet est dans le README du back, section « Contrat front / back ».

## Règles (CSP du back)

- Aucun `<script>` inline ni attribut `onclick="..."` : tout le JS va dans `assets/`.
- Les données s'affichent avec `textContent`, jamais `innerHTML`.
- Le widget HelloAsso est créé en JS (`booking()` dans `site.js`), car le snippet officiel contient un `onload` inline qui serait bloqué.

## Billetterie

- Asso : `maison-des-lyceens-du-lycee-jean-vilar`
- Formulaire : `mdl-s-winter-party`
- Lien direct : https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party
- Lien court du site, pour les affiches : `/billetterie` → `/reservation`

## Développer

```bash
node preview.mjs                 # aperçu sans back, données factices : http://127.0.0.1:3000/home
node check.cjs                   # test navigateur (Playwright + Chrome), serveur lancé
```

Avec les vraies données : lancer le back avec `FRONT_DIR` pointant sur ce dossier (voir le README du back).
