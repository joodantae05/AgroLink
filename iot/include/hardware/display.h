#pragma once
#include <Arduino.h>

// Detection I2C et ecran d'attente du LCD facultatif.
// Retourne false si l'ecran est absent ou si la bibliotheque ne parvient pas a l'initialiser.
bool initializeLcd();
// Affiche les instructions d'attente et marque cet ecran comme deja presente dans l'etat partage.
void renderWaitingScreen();
// Affiche les lectures actuelles ; une erreur DHT reste visible meme si la telemetrie utilise le cache.
void renderMeasurements(float temperature, float humidityAir, bool dhtOk,
                        int soilPercent, bool soilOk, bool alertSoil, int telemetryCode);
