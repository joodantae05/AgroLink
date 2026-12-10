"""Regressions des contrats HTTP du live et de la sauvegarde, sur une base de test isolee."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from devices.models import Device
from telemetry.services import live_store
from telemetry.models import Reading


class TelemetryTests(TestCase):
    """Chaque scenario utilise un device et une cle API de test pour reproduire le dialogue du firmware."""
    def setUp(self):
        # Vider aussi la memoire du processus : le rollback de la BDD ne nettoie pas les snapshots Python.
        live_store._LIVE_SNAPSHOTS.clear()
        live_store._MEASUREMENT_COMMANDS.clear()
        self.addCleanup(live_store._LIVE_SNAPSHOTS.clear)
        self.addCleanup(live_store._MEASUREMENT_COMMANDS.clear)
        user = get_user_model().objects.create_user(username='grower')
        self.device = Device(owner=user, name='Greenhouse')
        api_key = self.device.rotate_api_key()
        self.device.save()
        self.client = APIClient()
        self.device_client = APIClient()
        self.device_client.credentials(HTTP_X_API_KEY=api_key)
        self.ingest_url = f'/api/v1/devices/{self.device.id}/telemetry'
        self.command_url = f'/api/v1/devices/{self.device.id}/measurement-command'

    def ingest(self, persist=False):
        """Envoie une temperature valide, en mode live par defaut, comme le ferait l'ESP8266."""
        response = self.device_client.post(self.ingest_url, {
            'persist': persist,
            'readings': [{'type': 'temperature', 'value': 24.5, 'unit': 'c'}],
        }, format='json')
        self.assertEqual(response.status_code, 201)
        return response

    def test_live_ingest_waits_for_explicit_save_and_saves_once(self):
        self.ingest()
        self.assertEqual(Reading.objects.count(), 0)
        for expected_count in (1, 0):
            response = self.client.post('/api/v1/snapshot/save', {}, format='json')
            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.data['saved'], expected_count)
        self.assertEqual(Reading.objects.count(), 1)

    def test_saved_snapshot_reports_persisted(self):
        self.ingest()
        self.client.post('/api/v1/snapshot/save', {}, format='json')
        response = self.client.get('/api/v1/snapshot')
        self.assertTrue(response.data['persisted'])
        self.assertIsNotNone(response.data['saved_at'])

    def test_persisted_ingest_cannot_be_saved_again(self):
        self.ingest(persist=True)
        snapshot = self.client.get('/api/v1/snapshot')
        self.assertTrue(snapshot.data['persisted'])
        response = self.client.post('/api/v1/snapshot/save', {}, format='json')
        self.assertEqual(response.data['saved'], 0)
        self.assertEqual(Reading.objects.count(), 1)

    def test_new_live_snapshot_can_be_saved_after_previous_snapshot(self):
        self.ingest()
        self.client.post('/api/v1/snapshot/save', {}, format='json')
        self.ingest()
        response = self.client.post('/api/v1/snapshot/save', {}, format='json')
        self.assertEqual(response.data['saved'], 1)
        self.assertEqual(Reading.objects.count(), 2)

    def test_device_filter_accepts_uppercase_uuid_for_live_snapshot(self):
        self.ingest()
        response = self.client.get('/api/v1/snapshot', {'device_id': str(self.device.id).upper()})
        self.assertEqual(response.data['source'], 'live')
        self.assertEqual(len(response.data['readings']), 1)

    def test_start_is_visible_before_first_reading(self):
        response = self.client.post('/api/v1/measurement/start', {}, format='json')
        self.assertEqual(response.status_code, 200)
        for params in ({}, {'device_id': str(self.device.id)}):
            with self.subTest(params=params):
                snapshot = self.client.get('/api/v1/snapshot', params)
                self.assertEqual(snapshot.data['device_id'], str(self.device.id))
                self.assertTrue(snapshot.data['measurement_started'])

    def test_device_button_and_frontend_share_start_stop_command(self):
        response = self.device_client.post(self.command_url, {'started': True}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(self.device_client.get(self.command_url).data['started'])
        self.client.post('/api/v1/measurement/stop', {'device_id': str(self.device.id)}, format='json')
        self.assertFalse(self.device_client.get(self.command_url).data['started'])

    def test_device_key_cannot_ingest_for_another_device(self):
        response = self.device_client.post(f'/api/v1/devices/{uuid4()}/telemetry', {}, format='json')
        self.assertEqual(response.status_code, 403)

    def test_invalid_save_device_id_is_rejected(self):
        response = self.client.post('/api/v1/snapshot/save', {'device_id': 'invalid'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_malformed_payloads_return_400(self):
        for payload in ([1], {'readings': [1]}, {'readings': {}}, {'ts': 123}):
            with self.subTest(payload=payload):
                response = self.device_client.post(self.ingest_url, payload, format='json')
                self.assertEqual(response.status_code, 400)

    def test_non_finite_and_malformed_readings_are_ignored(self):
        for reading in (
            {'type': 'temperature', 'value': 'NaN'},
            {'type': 'temperature', 'value': 'Infinity'},
            {'type': 'temperature', 'value': True},
            {'type': 'temperature', 'value': 24, 'unit': 1},
            {'type': [], 'value': 24},
        ):
            with self.subTest(reading=reading):
                response = self.device_client.post(self.ingest_url, {'readings': [reading]}, format='json')
                self.assertEqual(response.status_code, 201)
                self.assertEqual(response.data['received'], 0)
        self.assertEqual(Reading.objects.count(), 0)


class ConcurrentSaveTests(TransactionTestCase):
    """Utilise de vraies transactions distinctes pour verifier deux demandes de sauvegarde simultanees."""
    def test_simultaneous_saves_only_insert_snapshot_once(self):
        self.addCleanup(live_store._LIVE_SNAPSHOTS.clear)
        user = get_user_model().objects.create_user(username='concurrent-grower')
        device = Device.objects.create(owner=user, name='Greenhouse')
        now = timezone.now()
        live_store.put_live_snapshot(device, now, [Reading(
            device=device, sensor_type='temperature', value=24.5, unit='c', measured_at=now,
        )])
        ready = Barrier(2)

        def save():
            # Chaque thread utilise sa connexion ; la barriere rapproche les deux demandes de sauvegarde.
            close_old_connections()
            try:
                ready.wait(timeout=10)
                return live_store.persist_latest_live_snapshot(device.id)[0]
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            counts = list(executor.map(lambda _: save(), range(2)))

        self.assertEqual(sorted(counts), [0, 1])
        self.assertEqual(Reading.objects.filter(device=device).count(), 1)
