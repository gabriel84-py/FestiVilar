-- 004 : blocs de contenu alignés sur le front (branche front)
-- On ne touche qu'aux textes encore à leur valeur par défaut : ce qui a été
-- modifié dans l'admin est conservé. Les nouveaux blocs sont ajoutés par le seed.

UPDATE content_blocks SET value = 'Des groupes de lycéens, une vraie scène.'
  WHERE page = 'home' AND key = 'hero_subtitle' AND value = 'by FestiVilar · Samedi 20 février 2027 · Aramon';

UPDATE content_blocks SET value = 'Les groupes des lycées Aubanel et Jean Vilar en concert, 3 € l''entrée, un samedi soir de février. La soirée qui lance la saison du FestiVilar.'
  WHERE page = 'home' AND key = 'intro' AND value = 'Des groupes de lycéens, une vraie scène, 3 €, un samedi soir de février.';

UPDATE content_blocks SET value = 'Réserver ma place · 3 €'
  WHERE page = 'home' AND key = 'cta_label' AND value = 'Réserver ma place (3 €)';

-- Remplacé par les infos structurées de l'événement + le bloc on_site
DELETE FROM content_blocks
  WHERE page = 'home' AND key = 'practical'
    AND value = '19h - minuit · Salle des fêtes Eugène Lacroix, 10 avenue Jean Moulin, 30390 Aramon · Ouvert à tous · Buvette et restauration sur place';
