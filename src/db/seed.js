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
  // /home : jusqu'au 20/02/2027, la page sert d'abord à faire réserver.
  // Chaque clé correspond à un élément data-block="<clé>" du front.
  { page: 'home', key: 'hero_kicker', value: 'by FestiVilar', position: 0 },
  { page: 'home', key: 'hero_title', value: "MDL's Winter Party", position: 1 },
  { page: 'home', key: 'hero_subtitle', value: 'Des groupes de lycéens, une vraie scène.', position: 2 },
  { page: 'home', key: 'intro', value: "Les groupes des lycées Aubanel et Jean Vilar en concert, 3 € l'entrée, un samedi soir de février. La soirée qui lance la saison du FestiVilar.", position: 3 },
  { page: 'home', key: 'cta_label', value: 'Réserver ma place · 3 €', position: 4 },
  { page: 'home', key: 'lineup_intro', value: 'Sur scène : les groupes des lycées Théodore Aubanel (Avignon) et Jean Vilar (Villeneuve-lès-Avignon). Line-up complet bientôt.', position: 5 },
  { page: 'home', key: 'booking_help', value: "Réserve en ligne sur la page Billetterie (paiement sécurisé HelloAsso). Tu reçois ton billet avec QR code par e-mail : montre-le à l'entrée, sur ton téléphone ou imprimé.", position: 6 },
  { page: 'home', key: 'on_site', value: 'Buvette et restauration sur place. Soirée ouverte à tous.', position: 7 },
  { page: 'home', key: 'return_reminder', value: 'La soirée finit à minuit : pense à ton retour avant de venir (covoiturage, parents...).', position: 8 },
  { page: 'home', key: 'instagram', value: '@festi.vilar', position: 9 },
  // /about : chaque clé remplit data-block="<clé>" de about.html (l'équipe est en dur dans le HTML)
  { page: 'about', key: 'title', value: 'À propos du FestiVilar', position: 0 },
  { page: 'about', key: 'tagline', value: 'Le festival des lycéens, fait par des lycéens.', position: 1 },
  { page: 'about', key: 'story', value: "Le FestiVilar est un vrai festival imaginé, financé et monté par des lycéens. Pour sa première édition, le 30 mai 2026 au lycée Jean Vilar, plus de 500 spectateurs ont découvert une vingtaine de groupes et d'artistes sur une grande scène, avec des ingés son professionnels, des danseurs et un village associatif. Notre ambition : offrir aux jeunes talents une scène à leur mesure, et à tous une belle soirée.", position: 2 },
  { page: 'about', key: 'story_long', value: "Le FestiVilar, c'est un vrai festival imaginé, financé et monté par des élèves. Sa première édition a eu lieu le 30 mai 2026 sur le plateau sportif du lycée Jean Vilar, à Villeneuve-lès-Avignon.\n\nCe soir-là, plus de 500 spectateurs étaient au rendez-vous. Sur une grande scène, avec des ingénieurs du son professionnels, une vingtaine de groupes et d'artistes se sont succédé : des concerts, des danseurs, et tout autour un village associatif avec Amnesty International, AIDES et d'autres associations engagées. Plus de 20 000 € ont été investis pour que la soirée soit à la hauteur de ceux qui la font vivre.\n\nNotre ambition est simple : offrir aux jeunes talents une vraie scène, dans des conditions professionnelles, devant leurs amis, leurs familles et tous ceux qui ont envie de les découvrir. Un festival ouvert à tous, organisé avec exigence, où l'on vient pour la musique et pour passer une belle soirée ensemble.\n\nEn attendant la deuxième édition, la MDL's Winter Party du 20 février 2027 fait vivre le FestiVilar en plein hiver.", position: 3 },
  { page: 'about', key: 'history', value: "Avant le FestiVilar, il y avait le VMP : une scène que la MDL du lycée Jean Vilar ouvrait chaque année à ses musiciens. Dix éditions plus tard, on a eu envie d'aller plus loin : inviter les autres lycées, monter une vraie scène et en faire un festival.", position: 4 },
  { page: 'about', key: 'organisation', value: "Le FestiVilar est porté par les Maisons des Lycéens (MDL) de trois lycées : Jean Vilar à Villeneuve-lès-Avignon, Théodore Aubanel et Frédéric Mistral à Avignon. Chaque MDL est une association loi 1901 gérée par des élèves. La MDL de Jean Vilar pilote le projet et en assure l'essentiel de l'organisation.", position: 5 },
  { page: 'about', key: 'contact', value: "Une question, une envie de jouer ou de nous rejoindre comme bénévole ? Écris-nous sur Instagram : @festi.vilar", position: 6 },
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
