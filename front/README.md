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

> **Règle d'or : garder notre identité, avoir une DA et un site magnifiques.** On s'inspire de trois références, *Sirāt*, [wildeweide.nl](https://wildeweide.nl) et [paradigmfestival.com](https://www.paradigmfestival.com), et on ajoute **notre grain de sel** pour être nous. On ne copie jamais leurs polices, leurs couleurs ni leurs images.
>
> **On est un concert, pas une rave.**

### Notre identité (non négociable)

- **Symbole du FestiVilar : le mur d'enceintes géantes**, repris de *Sirāt* (Oliver Laxe). On garde **l'objet**, pas l'univers du film : ni désert post-apocalyptique, ni teknival, ni foule de silhouettes façon rave.
- **Mood** : la fiche `mdlwinterparty.md` le dit, « un concert, pas une rave ». C'est une soirée **conviviale et chaleureuse, un peu décalée**, une ambiance de festival d'hiver. Des groupes de lycéens jouent en live sur une vraie scène, devant leurs amis, leurs familles et le public local.
- **À éviter** :
  - l'ambiance sombre ou inquiétante ;
  - le désert et la poussière en décor principal ;
  - les codes techno/club (DJ, stroboscopes, rave).
- **Typos du site** : Big Shoulders Display 900 (titres) et Saira Extra Condensed 700 (labels, boutons), déjà auto-hébergées dans `assets/`.
- **Couleurs** : encre `#19120e`, crème `#fff1cd`, orange feu `#fa6025`, rouge `#b52f08` (variables CSS de `site.css`), cohérentes avec la charte des affiches (orange FV `#E8471F`, jaune FV `#FFB81C`). Ce sont des couleurs chaudes, mais au service d'une soirée conviviale, pas d'un désert.

> ⚠️ **Le front actuel est jugé trop « rave »** : l'image d'ouverture `desert.webp` montre une foule dans le désert devant un mur de son. Il faut garder les enceintes et changer le décor (voir les pistes ci-dessous).

### Inspirations

| Référence | Ce qu'on aime | Ce qu'on en tire chez nous |
|---|---|---|
| *Sirāt* (film d'Oliver Laxe) | **Le mur d'enceintes**, monumental et presque sacré. La lumière chaude et rasante, le grain de pellicule, les cadrages larges où l'humain est petit face au son. Le titre en typo énorme. | Les enceintes comme **symbole** et élément graphique récurrent : logo, séparateurs de sections, objets détourés. Une lumière chaude (orange FV) et un grain léger. Des titres monumentaux en Big Shoulders. **Sans** le désert post-apocalyptique ni le côté rave. |
| [wildeweide.nl](https://wildeweide.nl) | **Notre modèle de ton.** Un univers ludique, coloré et chaleureux : objets détourés qui flottent sur la page, curseur personnalisé, header avec la date à gauche, le nom au centre et un bouton « Kaarten » en pastille toujours visible. Le hero est une vidéo de concert, le ton est joueur. Les cartes line-up donnent le rôle, l'origine, une bio drôle et des liens d'écoute. | **Nos** objets détourés : enceintes, guitares, micros, câbles jack, bonnets et flocons (c'est une soirée d'hiver), qui flottent ou défilent au scroll. Curseur en forme de petite enceinte (desktop seulement). Bouton Billetterie toujours visible. Cartes de groupes : lycée, style, bio courte et drôle, lien d'écoute. |
| [paradigmfestival.com](https://www.paradigmfestival.com) | **La finition typographique** : titre géant étiré, date au-dessus du titre, line-up en noms énormes en capitales qui remplissent toute la largeur (avec « B2B » en petit), un seul CTA « Tickets » encadré. On ne reprend pas son côté club/techno. | Line-up en **Big Shoulders géant** qui remplit la largeur, avec le lycée en petit à la place du « B2B ». Date au-dessus du titre. Un seul CTA principal : « Réserver ma place · 3 € ». Un grain léger au maximum, sans effet « poussière ». |

### Notre grain de sel (ce qui nous rend uniques)

- **Les vraies photos du FestiVilar 1** (Drive en cours de constitution) : des lycéens sur scène, le public, les potes, la buvette. C'est la matière première n°1 du site et elle passe avant toute image générée. Un festival lycéen se raconte avec ses vrais visages (penser au droit à l'image, voir les garde-fous).
- **Le soleil FestiVilar** (`assets/sun.svg`) et l'orange et le jaune du logo.
- **Le ton lycéen décalé** : des textes drôles, des clins d'œil (« pense à ton retour avant de venir »), le tutoiement.
- **Le live** : des instruments, des groupes, une vraie scène. Les enceintes sont là pour un concert.
- **La saison** : pour la Winter Party, une touche d'hiver (bonnets, flocons, lumières chaudes dans le froid).

### Pistes concrètes pour le front (par priorité)

1. **Nouvelle image d'ouverture** : le mur d'enceintes dans un **contexte de concert**, sur une scène avec des lumières chaudes et des instruments, et éventuellement une touche d'hiver. On abandonne la foule dans le désert. Priorité aux **photos du FestiVilar 1** (traitées en lumière chaude et grain léger pour unifier), avec des enceintes détourées par-dessus.
2. **Galerie « FestiVilar 1 »** : un bandeau ou une mosaïque des meilleures photos, pour montrer que c'est réel et donner envie.
3. **Line-up typographique géant** façon Paradigm dans `#programme`, alimenté par `artists` de `/api/featured`.
4. **Enceintes et objets de concert détourés** qui accompagnent le scroll (parallaxe légère) : notre version des objets de Wilde Weide.
5. **Header** : date à gauche, bouton Billetterie collant (*sticky*), lisible sur mobile.
6. **Hero vidéo** optionnelle : courts extraits des **répétitions des groupes** (instruments, voix, pas de DJ), en `<video muted loop playsinline>` avec un poster, auto-hébergée et légère (moins de 3 Mo).
7. **Micro-interactions** joueuses : survols, apparition des titres au scroll, curseur enceinte.

### Garde-fous

- **On est un concert, pas une rave**, et ça passe aussi par les images, les vidéos et les textes.
- **Droit à l'image** : beaucoup de mineurs sur les photos du FestiVilar 1. Il faut une autorisation, ou ne publier que des photos où personne n'est identifiable sans accord (vue de dos, de loin, flou), et retirer toute photo sur simple demande. Avant publication, supprimer les métadonnées (EXIF, GPS) et compresser en WebP.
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
