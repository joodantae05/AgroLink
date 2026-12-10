// Acces au stockage local : un navigateur qui le bloque ne doit pas interrompre le suivi.

/**
 * Relit un objet JSON depuis le navigateur.
 * Le repli couvre une cle absente, des donnees corrompues et un stockage interdit par le navigateur.
 */
export function readStoredJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (_error) {
    return fallback;
  }
}

/** Retourne false si l'ecriture est bloquee ou si le quota est atteint, sans interrompre l'interface. */
export function writeStoredJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_error) {
    return false;
  }
}
