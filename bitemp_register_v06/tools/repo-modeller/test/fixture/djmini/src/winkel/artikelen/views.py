from django.db import transaction
from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated
from reversion.views import RevisionMixin

from .models import Artikel
from .serializers import ArtikelSerializer


class BasisViewSet(RevisionMixin, viewsets.ModelViewSet):
    permission_classes = (IsAuthenticated,)


class ArtikelViewSet(BasisViewSet):
    queryset = Artikel.objects.all()
    serializer_class = ArtikelSerializer
    lookup_field = "uuid"

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
