#pragma once
#include <Arduino.h>

// Broches, calibration et cadences du montage. Aucun identifiant reseau ici.
// Broches physiques du montage : les noms Dn suivent le reperage de la carte NodeMCU.
#define DHTPIN D5
#define DHTTYPE DHT11
#define SOIL_PIN A0
#define BUZZER_PIN D7
#define BUTTON_PIN D6

// Calibration provisoire du module Keyes: la sortie augmente avec l'humidite.
const int SOIL_DRY = 0;    // capteur sec / a l'air
const int SOIL_WET = 700;  // a ajuster avec une mesure dans un sol tres humide

const int SOIL_ALERT_PERCENT = 30;
const unsigned long LOOP_DELAY_MS = 3000UL;
// Cadences minimales : les lectures, requetes HTTP et reprises peuvent allonger un cycle complet.
const unsigned long TELEMETRY_INTERVAL_MS = 3000UL;
const unsigned long WAITING_SERIAL_INTERVAL_MS = 3000UL;
const unsigned long WAITING_WIFI_RETRY_INTERVAL_MS = 30000UL;
const unsigned long WIFI_CONNECT_TIMEOUT_MS = 30000UL;
const unsigned long COMMAND_POLL_INTERVAL_MS = 3000UL;
const unsigned long LCD_RETRY_INTERVAL_MS = 10000UL;
const unsigned long BUTTON_DEBOUNCE_MS = 250UL;
const uint8_t DHT_READ_ATTEMPTS = 3;
const unsigned long DHT_RETRY_DELAY_MS = 1000UL;
const uint8_t SOIL_READ_SAMPLES = 8;
