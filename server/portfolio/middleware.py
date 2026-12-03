from __future__ import annotations

import secrets

from django.conf import settings


class ContentSecurityPolicyMiddleware:
    """Attach a nonce-based CSP. No inline script runs without the nonce."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        nonce = secrets.token_urlsafe(16)
        request.csp_nonce = nonce
        response = self.get_response(request)
        if getattr(request, "csp_nonce", None):
            nonce = request.csp_nonce
        csp = (
            "default-src 'self'; "
            f"script-src 'self' 'nonce-{nonce}'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: https:; "
            "connect-src 'self'; "
            "frame-src https://*.herokuapp.com; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; "
            "object-src 'none'; upgrade-insecure-requests"
        )
        response.headers["Content-Security-Policy"] = csp
        if request.path.startswith("/static/"):
            response.headers.setdefault("Cache-Control", settings.CACHE_CONTROL_STATIC)
        return response
