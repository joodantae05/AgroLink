#pragma once
#include <Arduino.h>

// Diagnostic et reconnexion au point d'acces Wi-Fi du reseau local.
// Libelle de diagnostic du type de protection detecte lors du scan.
const char* encryptionName(uint8_t encryptionType);
// Renvoie l'index du SSID cible au meilleur signal, ou -1, et renseigne son BSSID et son canal.
int findBestWifiNetwork(uint8_t* bestBssid, int& bestChannel);
// Retourne true si une connexion est disponible avant l'expiration du delai maximal configure.
bool connectWifi();
