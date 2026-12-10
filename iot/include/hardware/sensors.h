#pragma once
#include <Arduino.h>

// Lecture et calibration des capteurs ; les reprises DHT restent bornees.
// Convertit la valeur analogique brute en pourcentage calibre, borne entre 0 et 100.
int soilPercentFromRaw(int raw);
// Remplit les deux references et retourne true seulement lorsque les deux lectures sont valides.
bool readDht(float& temperature, float& humidityAir);
// Renvoie la moyenne de plusieurs lectures de l'entree A0 pour reduire les fluctuations.
int readSoilRaw();
