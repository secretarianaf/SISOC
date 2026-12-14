from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
    SpectacularRedocView,
)
from config.urls_dev import dev_urlpatterns
from core.admin_site import admindocs_urlpatterns
from core.backend_proxy import backend_proxy_urlpatterns
from core.legacy_redirects import redirecciones_legacy
from core.react_activation import react_preview_patterns
from core.url_registry import stub_urlpatterns
from core.v2_frontend import frontend_v2
from cursos.urls import api_urlpatterns as cursos_api_urlpatterns
from usuarios.auth_views import (
    PasswordResetConfirmCustomView,
    SisocPasswordResetCompleteView,
    SisocPasswordResetDoneView,
    SisocPasswordResetView,
    UsuariosLoginView,
)

urlpatterns = [
    # Compatibilidad C1: esta auditoria pertenece al kernel, incluso bajo /admin/pwa/.
    path("admin/pwa/auditoriasesionpwa/", include("audittrail.legacy_admin_urls")),
    # Verticales que corren en su propio backend (src/backends/config/backends.json).
    *backend_proxy_urlpatterns(),
    # SOLO compatibilidad: URLs de Centro de Familia anteriores a su prefijo
    # propio. El código nuevo usa {% url %}/reverse() (ver core.legacy_redirects).
    *redirecciones_legacy(
        "centrodefamilia/",
        [
            "centros/",
            "actividades/",
            "ajax/actividades/",
            "informecabal/",
            "beneficiarios/",
        ],
    ),
    # Pantallas React del core (#2785): solo con el flag activo, antes de las nativas.
    *react_preview_patterns(
        "core",
        "ciudadanos",
        "audittrail",
        "dashboard",
        "encuestas",
        "insumos",
        "usuarios",
    ),
    # Keep the Insumos preview entry guard ahead of the generic V2 login gate.
    path("v2/sisoc/", include("insumos.preview_urls")),
    re_path(
        r"^v2/(?P<module>[a-z0-9_-]+)(?:/(?P<asset_path>.*))?$",
        frontend_v2,
        name="frontend_v2",
    ),
    path("login/", UsuariosLoginView.as_view(), name="login"),
    path("password_reset/", SisocPasswordResetView.as_view(), name="password_reset"),
    path(
        "password_reset/done/",
        SisocPasswordResetDoneView.as_view(),
        name="password_reset_done",
    ),
    path(
        "reset/<uidb64>/<token>/",
        PasswordResetConfirmCustomView.as_view(),
        name="password_reset_confirm",
    ),
    path(
        "reset/done/",
        SisocPasswordResetCompleteView.as_view(),
        name="password_reset_complete",
    ),
    # Misma regla que el admin (#2789): solo superusuarios.
    path("admin/doc/", include(admindocs_urlpatterns())),
    path("admin/", admin.site.urls),
    path("", include("usuarios.urls")),
    path("", include("django.contrib.auth.urls")),
    path("", include("core.urls")),
    path("", include("dashboard.urls")),
    path("", include("audittrail.urls")),
    path("", include("ciudadanos.urls")),
    path("", include("healthcheck.urls")),
    path("", include("insumos.urls")),
    # API URLs
    path("api/web/core/", include("core.web_api_urls")),
    path("api/web/insumos/", include("insumos.web_api_urls")),
    path("api/web/ciudadanos/", include("ciudadanos.web_api_urls")),
    path("api/web/encuestas/", include("encuestas.web_api_urls")),
    path("api/web/dashboard/", include("dashboard.web_api_urls")),
    path("api/web/auditoria/", include("audittrail.web_api_urls")),
    path("api/web/", include("usuarios.web_api_urls")),
    path("api/users/", include("usuarios.api_urls")),
    path("api/renaper/", include("core.api_urls")),
    path("", include("encuestas.urls")),
    path("cursos/", include("cursos.urls")),
    path("api/cursos/", include(cursos_api_urlpatterns)),
]

urlpatterns += dev_urlpatterns()

if getattr(settings, "ENABLE_API_DOCS", False):
    urlpatterns += [
        # Swagger/OpenAPI
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path(
            "api/docs/",
            SpectacularSwaggerView.as_view(url_name="schema"),
            name="swagger-ui",
        ),
        path(
            "api/redoc/",
            SpectacularRedocView.as_view(url_name="schema"),
            name="redoc",
        ),
    ]

# Patrones propios del core. Los nombres de los backends se agregan como stubs
# solo-reverse (core/url_registry.py); src/backends/config/urls_all.py usa los propios.
core_urlpatterns = urlpatterns
urlpatterns = core_urlpatterns + stub_urlpatterns(core_urlpatterns)

handler404 = "config.views.page_not_found"
handler500 = "config.views.server_error"
