// Requetes declenchees par les clics ; le rafraichissement est fourni par main.js.
import { saveLatestReadings, startMeasurements, stopMeasurements } from '../api/client.js';
import { setSaveStatus, setStartStatus } from './measurement-status.js';

/**
 * Branche le clic d'enregistrement et affiche le nombre de mesures sauvegardees.
 * refresh est le rappel fourni par main.js pour relire l'etat API apres la requete.
 */
export function bindSaveButton(refresh) {
  const saveButton = document.getElementById('save-readings-button');
  if (!saveButton) return;

  saveButton.addEventListener('click', async () => {
    // Le rafraichissement periodique consulte aussi busy pour ne pas autoriser un second clic.
    saveButton.dataset.busy = '1';
    saveButton.disabled = true;
    setSaveStatus('Enregistrement...', 'warn');

    try {
      const body = await saveLatestReadings();
      const saved = body.saved || 0;
      setSaveStatus(saved > 0 ? `${saved} mesure(s) enregistree(s).` : 'Mesure deja enregistree.', 'ok');
    } catch (_error) {
      setSaveStatus('Aucune mesure live a enregistrer.', 'danger');
    } finally {
      // Liberer le bouton et relire le snapshot, que l'ecriture ait reussi ou echoue.
      saveButton.dataset.busy = '0';
      await refresh();
    }
  });
}

/** Envoie une demande de demarrage ; le prochain snapshot confirme la commande et l'arrivee du live. */
export function bindStartButton(refresh) {
  const startButton = document.getElementById('start-measurements-button');
  if (!startButton) return;

  startButton.addEventListener('click', async () => {
    startButton.dataset.busy = '1';
    startButton.disabled = true;
    setStartStatus('Commande envoyee...', 'warn');

    try {
      await startMeasurements();
      setStartStatus('Demarrage demande. En attente du live.', 'warn');
    } catch (_error) {
      setStartStatus('Impossible de demarrer les mesures.', 'danger');
    } finally {
      startButton.dataset.busy = '0';
      await refresh();
    }
  });
}

/** Envoie la demande d'arret, puis relit l'etat du device pour actualiser les controles. */
export function bindStopButton(refresh) {
  const stopButton = document.getElementById('stop-measurements-button');
  if (!stopButton) return;

  stopButton.addEventListener('click', async () => {
    stopButton.dataset.busy = '1';
    stopButton.disabled = true;
    setStartStatus('Arret demande...', 'warn');

    try {
      await stopMeasurements();
      setStartStatus('Arret envoye. Le live va se figer.', 'ok');
    } catch (_error) {
      setStartStatus('Impossible d arreter les mesures.', 'danger');
    } finally {
      stopButton.dataset.busy = '0';
      await refresh();
    }
  });
}
