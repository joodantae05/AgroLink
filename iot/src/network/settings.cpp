#include "network/settings.h"
#include "config.h"

/** Renvoie une reference en lecture seule, valable pendant toute l'execution, sans dupliquer les identifiants. */
const NetworkSettings& networkSettings() {
  // Seul ce fichier inclut config.h pour eviter les definitions multiples a l'edition de liens.
  static const NetworkSettings settings = {
      WIFI_SSID, WIFI_PASS, API_HOST, API_PORT, API_USE_HTTPS, API_PATH, API_COMMAND_PATH, API_KEY};
  return settings;
}
