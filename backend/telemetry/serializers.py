from rest_framework import serializers

from .models import Reading


class TelemetryPayloadSerializer(serializers.Serializer):
    ts = serializers.DateTimeField(required=False, allow_null=True)
    persist = serializers.BooleanField(required=False, default=True)
    readings = serializers.ListField(child=serializers.DictField(), required=False, default=list)


class ReadingSerializer(serializers.ModelSerializer):
    class Meta:
        model = Reading
        fields = ['id', 'device', 'sensor_type', 'value', 'unit', 'measured_at']
        read_only_fields = ['id']
