from rest_framework import serializers

from .models import Artikel


class ArtikelSerializer(serializers.ModelSerializer):
    class Meta:
        model = Artikel
        fields = ["naam", "prijs", "groep"]

    def validate_prijs(self, waarde):
        if waarde < 0:
            raise serializers.ValidationError("Geen negatieve prijs.")
        return waarde
