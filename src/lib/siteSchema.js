import { z } from 'zod';

// Tout ce qui est modifiable depuis l'admin, page par page.
//
// Types de champs :
//  - text / textarea : remplit l'élément data-block="<clé>" du front
//    (valeur par défaut = le texte présent dans le HTML) ;
//  - image / video : chemin d'un média (/assets/... ou /media/...) qui remplace
//    `default` partout dans la page (ou une variable CSS si `cssVar`) ;
//  - list : remplace le contenu de l'élément data-list="<clé>" du front.
//  - seo_title / seo_description : <title> et <meta name="description">.

const GALLERY_DEFAULT = [
  { src: '/assets/img/nuit-lumieres-violettes.webp', w: 2560, h: 1444, size: 'band', alt: 'Explosion de lumières violettes au-dessus de la foule, la nuit' },
  { src: '/assets/img/dj-lasers.webp', w: 1100, h: 1650, size: 'big', alt: 'Un DJ sous une étoile de lasers verts et rouges' },
  { src: '/assets/img/foule-danse-dore.webp', w: 1600, h: 1067, size: 'normal', alt: 'Le public qui danse dans la lumière dorée du coucher de soleil' },
  { src: '/assets/img/groupe-faisceaux-dore.webp', w: 1600, h: 1067, size: 'normal', alt: 'Un groupe sur scène au coucher du soleil, dans des faisceaux de lumière dorée' },
  { src: '/assets/img/fille-portrait-dore.webp', w: 1600, h: 1067, size: 'normal', alt: 'Une festivalière rayonnante dans la lumière du soir' },
  { src: '/assets/img/foule-cornes-bleu.webp', w: 1100, h: 1650, size: 'normal', alt: 'La foule fait les cornes devant la scène, sous les lumières bleues de la nuit' },
];

const ABOUT_GALLERY_DEFAULT = [
  { src: '/assets/img/groupe-foule-coucher.webp', w: 1600, h: 1067, alt: "Vue d'ensemble : un groupe sur scène devant la foule, au coucher du soleil" },
  { src: '/assets/img/concert-faisceau-bleu.webp', w: 1600, h: 1067, alt: "Vue d'ensemble du concert la nuit, un faisceau de lumière bleue sur la foule" },
  { src: '/assets/img/scene-ensemble-dore.webp', w: 1600, h: 1067, alt: "Vue d'ensemble de la scène et du site, dans les faisceaux dorés du soir" },
];

const STATS_DEFAULT = [
  { value: '500+', label: 'spectateurs' },
  { value: '~20', label: 'groupes et artistes' },
  { value: '20 000 €', label: 'investis dans la scène' },
  { value: '3', label: 'lycées organisateurs' },
];

const TEAM_DEFAULT = [
  { name: 'Sarah', role: 'Coordination générale', text: 'Elle tient le cap : planning, partenaires, équipes. Elle fait avancer tout le monde dans la même direction.', wide: false },
  { name: 'Raphaël et Anaïs', role: 'Programmation et groupes', text: 'Ils repèrent les groupes, construisent le programme et font le lien entre les musiciens et la technique.', wide: false },
  { name: 'Mathis et Gauthier', role: 'Finances et subventions', text: "Budget, subventions, partenaires : ils trouvent l'argent et veillent à ce que chaque euro serve le festival.", wide: false },
  { name: 'Timothé et Vic', role: 'Direction artistique', text: 'Affiches, visuels, identité : tout ce que vous voyez du FestiVilar passe par eux.', wide: false },
  { name: 'Gabriel et Gaspard', role: 'Site et billetterie', text: "Ils ont conçu et développé ce site, de la page d'accueil jusqu'à votre billet.", wide: false },
  { name: 'Les MDL et leurs bénévoles', role: 'Tout le reste', text: "Montage, accueil, buvette, sécurité, rangement : sans eux, il n'y aurait pas de festival. Merci à chacun.", wide: true },
];

const SEO = (titleHelp) => ({
  id: 'seo',
  title: 'Google et partage',
  intro: "Ce qui s'affiche dans l'onglet du navigateur, sur Google et quand on partage le lien.",
  fields: [
    { key: 'seo_title', type: 'seo_title', label: "Titre de l'onglet", max: 120, help: titleHelp },
    { key: 'seo_description', type: 'seo_description', label: 'Description', max: 300, rows: 3, help: '150 caractères environ, avec la date et le lieu.' },
  ],
});

