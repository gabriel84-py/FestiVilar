// Données initiales. Idempotent : INSERT OR IGNORE, donc relancer le seed
// n'écrase jamais ce qui a été modifié depuis l'admin.

export const TEASING_SLUG = 'concert-teasing';

const EVENTS = [
  {
    slug: TEASING_SLUG,
    title: 'Concert de teasing',
    description: 'Le concert qui lance le FestiVilar. Infos à venir !',
    starts_at: null, // à renseigner depuis l'admin
    venue: null,
    ha_form_type: 'Event',
    ha_form_slug: null, // slug du formulaire HelloAsso, à renseigner
    published: 0,
  },
];

const CONTENT = [
  { page: 'home', key: 'hero_title', value: 'FestiVilar', position: 0 },
  { page: 'home', key: 'hero_subtitle', value: 'Le festival arrive bientôt.', position: 1 },
  { page: 'home', key: 'intro', value: 'Rendez-vous au concert de teasing pour lancer l\'aventure !', position: 2 },
  { page: 'about', key: 'title', value: 'À propos du FestiVilar', position: 0 },
  { page: 'about', key: 'story', value: 'Présentation du festival, de l\'association et de l\'équipe.', position: 1 },
  { page: 'about', key: 'contact', value: 'contact@festivilar.fr', position: 2 },
];

export function seed(db, { logger } = {}) {
  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO events (slug, title, description, starts_at, venue, ha_form_type, ha_form_slug, published)
    VALUES (@slug, @title, @description, @starts_at, @venue, @ha_form_type, @ha_form_slug, @published)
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
