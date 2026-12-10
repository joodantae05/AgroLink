#include <Arduino.h>
#include <Wire.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecureBearSSL.h>
#include <time.h>
#include <hd44780.h>
#include <hd44780ioClass/hd44780_I2Cexp.h>
#include <DHT.h>

#define DHTPIN D5
#define DHTTYPE DHT11
#define SOIL_PIN A0
#define BUZZER_PIN D7
#define BUTTON_PIN D6

class OptionalLcd {
 public:
  bool ready() const {
    return ready_;
  }

  int init() {
    Wire.begin(D3, D1);
    int status = device_.begin(20, 4);
    Wire.begin(D3, D1);
    ready_ = status == 0;
    return status;
  }

  void backlight() {
    if (ready_) device_.backlight();
  }

  void clear() {
    if (ready_) device_.clear();
  }

  void setCursor(uint8_t column, uint8_t row) {
    if (ready_) device_.setCursor(column, row);
  }

  template <typename T>
  void print(T value) {
    if (ready_) device_.print(value);
  }

  template <typename T>
  void print(T value, int digits) {
    if (ready_) device_.print(value, digits);
  }

 private:
  hd44780_I2Cexp device_;
  bool ready_ = false;
};

OptionalLcd lcd;
DHT dht(DHTPIN, DHTTYPE);

#include "config.h"

// Calibration provisoire du module Keyes: la sortie augmente avec l'humidite.
const int SOIL_DRY = 0;    // capteur sec / a l'air
const int SOIL_WET = 700;  // a ajuster avec une mesure dans un sol tres humide

const int SOIL_ALERT_PERCENT = 30;
const unsigned long LOOP_DELAY_MS = 3000UL;
const unsigned long TELEMETRY_INTERVAL_MS = 3000UL;
const unsigned long WAITING_SERIAL_INTERVAL_MS = 3000UL;
const unsigned long WAITING_WIFI_RETRY_INTERVAL_MS = 30000UL;
const unsigned long WIFI_CONNECT_TIMEOUT_MS = 30000UL;
const unsigned long COMMAND_POLL_INTERVAL_MS = 3000UL;
const unsigned long LCD_RETRY_INTERVAL_MS = 10000UL;
const unsigned long BUTTON_DEBOUNCE_MS = 250UL;
const uint8_t DHT_READ_ATTEMPTS = 3;
const unsigned long DHT_RETRY_DELAY_MS = 1000UL;
const uint8_t SOIL_READ_SAMPLES = 8;

unsigned long lastTelemetryMs = 0;
unsigned long lastWaitingSerialMs = 0;
unsigned long lastWaitingWifiRetryMs = 0;
unsigned long lastCommandPollMs = 0;
unsigned long lastLcdRetryMs = 0;
volatile unsigned long lastButtonInterruptMs = 0;
volatile bool buttonPressed = false;
volatile bool buttonArmed = true;
int buttonIdleState = HIGH;
int lastTelemetryCode = -1;
bool measurementStarted = false;
bool localCommandPending = false;
bool localCommandTarget = false;
bool waitingScreenShown = false;
bool hasLastValidDht = false;
float lastValidTemperature = 0.0f;
float lastValidHumidityAir = 0.0f;
uint8_t lcdAddress = 0;

void IRAM_ATTR onButtonPressed() {
  unsigned long now = millis();
  if (buttonArmed && now - lastButtonInterruptMs >= BUTTON_DEBOUNCE_MS) {
    lastButtonInterruptMs = now;
    buttonArmed = false;
    buttonPressed = true;
  }
}