export const SITE = [
  {
    page: 'home',
    label: 'Accueil',
    path: '/home',
    sections: [
      {
        id: 'hero',
        title: 'Haut de page',
        intro: "Le grand titre et la vidéo de fond. La date et le lieu viennent de l'événement à la une (onglet Événements).",
        fields: [
          { key: 'hero_kicker', type: 'text', label: 'Petit texte au-dessus du titre', max: 80 },
          { key: 'hero_title', type: 'text', label: 'Grand titre', max: 80, help: 'Court et percutant : il est affiché en très grand.' },
          { key: 'hero_video', type: 'video', slot: 'landscape', label: 'Vidéo de fond (ordinateur, format paysage)', default: '/assets/img/hero-concert.mp4', help: 'MP4 muet 1280×720, 15 à 30 s, en boucle, idéalement moins de 6 Mo.' },
          { key: 'hero_video_mobile', type: 'video', slot: 'portrait', label: 'Vidéo de fond (téléphone, format vertical)', default: '/assets/img/hero-concert-mobile.mp4', help: 'MP4 muet vertical 540×960, idéalement moins de 3 Mo. Si la connexion est lente, le téléphone garde la photo.' },
          { key: 'hero_image', type: 'image', label: 'Photo de fond (ordinateur)', default: '/assets/img/hero-concert.webp', help: 'Affichée pendant le chargement de la vidéo, ou à sa place si la connexion est lente. Format paysage.' },
          { key: 'hero_image_mobile', type: 'image', label: 'Photo de fond (téléphone)', default: '/assets/img/hero-concert-mobile.webp', help: 'Même rôle, format portrait.' },
          { key: 'hero_insta_label', type: 'text', label: 'Bouton Instagram', max: 60 },
          { key: 'instagram', type: 'text', label: 'Compte Instagram (tout le site)', max: 31, pattern: '^@[\\w.]{1,30}$', help: 'Avec le @, par exemple @festi.vilar. Tous les liens Instagram du site pointent vers ce compte.' },
        ],
      },
      {
        id: 'soiree',
        title: 'La soirée',
        fields: [
          { key: 'soiree_title', type: 'text', label: 'Titre de la section', max: 60 },
          { key: 'hero_subtitle', type: 'text', label: 'Accroche', max: 160 },
          { key: 'intro', type: 'textarea', label: 'Présentation', max: 1000 },
          { key: 'cta_label', type: 'text', label: 'Bouton de réservation', max: 60 },
        ],
      },
      {
        id: 'programme',
        title: 'Programmation',
        intro: "Les groupes s'ajoutent dans l'onglet Événements, sur l'événement à la une.",
        fields: [
          { key: 'programme_title', type: 'text', label: 'Titre de la section', max: 60 },
          { key: 'lineup_intro', type: 'textarea', label: 'Texte de présentation', max: 1000 },
          { key: 'programme_photo', type: 'image', label: 'Photo', default: '/assets/img/groupe-scene-coucher.webp', help: 'Format paysage.' },
          { key: 'programme_caption', type: 'text', label: 'Légende de la photo', max: 120 },
        ],
      },
      {
        id: 'edition',
        title: 'Édition précédente et galerie',
        fields: [
          { key: 'fv_title', type: 'text', label: 'Titre', max: 60 },
          { key: 'fv_subtitle', type: 'text', label: 'Accroche', max: 160 },
          { key: 'fv_text', type: 'textarea', label: 'Texte', max: 1000 },
          { key: 'fv_link', type: 'text', label: 'Lien vers la page À propos', max: 60 },
          {
            key: 'photo_credits',
            type: 'list',
            label: 'Crédits photo',
            help: 'Les comptes Instagram des photographes, affichés sous les galeries (accueil et À propos).',
            itemLabel: 'photographe',
            max: 6,
            item: {
              handle: { type: 'text', label: 'Compte Instagram (avec le @)', max: 31, pattern: '^@[\\w.]{1,30}$' },
            },
            default: [{ handle: '@nina.ealg' }, { handle: '@studio_rossignolofficiel' }],
          },
          {
            key: 'gallery',
            type: 'list',
            label: 'Photos de la galerie',
            help: "Dans l'ordre d'affichage. « Bandeau » = toute la largeur, « Grande » = deux colonnes.",
            itemLabel: 'photo',
            max: 24,
            item: {
              src: { type: 'image', label: 'Photo' },
              alt: { type: 'text', label: 'Description (pour les malvoyants et Google)', max: 200 },
              size: { type: 'choice', label: 'Taille', options: { band: 'Bandeau', big: 'Grande', normal: 'Normale' } },
            },
            default: GALLERY_DEFAULT,
          },
        ],
      },
      {
        id: 'infos',
        title: 'Infos pratiques',
        intro: "Date, horaires, lieu et tarif viennent de l'événement à la une (onglet Événements).",
        fields: [
          { key: 'infos_title', type: 'text', label: 'Titre de la section', max: 60 },
          { key: 'infos_photo', type: 'image', label: 'Photo', default: '/assets/img/coucher-soleil-food-truck.webp', help: 'Format portrait.' },
          { key: 'infos_caption', type: 'text', label: 'Légende de la photo', max: 160 },
          { key: 'sum_date', type: 'text', label: 'Rubrique 1 : titre', max: 60 },
          { key: 'sum_place', type: 'text', label: 'Rubrique 2 : titre', max: 60 },
          { key: 'sum_price', type: 'text', label: 'Rubrique 3 : titre', max: 60 },
          { key: 'booking_help', type: 'textarea', label: 'Rubrique 3 : comment réserver', max: 1000 },
          { key: 'sum_onsite', type: 'text', label: 'Rubrique 4 : titre', max: 60 },
          { key: 'on_site', type: 'textarea', label: 'Rubrique 4 : texte', max: 1000 },
          { key: 'sum_return', type: 'text', label: 'Rubrique 5 : titre', max: 60 },
          { key: 'return_reminder', type: 'textarea', label: 'Rubrique 5 : texte', max: 1000 },
          { key: 'infos_cta', type: 'text', label: 'Bouton en bas', max: 60 },
        ],
      },
      SEO('Par exemple : « MDL\'s Winter Party by FestiVilar | 20 février 2027, Aramon ».'),
    ],
  },
  {
    page: 'about',
    label: 'À propos',
    path: '/about',
    sections: [
      {
        id: 'banner',
        title: 'Bandeau',
        fields: [
          { key: 'title', type: 'text', label: 'Titre', max: 80 },
          { key: 'tagline', type: 'text', label: 'Sous-titre', max: 160 },
          { key: 'banner_image', type: 'image', label: 'Photo du bandeau', default: '/assets/img/final-sur-scene.webp', cssVar: '--banner', help: 'Format paysage.' },
        ],
      },
      {
        id: 'chiffres',
        title: 'Chiffres clés',
        fields: [
          {
            key: 'stats',
            type: 'list',
            label: 'Chiffres',
            help: '4 chiffres, c’est l’idéal pour la mise en page.',
            itemLabel: 'chiffre',
            max: 8,
            item: {
              value: { type: 'text', label: 'Chiffre', max: 20 },
              label: { type: 'text', label: 'Légende', max: 60 },
            },
            default: STATS_DEFAULT,
          },
          { key: 'stats_note', type: 'text', label: 'Phrase sous les chiffres', max: 200 },
        ],
      },
      {
        id: 'festival',
        title: 'Le festival',
        fields: [
          { key: 'festival_title', type: 'text', label: 'Titre de la section', max: 60 },
          { key: 'story', type: 'textarea', label: 'Texte court', max: 3000 },
          { key: 'story_more', type: 'text', label: 'Bouton « en savoir plus »', max: 60 },
          { key: 'story_long', type: 'textarea', label: 'Texte détaillé', max: 8000, rows: 10, help: 'Laisse une ligne vide entre deux paragraphes.' },
          { key: 'history_title', type: 'text', label: "Titre de l'historique", max: 120 },
          { key: 'history', type: 'textarea', label: 'Historique', max: 3000 },
          {
            key: 'about_gallery',
            type: 'list',
            label: 'Photos sous le texte',
            help: '3 photos, c’est l’idéal.',
            itemLabel: 'photo',
            max: 6,
            item: {
              src: { type: 'image', label: 'Photo' },
              alt: { type: 'text', label: 'Description', max: 200 },
            },
            default: ABOUT_GALLERY_DEFAULT,
          },
        ],
      },
      {
        id: 'organisation',
        title: 'Qui organise ?',
        fields: [
          { key: 'organisation_title', type: 'text', label: 'Titre de la section', max: 60 },
          { key: 'organisation', type: 'textarea', label: 'Texte', max: 3000 },
        ],
      },
      {
        id: 'equipe',
        title: "L'équipe",
        fields: [
          { key: 'team_title', type: 'text', label: 'Titre de la section', max: 60 },
          {
            key: 'team',
            type: 'list',
            label: "Membres de l'équipe",
            help: 'Un bloc par pôle. Coche « Toute la largeur » pour un bloc de remerciement.',
            itemLabel: 'membre',
            max: 30,
            item: {
              name: { type: 'text', label: 'Prénom(s)', max: 80 },
              role: { type: 'text', label: 'Rôle', max: 80 },
              text: { type: 'textarea', label: 'Ce qu’il ou elle fait', max: 400 },
              wide: { type: 'bool', label: 'Toute la largeur' },
            },
            default: TEAM_DEFAULT,
          },
        ],
      },
      {
        id: 'contact',
        title: 'Contact',
        fields: [
          { key: 'contact_title', type: 'text', label: 'Titre de la section', max: 60 },
          { key: 'contact', type: 'textarea', label: 'Texte', max: 1000 },
          { key: 'contact_cta', type: 'text', label: 'Bouton vers la billetterie', max: 60 },
        ],
      },
      SEO('Par exemple : « À propos | FestiVilar, le festival des lycéens ».'),
    ],
  },
  {
    page: 'reservation',
    label: 'Billetterie',
    path: '/reservation',
    sections: [
      {
        id: 'banner',
        title: 'Bandeau',
        intro: "Le nom, la date, le lieu et le prix viennent de l'événement à la une. Le formulaire vient de HelloAsso.",
        fields: [
          { key: 'title', type: 'text', label: 'Titre', max: 60 },
          { key: 'banner_image', type: 'image', label: 'Photo du bandeau', default: '/assets/img/nuit-lumieres-violettes.webp', cssVar: '--banner', help: 'Format paysage.' },
        ],
      },
      {
        id: 'privacy',
        title: 'Données personnelles',
        fields: [{ key: 'privacy', type: 'textarea', label: 'Mention sous le formulaire', max: 1500 }],
      },
      SEO('Par exemple : « Billetterie | MDL\'s Winter Party by FestiVilar ».'),
    ],
  },
];

