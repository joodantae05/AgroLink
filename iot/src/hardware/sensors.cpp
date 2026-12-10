// Lecture et calibration des capteurs ; les reprises DHT restent bornees.
#include "hardware/sensors.h"
#include "app/state.h"

/** Convertit la lecture analogique selon la calibration sec/humide, puis borne le resultat entre 0 et 100 %. */
int soilPercentFromRaw(int raw) {
  int pct = map(raw, SOIL_DRY, SOIL_WET, 0, 100);
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return pct;
}

/**
 * Ecrit les deux valeurs DHT dans les parametres passes par reference.
 * Retourne true si les deux lectures sont valides ; les reprises espacees limitent les erreurs ponctuelles.
 */
bool readDht(float& temperature, float& humidityAir) {
  for (uint8_t attempt = 1; attempt <= DHT_READ_ATTEMPTS; attempt++) {
    humidityAir = dht.readHumidity(true);
    temperature = dht.readTemperature(false);
    if (!isnan(temperature) && !isnan(humidityAir)) {
      return true;
    }

    Serial.print("DHT11 tentative ");
    Serial.print(attempt);
    Serial.println(" echouee");
    if (attempt < DHT_READ_ATTEMPTS) {
      delay(DHT_RETRY_DELAY_MS);
    }
  }
  // Le choix d'utiliser une ancienne valeur valide appartient a la boucle principale, pas au pilote du capteur.
  return false;
}

// Moyenner plusieurs lectures reduit le bruit de l'entree analogique.
int readSoilRaw() {
  unsigned long total = 0;
  for (uint8_t sample = 0; sample < SOIL_READ_SAMPLES; sample++) {
    total += analogRead(SOIL_PIN);
    delay(5);
  }
  return static_cast<int>(total / SOIL_READ_SAMPLES);
}
