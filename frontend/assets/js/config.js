// Configuration commune du navigateur et catalogue des capteurs du montage.
// Reprendre le nom de la machine qui sert la page permet aussi un acces depuis le reseau local.
export const DEFAULT_API_ORIGIN =
  window.location.protocol === 'http:' || window.location.protocol === 'https:'
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : 'http://localhost:8000';
export const API_BASE = window.AGROLINK_API_BASE || `${DEFAULT_API_ORIGIN}/api/v1`;
// Un identifiant vide laisse l'API choisir le dernier device disponible.
export const DEVICE_ID = window.AGROLINK_DEVICE_ID || '';
export const LIVE_REFRESH_MS = 3000;
// Les cles versionnees separent les donnees des reglages et celles de l'historique local.
export const THRESHOLDS_STORAGE_KEY = 'agrolink.sensor-thresholds.v1';
export const ALERT_HISTORY_STORAGE_KEY = 'agrolink.alert-history.v1';
export const ACTIVE_ALERTS_STORAGE_KEY = 'agrolink.active-alerts.v1';
export const MAX_ALERT_HISTORY = 200;

// Ces noms doivent correspondre aux types envoyes par l'ESP8266 et au catalogue Django.
export const IOT_SENSOR_TYPES = ['temperature', 'humidity_air', 'humidity_soil'];
export const IOT_SENSOR_SET = new Set(IOT_SENSOR_TYPES);

export const SENSOR_LABELS_FR = {
  temperature: 'Temperature',
  humidity_air: 'Humidite air',
  humidity_soil: 'Humidite sol'
};

export const SENSOR_HINTS = {
  temperature: 'Conserver une temperature de confort pour la plante.',
  humidity_air: 'Eviter les extremes pour limiter le stress de la plante.',
  humidity_soil: 'Maintenir une humidite du substrat reguliere.'
};

// Ces plages servent au premier lancement et au repli si les reglages stockes sont invalides.
export const DEFAULT_SENSOR_THRESHOLDS = {
  temperature: { min: 18, max: 30 },
  humidity_air: { min: 45, max: 80 },
  humidity_soil: { min: 35, max: 75 }
};


// Catalogue de secours utilise pour construire les pages quand le backend est indisponible.
export const DEFAULT_SENSORS = [
  { type: 'temperature', label: 'Temperature', unit: 'c' },
  { type: 'humidity_air', label: 'Humidite air', unit: '%' },
  { type: 'humidity_soil', label: 'Humidite sol', unit: '%' }
];
