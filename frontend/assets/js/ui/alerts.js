// Affichage et filtres des alertes ; les regles et le stockage restent dans domain/alerts.js.

import { buildAlerts } from '../domain/alerts.js';
import { escapeHtml, getStateBadgeClass } from '../core/format.js';

/** Affiche les alertes courantes ou l'historique selon data-mode, et renvoie le nombre de lignes affichees. */
export function populateAlerts(snapshot, measuredAt) {
  const list = document.getElementById('alert-list');
  if (!list) return 0;

  const mode = list.dataset.mode === 'history' ? 'history' : 'latest';
  const alerts = buildAlerts(snapshot, measuredAt, mode, {
    sensorType: document.getElementById('alert-sensor')?.value || '',
    period: document.getElementById('alert-period')?.value || '24h'
  });

  if (alerts.length === 0) {
    const detail =
      mode === 'history'
        ? 'Aucun depassement enregistre pour les filtres selectionnes.'
        : 'Toutes les mesures sont dans les seuils configures.';
    list.innerHTML = `<div class="alert-item"><div><strong>Aucune alerte</strong><span>${escapeHtml(detail)}</span></div><span class="badge">OK</span></div>`;
    return 0;
  }

  list.innerHTML = alerts
    .map((alert) => {
      const badgeClass = getStateBadgeClass(alert.level);
      return `
        <div class="alert-item ${badgeClass}">
          <div>
            <strong>${escapeHtml(alert.title)}</strong>
            <span>${escapeHtml(alert.detail)}</span>
          </div>
          <span class="badge ${badgeClass}">${escapeHtml(alert.time)}</span>
        </div>
      `;
    })
    .join('');

  return alerts.length;
}

/** Le bouton Appliquer relance le cycle de rendu qui relira les valeurs des filtres dans la page. */
export function bindAlertFilters(refresh) {
  const applyButton = document.getElementById('apply-alert-filters');
  if (!applyButton) return;

  applyButton.addEventListener('click', () => {
    refresh();
  });
}
