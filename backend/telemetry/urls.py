from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    LatestReadingsSnapshotView,
    MeasurementCommandView,
    ReadingViewSet,
    SaveLatestReadingsSnapshotView,
    SensorCatalogView,
    StartMeasurementsView,
    StopMeasurementsView,
    TelemetryIngestView,
)

router = DefaultRouter()
router.register(r'readings', ReadingViewSet, basename='readings')

urlpatterns = [
    path('', include(router.urls)),
    path('sensors', SensorCatalogView.as_view()),
    path('measurement/start', StartMeasurementsView.as_view()),
    path('measurement/stop', StopMeasurementsView.as_view()),
    path('snapshot', LatestReadingsSnapshotView.as_view()),
    path('snapshot/save', SaveLatestReadingsSnapshotView.as_view()),
    path('devices/<uuid:device_id>/measurement-command', MeasurementCommandView.as_view()),
    path('devices/<uuid:device_id>/telemetry', TelemetryIngestView.as_view()),
]
