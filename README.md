# FestiVilar — Back-end

API Node.js du site du **FestiVilar**. Elle a trois rôles :

1. **Présenter le festival** : le contenu de `/home` et `/about` est servi par l'API et s'édite depuis un back-office.
2. **Gérer la billetterie** via HelloAsso, avec un widget intégré sur `/reservation` et des e-billets à QR code.
3. **Savoir combien de personnes viendront** à la MDL's Winter Party, le concert de teasing (et aux prochains événements), grâce à la synchro des commandes HelloAsso.

> **Priorité jusqu'au samedi 20 février 2027 : la [MDL's Winter Party](#mdls-winter-party-priorité-actuelle).** Le site sert d'abord à **prendre les inscriptions** et à savoir combien de personnes viendront. `/home` et `/reservation` mettent la soirée en avant via `GET /api/featured`.

> Branches : `back` pour ce code, `front` pour le front (HTML/CSS/JS vanilla), `main` pour les releases.
>
> **Sur `main` (monorepo prêt à déployer)** : le back est à la racine et le front dans `front/` (via `git subtree`). Un `git clone` suivi de `docker compose up -d` suffit. Pour publier une nouvelle version :
>
> ```bash
> git checkout main
> git merge origin/back                                  # le back
> git subtree pull --prefix=front origin front -m "release: front"   # le front
> git push origin main
> ```

---

## Sommaire

- [Démarrage rapide](#démarrage-rapide)
- [Architecture](#architecture)
- [Arborescence](#arborescence)
- [Routes](#routes)
- [Direction artistique (front)](#direction-artistique-front)
- [Contrat front / back](#contrat-front--back)
- [HelloAsso](#helloasso)
- [Back-office](#back-office)
- [Sécurité](#sécurité)
- [RGPD](#rgpd)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Tests](#tests)
- [Déploiement (VPS)](#déploiement-vps)
- [Domaine et emails](#domaine-et-emails)
- [Roadmap](#roadmap)

---

## Démarrage rapide

Prérequis : **Node.js ≥ 22.9**.

```bash
git clone https://github.com/gabriel84-py/FestiVilar.git
cd FestiVilar
git checkout back                # sur main, le front est déjà dans front/ : sauter le worktree plus bas
npm install

cp .env.example .env
npm run hash-password            # colle la ligne ADMIN_PASSWORD_HASH='...' dans .env

git worktree add front origin/front   # le front, servi par le back (inutile sur main)

npm run dev                      # http://localhost:3000/home   ·   admin : http://localhost:3000/admin
```

Au démarrage, le serveur applique les migrations et crée l'événement `winter-party` (**publié**, lié au formulaire HelloAsso `mdl-s-winter-party`) avec les textes de départ. Sans clés HelloAsso, tout fonctionne sauf la synchro.

---

## MDL's Winter Party (priorité actuelle)

Infos complètes : `mdlwinterparty.md` (branche `main`). Ce que le back en reprend :

| Champ | Valeur en base (modifiable dans l'admin) |
|---|---|
| Slug | `winter-party` |
| Titre | MDL's Winter Party - by FestiVilar |
| Date | samedi 20 février 2027, 19h - minuit (`2027-02-20T19:00:00+01:00` → `2027-02-21T00:00:00+01:00`) |
| Ouverture des portes | à compléter (conseil de la fiche : 18h45) |
| Lieu | Salle des fêtes Eugène Lacroix, 10 avenue Jean Moulin, 30390 Aramon |
| Tarif | 3 € |
| Jauge | à compléter (à vérifier auprès de la mairie) : sert au taux de remplissage dans l'admin |
| HelloAsso | asso `maison-des-lyceens-du-lycee-jean-vilar`, formulaire `Event` / `mdl-s-winter-party` |

**Ce que fait le site jusqu'à la soirée :**

1. **`/home` pousse à réserver.** `GET /api/featured` renvoie la soirée (date, lieu, tarif, URLs HelloAsso, `bookingOpen: true`). Le front affiche le bouton « Réserver ma place » et le compte à rebours.
2. **`/reservation` affiche le widget HelloAsso** de la soirée (même endpoint).
3. **Lien court pour les affiches et les stories** : `festivilar.fr/billetterie` (ou `/billets`) redirige vers `/reservation`.
4. **Admin, tableau de bord** : la soirée est épinglée en haut, avec le nombre d'inscrits, J-x, `+N` sur 24 h et 7 jours, la jauge et un graphe des inscriptions par jour. Ça permet de voir si la com marche (annonce à J-6 semaines, billetterie à J-5, rappel à J-3...).
5. **Après le 21/02/2027 à 00h** : la soirée passe en `past`, `bookingOpen` devient `false` et `/api/featured` passe au prochain événement publié (ou `null`). Le front retombe alors sur la présentation du festival, sans redéploiement.

> ⚠️ Le formulaire est sur HelloAsso **prod**. Pour compter les inscrits, il faut `HELLOASSO_API_URL=https://api.helloasso.com` et les clés API **prod** de la MDL dans `.env`. Avec des clés sandbox, la synchro de ce formulaire échoue (introuvable) : c'est normal.

---

## Architecture

```
                         ┌──────────────────────── VPS ────────────────────────┐
 Navigateur ──HTTPS──►  Caddy (TLS auto, reverse proxy)                        │
                         │        ▼                                            │
                         │   Express (Node.js)                                 │
                         │    ├── /, /home, /about, /reservation → front statique
                         │    ├── /api/*            → API publique (lecture)    │
                         │    ├── /admin, /admin/api/* → back-office protégé    │
                         │    └── /webhooks/helloasso/:secret ◄──────┐         │
                         │        ▼                                  │         │
                         │     SQLite (data/festivilar.db)           │         │
                         │        ▲  resynchro toutes les 15 min     │         │
                         └────────┼──────────────────────────────────┼─────────┘
                                  ▼                                  │
                           API HelloAsso v5  ────── webhook ─────────┘
                                  ▲
 /reservation ── iframe widget ───┘   (le paiement ne transite jamais par notre serveur)
```

**Principes :**

- **Un seul process Node** sert le front, l'API et l'admin : même origine, donc pas de CORS à gérer.
- **HelloAsso est la source de vérité** pour les paiements et les billets. On garde une copie locale des commandes pour les stats et la liste d'entrée.
- **Webhook + polling** : le webhook met à jour le compteur en temps réel, et la resynchro périodique rattrape les webhooks perdus.
- **Multi-événements** : le concert de teasing est simplement le premier `event`.

| Rôle | Choix |
|---|---|
| Runtime | Node.js ≥ 22.9, JavaScript ESM |
| Framework | Express 5 |
| Base de données | SQLite (`better-sqlite3`, WAL) |
| Validation | `zod` |
| Sécurité HTTP | `helmet`, `express-rate-limit` |
| Auth admin | sessions en base + `argon2id` |
| Logs | `pino` |
| Tests | `node:test` + `supertest` |
| Déploiement | Docker + Caddy |

---

## Arborescence

```
src/
├── server.js                 # point d'entrée : migrations, seed, services, planificateur
├── app.js                    # app Express : middlewares, CSP, montage des routes
├── config.js                 # lecture + validation du .env (zod)
├── cli.js                    # migrate | seed | sync | purge | hash-password
├── db/
│   ├── index.js              # connexion SQLite (WAL, foreign keys)
│   ├── migrate.js            # runner de migrations transactionnel
│   ├── migrations/           # 001_init, 002_sync_admin, 003_winter_party
│   ├── repos.js              # toutes les requêtes SQL + sérialisation
│   └── seed.js               # event teasing + contenu initial (idempotent)
├── services/
│   ├── helloasso.js          # client API v5 (OAuth2, pagination, retry)
│   ├── sync.js               # synchro des commandes + traitement des webhooks
│   ├── auth.js               # login admin, sessions
│   ├── maintenance.js        # purge RGPD, nettoyage, planificateur
│   └── index.js              # assemblage des services
├── routes/
│   ├── pages.js              # pages du front
│   ├── api.js                # /api/*
│   ├── admin.js              # /admin/api/*
│   └── webhooks.js           # /webhooks/helloasso/:secret
├── middlewares/
│   ├── errorHandler.js       # format d'erreur unique
│   └── security.js           # session admin, anti-CSRF, no-store
├── lib/
│   ├── validation.js         # schémas zod
│   ├── eventTiming.js        # statut, billetterie ouverte, J-x
│   └── csv.js                # export CSV anti-injection de formules
└── admin-ui/                 # back-office (HTML/CSS/JS vanilla)
tests/                        # 50 tests (node:test)
Dockerfile · docker-compose.yml · Caddyfile
```

---

## Routes

### Pages (front statique)

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/` | `302` → `/home` |
| GET | `/billetterie`, `/billets` | `302` → `/reservation` (lien court pour les affiches) |
| GET | `/home`, `/about`, `/reservation` | `front/<page>.html` |
| GET | `/assets/*` | CSS / JS / images du front |
| GET | autre | `404` → `front/404.html` |

Seules ces pages sont servies, aucun chemin fourni par l'utilisateur n'atteint le disque. Si le front est absent, ces routes répondent `503`.

### API publique — `/api`

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/health` | état du serveur et de la base (`503` si la base est KO) |
| GET | `/api/content/:page` | blocs de contenu de `home` ou `about` |
| GET | `/api/featured` | **événement à la une** (la Winter Party jusqu'au 20/02/2027), ou `{ "event": null }` |
| GET | `/api/events` | événements **publiés** |
| GET | `/api/events/:slug` | détail, artistes et URL du widget HelloAsso |
| GET | `/api/events/:slug/stats` | nombre de billets vendus. **Désactivé par défaut** (`PUBLIC_STATS=false`) |

### Back-office — `/admin`

L'interface est sur `/admin/`. L'API est sur `/admin/api/*` et demande une session, sauf `login`.

| Méthode | Route | Description |
|---|---|---|
| POST | `/admin/api/login` | connexion (limitée à 10 tentatives ratées / 15 min) |
| POST | `/admin/api/logout` | déconnexion |
| GET | `/admin/api/me` | session et état de HelloAsso |
| GET | `/admin/api/dashboard` | events et stats (personnes attendues, tarifs, montants) |
| GET, POST | `/admin/api/events` | lister / créer |
| GET, PUT, DELETE | `/admin/api/events/:slug` | détail / modifier / supprimer (refusé s'il y a des commandes) |
| GET | `/admin/api/events/:slug/orders` | commandes et billets |
| GET | `/admin/api/events/:slug/tickets.csv` | **liste d'entrée** (CSV Excel) |
| POST | `/admin/api/events/:slug/sync` | resynchro HelloAsso immédiate |
| POST | `/admin/api/events/:slug/purge` | anonymisation RGPD (`{ "confirm": "<slug>" }`) |
| POST | `/admin/api/events/:slug/artists` | ajouter un artiste |
| PUT, DELETE | `/admin/api/artists/:id` | modifier / retirer un artiste |
| GET | `/admin/api/content/:page` | blocs d'une page |
| PUT, DELETE | `/admin/api/content/:page/:key` | créer ou modifier / supprimer un bloc |
| GET | `/admin/api/webhooks` | 50 derniers webhooks reçus (debug) |

### Webhook

| Méthode | Route | Description |
|---|---|---|
| POST | `/webhooks/helloasso/:secret` | notifications HelloAsso (`Order`, `Payment`) |

---

## Direction artistique (front)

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
- **Typos du site** : Big Shoulders Display 900 (titres) et Saira Extra Condensed 700 (labels, boutons), déjà auto-hébergées dans `front/assets/`.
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
- **CSP du back** : pas de script inline ni de CDN. Polices, vidéos et images doivent être auto-hébergées dans `front/assets/`.
- **On ne reprend pas** :
  - leurs polices, leurs couleurs, leurs images ou leurs vidéos (droits d'auteur) ;
  - la bannière cookies (on n'a aucun traceur, donc pas besoin) ;
  - le popup newsletter, qui gênerait la réservation.
- **La billetterie reste la priorité** jusqu'au 20/02/2027 : aucun effet ne doit gêner l'accès au bouton « Réserver ».

---

## Contrat front / back

**À l'attention du front :**

- Les pages sont des fichiers HTML dans `front/` : `home.html`, `about.html`, `reservation.html`, `404.html`, et les assets dans `front/assets/`.
- Les données se récupèrent en `fetch('/api/...')`, sur la même origine, sans rien à configurer.
- La CSP n'autorise que les scripts **du site lui-même** (`script-src 'self'`) : pas de `<script>` inline, pas de `onclick="..."`, pas de CDN. Les iframes HelloAsso sont autorisées.
- **Affiche le contenu avec `textContent`, jamais `innerHTML`.**

`GET /api/featured` : **l'endpoint principal pour `/home` et `/reservation`**

```json
{
  "event": {
    "slug": "winter-party",
    "title": "MDL's Winter Party - by FestiVilar",
    "description": "Une soirée de concerts des groupes lycéens d'Aubanel et de Jean Vilar...",
    "startsAt": "2027-02-20T19:00:00+01:00",
    "endsAt": "2027-02-21T00:00:00+01:00",
    "doorsAt": null,
    "venue": "Salle des fêtes Eugène Lacroix",
    "address": "10 avenue Jean Moulin, 30390 Aramon",
    "priceCents": 300,
    "status": "upcoming",
    "bookingOpen": true,
    "artists": [],
    "helloasso": {
      "pageUrl": "https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party",
      "widgetUrl": ".../mdl-s-winter-party/widget",
      "widgetButtonUrl": ".../mdl-s-winter-party/widget-bouton",
      "widgetVignetteUrl": ".../mdl-s-winter-party/widget-vignette"
    }
  }
}
```

- `status` : `tba` (date pas fixée), `upcoming`, `ongoing`, `past`.
- `bookingOpen` : afficher le bouton et le widget seulement si `true`. Sinon, afficher « Billetterie fermée ».
- `event` vaut `null` s'il n'y a aucun événement à venir : afficher alors la présentation du festival.
- `ticketsSold` n'apparaît que si `PUBLIC_STATS=true`.
- Le même format est renvoyé par `GET /api/events/:slug`.

`GET /api/content/home` et `/api/content/about` : les textes éditables depuis l'admin. Chaque clé remplit l'élément `data-block="<clé>"` du front.

| Page | Clés |
|---|---|
| `home` | `hero_kicker`, `hero_title`, `hero_subtitle`, `intro`, `cta_label`, `lineup_intro`, `booking_help`, `on_site`, `return_reminder`, `instagram` |
| `about` | `title`, `story`, `organisation`, `contact` |

Le front remplit aussi, à partir de `/api/featured`, les éléments `data-event`, `data-date`, `data-date-long`, `data-hours`, `data-doors`, `data-venue`, `data-address`, `data-place`, `data-price`, `data-map`, `data-countdown`, `data-artists` et `data-cta`.

**Widget HelloAsso** : c'est implémenté dans le front (`assets/site.js`, fonction `booking`). Le snippet donné par HelloAsso contient un `onload="..."` inline, bloqué par la CSP : le front crée donc l'iframe en JS. Elle porte `allow="payment ..."`, et l'URL est validée : seul un widget `www.helloasso(-sandbox).com` est accepté. Le front écoute aussi les messages de hauteur (uniquement ceux de l'iframe, avec une origine HelloAsso vérifiée) et propose un lien de secours vers la page HelloAsso. Si `bookingOpen` vaut `false`, pas d'iframe : le front affiche « Billetterie fermée » ou « bientôt disponible ».

**Tester le front avec le back** (depuis la racine du back) :

```bash
git worktree add front origin/front   # ou : FRONT_DIR=/chemin/vers/le/front dans .env
npm run dev                           # http://localhost:3000/home
```

Le front a aussi son propre aperçu sans back (`node preview.mjs`, avec des données factices) et un test navigateur (`check.cjs`).

Erreurs : `{ "error": { "code": "NOT_FOUND", "message": "..." } }`.

---

## HelloAsso

### Mise en place

1. **Sandbox (développement)** : crée une asso fictive sur `helloasso-sandbox.com` et une billetterie de test, puis récupère le `client_id` et le `client_secret` dans le back-office. Les paiements se testent avec les cartes virtuelles indiquées dans la doc HelloAsso.
2. **Prod** : sur le compte de la **MDL**, crée une campagne de type **Billetterie / Événement**. C'est indispensable pour avoir des e-billets à QR code. Configure :
   - les tarifs et la **jauge** (quota de places, géré par HelloAsso) ;
   - **nom et prénom demandés pour chaque billet** ;
   - l'envoi du billet électronique activé.
3. Dans l'admin du site, renseigne le **slug du formulaire** sur l'événement : c'est la fin de l'URL `helloasso.com/associations/<asso>/evenements/<slug>`.
4. Mets les clés dans le `.env` (`HELLOASSO_*`), **jamais dans git**.

> ⚠️ **Compte MDL** : les clés API donnent accès en lecture à **toutes** les campagnes de la MDL. Le back ne lit que les formulaires liés à un événement et ignore tout le reste. Par ailleurs, HelloAsso n'accepte **qu'une URL de notification par organisation** : vérifie qu'aucune n'est déjà utilisée avant d'y mettre la nôtre.

### Billets et contrôle à l'entrée

- Après paiement, **HelloAsso envoie un e-billet PDF avec un QR code** par billet.
- Le jour J, on scanne avec l'**appli mobile HelloAsso**, connectée avec un compte qui a accès à l'asso. Elle détecte les billets déjà scannés.
- Le back stocke l'URL de chaque billet (visible dans l'admin, pour pouvoir le renvoyer) et produit la **liste d'entrée en CSV**, en secours si un QR code ne passe pas.
- À tester avant le jour J : acheter un vrai billet, le scanner, vérifier qu'un second scan est refusé, le rembourser, puis vérifier que le compteur baisse.

### Synchro

- **Polling** : toutes les `SYNC_INTERVAL_MINUTES` (15 par défaut), pour chaque event qui a un formulaire lié, via `GET /v5/organizations/{org}/forms/Event/{form}/orders?withDetails=true`, avec pagination. C'est idempotent (upsert sur l'id HelloAsso).
- **Webhook** : `https://<domaine>/webhooks/helloasso/<HELLOASSO_WEBHOOK_SECRET>`, à déclarer dans le back-office HelloAsso une fois le site en HTTPS. Le serveur répond `200` tout de suite, enregistre le payload, puis **relit la commande via l'API** (`GET /v5/orders/{id}`) avant d'écrire quoi que ce soit.
- **Ce qui compte** : seuls les items de type `Registration` (billets) dans l'état `Processed` ou `Registered`. Les billets remboursés ou annulés et les dons ne comptent pas.
- **Manuel** : bouton « Synchroniser » dans l'admin, ou `npm run sync`.

---

## Back-office

Sur `/admin/`, avec l'identifiant `ADMIN_USERNAME` et le mot de passe hashé dans `ADMIN_PASSWORD_HASH` :

- **Tableau de bord** : l'événement à la une en premier (la Winter Party), avec les personnes inscrites, J-x, les inscriptions des dernières 24 h et des 7 derniers jours, la jauge (taux de remplissage), un graphe des inscriptions par jour, puis commandes, montant, détail par tarif, état de la synchro, bouton de resynchro, liste des commandes avec les liens vers les billets, **export CSV de la liste d'entrée**.
- **Événements** : création, modification (portes, début, fin, lieu, adresse, tarif, jauge, slug HelloAsso, publication), artistes, suppression, purge RGPD.
- **Contenu** : édition des textes de `/home` et `/about`.
- **Webhooks** : derniers appels reçus et leurs erreurs.

---

## Sécurité

| Sujet | Mesure |
|---|---|
| Webhook non signé | secret de 32 caractères minimum dans l'URL, comparé en temps constant et vérifié **avant** de parser le corps. **Re-fetch** de la commande via l'API authentifiée (le payload n'est jamais cru). Rate-limit. Secret masqué dans les logs. |
| Login admin | argon2id, temps de réponse identique que l'identifiant existe ou non, rate-limit 10 échecs / 15 min, message d'erreur unique |
| Session | token aléatoire de 256 bits, **seul son hash SHA-256 est stocké**, cookie `HttpOnly` + `SameSite=Strict` + `Secure` et préfixe `__Host-` en prod, expiration 8 h |
| CSRF | SameSite=Strict, `Origin` vérifiée, corps JSON obligatoire sur les requêtes qui modifient |
| XSS | CSP stricte (`script-src 'self'`), admin sans `innerHTML`, URLs d'images limitées à `https://` ou `/assets/`, URLs de billets limitées à `https://` |
| Injection SQL | requêtes préparées uniquement, colonnes modifiables en liste blanche |
| Mass assignment | schémas zod `.strict()` |
| Path traversal | pages en liste blanche, `express.static` limité à `assets/` |
| CSV injection | cellules commençant par `= + - @` préfixées par `'` |
| Fuites | pas de stack trace en prod, `Cache-Control: no-store` et `noindex` sur l'admin, cookies masqués dans les logs |
| Conteneur | utilisateur non-root, filesystem en lecture seule, `cap_drop: ALL`, `no-new-privileges`, port Node jamais exposé |

---

## RGPD

Les acheteurs sont en majorité des **lycéens, dont des mineurs**.

- **Données stockées** : nom, prénom et email de l'acheteur, nom et prénom de chaque participant, URL du billet. Rien de plus.
- **Finalité** : gestion de l'événement (liste d'entrée, contact lié à l'événement). Une mention est à ajouter sur `/reservation` et dans les mentions légales (côté front).
- **Accès** : uniquement dans le back-office.
- **Purge après l'événement** : bouton « Purge RGPD » dans l'admin, ou `npm run purge -- <slug>`. Les noms, emails et URLs de billets sont anonymisés, les compteurs conservés, et la synchro de l'event est coupée.
- **Journal des webhooks** (payloads bruts avec données perso) : supprimé automatiquement après `WEBHOOK_LOG_RETENTION_DAYS` jours (30 par défaut).
- **Sauvegardes** de `data/festivilar.db` : à chiffrer si elles sortent du VPS.

---

## Configuration

Voir `.env.example`. Les valeurs sont validées au démarrage : si l'une est invalide, le serveur refuse de démarrer et indique laquelle.

| Variable | Défaut | Rôle |
|---|---|---|
| `NODE_ENV` | `development` | `production` active cookies `Secure`, HSTS, `trust proxy` |
| `PORT` | `3000` | |
| `PUBLIC_URL` | `http://localhost:3000` | origine du site (anti-CSRF). **À mettre en `https://` en prod** |
| `DOMAIN` | | domaine pour Caddy (`festivilar.fr`) |
| `FRONT_DIR` | `./front` | dossier du front |
| `DATABASE_PATH` | `./data/festivilar.db` | |
| `HELLOASSO_API_URL` | sandbox | `https://api.helloasso.com` en prod |
| `HELLOASSO_CLIENT_ID` / `_SECRET` / `_ORG_SLUG` | | les trois sont nécessaires pour activer la synchro |
| `HELLOASSO_WEBHOOK_SECRET` | | vide = webhook désactivé (polling seul) |
| `SYNC_INTERVAL_MINUTES` | `15` | `0` = pas de synchro automatique |
| `ADMIN_USERNAME` | `admin` | |
| `ADMIN_PASSWORD_HASH` | | `npm run hash-password`, **entre guillemets simples** |
| `ADMIN_SESSION_HOURS` | `8` | |
| `PUBLIC_STATS` | `false` | expose le compteur public |
| `WEBHOOK_LOG_RETENTION_DAYS` | `30` | |

---

## Scripts

| Script | Rôle |
|---|---|
| `npm run dev` | serveur avec rechargement auto |
| `npm start` | serveur |
| `npm test` | tests |
| `npm run migrate` | applique les migrations (fait aussi au démarrage) |
| `npm run seed` | event teasing et contenu initial (fait aussi au démarrage, n'écrase rien) |
| `npm run sync [-- <slug>]` | synchro HelloAsso manuelle |
| `npm run purge -- <slug>` | anonymisation RGPD d'un event (confirmation demandée) |
| `npm run hash-password` | hash argon2 du mot de passe admin (saisie masquée) |

**Migrations** : on ne modifie jamais une migration déjà poussée, on en ajoute une nouvelle (`003_...sql`).

---

## Tests

```bash
npm test
```

50 tests couvrent :

- les pages et l'API publique ;
- l'authentification et les sessions ;
- le CSRF, la validation et le path traversal ;
- l'export CSV et la purge RGPD ;
- le client HelloAsso (token, pagination, retry) ;
- la synchro (idempotence, remboursements) ;
- le webhook (secret, payload falsifié ignoré, formulaire non suivi).

HelloAsso est simulé : aucun appel réseau pendant les tests.

**Tester le webhook en local** : `cloudflared tunnel --url http://localhost:3000`, puis déclarer l'URL dans la sandbox HelloAsso.

---

## Déploiement (VPS)

```bash
# Sur le VPS (Debian/Ubuntu, Docker installé)
git clone -b main https://github.com/gabriel84-py/FestiVilar.git festivilar && cd festivilar
# main contient le back ET le front (front/) : rien d'autre à récupérer

cp .env.example .env    # NODE_ENV=production, PUBLIC_URL=https://festivilar.fr, DOMAIN=festivilar.fr,
                        # clés HelloAsso PROD, HELLOASSO_API_URL=https://api.helloasso.com,
                        # ADMIN_PASSWORD_HASH, HELLOASSO_WEBHOOK_SECRET
chmod 600 .env
mkdir -p data && sudo chown 1000:1000 data   # le conteneur tourne en utilisateur « node » (uid 1000)

docker compose up -d --build
docker compose logs -f api
```

**Mettre à jour :**

```bash
git pull                 # main : back + front d'un coup
docker compose up -d --build
```

**Checklist :**

- [ ] DNS : enregistrement `A` (et `AAAA`) de `festivilar.fr` et `www` vers l'IP du VPS. Caddy obtient alors le certificat HTTPS tout seul.
- [ ] Firewall : seuls 22, 80 et 443 ouverts (`ufw`)
- [ ] SSH par clé uniquement, root login désactivé
- [ ] `.env` en `chmod 600`, clés HelloAsso **de prod**
- [ ] Webhook déclaré dans le back-office HelloAsso (vérifier qu'aucune URL existante n'est écrasée)
- [ ] Sauvegarde quotidienne : `sqlite3 data/festivilar.db ".backup 'backup-$(date +%F).db'"` avec rotation, et hors du VPS
- [ ] Test complet : achat d'un billet → apparition dans l'admin → scan → remboursement → compteur à jour

---

## Domaine et emails

- `festivilar.fr` est à acheter chez un registrar (OVH, Gandi, Infomaniak…), **au nom de la MDL ou d'un adulte responsable** pour ne pas le perdre quand l'équipe change.
- Emails : passer par un hébergeur mail plutôt que d'en héberger un sur le VPS (délivrabilité). Adresses partagées : `contact@`, `billetterie@` (email de contact de la billetterie HelloAsso).
- DNS mail : `MX`, **SPF, DKIM, DMARC** (commencer en `p=quarantine`, puis `p=reject`) pour empêcher qu'on usurpe nos adresses pour du phishing sur les acheteurs.

---

## Roadmap

- [x] Squelette Express, config, healthcheck
- [x] SQLite, migrations, seed
- [x] API contenu et événements
- [x] Client HelloAsso, synchro, webhook
- [x] Back-office : login, dashboard, CSV, édition, purge RGPD
- [x] Docker, Caddy
- [x] Brancher la billetterie de la Winter Party (slugs MDL)
- [ ] Clés API prod de la MDL dans `.env` et première synchro
- [ ] Renseigner la jauge et l'heure d'ouverture des portes dans l'admin
- [ ] Acheter le domaine, déployer sur le VPS
- [ ] Décider si le compteur est public (`PUBLIC_STATS`)
- [ ] Tester le scan des billets avec l'appli HelloAsso
