#pragma once
#include <Arduino.h>

struct NetworkSettings {
  const char* wifiSsid;
  const char* wifiPassword;
  const char* apiHost;
  uint16_t apiPort;
  bool useHttps;
  const char* telemetryPath;
  const char* commandPath;
  const char* apiKey;
};

// Expose une vue en lecture seule de la configuration locale ignoree par Git.
const NetworkSettings& networkSettings();
