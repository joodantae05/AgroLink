# Backend (Django + MariaDB)

## Setup with Docker

1) From the repository root, copy the env file:

```
cp backend/.env.example backend/.env
```

2) Run containers:

```
docker compose up --build
```

3) Create the database tables, then the admin user:

```
docker compose exec backend python manage.py migrate --fake-initial
docker compose exec backend python manage.py createsuperuser
```

## Local setup (no Docker)

```
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate --fake-initial
python manage.py runserver
```

Run these commands from `backend/`. Copy `.env.example` to `.env` first and set
`DB_HOST=127.0.0.1` for a MariaDB server running on your machine. The Docker default
`DB_HOST=db` only works inside the Compose network. `--fake-initial` also supports
existing installations whose application tables were created before migrations.

## Regression tests

From `backend/`, run the API tests with a temporary SQLite database:

```
python manage.py test --settings=agrolink.test_settings
```

From the repository root, run the frontend tests:

```
node --test frontend/tests
```

## Code organization

The Django apps keep their existing models and routes. Within `telemetry/`:

- `views/`: HTTP endpoints grouped into ingestion, snapshots, measurement commands and reading history.
- `services/`: live state, snapshot persistence and shared JSON presentation.
- `permissions.py`: device-specific authentication requirement.
- `serializers.py`: request and model validation contracts.
- `tests/`: API regression tests, including concurrent snapshot saving.

French comments explain the live/database distinction, fallback behavior and
locking. The in-memory state is local to one Django process and is reset on restart.

## API quick test

- Login: `POST /api/v1/auth/login`
- 2FA verify: `POST /api/v1/auth/2fa/verify`
- Devices: `GET /api/v1/devices`
- Sensors catalog: `GET /api/v1/sensors`
- Start live measurements: `POST /api/v1/measurement/start`
- Stop live measurements: `POST /api/v1/measurement/stop`
- Latest telemetry snapshot: `GET /api/v1/snapshot`
- Save latest live snapshot: `POST /api/v1/snapshot/save`
- Telemetry: `POST /api/v1/devices/{device_id}/telemetry` (X-API-Key header)
- API catalog: `GET /api/v1/api-catalog`
- Observability dashboard: `GET /api/v1/observability`

## Sensors alignment with IoT

The backend sensor catalog is defined in `common/constants.py` (`SENSOR_CATALOG`).

- Keep `type` and `unit` aligned with the payload built in `iot/src/network/payload.cpp`.
- `POST /api/v1/devices/{device_id}/telemetry` only ingests known sensor types.
- If a unit is provided and does not match the catalog unit, the reading is ignored.
- Current sensors: `temperature`, `humidity_air`, `humidity_soil`.
- `POST /api/v1/devices/{device_id}/telemetry` updates the live snapshot. Send `persist=false` for frontend-only live display.
- `POST /api/v1/measurement/start` sets the start command polled by the IoT device.
- `POST /api/v1/measurement/stop` clears the start command and asks the IoT device to stop live measurement.
- `GET /api/v1/devices/{device_id}/measurement-command` is read by the IoT firmware with `X-API-Key`.
- `GET /api/v1/snapshot` returns the latest live value when available, otherwise the latest stored DB value for each sensor (per device, or latest active device).
- Optional filter: `GET /api/v1/snapshot?device_id=<uuid>`.
- `POST /api/v1/snapshot/save` persists the latest live snapshot to MariaDB.

## Security (XSS / SQL Injection)

- SQL injection: API queries use Django ORM parameterization (no raw SQL in app code).
- Input validation: strict serializers on auth and device naming constraints in API.
- Browser hardening: `X-Frame-Options`, `X-Content-Type-Options`, strict referrer policy, secure cookies and optional HSTS/HTTPS redirect.
- Frontend XSS mitigation: dynamic HTML values are escaped before rendering.

## API/DB visualization

- `GET /api/v1/api-catalog`: liste des routes backend.
- `GET /api/v1/observability?limit=100`: trafic API recent (in/out) + activite BDD (SELECT/INSERT/UPDATE/DELETE par requete API) + evenements BDD observes (insert/update/delete).
- `POST /api/v1/observability/clear`: vide les buffers d'observation.

Notes:
- En `DEBUG=1`, ces endpoints sont accessibles sans authentification pour faciliter le debug.
- Les donnees d'observation sont en memoire (non persistantes), videes au redemarrage.
- `db_events` capture les operations ecriture passees par Django (API), pas les ecritures faites directement dans MariaDB par un outil externe.
