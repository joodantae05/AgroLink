// Un seul exemplaire des objets materiels et de l'etat de la boucle Arduino.
#include "app/state.h"

// Les objets materiels ont une definition unique, partagee grace aux declarations extern de state.h.
OptionalLcd lcd;
DHT dht(DHTPIN, DHTTYPE);
unsigned long lastTelemetryMs = 0;
unsigned long lastWaitingSerialMs = 0;
unsigned long lastWaitingWifiRetryMs = 0;
unsigned long lastCommandPollMs = 0;
unsigned long lastLcdRetryMs = 0;
// Ces trois valeurs sont ecrites depuis l'interruption puis lues par la logique du bouton.
volatile unsigned long lastButtonInterruptMs = 0;
volatile bool buttonPressed = false;
volatile bool buttonArmed = true;
int buttonIdleState = HIGH;
int lastTelemetryCode = -1;
bool measurementStarted = false;
// Conserver la cible locale tant que le backend n'a pas confirme la synchronisation.
bool localCommandPending = false;
bool localCommandTarget = false;
bool waitingScreenShown = false;
// Le cache DHT est alimente apres une lecture reussie et ne remplace que les valeurs envoyees au reseau.
bool hasLastValidDht = false;
float lastValidTemperature = 0.0f;
float lastValidHumidityAir = 0.0f;
uint8_t lcdAddress = 0;
