// Point d'entree Arduino : initialisation puis orchestration des modules materiels et reseau.
#include <Arduino.h>
#include <time.h>
#include "app/state.h"
#include "hardware/display.h"
#include "hardware/sensors.h"
#include "hardware/buzzer.h"
#include "network/wifi.h"
#include "network/telemetry.h"
#include "control/measurement.h"

/** Initialise une seule fois les entrees/sorties, l'afficheur, les capteurs et la connexion reseau. */
void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  delay(20);
  // Memoriser le niveau lu au demarrage pour choisir le front de declenchement du bouton.
  buttonIdleState = digitalRead(BUTTON_PIN);
  attachInterrupt(
      digitalPinToInterrupt(BUTTON_PIN),
      onButtonPressed,
      buttonIdleState == HIGH ? FALLING : RISING);
  Serial.print("Bouton D6, etat repos: ");
  Serial.println(buttonIdleState == HIGH ? "HIGH" : "LOW");

  Wire.begin(D3, D1);

  initializeLcd();
  lastLcdRetryMs = millis();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Initialisation...");

  dht.begin();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Connexion WiFi...");
  bool wifiOk = connectWifi();
  lcd.setCursor(0, 1);
  lcd.print(wifiOk ? "WiFi OK" : "WiFi KO");
  // L'horloge UTC sert a dater les releves ; en attendant NTP, l'API pourra fournir l'heure serveur.
  if (wifiOk) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  }
  delay(1200);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Systeme pret");
  lcd.setCursor(0, 1);
  lcd.print("Bouton/frontend");
  delay(1000);
}

// Chaque passage traite les commandes avant une nouvelle lecture des capteurs.
void loop() {
  handlePhysicalButton();
  serviceMeasurementCommand();

  // Une absence d'ecran au demarrage n'empeche pas de le detecter lors d'une tentative ulterieure.
  if (!lcd.ready() && millis() - lastLcdRetryMs >= LCD_RETRY_INTERVAL_MS) {
    lastLcdRetryMs = millis();
    if (initializeLcd()) {
      waitingScreenShown = false;
    }
  }

  // En attente, continuer les commandes, les essais Wi-Fi et le diagnostic sans lire ni transmettre de capteurs.
  if (!measurementStarted) {
    if (!waitingScreenShown) {
      renderWaitingScreen();
    }
    if (millis() - lastWaitingWifiRetryMs >= WAITING_WIFI_RETRY_INTERVAL_MS) {
      lastWaitingWifiRetryMs = millis();
      bool wifiOk = connectWifi();
      if (wifiOk) {
        configTime(0, 0, "pool.ntp.org", "time.nist.gov");
        lcd.setCursor(0, 3);
        lcd.print("WiFi OK           ");
      }
    }
    if (millis() - lastWaitingSerialMs >= WAITING_SERIAL_INTERVAL_MS) {
      lastWaitingSerialMs = millis();
      Serial.println("En attente commande start frontend");
      Serial.print("Bouton D6: ");
      Serial.println(digitalRead(BUTTON_PIN) == HIGH ? "HIGH" : "LOW");
      if (lcd.ready()) {
        Serial.print("LCD OK: 0x");
        if (lcdAddress < 16) Serial.print("0");
        Serial.println(lcdAddress, HEX);
      } else {
        Serial.println("LCD KO: aucun peripherique detecte");
      }
    }
    if (measurementStarted) {
      return;
    }
    delay(80);
    return;
  }

  // Les lectures DHT et sol sont validees separement pour transmettre les capteurs encore disponibles.
  float temperature = NAN;
  float humidityAir = NAN;
  bool dhtOk = readDht(temperature, humidityAir);
  int soilRaw = readSoilRaw();
  bool soilOk = soilRaw >= 0 && soilRaw <= 1023;
  int soilPercent = soilPercentFromRaw(soilRaw);

  if (dhtOk) {
    // Une erreur DHT ponctuelle ne supprime pas la derniere valeur valide envoyee en telemetrie.
    hasLastValidDht = true;
    lastValidTemperature = temperature;
    lastValidHumidityAir = humidityAir;
  }
  bool alertSoil = soilOk && soilPercent <= SOIL_ALERT_PERCENT;
  bool alert = alertSoil;

  if (alert) {
    beepShort();
  }

  Serial.println("------ MESURE ------");

  if (dhtOk) {
    Serial.print("Temp air: ");
    Serial.print(temperature, 1);
    Serial.println(" C");

    Serial.print("Hum air: ");
    Serial.print(humidityAir, 1);
    Serial.println(" %");
  } else {
    Serial.println("Erreur DHT11");
  }

  Serial.print("Soil raw: ");
  Serial.println(soilRaw);
  if (soilOk) {
    Serial.print("Soil %: ");
    Serial.print(soilPercent);
    Serial.println(" %");
  }

  unsigned long now = millis();

  // Le repli DHT sert seulement a la telemetrie ; l'ecran garde l'information de panne de la lecture courante.
  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    float telemetryTemperature = dhtOk ? temperature : lastValidTemperature;
    float telemetryHumidityAir = dhtOk ? humidityAir : lastValidHumidityAir;
    bool telemetryDhtOk = dhtOk || hasLastValidDht;
    bool sent = sendTelemetry(
        telemetryTemperature,
        telemetryHumidityAir,
        telemetryDhtOk,
        soilPercent,
        soilOk);
    Serial.print("Telemetry send: ");
    Serial.println(sent ? "OK" : "KO");
  }

  renderMeasurements(temperature, humidityAir, dhtOk, soilPercent, soilOk, alertSoil, lastTelemetryCode);

  delay(LOOP_DELAY_MS);
}
