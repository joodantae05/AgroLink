#pragma once
#include <Arduino.h>

/**
 * Envoie les lectures exploitables au backend et retourne true sur HTTP 2xx.
 * dhtOk couvre temperature + humidite air, soilOk couvre le pourcentage du sol.
 * lastTelemetryCode conserve le resultat pour l'affichage LCD et le diagnostic.
 */
bool sendTelemetry(float temperature, float humidityAir, bool dhtOk,
                   int soilPercent, bool soilOk);
