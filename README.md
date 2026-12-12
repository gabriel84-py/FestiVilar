# FestiVilar — Back-end

API Node.js du site du **FestiVilar**. Elle a trois rôles :

1. **Présenter le festival** : le contenu de `/home` et `/about` est servi par l'API et s'édite depuis un back-office.
2. **Gérer la billetterie** via HelloAsso, avec un widget intégré sur `/reservation`.
3. **Savoir combien de personnes viendront** au concert de teasing (et aux prochains événements), grâce à la synchro des commandes HelloAsso.

> Branches : `back` pour ce code, `front` pour le front (HTML/CSS/JS vanilla), `main` pour les releases.

---

## Sommaire

- [Architecture](#architecture)
- [Stack](#stack)
- [Arborescence](#arborescence)
- [Routes](#routes)
- [Modèle de données](#modèle-de-données)
- [Intégration HelloAsso](#intégration-helloasso)
- [Sécurité](#sécurité)
- [RGPD](#rgpd)
- [Configuration](#configuration)
- [Développement local](#développement-local)
- [Déploiement (VPS)](#déploiement-vps)
- [Contrat front / back](#contrat-front--back)
- [Roadmap](#roadmap)

---

## Architecture

```
                         ┌──────────────────────── VPS ────────────────────────┐
                         │                                                     │
 Navigateur ──HTTPS──►  Caddy (TLS, reverse proxy)                             │
                         │        │                                            │
                         │        ▼                                            │
                         │   Express (Node.js)                                 │
                         │    ├── /, /home, /about, /reservation → front statique
                         │    ├── /api/*            → API publique (contenu)    │
                         │    ├── /admin/*          → back-office protégé       │
                         │    └── /webhooks/helloasso/:secret ◄──────┐         │
                         │        │                                  │         │
                         │        ▼                                  │         │
                         │     SQLite (data/festivilar.db)           │         │
                         │        ▲                                  │         │
                         │        │ cron : resynchro toutes les 15 min         │
                         └────────┼──────────────────────────────────┼─────────┘
                                  │                                  │
                                  ▼                                  │
                           API HelloAsso v5  ────── webhook ─────────┘
                                  ▲
 /reservation ── iframe widget ───┘   (le paiement ne transite jamais par notre serveur)
```

**Principes :**

- **Un seul process Node** sert le front et l'API : même origine, donc pas de CORS à gérer.
- **HelloAsso est la source de vérité** pour les paiements. On garde une copie locale des commandes pour les stats et l'admin.
- **Webhook + polling** : le webhook met à jour le compteur en temps réel, et un cron resynchronise périodiquement au cas où un webhook serait perdu.
- **Multi-événements dès le départ** : le concert de teasing est simplement le premier `event`, et le festival complet sera le suivant.

---

## Stack

| Rôle            | Choix                                                |
|-----------------|------------------------------------------------------|
| Runtime         | Node.js ≥ 20 (LTS), JavaScript **ESM**               |
| Framework       | Express                                              |
| Base de données | SQLite via `better-sqlite3`                          |
| Validation      | `zod`                                                |
| Sécurité HTTP   | `helmet`, `express-rate-limit`                       |
| Auth admin      | session cookie (`express-session`) + `argon2`        |
| Cron            | `node-cron`                                          |
| Logs            | `pino`                                               |
| Tests           | `node:test` + `supertest`                            |
| Déploiement     | Docker + Caddy sur VPS                               |

---

## Arborescence

```
.
├── src/
│   ├── server.js              # point d'entrée (listen)
│   ├── app.js                 # création de l'app Express, middlewares
│   ├── config.js              # lecture + validation du .env (zod)
│   ├── db/
│   │   ├── index.js           # connexion better-sqlite3
│   │   ├── migrations/        # 001_init.sql, 002_...sql
│   │   └── seed.js            # contenu initial (event teasing, textes)
│   ├── routes/
│   │   ├── pages.js           # /, /home, /about, /reservation → fichiers du front
│   │   ├── api.js             # /api/* public
│   │   ├── admin.js           # /admin/* protégé
│   │   └── webhooks.js        # /webhooks/helloasso/:secret
│   ├── services/
│   │   ├── helloasso.js       # client OAuth2 + appels API v5
│   │   ├── sync.js            # resynchro des commandes (cron)
│   │   └── stats.js           # calcul des compteurs
│   ├── middlewares/
│   │   ├── requireAdmin.js
│   │   └── errorHandler.js
│   └── admin-ui/              # pages HTML vanilla du back-office
├── front/                     # build du front (copié/cloné depuis la branche `front`)
├── data/                      # festivilar.db (gitignoré)
├── tests/
├── .env.example
├── Dockerfile
├── docker-compose.yml
├── Caddyfile
└── package.json
```

---

## Routes

### Pages (front statique)

| Méthode | Route          | Réponse                                   |
|---------|----------------|-------------------------------------------|
| GET     | `/`            | `302` → `/home`                           |
| GET     | `/home`        | `front/home.html`                         |
| GET     | `/about`       | `front/about.html`                        |
| GET     | `/reservation` | `front/reservation.html` (widget HelloAsso)|
| GET     | `/assets/*`    | CSS / JS / images du front                |
| GET     | autre          | `404` → `front/404.html`                  |

### API publique — `/api`

| Méthode | Route                        | Description                                                   |
|---------|------------------------------|---------------------------------------------------------------|
| GET     | `/api/health`                | `{ "status": "ok" }` pour le monitoring                       |
| GET     | `/api/content/:page`         | Blocs de contenu d'une page (`home`, `about`)                 |
| GET     | `/api/events`                | Événements publiés (date, lieu, description, artistes)        |
| GET     | `/api/events/:slug`          | Détail d'un événement, avec l'URL du widget HelloAsso         |
| GET     | `/api/events/:slug/stats`    | Nombre de billets vendus. **Désactivé par défaut** (`PUBLIC_STATS=false`) |

### Back-office — `/admin` (session requise)

| Méthode | Route                                   | Description                                  |
|---------|-----------------------------------------|----------------------------------------------|
| GET     | `/admin/login`                          | Formulaire de connexion                      |
| POST    | `/admin/login`                          | Connexion (rate-limitée)                     |
| POST    | `/admin/logout`                         | Déconnexion                                  |
| GET     | `/admin`                                | Dashboard : billets vendus par event / tarif |
| GET     | `/admin/api/events/:slug/orders`        | Liste des commandes                          |
| GET     | `/admin/api/events/:slug/orders.csv`    | Export CSV (liste d'entrée)                  |
| POST    | `/admin/api/events/:slug/sync`          | Force une resynchro HelloAsso                |
| GET/PUT | `/admin/api/content/:page`              | Lire / modifier le contenu d'une page        |
| CRUD    | `/admin/api/events[/:slug]`             | Gérer les événements                         |

### Webhook

| Méthode | Route                                | Description                         |
|---------|--------------------------------------|-------------------------------------|
| POST    | `/webhooks/helloasso/:secret`        | Notifications HelloAsso (Order/Payment) |

---

## Modèle de données

```sql
-- Événements (teasing, festival, ...)
CREATE TABLE events (
  id              INTEGER PRIMARY KEY,
  slug            TEXT UNIQUE NOT NULL,      -- ex. "concert-teasing-2027"
  title           TEXT NOT NULL,
  description     TEXT,
  starts_at       TEXT NOT NULL,             -- ISO 8601
  venue           TEXT,
  ha_form_type    TEXT NOT NULL DEFAULT 'Event',
  ha_form_slug    TEXT NOT NULL,             -- slug du formulaire HelloAsso
  published       INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Commandes HelloAsso (1 commande = 1 payeur, N billets)
CREATE TABLE orders (
  id              INTEGER PRIMARY KEY,
  ha_order_id     INTEGER UNIQUE NOT NULL,   -- clé d'idempotence
  event_id        INTEGER NOT NULL REFERENCES events(id),
  payer_first_name TEXT,
  payer_last_name  TEXT,
  payer_email      TEXT,
  total_cents     INTEGER NOT NULL,
  status          TEXT NOT NULL,             -- Processed, Refunded, Canceled...
  ordered_at      TEXT NOT NULL,
  synced_at       TEXT NOT NULL
);

-- Billets (items d'une commande)
CREATE TABLE tickets (
  id              INTEGER PRIMARY KEY,
  ha_item_id      INTEGER UNIQUE NOT NULL,
  order_id        INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  tier_name       TEXT NOT NULL,             -- nom du tarif HelloAsso
  amount_cents    INTEGER NOT NULL,
  first_name      TEXT,
  last_name       TEXT,
  state           TEXT NOT NULL              -- Processed, Refunded, ...
);

-- Contenu éditable des pages
CREATE TABLE content_blocks (
  id              INTEGER PRIMARY KEY,
  page            TEXT NOT NULL,             -- "home" | "about"
  key             TEXT NOT NULL,             -- "hero_title", "intro", ...
  value           TEXT NOT NULL,             -- texte / markdown
  position        INTEGER NOT NULL DEFAULT 0,
  UNIQUE(page, key)
);

-- Artistes (optionnel, lié aux events)
CREATE TABLE artists (
  id              INTEGER PRIMARY KEY,
  event_id        INTEGER REFERENCES events(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  bio             TEXT,
  image_url       TEXT,
  position        INTEGER NOT NULL DEFAULT 0
);

-- Journal des webhooks reçus (debug + rejeu)
CREATE TABLE webhook_log (
  id              INTEGER PRIMARY KEY,
  event_type      TEXT,
  payload         TEXT NOT NULL,
  received_at     TEXT NOT NULL DEFAULT (datetime('now')),
  processed       INTEGER NOT NULL DEFAULT 0,
  error           TEXT
);
```

**Nombre de personnes attendues** = nombre de `tickets` dont `state = 'Processed'` pour l'événement. Les billets remboursés ou annulés ne sont pas comptés.

---

## Intégration HelloAsso

### 0. Infos HelloAsso du projet

| Champ | Valeur |
|---|---|
| Organisation (compte) | Maison des Lycéens du lycée Jean Vilar (MDL) |
| `HELLOASSO_ORG_SLUG` | `maison-des-lyceens-du-lycee-jean-vilar` |
| Formulaire (événement) du concert de teasing | MDL's Winter Party - by FestiVilar |
| `ha_form_type` / `ha_form_slug` | `Event` / `mdl-s-winter-party` |
| Page publique | https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party |
| Widget (formulaire complet) | `.../evenements/mdl-s-winter-party/widget` (750 px de haut, ajusté dynamiquement) |
| Widget bouton | `.../evenements/mdl-s-winter-party/widget-bouton` (70 px) |
| Widget vignette | `.../evenements/mdl-s-winter-party/widget-vignette` (513 px) |

> Ce formulaire est en **production** (`www.helloasso.com`), pas en sandbox. Pour la synchro API il faut donc `HELLOASSO_API_URL=https://api.helloasso.com` et les clés API **de prod** de la MDL. La sandbox ne sert qu'aux tests, avec un formulaire de test séparé.
>
> Les clés (`client_id` / `client_secret`) ne vont **que** dans `.env`, jamais dans git ni dans un message.

### 1. Widget sur `/reservation`

Le front intègre l'iframe officielle. L'URL est fournie par `GET /api/events/:slug` (`helloasso.widgetUrl`) pour éviter de la coder en dur côté front.

⚠️ **Ne pas coller tel quel le snippet donné par HelloAsso** : il contient un `onload="..."` inline, bloqué par notre CSP (`script-src 'self'`, pas de `unsafe-inline`). Le redimensionnement automatique ne marcherait pas. Version compatible :

```html
<!-- front/reservation.html -->
<iframe
  id="haWidget"
  title="Billetterie HelloAsso - MDL's Winter Party"
  allow="payment 'self' https://paymenthub.helloassopay.com https://helloasso.com"
  allowtransparency="true"
  scrolling="auto"
  src="https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party/widget"
  style="width:100%;height:750px;border:none;">
</iframe>
<script src="/assets/js/helloasso-widget.js" defer></script>
```

```js
// front/assets/js/helloasso-widget.js : ajuste la hauteur de l'iframe
const frame = document.getElementById('haWidget');
window.addEventListener('message', (e) => {
  if (!frame || e.source !== frame.contentWindow) return;
  if (e.origin !== 'https://www.helloasso.com') return; // n'accepter que HelloAsso
  const height = Number(e.data && e.data.height);
  if (Number.isFinite(height) && height > 0 && height < 10000) {
    frame.style.height = `${height}px`;
  }
});
```

Variantes (même CSP, pas de script nécessaire) :

```html
<!-- Bouton "Réserver" (ex. sur /home) -->
<iframe id="haWidgetButton" title="Réserver sur HelloAsso" allowtransparency="true"
  src="https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party/widget-bouton"
  style="width:100%;height:70px;border:none;"></iframe>

<!-- Vignette de l'événement -->
<iframe id="haWidgetVignette" title="MDL's Winter Party sur HelloAsso" allowtransparency="true"
  src="https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party/widget-vignette"
  style="width:100%;height:513px;border:none;"></iframe>
```

Le paiement se fait entièrement chez HelloAsso, on ne touche à **aucune donnée bancaire**.

### 2. Authentification API (OAuth2 client_credentials)

```
POST https://api.helloasso.com/oauth2/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&client_id=...&client_secret=...
```

Le token (durée de vie courte) est gardé en mémoire et renouvelé via `refresh_token`, ou en refaisant un `client_credentials` à expiration. En dev, on utilise la **sandbox** : `https://api.helloasso-sandbox.com`.

### 3. Webhook (temps réel)

À configurer dans l'espace HelloAsso de l'asso (*Mon compte → Intégrations et API → Notifications*) :

```
https://festivilar.<domaine>/webhooks/helloasso/<HELLOASSO_WEBHOOK_SECRET>
```

Traitement :

1. Répondre **`200` immédiatement**, puis traiter en asynchrone (HelloAsso réessaie en cas d'échec).
2. Stocker le payload brut dans `webhook_log`.
3. Si `eventType === "Order"` : **ne pas faire confiance au payload**. On relit la commande via `GET /v5/orders/{orderId}` avec notre token, puis on upsert sur `ha_order_id`.
4. Si `eventType === "Payment"` : mettre à jour le statut (remboursement, refus...).

### 4. Polling (filet de sécurité)

`node-cron` lance toutes les `SYNC_INTERVAL_MINUTES` (15 par défaut), pour chaque event publié :

```
GET /v5/organizations/{orgSlug}/forms/{formType}/{formSlug}/items?pageSize=100&continuationToken=...
```

Chaque résultat est upserté. La synchro est idempotente : on peut la relancer autant de fois qu'on veut (bouton « Resynchroniser » dans l'admin).

### 5. Jauge

La capacité max est **gérée côté HelloAsso** (quota sur le tarif). Le back se contente de lire, il ne bloque rien lui-même.

---

## Sécurité

Le site est petit mais il manipule des noms et emails, et il expose un back-office.

- **Webhook** : HelloAsso ne signe pas ses notifications. Le payload est donc considéré comme **non fiable** :
  - secret long et aléatoire dans l'URL (`crypto.randomBytes(32)`), comparé avec `crypto.timingSafeEqual` ;
  - re-fetch systématique de la commande via l'API authentifiée avant d'écrire en base ;
  - limite de taille du body (`express.json({ limit: '100kb' })`) et rate-limit dédié.
- **Admin** :
  - mot de passe hashé en **argon2id** (`ADMIN_PASSWORD_HASH`), jamais en clair dans le `.env` ;
  - cookie de session `HttpOnly`, `Secure`, `SameSite=Strict` ;
  - rate-limit + délai sur `/admin/login` contre le brute-force ;
  - protection CSRF sur les routes admin qui modifient des données (token ou vérification `Origin`).
- **Contenu éditable** : il est rendu côté front avec `textContent`, ou en markdown passé dans un sanitizer (DOMPurify). **Pas d'`innerHTML` brut**, sinon un compte admin compromis devient une XSS stockée.
- **SQL** : uniquement des requêtes préparées (`db.prepare(...).run(params)`).
- **Headers** : `helmet` avec une CSP qui autorise `frame-src https://www.helloasso.com` pour le widget.
- **Export CSV** : échapper les cellules qui commencent par `= + - @` (CSV/formula injection), puisque les noms viennent des utilisateurs.
- **Secrets** : `.env` gitignoré, `client_secret` HelloAsso uniquement côté serveur.
- **Erreurs** : pas de stack trace renvoyée au client en prod.

---

## RGPD

On stocke le **nom et l'email** des acheteurs (et des participants si HelloAsso les fournit).

- Finalité : gestion de l'événement (liste d'entrée, communication liée à l'événement).
- Mention à ajouter sur `/reservation` et dans les mentions légales (côté front).
- Durée de conservation : purge des données personnelles **X mois après l'événement**. Script prévu : `npm run purge -- --event <slug>`. Il anonymise les colonnes nom/email et conserve les compteurs.
- Accès restreint au seul back-office.
- Sauvegardes de `data/festivilar.db` chiffrées si elles sortent du VPS.

---

## Configuration

`.env.example` :

```dotenv
NODE_ENV=development
PORT=3000
PUBLIC_URL=http://localhost:3000

# Front
FRONT_DIR=./front

# Base
DATABASE_PATH=./data/festivilar.db

# HelloAsso
HELLOASSO_API_URL=https://api.helloasso-sandbox.com   # prod : https://api.helloasso.com
HELLOASSO_CLIENT_ID=
HELLOASSO_CLIENT_SECRET=
HELLOASSO_ORG_SLUG=maison-des-lyceens-du-lycee-jean-vilar
HELLOASSO_WEBHOOK_SECRET=        # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
SYNC_INTERVAL_MINUTES=15

# Admin
ADMIN_USERNAME=admin
ADMIN_PASSWORD_HASH=             # npm run hash-password
SESSION_SECRET=

# Fonctionnalités
PUBLIC_STATS=false               # expose /api/events/:slug/stats
```

---

## Développement local

```bash
git clone https://github.com/gabriel84-py/FestiVilar.git
cd FestiVilar
git checkout back

npm install
cp .env.example .env            # puis remplir les clés sandbox HelloAsso
npm run hash-password           # génère ADMIN_PASSWORD_HASH

# récupérer le front dans ./front
git worktree add front origin/front

npm run migrate
npm run seed
npm run dev                     # node --watch src/server.js → http://localhost:3000/home
```

Scripts `package.json` prévus :

| Script                  | Rôle                                   |
|-------------------------|----------------------------------------|
| `npm run dev`           | serveur avec rechargement auto         |
| `npm start`             | serveur prod                           |
| `npm run migrate`       | applique les migrations SQL            |
| `npm run seed`          | crée l'event teasing et le contenu initial |
| `npm run sync`          | resynchro HelloAsso manuelle           |
| `npm run hash-password` | hash argon2 du mot de passe admin      |
| `npm run purge`         | anonymisation RGPD d'un event          |
| `npm test`              | tests                                  |

**Tester le webhook en local** : exposer le port avec un tunnel (`cloudflared tunnel --url http://localhost:3000` ou ngrok), puis déclarer l'URL dans la sandbox HelloAsso.

---

## Déploiement (VPS)

```
VPS (Debian/Ubuntu)
├── Docker
│   ├── festivilar-api   (Node, port 3000 interne)
│   └── caddy            (80/443, HTTPS Let's Encrypt automatique)
└── volume ./data        (SQLite, à sauvegarder)
```

`Caddyfile` :

```
festivilar.<domaine> {
    encode gzip
    reverse_proxy festivilar-api:3000
}
```

Checklist :

- [ ] Firewall : seuls 22, 80 et 443 ouverts (`ufw`)
- [ ] SSH par clé uniquement, root login désactivé
- [ ] Conteneur Node lancé en utilisateur non-root
- [ ] Sauvegarde quotidienne de `data/festivilar.db` (`sqlite3 .backup` + rotation)
- [ ] `HELLOASSO_API_URL` pointé sur la **prod**, webhook prod configuré
- [ ] `trust proxy` activé dans Express (IP réelle derrière Caddy pour le rate-limit)

---

## Contrat front / back

À l'attention du front :

- Les pages sont des fichiers HTML dans `front/` : `home.html`, `about.html`, `reservation.html`, `404.html`, et les assets dans `front/assets/`.
- Le contenu dynamique se récupère en `fetch('/api/...')` (même origine, rien à configurer).
- Exemple de réponse `GET /api/content/home` :

```json
{
  "page": "home",
  "blocks": [
    { "key": "hero_title", "value": "FestiVilar 2027" },
    { "key": "intro", "value": "Le festival de ..." }
  ]
}
```

- Exemple de réponse `GET /api/events/concert-teasing` :

```json
{
  "slug": "concert-teasing",
  "title": "MDL's Winter Party - by FestiVilar",
  "startsAt": "2027-02-20T19:00:00+01:00",
  "venue": "Salle des fêtes Eugène Lacroix, 10 avenue Jean Moulin, 30390 Aramon",
  "description": "...",
  "artists": [{ "name": "...", "bio": "...", "imageUrl": "..." }],
  "helloasso": {
    "widgetUrl": "https://www.helloasso.com/associations/maison-des-lyceens-du-lycee-jean-vilar/evenements/mdl-s-winter-party/widget"
  }
}
```

- Erreurs au format `{ "error": { "code": "NOT_FOUND", "message": "..." } }`.

---

## Roadmap

- [ ] Squelette Express + config + healthcheck
- [ ] Migrations SQLite + seed de l'event teasing
- [ ] Routes pages (`/` → `/home`, `/about`, `/reservation`)
- [ ] API contenu + events
- [ ] Client HelloAsso (OAuth2) + sync par polling
- [ ] Webhook + re-fetch + idempotence
- [ ] Back-office : login, dashboard, export CSV
- [ ] Édition du contenu depuis l'admin
- [ ] Dockerfile + Caddy + déploiement VPS
- [ ] Décider si le compteur est public (`PUBLIC_STATS`)
- [ ] Script de purge RGPD
