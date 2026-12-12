-- 003 : infos pratiques des événements + MDL's Winter Party (concert de teasing)

ALTER TABLE events ADD COLUMN ends_at     TEXT;     -- ISO 8601, NULL = début + 6 h
ALTER TABLE events ADD COLUMN doors_at    TEXT;     -- ouverture des portes
ALTER TABLE events ADD COLUMN address     TEXT;
ALTER TABLE events ADD COLUMN price_cents INTEGER CHECK (price_cents IS NULL OR price_cents >= 0);
-- Jauge de la salle : sert uniquement au taux de remplissage dans l'admin.
-- La vraie limite des ventes se règle dans HelloAsso.
ALTER TABLE events ADD COLUMN capacity    INTEGER CHECK (capacity IS NULL OR capacity > 0);

CREATE INDEX idx_orders_event_date ON orders(event_id, ordered_at);

-- L'ancien événement provisoire « concert-teasing » devient la Winter Party,
-- seulement s'il n'a jamais été touché (pas de formulaire, pas de commande).
UPDATE events SET
  slug         = 'winter-party',
  title        = 'MDL''s Winter Party - by FestiVilar',
  description  = 'Une soirée de concerts des groupes lycéens d''Aubanel et de Jean Vilar, organisée par la MDL sous la bannière FestiVilar, pour lancer la saison du festival en plein hiver. Des groupes de lycéens, une vraie scène, 3 €, un samedi soir de février.',
  starts_at    = '2027-02-20T19:00:00+01:00',
  ends_at      = '2027-02-21T00:00:00+01:00',
  venue        = 'Salle des fêtes Eugène Lacroix',
  address      = '10 avenue Jean Moulin, 30390 Aramon',
  price_cents  = 300,
  ha_form_type = 'Event',
  ha_form_slug = 'mdl-s-winter-party',
  published    = 1
WHERE slug = 'concert-teasing'
  AND ha_form_slug IS NULL
  AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.event_id = events.id);

-- Textes d'accueil par défaut -> version Winter Party (seulement s'ils n'ont pas été modifiés)
UPDATE content_blocks SET value = 'MDL''s Winter Party'
  WHERE page = 'home' AND key = 'hero_title' AND value = 'FestiVilar';
UPDATE content_blocks SET value = 'by FestiVilar · Samedi 20 février 2027 · Aramon'
  WHERE page = 'home' AND key = 'hero_subtitle' AND value = 'Le festival arrive bientôt.';
UPDATE content_blocks SET value = 'Des groupes de lycéens, une vraie scène, 3 €, un samedi soir de février.'
  WHERE page = 'home' AND key = 'intro' AND value = 'Rendez-vous au concert de teasing pour lancer l''aventure !';
