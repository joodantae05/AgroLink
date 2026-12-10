// Signaux sonores de demarrage et d'alerte locale.
#include "hardware/buzzer.h"
#include "hardware/config.h"

// Impulsion breve du buzzer actif, suivie d'un retour a LOW pour ne pas le laisser actif en continu.
void beepShort() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(120);
  digitalWrite(BUZZER_PIN, LOW);
}

// Deux impulsions distinguent le demarrage d'une alerte sol sec ou d'une confirmation d'arret.
void beepStartSignal() {
  beepShort();
  delay(100);
  beepShort();
}
