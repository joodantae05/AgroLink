#pragma once
#include <Arduino.h>

// Lit l'etat souhaite ; started est exploitable seulement si la valeur de retour est true.
bool fetchMeasurementCommand(bool& started);
// Envoie le choix local ; false permet au controleur de garder la commande a retenter.
bool sendMeasurementCommand(bool started);
