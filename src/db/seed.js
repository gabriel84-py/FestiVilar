// Données initiales. Idempotent : INSERT OR IGNORE, donc relancer le seed
// n'écrase jamais ce qui a été modifié depuis l'admin.
// Source des infos : mdlwinterparty.md (branche main).

export const TEASING_SLUG = 'winter-party';

const EVENTS = [
  {
    slug: TEASING_SLUG,
    title: "MDL's Winter Party - by FestiVilar",
    description:
      "Une soirée de concerts des groupes lycéens d'Aubanel et de Jean Vilar, organisée par la MDL sous la bannière FestiVilar, pour lancer la saison du festival en plein hiver. Des groupes de lycéens, une vraie scène, 3 €, un samedi soir de février.",
    starts_at: '2027-02-20T19:00:00+01:00',
    ends_at: '2027-02-21T00:00:00+01:00',
    doors_at: null, // à compléter (conseil de la fiche : 18h45)
    venue: 'Salle des fêtes Eugène Lacroix',
    address: '10 avenue Jean Moulin, 30390 Aramon',
    price_cents: 300,
    capacity: null, // jauge à vérifier auprès de la mairie
    ha_form_type: 'Event',
    ha_form_slug: 'mdl-s-winter-party',
    published: 1,
  },
];

const CONTENT = [
  // /home : jusqu'au 20/02/2027, la page sert d'abord à faire réserver
  { page: 'home', key: 'hero_title', value: "MDL's Winter Party", position: 0 },
  { page: 'home', key: 'hero_subtitle', value: 'by FestiVilar · Samedi 20 février 2027 · Aramon', position: 1 },
  { page: 'home', key: 'intro', value: 'Des groupes de lycéens, une vraie scène, 3 €, un samedi soir de février.', position: 2 },
  { page: 'home', key: 'cta_label', value: 'Réserver ma place (3 €)', position: 3 },
  { page: 'home', key: 'practical', value: '19h - minuit · Salle des fêtes Eugène Lacroix, 10 avenue Jean Moulin, 30390 Aramon · Ouvert à tous · Buvette et restauration sur place', position: 4 },
  { page: 'home', key: 'lineup_intro', value: 'Sur scène : les groupes des lycées Théodore Aubanel (Avignon) et Jean Vilar (Villeneuve-lès-Avignon). Line-up complet bientôt.', position: 5 },
  { page: 'home', key: 'return_reminder', value: 'La soirée finit à minuit : pense à ton retour avant de venir (covoiturage, parents...).', position: 6 },
  { page: 'home', key: 'instagram', value: '@festi.vilar', position: 7 },
  // /about
  { page: 'about', key: 'title', value: 'À propos du FestiVilar', position: 0 },
  { page: 'about', key: 'story', value: "Le FestiVilar est le festival porté par les lycéens. La MDL's Winter Party le fait vivre entre deux éditions : une soirée conviviale où les groupes lycéens jouent devant leurs amis, leurs familles et le public local.", position: 1 },
  { page: 'about', key: 'organisation', value: 'Organisé par la Maison des Lycéens (MDL) du lycée Jean Vilar, sous la bannière FestiVilar, avec les lycées Théodore Aubanel et Jean Vilar.', position: 2 },
  { page: 'about', key: 'contact', value: 'Instagram : @festi.vilar', position: 3 },
];

export function seed(db, { logger } = {}) {
  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO events (slug, title, description, starts_at, ends_at, doors_at, venue, address,
                                  price_cents, capacity, ha_form_type, ha_form_slug, published)
    VALUES (@slug, @title, @description, @starts_at, @ends_at, @doors_at, @venue, @address,
            @price_cents, @capacity, @ha_form_type, @ha_form_slug, @published)
  `);
  const insertContent = db.prepare(`
    INSERT OR IGNORE INTO content_blocks (page, key, value, position)
    VALUES (@page, @key, @value, @position)
  `);

  const counts = db.transaction(() => ({
    events: EVENTS.reduce((n, e) => n + insertEvent.run(e).changes, 0),
    content: CONTENT.reduce((n, c) => n + insertContent.run(c).changes, 0),
  }))();

  logger?.info(`Seed : ${counts.events} event(s), ${counts.content} bloc(s) de contenu ajoutés`);
  return counts;
}
