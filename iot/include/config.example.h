#pragma once
#include <Arduino.h>

// Copier ce modele dans config.h et renseigner les identifiants locaux ; config.h est ignore par Git.
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
// Adresse du PC qui execute l'API, joignable depuis le meme reseau Wi-Fi que l'ESP8266.
const char* API_HOST = "192.168.1.100";
const uint16_t API_PORT = 8000;
// L'API doit etre effectivement servie en HTTPS pour utiliser true ; le POC local utilise HTTP.
const bool API_USE_HTTPS = false;
// Remplacer le meme UUID dans les deux routes pour que mesures et commandes concernent la meme carte.
const char* API_PATH = "/api/v1/devices/YOUR_DEVICE_UUID/telemetry";
const char* API_COMMAND_PATH = "/api/v1/devices/YOUR_DEVICE_UUID/measurement-command";
// Cle fournie lors de la creation ou de la rotation du device, transmise dans l'en-tete X-API-Key.
const char* API_KEY = "YOUR_DEVICE_API_KEY";
