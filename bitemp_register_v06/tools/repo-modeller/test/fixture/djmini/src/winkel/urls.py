from django.conf import settings
from django.urls import include, path

urlpatterns = [
    path(f"api/v{settings.API_VERSION}/", include("winkel.artikelen.urls")),
]
