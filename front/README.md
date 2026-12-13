# FestiVilar — Front

Site statique (HTML / CSS / JS vanilla) servi par le back Node.js (branche `back`).
Jusqu'au 20 février 2027, il sert d'abord à **prendre les inscriptions pour la MDL's Winter Party**.

| Page | Fichier | Données |
|---|---|---|
| `/home` | `home.html` | `/api/content/home` + `/api/featured` |
| `/reservation` | `reservation.html` | `/api/featured` → widget HelloAsso |
| `/about` | `about.html` | `/api/content/about` |
| 404 | `404.html` | — |

Le JS commun est `assets/site.js`.

**Médias** (`assets/`) :
- `logo.svg` : le logo « égaliseur solaire » (les rayons du soleil sont des barres d'égaliseur autour d'un haut-parleur). `favicon.svg` est sa version onglet, sur une pastille encre lisible en mode clair comme en sombre.
- `img/hero-concert.webp` (ordinateur) et `img/hero-concert-mobile.webp` (mobile) : les photos d'ouverture du FV1.
- Vidéo du hero en boucle muette, décorative, sans commandes visibles. En portrait, MP4 mobile en priorité (~2,6 Mo). En paysage, WebM en priorité (~4,9 Mo). La photo reste visible en cas de réduction des animations, d’économie de données, de réseau 2G ou de refus de lecture automatique.
- `img/fv1-*.webp`, `final-sur-scene.webp`, `nuit-*.webp` : les photos des galeries et des bandeaux.
- Toutes les images sont en WebP, **sans métadonnées** (ni EXIF ni GPS).

**Page À propos** : les blocs `title`, `tagline`, `story` (version courte), `story_long` et `history` (dans le dépliant « Le projet en détail »), `organisation` et `contact` s'éditent dans l'admin. Les chiffres clés et l'équipe sont écrits en dur dans `about.html`. Les textes s'éditent dans l'admin du back (`/admin/` → Contenu) : chaque clé remplit l'élément `data-block="<clé>"`. Le contrat complet est dans le README du back, section « Contrat front / back ».

## Direction artistique

> **Le front actuel plaît vraiment : on garde sa structure, ses typos, sa mise en page et sa palette.** Le seul reproche, c'est qu'il fait **un peu trop « rave »**. On corrige ça avec le minimum de changements, sans le transformer en copie de nos inspirations.
>
> **On est un concert, pas une rave.**

### Notre identité (non négociable)

- **Symbole du FestiVilar : le mur d'enceintes géantes**, repris de *Sirāt* (Oliver Laxe). On garde **l'objet**, pas l'univers du film : ni désert post-apocalyptique, ni teknival, ni foule anonyme façon rave.
- **Mood** : comme le dit la fiche `mdlwinterparty.md`, « un concert, pas une rave ». Une soirée conviviale et chaleureuse, un peu décalée, ambiance festival d'hiver, avec des groupes lycéens en live devant leurs amis et leurs familles.
- **Typos** : Big Shoulders Display 900 (titres) et Saira Extra Condensed 700 (labels, boutons), auto-hébergées dans `assets/`.
- **Couleurs** (variables de `site.css`) : encre `#19120e`, crème `#fff1cd`, orange feu `#fa6025` et rouge `#b52f08`, cohérentes avec la charte des affiches (orange FV `#E8471F`, jaune FV `#FFB81C`).

### Fait (branche `front-gab`) : vraie photo du FestiVilar 1 en ouverture

C'est ce qui donne le plus le côté rave aujourd'hui : `desert.webp` montre une foule anonyme dans un désert poussiéreux qui marche vers un mur de son. **Ce seul changement fait environ 70 % du résultat.**

- **Desktop : photo #243**, la foule face à la scène à l'heure bleue, avec la fumée dorée et les colonnes d'enceintes. Elle garde le côté monumental et la lumière chaude, mais on voit une vraie scène, un vrai public, un vrai lieu.
- **Mobile : photo #179**, verticale, mains levées.
- **Rester dans la palette** : un léger étalonnage chaud (orange et encre) en CSS, avec un dégradé par-dessus, comme le fait déjà `.poster:after`.
- **Le mur d'enceintes reste, mais en symbole** : le logo (proposition « Mur de Sirāt » dans `design/logo-enceinte/` de la branche `back`) et d'éventuels séparateurs de sections. Il ne revient plus en photo.
- **Les photos sont dans le Drive** : « Photos » → « ⭐ Sélection site FestiVilar » → `1_Hero`. À exporter en WebP, sans métadonnées (EXIF, GPS), en 2048 px maximum.

### Inspirations : le niveau de finition, pas la forme

| Référence | Ce qu'on en garde | Ce qu'on **ne** reprend **pas** |
|---|---|---|
| *Sirāt* (film d'Oliver Laxe) | Le mur d'enceintes comme symbole, la lumière chaude, les titres monumentaux | Le désert post-apocalyptique, le côté rave |
| [wildeweide.nl](https://wildeweide.nl) | Le **ton** : chaleureux, ludique, drôle dans les textes. Un bouton Billetterie toujours facile à trouver. | Les objets détourés qui flottent ou défilent à l'écran, le curseur personnalisé, les animations décoratives |
| [paradigmfestival.com](https://www.paradigmfestival.com) | Le soin typographique, un seul appel à l'action clair (« Réserver ») | Le côté club/techno, les visuels saturés |

### Pistes secondaires (légères, si besoin)

Rien d'obligatoire. Elles complètent le changement d'image sans toucher à la structure :

1. Des photos des musiciens dans `#programme` (lycée, style) dès que le line-up est connu.
2. Une ou deux sections passées de l'encre au crème, et le jaune FV `#FFB81C` en petit accent.
3. Des mots de concert : « groupes », « en live », « ordre de passage », « buvette ».

### Garde-fous

- **Ne pas dénaturer le front** : pas d'objets qui volent, pas de parallaxe décorative, pas de curseur personnalisé, pas d'effets ajoutés « pour faire comme » les sites d'inspiration.
- **Pas de codes rave** : pas de stroboscopes, de glitch, de lasers, de néons verts ou violets. Les vidéos V7, V19, V21 et V48 du FV1 en contiennent : à éviter dans le hero.
- **Mobile d'abord** : le public, ce sont des lycéens sur téléphone. Le site doit charger vite en 4G : images en WebP et lazy-load.
- **`prefers-reduced-motion`** respecté.
- **CSP du back** : pas de script inline ni de CDN. Tout est auto-hébergé dans `assets/`.
- **Droit à l'image** : les autorisations sont en place pour le FV1. Avant publication, retirer les métadonnées (EXIF, GPS).
- **La billetterie reste la priorité** jusqu'au 20/02/2027.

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
