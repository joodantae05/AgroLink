// Rendu de l'etat du flux et activation des boutons selon les dernieres mesures.
import { hasUsableReadings } from '../domain/sensors.js';

/** Affiche le retour de sauvegarde avec la couleur du niveau fourni : normal, warn ou danger. */
export function setSaveStatus(message, level) {
  const statusEl = document.getElementById('save-status');
  if (!statusEl) return;

  statusEl.textContent = message || '';
  statusEl.classList.remove('is-warn', 'is-danger');
  if (level === 'warn') statusEl.classList.add('is-warn');
  if (level === 'danger') statusEl.classList.add('is-danger');
}

/** Affiche le retour des commandes de mesure, sur les pages qui possedent cette zone de statut. */
export function setStartStatus(message, level) {
  const statusEl = document.getElementById('start-status');
  if (!statusEl) return;

  statusEl.textContent = message || '';
  statusEl.classList.remove('is-warn', 'is-danger');
  if (level === 'warn') statusEl.classList.add('is-warn');
  if (level === 'danger') statusEl.classList.add('is-danger');
}

/** Distingue flux recent, attente de donnees, mesure arretee, repli BDD et API indisponible. */
export function updateLiveStatus(liveSnapshot, snapshot) {
  const liveStatus = document.getElementById('live-status');
  // L'heure de reception serveur sert en priorite pour estimer la fraicheur de la transmission.
  const referenceDate = liveSnapshot.receivedAt || liveSnapshot.measuredAt;
  const ageSeconds = referenceDate ? (Date.now() - referenceDate.getTime()) / 1000 : null;
  const hasValues = hasUsableReadings(snapshot);

  let label = 'En attente';
  let level = 'warn';

  if (liveSnapshot.measurementStarted && liveSnapshot.source === 'live' && hasValues && ageSeconds !== null && ageSeconds <= 12) {
    label = 'Live actif';
    level = 'ok';
  } else if (liveSnapshot.measurementStarted) {
    label = 'Demarrage';
    level = 'warn';
  } else if (liveSnapshot.source === 'live' && hasValues) {
    label = 'Mesure arretee';
    level = 'warn';
  } else if (liveSnapshot.source === 'database' && hasValues) {
    label = 'Base';
    level = 'warn';
  } else if (liveSnapshot.source === 'offline') {
    label = 'API indisponible';
    level = 'danger';
  }

  if (liveStatus) {
    liveStatus.textContent = label;
    liveStatus.classList.remove('is-warn', 'is-danger');
    if (level === 'warn') liveStatus.classList.add('is-warn');
    if (level === 'danger') liveStatus.classList.add('is-danger');
  }
}

/** Un rafraichissement automatique ne doit pas reactiver un bouton pendant sa requete. */
export function updateMeasurementControls(liveSnapshot, snapshot) {
  const startButton = document.getElementById('start-measurements-button');
  const stopButton = document.getElementById('stop-measurements-button');
  const referenceDate = liveSnapshot.receivedAt || liveSnapshot.measuredAt;
  const ageSeconds = referenceDate ? Math.max(0, Math.round((Date.now() - referenceDate.getTime()) / 1000)) : null;
  const hasValues = hasUsableReadings(snapshot);

  const isBusy = (startButton && startButton.dataset.busy === '1') || (stopButton && stopButton.dataset.busy === '1');
  if (startButton) startButton.disabled = Boolean(isBusy || liveSnapshot.measurementStarted);
  if (stopButton) stopButton.disabled = Boolean(isBusy || !liveSnapshot.measurementStarted);

  if (liveSnapshot.measurementStarted && liveSnapshot.source === 'live' && ageSeconds !== null && ageSeconds <= 12) {
    setStartStatus(`Live recu il y a ${ageSeconds} s.`, 'ok');
  } else if (liveSnapshot.measurementStarted) {
    setStartStatus('Commande active, attente telemetrie.', 'warn');
  } else if (liveSnapshot.source === 'live' && hasValues) {
    setStartStatus('Mesures arretees. Dernier live conserve.', 'warn');
  } else {
    setStartStatus('Mesures non demarrees.', 'warn');
  }
}

/** Une mesure deja sauvegardee reste affichee, mais ne doit pas etre enregistree deux fois. */
export function updateSaveButton(liveSnapshot, snapshot) {
  const saveButton = document.getElementById('save-readings-button');
  if (!saveButton) return;

  const isBusy = saveButton.dataset.busy === '1';
  const canSave = liveSnapshot.source === 'live' && !liveSnapshot.savedAt && hasUsableReadings(snapshot);
  saveButton.disabled = isBusy || !canSave;
}