bool initializeLcd() {
  if (lcd.ready()) {
    return true;
  }

  bool found27 = false;
  bool found3f = false;
  uint8_t fallbackAddress = 0;

  Serial.println("Scan I2C...");
  for (uint8_t address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    uint8_t error = Wire.endTransmission();
    if (error != 0) {
      continue;
    }

    Serial.print("Peripherique I2C detecte: 0x");
    if (address < 16) Serial.print("0");
    Serial.println(address, HEX);

    if (address == 0x27) found27 = true;
    if (address == 0x3F) found3f = true;
    if (fallbackAddress == 0 &&
        ((address >= 0x20 && address <= 0x27) ||
         (address >= 0x38 && address <= 0x3F))) {
      fallbackAddress = address;
    }
  }

  if (found27) {
    lcdAddress = 0x27;
  } else if (found3f) {
    lcdAddress = 0x3F;
  } else {
    lcdAddress = fallbackAddress;
  }

  if (lcdAddress == 0) {
    Serial.println("LCD non detecte. Verifier VCC, GND, SDA=D3 et SCL=D1.");
    return false;
  }

  int lcdStatus = lcd.init();
  if (lcdStatus != 0) {
    Serial.print("Echec initialisation controleur LCD, code: ");
    Serial.println(lcdStatus);
    return false;
  }
  lcd.backlight();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Ecran detecte");

  Serial.print("LCD initialise a l'adresse 0x");
  if (lcdAddress < 16) Serial.print("0");
  Serial.println(lcdAddress, HEX);
  return true;
}

int soilPercentFromRaw(int raw) {
  int pct = map(raw, SOIL_DRY, SOIL_WET, 0, 100);
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return pct;
}

bool readDht(float& temperature, float& humidityAir) {
  for (uint8_t attempt = 1; attempt <= DHT_READ_ATTEMPTS; attempt++) {
    humidityAir = dht.readHumidity(true);
    temperature = dht.readTemperature(false);
    if (!isnan(temperature) && !isnan(humidityAir)) {
      return true;
    }

    Serial.print("DHT11 tentative ");
    Serial.print(attempt);
    Serial.println(" echouee");
    if (attempt < DHT_READ_ATTEMPTS) {
      delay(DHT_RETRY_DELAY_MS);
    }
  }
  return false;
}

int readSoilRaw() {
  unsigned long total = 0;
  for (uint8_t sample = 0; sample < SOIL_READ_SAMPLES; sample++) {
    total += analogRead(SOIL_PIN);
    delay(5);
  }
  return static_cast<int>(total / SOIL_READ_SAMPLES);
}

void beepShort() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(120);
  digitalWrite(BUZZER_PIN, LOW);
}

