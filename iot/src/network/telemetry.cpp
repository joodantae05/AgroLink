// Envoi des mesures et mise a jour du dernier resultat HTTP.
#include "network/telemetry.h"
#include "network/payload.h"
#include "app/state.h"
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecureBearSSL.h>
#include "network/wifi.h"
#include "network/settings.h"

// Les clients reseau vivent jusqu'a http.end() ; le backend decide ensuite de la sauvegarde.
/**
 * Envoie temperature, humidite de l'air et humidite du sol au device configure.
 * dhtOk et soilOk indiquent les groupes de valeurs exploitables ; les autres sont omis du JSON.
 * Retourne true pour un statut HTTP 2xx et met a jour lastTelemetryCode pour le LCD.
 */
bool sendTelemetry(
    float temperature,
    float humidityAir,
    bool dhtOk,
    int soilPercent,
    bool soilOk) {
  if (!dhtOk && !soilOk) {
    // Sans lecture exploitable, conserver une erreur locale plutot qu'envoyer un releve vide.
    Serial.println("Telemetry ignoree: aucun capteur valide");
    lastTelemetryCode = -6;
    return false;
  }

  if (!connectWifi()) {
    lastTelemetryCode = -2;
    return false;
  }

  String url = String(networkSettings().useHttps ? "https://" : "http://") + networkSettings().apiHost + ":" + String(networkSettings().apiPort) + networkSettings().telemetryPath;
  String payload = buildPayload(temperature, humidityAir, dhtOk, soilPercent, soilOk);
  // HTTPClient reference le client fourni : son existence doit couvrir POST et http.end().
  WiFiClient client;
  BearSSL::WiFiClientSecure secureClient;
  HTTPClient http;
  int code = -3;

  if (networkSettings().useHttps) {
    // Le mode TLS actuel chiffre la liaison mais ne verifie pas le certificat du serveur.
    secureClient.setInsecure();
    if (!http.begin(secureClient, url)) {
      Serial.println("Erreur init HTTP(S)");
      lastTelemetryCode = -4;
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", networkSettings().apiKey);
    code = http.POST(payload);
  } else {
    if (!http.begin(client, url)) {
      Serial.println("Erreur init HTTP");
      lastTelemetryCode = -5;
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", networkSettings().apiKey);
    code = http.POST(payload);
  }

  http.end();

  Serial.print("Telemetry code: ");
  Serial.println(code);
  lastTelemetryCode = code;

  // Une transmission acceptee ne signifie pas une sauvegarde BDD : le payload demande persist=false.
  return code >= 200 && code < 300;
}
