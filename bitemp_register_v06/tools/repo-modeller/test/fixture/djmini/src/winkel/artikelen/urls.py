from django.urls import include, path
from rest_framework import routers

from .views import ArtikelViewSet

router = routers.DefaultRouter()
router.register("artikelen", ArtikelViewSet)

urlpatterns = [path("", include(router.urls))]
