#pragma once
#include <Arduino.h>

/**
 * Retourne le JSON de telemetrie avec persist=false, une date UTC optionnelle et les lectures valides.
 * La construction ne lance aucun appel reseau ; les drapeaux decident quels capteurs sont inclus.
 */
String buildPayload(float temperature, float humidityAir, bool dhtOk,
                    int soilPercent, bool soilOk);
