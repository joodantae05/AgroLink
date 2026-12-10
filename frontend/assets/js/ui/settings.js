// Formulaire des seuils et listes de capteurs communes aux pages.

import { escapeHtml, formatValue } from '../core/format.js';
import { sensorThresholds, saveSensorThreshold } from '../domain/sensors.js';

/** Remplit les listes de capteurs des parametres et filtres, en conservant la selection si elle existe. */
export function populateSensorOptions(sensors) {
  const selectIds = ['sensor', 'alert-sensor'];

  selectIds.forEach((selectId) => {
    const select = document.getElementById(selectId);
    if (!select) return;

    const previousValue = select.value;
    const isAlertFilter = selectId === 'alert-sensor';

    const options = sensors.map(
      (sensor) =>
        `<option value="${escapeHtml(sensor.type)}">${escapeHtml(sensor.label)} (${escapeHtml(sensor.unit)})</option>`
    );

    if (isAlertFilter) {
      options.unshift('<option value="">Tous les capteurs</option>');
    }

    select.innerHTML = options.join('');

    if (previousValue && [...select.options].some((opt) => opt.value === previousValue)) {
      select.value = previousValue;
    }
  });
}

/** Donne un retour de validation ou de sauvegarde dans la zone accessible du formulaire. */
export function setThresholdStatus(message, level) {
  const status = document.getElementById('threshold-status');
  if (!status) return;

  status.textContent = message || '';
  status.classList.remove('is-warn', 'is-danger');
  if (level === 'warn') status.classList.add('is-warn');
  if (level === 'danger') status.classList.add('is-danger');
}

/** Charge les seuils du capteur selectionne ; les bornes HTML d'humidite aident a rester entre 0 et 100 %. */
export function updateThresholdForm(sensors) {
  const sensorSelect = document.getElementById('sensor');
  const minInput = document.getElementById('min');
  const maxInput = document.getElementById('max');
  const summary = document.getElementById('threshold-summary');
  if (!sensorSelect || !minInput || !maxInput) return;

  const sensorType = sensorSelect.value;
  const limits = sensorThresholds[sensorType];
  const sensor = sensors.find((item) => item.type === sensorType);
  if (!limits || !sensor) return;

  minInput.value = limits.min;
  maxInput.value = limits.max;
  minInput.min = sensorType === 'temperature' ? '' : '0';
  maxInput.max = sensorType === 'temperature' ? '' : '100';
  if (summary) {
    summary.textContent = `Plage active: ${formatValue(limits.min)} a ${formatValue(limits.max)} ${sensor.unit}.`;
  }
  setThresholdStatus('', 'ok');
}

/**
 * Relie le changement de capteur et la soumission du formulaire aux regles de seuils.
 * La sauvegarde reste locale au navigateur et ne cree pas de requete vers la base Django.
 */
export function bindThresholdSettings(sensors) {
  const form = document.getElementById('threshold-form');
  const sensorSelect = document.getElementById('sensor');
  const minInput = document.getElementById('min');
  const maxInput = document.getElementById('max');
  if (!form || !sensorSelect || !minInput || !maxInput) return;

  sensorSelect.addEventListener('change', () => updateThresholdForm(sensors));
  updateThresholdForm(sensors);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // Valider les nombres, leur ordre et les bornes d'humidite avant toute mise a jour des reglages.
    const sensorType = sensorSelect.value;
    const min = Number(minInput.value);
    const max = Number(maxInput.value);

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      setThresholdStatus('Saisissez deux valeurs numeriques.', 'danger');
      return;
    }
    if (min >= max) {
      setThresholdStatus('La valeur minimale doit etre inferieure au maximum.', 'danger');
      return;
    }
    if (sensorType !== 'temperature' && (min < 0 || max > 100)) {
      setThresholdStatus('Les seuils d humidite doivent rester entre 0 et 100 %.', 'danger');
      return;
    }
    if (!saveSensorThreshold(sensorType, min, max)) {
      setThresholdStatus('Impossible de sauvegarder ces seuils.', 'danger');
      return;
    }

    updateThresholdForm(sensors);
    setThresholdStatus('Seuils sauvegardes et appliques aux alertes.', 'ok');
  });
}
