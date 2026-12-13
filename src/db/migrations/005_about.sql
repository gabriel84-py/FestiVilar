-- 005 : page À propos (textes de design/textes-a-propos.md)
-- Remplace les textes encore à leur valeur par défaut ; ce qui a été modifié
-- dans l'admin est conservé. Les nouveaux blocs (tagline, story_long, history)
-- sont ajoutés par le seed.

UPDATE content_blocks SET value = 'Le FestiVilar est un vrai festival imaginé, financé et monté par des lycéens. Pour sa première édition, le 30 mai 2026 au lycée Jean Vilar, plus de 500 spectateurs ont découvert une vingtaine de groupes et d''artistes sur une grande scène, avec des ingés son professionnels, des danseurs et un village associatif. Notre ambition : offrir aux jeunes talents une scène à leur mesure, et à tous une belle soirée.'
  WHERE page = 'about' AND key = 'story' AND value = 'Le FestiVilar est le festival porté par les lycéens. La MDL''s Winter Party le fait vivre entre deux éditions : une soirée conviviale où les groupes lycéens jouent devant leurs amis, leurs familles et le public local.';

UPDATE content_blocks SET value = 'Le FestiVilar est porté par les Maisons des Lycéens (MDL) de trois lycées : Jean Vilar à Villeneuve-lès-Avignon, Théodore Aubanel et Frédéric Mistral à Avignon. Chaque MDL est une association loi 1901 gérée par des élèves. La MDL de Jean Vilar pilote le projet et en assure l''essentiel de l''organisation.'
  WHERE page = 'about' AND key = 'organisation' AND value = 'Organisé par la Maison des Lycéens (MDL) du lycée Jean Vilar, sous la bannière FestiVilar, avec les lycées Théodore Aubanel et Jean Vilar.';

UPDATE content_blocks SET value = 'Une question, une envie de jouer ou de nous rejoindre comme bénévole ? Écris-nous sur Instagram : @festi.vilar', position = 6
  WHERE page = 'about' AND key = 'contact' AND value = 'Instagram : @festi.vilar';