export const PAGE_KEYS = SITE.map((p) => p.page);

export function fieldsOf(page) {
  const def = SITE.find((p) => p.page === page);
  return def ? def.sections.flatMap((s) => s.fields) : [];
}

export const findField = (page, key) => fieldsOf(page).find((f) => f.key === key);

// ---------- Validation ----------

// Média : fichier du front ou de la médiathèque. Pas de ../, pas de schéma.
export const MEDIA_PATH = /^\/(assets|media)\/[\w\-/]+\.(webp|jpe?g|png|avif|mp4|webm)$/i;
const mediaPath = z.string().trim().max(300).regex(MEDIA_PATH, 'média invalide : choisis-le dans la médiathèque');

function itemSchema(spec) {
  const shape = {};
  for (const [name, f] of Object.entries(spec)) {
    if (f.type === 'image') shape[name] = mediaPath;
    else if (f.type === 'bool') shape[name] = z.boolean().optional().default(false);
    else if (f.type === 'choice') shape[name] = z.enum(Object.keys(f.options));
    else {
      let t = z.string().trim().max(f.max ?? 500);
      if (f.pattern) t = t.regex(new RegExp(f.pattern), 'format invalide (ex. @compte)');
      shape[name] = t;
    }
  }
  if (spec.src) {
    shape.w = z.number().int().min(1).max(20000).optional();
    shape.h = z.number().int().min(1).max(20000).optional();
  }
  return z.object(shape).strip();
}

export function fieldSchema(field) {
  switch (field.type) {
    case 'image':
    case 'video':
      return mediaPath;
    case 'list':
      return z.array(itemSchema(field.item)).max(field.max ?? 50);
    default: {
      let s = z.string().trim().max(field.max ?? 20000);
      if (field.pattern) s = s.regex(new RegExp(field.pattern), 'format invalide');
      return s;
    }
  }
}

// Valeur stockée en base (string) <-> valeur JS
export const encodeValue = (field, v) => (field.type === 'list' ? JSON.stringify(v) : v);

export function decodeValue(field, raw) {
  if (raw === undefined || raw === null) return undefined;
  if (field.type !== 'list') return raw;
  try {
    const parsed = fieldSchema(field).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
