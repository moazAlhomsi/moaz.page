from __future__ import annotations

from django.conf import settings
from django.http import HttpRequest, HttpResponse
from django.shortcuts import render

from . import seo
from .assets import vite_assets
from .api import ARTIFACTS


def spa(request: HttpRequest, **_: object) -> HttpResponse:
    meta = seo.meta_for(request.path)
    assets = vite_assets()
    context = {
        "meta": meta,
        "json_ld": seo.json_ld(request.path, ARTIFACTS),
        "script": assets["script"],
        "style": assets["style"],
        "csp_nonce": getattr(request, "csp_nonce", ""),
        "debug": settings.DEBUG,
    }
    response = render(request, "spa.html", context)
    response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    return response


def robots(request: HttpRequest) -> HttpResponse:
    body = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /api/\n"
        "Disallow: /500/\n\n"
        f"Sitemap: {settings.SITE_URL}/sitemap.xml\n"
    )
    return HttpResponse(body, content_type="text/plain; charset=utf-8")


FAVICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="12" fill="#07090D"/>
<path d="M14 46V18h7l11 16 11-16h7v28h-7V30L32 45 21 30v16z" fill="#22D3EE"/>
<circle cx="50" cy="16" r="4" fill="#10B981"/>
</svg>"""


def favicon(request: HttpRequest) -> HttpResponse:
    return HttpResponse(FAVICON, content_type="image/svg+xml")


def server_error_preview(request: HttpRequest) -> HttpResponse:
    response = render(request, "500.html", status=500)
    return response
