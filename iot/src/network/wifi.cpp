// Diagnostic et reconnexion au point d'acces Wi-Fi du reseau local.
#include "network/wifi.h"
#include <ESP8266WiFi.h>
#include "hardware/config.h"
#include "network/settings.h"

// Rend lisible le type de protection Wi-Fi renvoye par le scan, uniquement pour le diagnostic serie.
const char* encryptionName(uint8_t encryptionType) {
  switch (encryptionType) {
    case ENC_TYPE_NONE:
      return "open";
    case ENC_TYPE_WEP:
      return "wep";
    case ENC_TYPE_TKIP:
      return "wpa-tkip";
    case ENC_TYPE_CCMP:
      return "wpa2-aes";
    case ENC_TYPE_AUTO:
      return "auto";
    default:
      return "unknown";
  }
}

/** Renvoie l'index du SSID cible au signal le plus fort, ou -1 ; copie aussi son adresse MAC et son canal. */
int findBestWifiNetwork(uint8_t* bestBssid, int& bestChannel) {
  int bestIndex = -1;
  int bestRssi = -1000;
  bestChannel = 0;

  Serial.println("Scan WiFi 2.4GHz...");
  int networkCount = WiFi.scanNetworks();
  if (networkCount <= 0) {
    Serial.println("Aucun reseau visible");
    return -1;
  }

  for (int i = 0; i < networkCount; i++) {
    String ssid = WiFi.SSID(i);
    int rssi = WiFi.RSSI(i);
    int channel = WiFi.channel(i);
    uint8_t encryptionType = WiFi.encryptionType(i);

    Serial.print("SSID: ");
    Serial.print(ssid);
    Serial.print(" RSSI: ");
    Serial.print(rssi);
    Serial.print(" CH: ");
    Serial.print(channel);
    Serial.print(" BSSID: ");
    Serial.print(WiFi.BSSIDstr(i));
    Serial.print(" ENC: ");
    Serial.println(encryptionName(encryptionType));

    if (ssid == networkSettings().wifiSsid && rssi > bestRssi) {
      bestIndex = i;
      bestRssi = rssi;
      bestChannel = channel;
      memcpy(bestBssid, WiFi.BSSID(i), 6);
    }
  }

  Serial.print("SSID cible visible: ");
  Serial.println(bestIndex >= 0 ? "oui" : "non");
  if (bestIndex >= 0) {
    Serial.print("AP choisi: ");
    Serial.print(WiFi.BSSIDstr(bestIndex));
    Serial.print(" canal ");
    Serial.println(bestChannel);
  }

  return bestIndex;
}

/** Reutilise une connexion active ou tente une reconnexion jusqu'au delai maximal configure. */
bool connectWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    return true;
  }

  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setPhyMode(WIFI_PHY_MODE_11G);
  WiFi.disconnect(true);
  delay(500);
  WiFi.hostname("agrolink-esp8266");
  WiFi.setAutoReconnect(true);

  uint8_t bestBssid[6] = {0, 0, 0, 0, 0, 0};
  int bestChannel = 0;
  // Le scan renseigne le diagnostic ; WiFi.begin choisit lui-meme le point d'acces pour ce SSID.
  findBestWifiNetwork(bestBssid, bestChannel);
  WiFi.begin(networkSettings().wifiSsid, networkSettings().wifiPassword);

  Serial.print("Connexion WiFi");
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < WIFI_CONNECT_TIMEOUT_MS) {
    Serial.print(".");
    delay(500);
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi OK, IP locale: ");
    Serial.println(WiFi.localIP());
    return true;
  }

  Serial.print("WiFi KO, status=");
  Serial.println(WiFi.status());
  return false;
}
