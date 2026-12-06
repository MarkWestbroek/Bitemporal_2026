from django.db import models
from django.utils.translation import gettext_lazy as _


class Soort(models.TextChoices):
    BOEK = "boek", _("Boek")
    SPEL = "spel", _("Spel")


class Groep(models.Model):
    naam = models.CharField(max_length=50, unique=True)
    ouder = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="kinderen")


class Artikel(models.Model):
    naam = models.CharField(max_length=100, help_text=_("De naam op het etiket."))
    prijs = models.DecimalField(max_digits=8, decimal_places=2)
    soort = models.CharField(max_length=10, choices=Soort.choices, blank=True)
    groep = models.ForeignKey(Groep, on_delete=models.CASCADE, related_name="artikelen")

    class Meta:
        verbose_name = "artikel"
