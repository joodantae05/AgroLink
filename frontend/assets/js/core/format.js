// Conversions et echappement HTML communs aux vues ; aucune lecture absente ne devient zero.

/** Echappe les valeurs injectees dans un gabarit HTML pour afficher du texte sans l'executer. */
export function escapeHtml(value) {
  const input = value == null ? '' : String(value);
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Convertit une date API en objet Date ; null signale une date absente ou illisible. */
export function parseIsoDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Accepte un nombre ou sa representation textuelle et retourne null si la mesure est invalide.
 * La valeur 0 est une vraie mesure ; null, une chaine vide et un booleen ne le sont pas.
 */
export function parseSensorValue(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

/** Formate les nombres en francais, avec une decimale au besoin ; '-' represente une valeur absente. */
export function formatValue(value) {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  const decimals = Number.isInteger(n) ? 0 : 1;
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

/** Presente l'heure locale du navigateur apres conversion des dates recues de l'API. */
export function formatTimestamp(date) {
  if (!date) return '-';
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/** Traduit les niveaux metier en classes CSS ; une classe vide conserve le style normal. */
export function getStateBadgeClass(level) {
  if (level === 'danger') return 'danger';
  if (level === 'warn') return 'warn';
  return '';
}
