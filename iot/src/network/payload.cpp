// Horodatage et construction du JSON ; aucun appel reseau dans ce fichier.
#include <time.h>
#include "network/payload.h"

namespace {

// Renvoie une date UTC ISO-8601, ou une chaine vide tant que l'horloge NTP n'est pas exploitable.
String isoTimeUtc() {
  time_t now = time(nullptr);
  if (now < 1700000000) {
    // Avant synchronisation NTP, omettre ts : Django utilisera son horloge serveur.
    return "";
  }

  struct tm* t = gmtime(&now);
  if (!t) {
    return "";
  }

  char buf[25];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", t);
  return String(buf);
}

// Ajoute une lecture et sa virgule si necessaire ; first est partage entre les capteurs du meme releve.
void appendReading(String& payload, bool& first, const char* type, float value, const char* unit, int decimals) {
  if (!first) {
    payload += ",";
  }
  first = false;

  payload += "{\"type\":\"";
  payload += type;
  payload += "\",\"value\":";
  payload += String(value, decimals);
  payload += ",\"unit\":\"";
  payload += unit;
  payload += "\"}";
}

}  // namespace

// persist=false alimente le live ; seul le bouton Enregistrer du frontend demande l'ecriture des mesures.
/**
 * Construit l'enveloppe { persist, ts?, readings } attendue par le serializer Django.
 * Les noms et unites des capteurs doivent rester alignes avec backend/common/constants.py.
 */
String buildPayload(
    float temperature,
    float humidityAir,
    bool dhtOk,
    int soilPercent,
    bool soilOk) {
  String payload = "{";
  payload += "\"persist\":false,";
  String ts = isoTimeUtc();
  if (ts.length() > 0) {
    payload += "\"ts\":\"";
    payload += ts;
    payload += "\",";
  }
  payload += "\"readings\":[";

  // Un DHT valide fournit deux lectures ; le capteur de sol reste independant d'une panne du DHT.
  bool first = true;
  if (dhtOk) {
    appendReading(payload, first, "temperature", temperature, "c", 1);
    appendReading(payload, first, "humidity_air", humidityAir, "%", 1);
  }
  if (soilOk) {
    appendReading(payload, first, "humidity_soil", static_cast<float>(soilPercent), "%", 0);
  }

  payload += "]}";
  return payload;
}
