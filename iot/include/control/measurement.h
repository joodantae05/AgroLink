#pragma once
#include <Arduino.h>

// Commande marche/arret, anti-rebond et synchronisation avec le frontend.
// Routine d'interruption : memorise l'appui, sans traitement reseau ni affichage.
void IRAM_ATTR onButtonPressed();
// Transitions d'etat : elles actualisent le LCD, les signaux sonores et les prochaines echeances d'envoi.
void beginMeasurements();
void stopMeasurements();
// Applique une transition seulement si l'etat demande est different de l'etat courant.
void applyMeasurementState(bool started);
// Consomme l'appui memorise et garde une commande a retenter si la synchronisation echoue.
void handlePhysicalButton();
// A appeler regulierement dans loop() : cadence les reprises locales et la lecture de la commande distante.
void serviceMeasurementCommand();
