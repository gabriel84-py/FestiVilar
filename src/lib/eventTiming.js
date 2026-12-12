// Calculs liés au calendrier d'un événement (statut, billetterie ouverte, J-x).
// Les dates sont stockées en ISO 8601 avec fuseau (ex. 2027-02-20T19:00:00+01:00).

// Si la fin n'est pas renseignée, on considère qu'un événement dure 6 h.
const DEFAULT_DURATION_MS = 6 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

const ts = (iso) => (iso ? Date.parse(iso) : null);

export function eventWindow(event) {
  const start = ts(event.starts_at);
  const end = ts(event.ends_at) ?? (start !== null ? start + DEFAULT_DURATION_MS : null);
  return { start, end };
}

// 'tba' (date pas fixée) | 'upcoming' | 'ongoing' | 'past'
export function eventStatus(event, now = Date.now()) {
  const { start, end } = eventWindow(event);
  if (start === null) return 'tba';
  if (now < start) return 'upcoming';
  if (now < end) return 'ongoing';
  return 'past';
}

// La billetterie est affichée tant que l'événement n'est pas terminé, qu'il
// est publié, lié à un formulaire HelloAsso et non purgé. La jauge et la
// fermeture des ventes restent gérées dans HelloAsso.
export function isBookingOpen(event, now = Date.now()) {
  return (
    event.published === 1 &&
    Boolean(event.ha_form_slug) &&
    !event.purged_at &&
    eventStatus(event, now) !== 'past'
  );
}

// Nombre de jours avant le début (J-x), arrondi au jour supérieur. null si passé ou sans date.
export function daysUntil(event, now = Date.now()) {
  const { start } = eventWindow(event);
  if (start === null || now >= start) return null;
  return Math.ceil((start - now) / DAY_MS);
}

// Vérifie la cohérence ouverture des portes <= début < fin.
export function timingErrors({ starts_at, ends_at, doors_at }) {
  const errors = [];
  const start = ts(starts_at);
  if (ts(ends_at) !== null && (start === null || ts(ends_at) <= start)) {
    errors.push({ path: 'endsAt', message: 'doit être après la date de début' });
  }
  if (ts(doors_at) !== null && (start === null || ts(doors_at) > start)) {
    errors.push({ path: 'doorsAt', message: 'doit être avant (ou égale à) la date de début' });
  }
  return errors;
}
