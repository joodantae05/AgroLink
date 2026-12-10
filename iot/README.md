# IoT (ESP8266)

## Quick start (PlatformIO)

1) Connect:
   - DHT11 on `D5`
   - Soil sensor on `A0` (analog)
   - I2C LCD (20x4) on `D3` (SDA) and `D1` (SCL)
   - Buzzer on `D7`
   - Push-button module: `S` on `D6`, `V` on `3V`, `G` on `GND`
2) Adjust soil calibration values in `include/hardware/config.h`:
   - `SOIL_DRY`
   - `SOIL_WET`
3) Copy `include/config.example.h` to `include/config.h` and configure network/API there:
   - `WIFI_SSID`
   - `WIFI_PASS`
   - `API_HOST` (IP LAN de la machine backend)
   - `API_PORT`
   - `API_PATH`
   - `API_COMMAND_PATH` (same device UUID as `API_PATH`)
   - `API_KEY`
   `include/config.h` is ignored by Git so local credentials stay on your machine.
4) Build/upload with PlatformIO.
5) Monitor serial at `115200`.

## Code organization

```text
include/
  config.h                 Local credentials (ignored by Git)
  config.example.h         Template for local credentials
  app/state.h              Shared state declarations
  hardware/                Pins, timings, calibration and hardware interfaces
  network/                 Wi-Fi, API and read-only network settings interfaces
  control/                 Measurement command interface
src/
  main.cpp                 Arduino setup/loop orchestration
  app/state.cpp            Single definition of hardware objects and shared state
  hardware/                Sensor reads, LCD detection/display and buzzer
  network/
    wifi.cpp               Wi-Fi connection and diagnostics
    settings.cpp           Local connection settings loading
    payload.cpp            Timestamp and telemetry JSON construction
    telemetry.cpp          Sensor readings transmission
    measurement_commands.cpp Remote command polling and physical button synchronization
  control/measurement.cpp  Physical button, debounce and command synchronization
```

PlatformIO compiles all `.cpp` files under `src/` automatically. Run `pio run`
from `iot/` to verify the complete build. Only `src/network/settings.cpp` includes
the private `config.h`, avoiding multiple definitions during linking.

French comments explain interrupt handling, retry priorities, sensor fallback
and network-client lifetime. Public function signatures are declared in `include/`.
Each source file has one responsibility. Review files approaching 200-300 lines
and extract distinct responsibilities into separately compiled `.cpp` files.

## Firmware behavior

- Reads:
  - Air temperature (`DHT11`)
  - Air humidity (`DHT11`)
  - Soil humidity (`A0`, converted to % with calibration)
- Waits for the frontend start command before sending data.
- Stops live measurement when the frontend stop command is sent.
- Starts or stops measurement when the physical button is pressed.
- Emits a short buzzer signal when measurement starts.
- Displays live values on LCD 20x4.
- Triggers local buzzer alert for dry soil.
- Logs readings to serial every 3 seconds.
- Sends live telemetry every 3s to backend (`POST /api/v1/devices/{device_id}/telemetry`) with `persist=false`.
- Polls the backend start command every 3s (`GET /api/v1/devices/{device_id}/measurement-command`).
- Live telemetry is displayed by the frontend; database storage is triggered from the frontend save button.

## Backend alignment

- The backend sensor catalog must match the IoT sensor naming in `backend/common/constants.py`.
- Current sensor types used by the project:
  - `temperature` (`c`)
  - `humidity_air` (`%`)
  - `humidity_soil` (`%`)
