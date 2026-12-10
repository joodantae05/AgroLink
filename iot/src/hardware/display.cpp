// Detection I2C et ecran d'attente du LCD facultatif.
#include "hardware/display.h"
#include "app/state.h"

/** Recherche un afficheur I2C et tente son initialisation ; un echec laisse les autres fonctions du montage actives. */
bool initializeLcd() {
  if (lcd.ready()) {
    return true;
  }

  bool found27 = false;
  bool found3f = false;
  uint8_t fallbackAddress = 0;

  Serial.println("Scan I2C...");
  for (uint8_t address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    uint8_t error = Wire.endTransmission();
    if (error != 0) {
      continue;
    }

    Serial.print("Peripherique I2C detecte: 0x");
    if (address < 16) Serial.print("0");
    Serial.println(address, HEX);

    // 0x27 et 0x3F sont les adresses usuelles ; garder aussi une adresse compatible de secours.
    if (address == 0x27) found27 = true;
    if (address == 0x3F) found3f = true;
    if (fallbackAddress == 0 &&
        ((address >= 0x20 && address <= 0x27) ||
         (address >= 0x38 && address <= 0x3F))) {
      fallbackAddress = address;
    }
  }

  if (found27) {
    lcdAddress = 0x27;
  } else if (found3f) {
    lcdAddress = 0x3F;
  } else {
    lcdAddress = fallbackAddress;
  }

  if (lcdAddress == 0) {
    Serial.println("LCD non detecte. Verifier VCC, GND, SDA=D3 et SCL=D1.");
    return false;
  }

  int lcdStatus = lcd.init();
  if (lcdStatus != 0) {
    Serial.print("Echec initialisation controleur LCD, code: ");
    Serial.println(lcdStatus);
    return false;
  }
  lcd.backlight();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Ecran detecte");

  Serial.print("LCD initialise a l'adresse 0x");
  if (lcdAddress < 16) Serial.print("0");
  Serial.println(lcdAddress, HEX);
  return true;
}

// Le drapeau final evite d'effacer et de reimprimer cet ecran a chaque passage dans loop().
void renderWaitingScreen() {
  lcd.clear();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Serre connectee");
  lcd.setCursor(0, 1);
  lcd.print("Pret a mesurer");
  lcd.setCursor(0, 2);
  lcd.print("Bouton ou frontend");
  lcd.setCursor(0, 3);
  lcd.print("Tlm: en attente");
  waitingScreenShown = true;
}

/** Affiche les lectures actuelles et le resultat d'envoi ; une valeur reprise en cache ne masque pas une panne DHT. */
void renderMeasurements(float temperature, float humidityAir, bool dhtOk,
                        int soilPercent, bool soilOk, bool alertSoil, int telemetryCode) {
  lcd.clear();
  lcd.backlight();

  lcd.setCursor(0, 0);
  lcd.print("Serre connectee");

  lcd.setCursor(0, 1);
  if (dhtOk) {
    lcd.print("T:");
    lcd.print(temperature, 1);
    lcd.print((char)223);
    lcd.print("C H:");
    lcd.print(humidityAir, 0);
    lcd.print("%");
  } else {
    lcd.print("DHT11: ERREUR");
  }

  lcd.setCursor(0, 2);
  if (soilOk) {
    lcd.print("Sol:");
    lcd.print(soilPercent);
    lcd.print("% ");
  } else {
    lcd.print("Sol:ERR ");
  }
  // 2xx : envoi accepte ; -1 : aucun envoi courant ; toute autre valeur : erreur HTTP ou locale.
  lcd.print("Tlm:");
  if (telemetryCode >= 200 && telemetryCode < 300) {
    lcd.print("OK");
  } else if (telemetryCode == -1) {
    lcd.print("--");
  } else {
    lcd.print("KO");
  }

  lcd.setCursor(0, 3);
  if (alertSoil) {
    lcd.print("Alerte: sol sec");
  } else {
    lcd.print("Etat: OK");
  }
}
