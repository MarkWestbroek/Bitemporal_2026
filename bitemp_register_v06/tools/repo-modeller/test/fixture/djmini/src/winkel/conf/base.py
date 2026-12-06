API_VERSION = "1"
ROOT_URLCONF = "winkel.urls"
INSTALLED_APPS = ["django.contrib.admin", "reversion"]
INSTALLED_APPS += ["winkel.artikelen"]
MIDDLEWARE = ["django.middleware.common.CommonMiddleware"]
REST_FRAMEWORK = {}
REST_FRAMEWORK["DEFAULT_PAGINATION_CLASS"] = "rest_framework.pagination.PageNumberPagination"