void beepStartSignal() {
  beepShort();
  delay(100);
  beepShort();
}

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

    if (ssid == WIFI_SSID && rssi > bestRssi) {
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

void renderWaitingScreen() {
  lcd.clear();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Serre connectee");
  lcd.setCursor(0, 1);
  lcd.print("Pret a mesurer");
  lcd.setCursor(0, 2);
  lcd.print("Bouton ou frontend");
  lcd.setCursor(0, 3);
  lcd.print("Tlm: en attente");
  waitingScreenShown = true;
}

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
  findBestWifiNetwork(bestBssid, bestChannel);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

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

String isoTimeUtc() {
  time_t now = time(nullptr);
  if (now < 1700000000) {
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

bool sendTelemetry(
    float temperature,
    float humidityAir,
    bool dhtOk,
    int soilPercent,
    bool soilOk) {
  if (!dhtOk && !soilOk) {
    Serial.println("Telemetry ignoree: aucun capteur valide");
    lastTelemetryCode = -6;
    return false;
  }

  if (!connectWifi()) {
    lastTelemetryCode = -2;
    return false;
  }

  String url = String(API_USE_HTTPS ? "https://" : "http://") + API_HOST + ":" + String(API_PORT) + API_PATH;
  String payload = buildPayload(temperature, humidityAir, dhtOk, soilPercent, soilOk);
  WiFiClient client;
  BearSSL::WiFiClientSecure secureClient;
  HTTPClient http;
  int code = -3;

  if (API_USE_HTTPS) {
    secureClient.setInsecure();
    if (!http.begin(secureClient, url)) {
      Serial.println("Erreur init HTTP(S)");
      lastTelemetryCode = -4;
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", API_KEY);
    code = http.POST(payload);
  } else {
    if (!http.begin(client, url)) {
      Serial.println("Erreur init HTTP");
      lastTelemetryCode = -5;
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", API_KEY);
    code = http.POST(payload);
  }

  http.end();

  Serial.print("Telemetry code: ");
  Serial.println(code);
  lastTelemetryCode = code;

  return code >= 200 && code < 300;
}

bool fetchMeasurementCommand(bool& started) {
  started = false;
  if (!connectWifi()) {
    return false;
  }

  String url = String(API_USE_HTTPS ? "https://" : "http://") + API_HOST + ":" + String(API_PORT) + API_COMMAND_PATH;
  WiFiClient client;
  BearSSL::WiFiClientSecure secureClient;
  HTTPClient http;
  int code = -3;
  String body = "";

  if (API_USE_HTTPS) {
    secureClient.setInsecure();
    if (!http.begin(secureClient, url)) {
      Serial.println("Erreur init commande HTTP(S)");
      return false;
    }
    http.addHeader("Accept", "application/json");
    http.addHeader("X-API-Key", API_KEY);
    code = http.GET();
    body = http.getString();
  } else {
    if (!http.begin(client, url)) {
      Serial.println("Erreur init commande HTTP");
      return false;
    }
    http.addHeader("Accept", "application/json");
    http.addHeader("X-API-Key", API_KEY);
    code = http.GET();
    body = http.getString();
  }

  http.end();

  Serial.print("Command code: ");
  Serial.println(code);
  if (code < 200 || code >= 300) {
    return false;
  }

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

bool sendMeasurementCommand(bool started) {
  if (!connectWifi()) {
    return false;
  }

  String url = String(API_USE_HTTPS ? "https://" : "http://") + API_HOST + ":" + String(API_PORT) + API_COMMAND_PATH;
  String payload = String("{\"started\":") + (started ? "true" : "false") + "}";
  WiFiClient client;
  BearSSL::WiFiClientSecure secureClient;
  HTTPClient http;
  int code = -3;

  if (API_USE_HTTPS) {
    secureClient.setInsecure();
    if (!http.begin(secureClient, url)) {
      Serial.println("Erreur init synchro bouton HTTP(S)");
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", API_KEY);
    code = http.POST(payload);
  } else {
    if (!http.begin(client, url)) {
      Serial.println("Erreur init synchro bouton HTTP");
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-API-Key", API_KEY);
    code = http.POST(payload);
  }

  http.end();
  Serial.print("Synchro bouton code: ");
  Serial.println(code);
  return code >= 200 && code < 300;
}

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

void handlePhysicalButton() {
  noInterrupts();
  bool wasPressed = buttonPressed;
  buttonPressed = false;
  interrupts();

  if (!wasPressed) {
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

void serviceMeasurementCommand() {
  unsigned long now = millis();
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

void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  delay(20);
  buttonIdleState = digitalRead(BUTTON_PIN);
  attachInterrupt(
      digitalPinToInterrupt(BUTTON_PIN),
      onButtonPressed,
      buttonIdleState == HIGH ? FALLING : RISING);
  Serial.print("Bouton D6, etat repos: ");
  Serial.println(buttonIdleState == HIGH ? "HIGH" : "LOW");

  Wire.begin(D3, D1);

  initializeLcd();
  lastLcdRetryMs = millis();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Initialisation...");

  dht.begin();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Connexion WiFi...");
  bool wifiOk = connectWifi();
  lcd.setCursor(0, 1);
  lcd.print(wifiOk ? "WiFi OK" : "WiFi KO");
  if (wifiOk) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  }
  delay(1200);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Systeme pret");
  lcd.setCursor(0, 1);
  lcd.print("Bouton/frontend");
  delay(1000);
}

void loop() {
  handlePhysicalButton();
  serviceMeasurementCommand();

  if (!lcd.ready() && millis() - lastLcdRetryMs >= LCD_RETRY_INTERVAL_MS) {
    lastLcdRetryMs = millis();
    if (initializeLcd()) {
      waitingScreenShown = false;
    }
  }

  if (!measurementStarted) {
    if (!waitingScreenShown) {
      renderWaitingScreen();
    }
    if (millis() - lastWaitingWifiRetryMs >= WAITING_WIFI_RETRY_INTERVAL_MS) {
      lastWaitingWifiRetryMs = millis();
      bool wifiOk = connectWifi();
      if (wifiOk) {
        configTime(0, 0, "pool.ntp.org", "time.nist.gov");
        lcd.setCursor(0, 3);
        lcd.print("WiFi OK           ");
      }
    }
    if (millis() - lastWaitingSerialMs >= WAITING_SERIAL_INTERVAL_MS) {
      lastWaitingSerialMs = millis();
      Serial.println("En attente commande start frontend");
      Serial.print("Bouton D6: ");
      Serial.println(digitalRead(BUTTON_PIN) == HIGH ? "HIGH" : "LOW");
      if (lcd.ready()) {
        Serial.print("LCD OK: 0x");
        if (lcdAddress < 16) Serial.print("0");
        Serial.println(lcdAddress, HEX);
      } else {
        Serial.println("LCD KO: aucun peripherique detecte");
      }
    }
    if (measurementStarted) {
      return;
    }
    delay(80);
    return;
  }

  float temperature = NAN;
  float humidityAir = NAN;
  bool dhtOk = readDht(temperature, humidityAir);
  int soilRaw = readSoilRaw();
  bool soilOk = soilRaw >= 0 && soilRaw <= 1023;
  int soilPercent = soilPercentFromRaw(soilRaw);

  if (dhtOk) {
    hasLastValidDht = true;
    lastValidTemperature = temperature;
    lastValidHumidityAir = humidityAir;
  }
  bool alertSoil = soilOk && soilPercent <= SOIL_ALERT_PERCENT;
  bool alert = alertSoil;

  if (alert) {
    beepShort();
  }

  Serial.println("------ MESURE ------");

  if (dhtOk) {
    Serial.print("Temp air: ");
    Serial.print(temperature, 1);
    Serial.println(" C");

    Serial.print("Hum air: ");
    Serial.print(humidityAir, 1);
    Serial.println(" %");
  } else {
    Serial.println("Erreur DHT11");
  }

  Serial.print("Soil raw: ");
  Serial.println(soilRaw);
  if (soilOk) {
    Serial.print("Soil %: ");
    Serial.print(soilPercent);
    Serial.println(" %");
  }

  unsigned long now = millis();

  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    float telemetryTemperature = dhtOk ? temperature : lastValidTemperature;
    float telemetryHumidityAir = dhtOk ? humidityAir : lastValidHumidityAir;
    bool telemetryDhtOk = dhtOk || hasLastValidDht;
    bool sent = sendTelemetry(
        telemetryTemperature,
        telemetryHumidityAir,
        telemetryDhtOk,
        soilPercent,
        soilOk);
    Serial.print("Telemetry send: ");
    Serial.println(sent ? "OK" : "KO");
  }

  lcd.clear();
  lcd.backlight();

  lcd.setCursor(0, 0);
  lcd.print("Serre connectee");

  lcd.setCursor(0, 1);
  if (dhtOk) {
    lcd.print("T:");
    lcd.print(temperature, 1);
    lcd.print((char)223);
    lcd.print("C H:");
    lcd.print(humidityAir, 0);
    lcd.print("%");
  } else {
    lcd.print("DHT11: ERREUR");
  }

  lcd.setCursor(0, 2);
  if (soilOk) {
    lcd.print("Sol:");
    lcd.print(soilPercent);
    lcd.print("% ");
  } else {
    lcd.print("Sol:ERR ");
  }
  lcd.print("Tlm:");
  if (lastTelemetryCode >= 200 && lastTelemetryCode < 300) {
    lcd.print("OK");
  } else if (lastTelemetryCode == -1) {
    lcd.print("--");
  } else {
    lcd.print("KO");
  }

  lcd.setCursor(0, 3);
  if (alertSoil) {
    lcd.print("Alerte: sol sec");
  } else {
    lcd.print("Etat: OK");
  }

  delay(LOOP_DELAY_MS);
}
