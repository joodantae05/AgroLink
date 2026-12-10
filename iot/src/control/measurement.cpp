// Commande marche/arret, anti-rebond et synchronisation avec le frontend.
#include "control/measurement.h"
#include "app/state.h"
#include "hardware/buzzer.h"
#include "network/measurement_commands.h"

// Interruption courte : memoriser l'appui uniquement. Aucun appel HTTP ni affichage ici.
void IRAM_ATTR onButtonPressed() {
  unsigned long now = millis();
  if (buttonArmed && now - lastButtonInterruptMs >= BUTTON_DEBOUNCE_MS) {
    lastButtonInterruptMs = now;
    buttonArmed = false;
    buttonPressed = true;
  }
}

// Autorise le live et rend le prochain envoi immediat, sans attendre tout l'intervalle de telemetrie.
void beginMeasurements() {
  measurementStarted = true;
  waitingScreenShown = false;
  lastTelemetryMs = millis() - TELEMETRY_INTERVAL_MS;

  Serial.println("Mesures demarrees");
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Mesures lancees");
  lcd.setCursor(0, 1);
  lcd.print("Envoi live actif");
  beepStartSignal();
  delay(700);
}

// Arrete les nouveaux envois et reinitialise l'affichage du resultat HTTP ; les anciennes valeurs restent en BDD.
void stopMeasurements() {
  measurementStarted = false;
  waitingScreenShown = false;
  lastTelemetryCode = -1;

  Serial.println("Mesures arretees");
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Mesures arretees");
  lcd.setCursor(0, 1);
  lcd.print("Bouton ou frontend");
  beepShort();
  delay(700);
}

// N'executer les signaux sonores et les ecrans de transition que si l'etat change reellement.
void applyMeasurementState(bool started) {
  if (started == measurementStarted) {
    return;
  }

  if (started) {
    beginMeasurements();
  } else {
    stopMeasurements();
  }
}

// L'etat local change immediatement ; la commande reste en attente si le reseau echoue.
void handlePhysicalButton() {
  // Copier puis effacer le drapeau sans qu'une interruption se produise entre les deux operations.
  noInterrupts();
  bool wasPressed = buttonPressed;
  buttonPressed = false;
  interrupts();

  if (!wasPressed) {
    // Un bouton maintenu n'est rearme qu'apres son retour a l'etat de repos.
    if (!buttonArmed && digitalRead(BUTTON_PIN) == buttonIdleState) {
      noInterrupts();
      buttonArmed = true;
      interrupts();
    }
    return;
  }

  localCommandTarget = !measurementStarted;
  localCommandPending = true;

  Serial.print("Bouton physique: ");
  Serial.println(localCommandTarget ? "demarrage" : "arret");
  applyMeasurementState(localCommandTarget);

  if (sendMeasurementCommand(localCommandTarget)) {
    localCommandPending = false;
  }
  lastCommandPollMs = millis();
}

// Retenter d'abord la commande locale pour qu'un ancien etat distant ne l'annule pas.
void serviceMeasurementCommand() {
  unsigned long now = millis();
  // La soustraction non signee reste correcte lorsque le compteur millis() revient a zero.
  if (now - lastCommandPollMs < COMMAND_POLL_INTERVAL_MS) {
    return;
  }
  lastCommandPollMs = now;

  if (localCommandPending) {
    if (sendMeasurementCommand(localCommandTarget)) {
      localCommandPending = false;
    }
    return;
  }

  bool commandStarted = measurementStarted;
  if (fetchMeasurementCommand(commandStarted)) {
    applyMeasurementState(commandStarted);
  }
}
