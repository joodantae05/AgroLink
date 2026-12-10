// Lecture de la commande distante et synchronisation du bouton physique.
#include "network/measurement_commands.h"
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecureBearSSL.h>
#include "network/wifi.h"
#include "network/settings.h"

/**
 * Lit la commande marche/arret avec la cle API du device.
 * Retourne true seulement si la requete HTTP a reussi ; started recoit alors l'etat souhaite.
 */
bool fetchMeasurementCommand(bool& started) {
  started = false;
  if (!connectWifi()) {
    return false;
  }

  String url = String(networkSettings().useHttps ? "https://" : "http://") + networkSettings().apiHost + ":" + String(networkSettings().apiPort) + networkSettings().commandPath;
  // Les deux clients sont declares avant HTTPClient pour rester vivants jusqu'a sa destruction.
  WiFiClient client;
  BearSSL::WiFiClientSecure secureClient;
  HTTPClient http;
  int code = -3;
  String body = "";

  if (networkSettings().useHttps) {
    secureClient.setInsecure();
    if (!http.begin(secureClient, url)) {
      Serial.println("Erreur init commande HTTP(S)");
      return false;
    }
    http.addHeader("Accept", "application/json");
    http.addHeader("X-API-Key", networkSettings().apiKey);
    code = http.GET();
    body = http.getString();
  } else {
    if (!http.begin(client, url)) {
      Serial.println("Erreur init commande HTTP");
      return false;
    }
    http.addHeader("Accept", "application/json");
    http.addHeader("X-API-Key", networkSettings().apiKey);
    code = http.GET();
    body = http.getString();
  }

  http.end();

  Serial.print("Command code: ");
  Serial.println(code);
  if (code < 200 || code >= 300) {
    return false;
  }

  // L'API renvoie un booleen JSON : retirer les espaces et retours a la ligne facilite sa lecture.
  body.replace(" ", "");
  body.replace("\n", "");
  body.replace("\r", "");
  started = body.indexOf("\"started\":true") >= 0;
  if (started) {
    Serial.println("Commande: started=true");
  } else {
    Serial.println("Commande: started=false");
  }
  return true;
}

/**
 * Synchronise l'etat choisi par le bouton physique avec le backend et le navigateur.
 * En cas d'echec, le controleur conserve sa commande en attente pour la retenter plus tard.
 */
bool sendMeasurementCommand(bool started) {
  if (!connectWifi()) {
    return false;
  }

  String url = String(networkSettings().useHttps ? "https://" : "http://") + networkSettings().apiHost + ":" + String(networkSettings().apiPort) + networkSettings().commandPath;
  // Envoyer un vrai booleen JSON, sans guillemets autour de true ou false.
  String payload = String("{\"started\":") + (started ? "true" : "false") + "}";
  WiFiClient client;
  BearSSL::WiFiClientSecure secureClient;
  HTTPClient http;
  int code = -3;

  if (networkSettings().useHttps) {
    secureClient.setInsecure();
    if (!http.begin(secureClient, url)) {
      Serial.println("Erreur init synchro bouton HTTP(S)");
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", networkSettings().apiKey);
    code = http.POST(payload);
  } else {
    if (!http.begin(client, url)) {
      Serial.println("Erreur init synchro bouton HTTP");
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", networkSettings().apiKey);
    code = http.POST(payload);
  }

  http.end();
  Serial.print("Synchro bouton code: ");
  Serial.println(code);
  return code >= 200 && code < 300;
}
