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

## Direction artistique

> **Règle d'or : nos typos, notre mood. Leur niveau de finition.** Le site doit être *très beau*. On s'inspire de deux sites qu'on aime pour la mise en scène, sans jamais copier leurs polices, leurs couleurs ni leurs images.

### Notre identité (non négociable)

- **Symbole du FestiVilar : le mur d'enceintes géantes** (référence : le film *Sirāt* d'Oliver Laxe). C'est l'image d'ouverture du site (`assets/desert.webp`) et le fil rouge visuel : il doit apparaître sur chaque page importante.
- **Mood** : désert, poussière, grain, soleil bas, typographie géante (inspiration *Sirāt* et *Mad Max*).
- **Typos du site** : Big Shoulders Display 900 (titres) et Saira Extra Condensed 700 (labels, boutons), déjà auto-hébergées dans `assets/`. Pour les affiches, la fiche `mdlwinterparty.md` cite Druk, Saira et Futura.
- **Couleurs** : encre `#19120e`, crème `#fff1cd`, orange feu `#fa6025`, rouge ciel `#b52f08` (variables CSS de `site.css`), cohérentes avec la charte des affiches (orange FV `#E8471F`, jaune FV `#FFB81C`).

### Inspirations

| Site | Ce qu'on aime | Ce qu'on en tire chez nous |
|---|---|---|
| [wildeweide.nl](https://wildeweide.nl) | Univers ludique et assumé : objets détourés qui flottent sur la page, curseur personnalisé, header avec la date à gauche, le nom au centre et un bouton « Kaarten » en pastille toujours visible, hero vidéo plein écran, ton joueur et chaleureux, cartes line-up (rôle, origine, bio drôle, liens d'écoute). | **Nos** objets détourés : enceintes, soleil, dunes, câbles jack, qui flottent ou défilent au scroll. Curseur en forme de petite enceinte (desktop seulement). Bouton Billetterie toujours visible. Cartes de groupes : lycée, style, bio courte, lien d'écoute. |
| [paradigmfestival.com](https://www.paradigmfestival.com) | Hero vidéo aux couleurs poussées, titre géant étiré, date au-dessus du titre, **line-up typographique** (noms énormes en capitales qui remplissent toute la largeur, « B2B » en petit entre deux noms), texture de grain sur fond sombre, minimalisme et un seul CTA « Tickets » encadré. | Line-up en **Big Shoulders géant** qui remplit la largeur, avec le lycée en petit à la place du « B2B ». Grain et poussière en surimpression sur les sections sombres. Hero : possibilité d'une courte vidéo en boucle (répétitions, balances) teintée orange désert. Un seul CTA principal : « Réserver ma place · 3 € ». |

### Pistes concrètes pour le front (par priorité)

1. **Line-up typographique géant** façon Paradigm dans `#programme`, alimenté par `artists` de `/api/featured`.
2. **Grain / poussière** en surimpression : SVG `feTurbulence` ou PNG léger dans `assets/`, `pointer-events:none`.
3. **Enceintes détourées** qui accompagnent le scroll (parallaxe légère) : notre version des objets de Wilde Weide.
4. **Header** : date à gauche, bouton Billetterie collant (*sticky*), lisible sur mobile.
5. **Hero vidéo** optionnelle (`<video muted loop playsinline>`, avec un poster qui reprend `desert.webp`), auto-hébergée et légère (moins de 3 Mo).
6. **Micro-interactions** : survols, apparition des titres au scroll, curseur enceinte.

### Garde-fous

- **Mobile d'abord** : le public, ce sont des lycéens sur téléphone. Le site doit charger vite en 4G : images en WebP/AVIF et lazy-load.
- **`prefers-reduced-motion`** respecté : aucune animation imposée.
- **CSP du back** : pas de script inline ni de CDN. Polices, vidéos et images doivent être auto-hébergées dans `assets/`.
- **On ne reprend pas** :
  - leurs polices, leurs couleurs, leurs images ou leurs vidéos (droits d'auteur) ;
  - la bannière cookies (on n'a aucun traceur, donc pas besoin) ;
  - le popup newsletter, qui gênerait la réservation.
- **La billetterie reste la priorité** jusqu'au 20/02/2027 : aucun effet ne doit gêner l'accès au bouton « Réserver ».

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
