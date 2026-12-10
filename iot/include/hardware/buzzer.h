#pragma once
#include <Arduino.h>

// Signaux sonores de demarrage et d'alerte locale.
// Signal bref utilise pour l'arret et pour l'alerte locale de sol sec.
void beepShort();
// Double signal reserve au passage de l'etat arrete a l'etat de mesure.
void beepStartSignal();
