from django.urls import path, re_path

from portfolio import api, seo, views

handler404 = "portfolio.views.not_found"

urlpatterns = [
    path("api/health/", api.health, name="health"),
    path("api/analysis/manifest/", api.manifest, name="api-manifest"),
    path("api/analysis/eurusd/", api.eurusd, name="api-eurusd"),
    path("api/analysis/btc/", api.btc, name="api-btc"),
    path("api/analysis/studies/<slug:slug>/", api.study, name="api-study"),
    path("robots.txt", views.robots, name="robots"),
    path("sitemap.xml", seo.sitemap, name="sitemap"),
    path("favicon.svg", views.favicon, name="favicon"),
    path("", views.spa, name="home"),
    re_path(r"^(?:projects|analysis)(?:/[\w-]+)?/?$", views.spa, name="spa"),
    path("500/", views.server_error_preview, name="error-preview"),
]
