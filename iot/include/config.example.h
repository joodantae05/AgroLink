#pragma once
#include <Arduino.h>

// Copy this file to config.h and fill in the local connection details.
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* API_HOST = "192.168.1.100";
const uint16_t API_PORT = 8000;
const bool API_USE_HTTPS = false;
const char* API_PATH = "/api/v1/devices/YOUR_DEVICE_UUID/telemetry";
const char* API_COMMAND_PATH = "/api/v1/devices/YOUR_DEVICE_UUID/measurement-command";
const char* API_KEY = "YOUR_DEVICE_API_KEY";
