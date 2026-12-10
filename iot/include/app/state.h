#pragma once
#include <DHT.h>
#include "hardware/config.h"
#include "hardware/lcd.h"

// Declaration de l'etat partage ; les definitions uniques sont dans src/app/state.cpp.
// volatile marque les valeurs echangees avec l'interruption du bouton.
extern OptionalLcd lcd;
extern DHT dht;
// Horodatages en millisecondes, utilises par les modules pour espacer leurs actions avec millis().
extern unsigned long lastTelemetryMs;
extern unsigned long lastWaitingSerialMs;
extern unsigned long lastWaitingWifiRetryMs;
extern unsigned long lastCommandPollMs;
extern unsigned long lastLcdRetryMs;
extern volatile unsigned long lastButtonInterruptMs;
extern volatile bool buttonPressed;
extern volatile bool buttonArmed;
extern int buttonIdleState;
extern int lastTelemetryCode;
extern bool measurementStarted;
// Une commande physique en attente reste prioritaire sur la derniere commande lue du backend.
extern bool localCommandPending;
extern bool localCommandTarget;
extern bool waitingScreenShown;
// Valeurs de secours pour la telemetrie lorsqu'une lecture DHT echoue ponctuellement.
extern bool hasLastValidDht;
extern float lastValidTemperature;
extern float lastValidHumidityAir;
extern uint8_t lcdAddress;
