from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from django.conf import settings
from django.http import HttpRequest, HttpResponse

SITE = settings.SITE_URL

ROUTES: dict[str, dict[str, str]] = {
    "/": {
        "title": "Moaz Al Homsi | Economist and systems engineer",
        "description": (
            "EUR/USD forecasting research, AI operations platforms, and the software behind them. "
            "Built in Borås, working across the Nordics and MENA."
        ),
        "og_title": "Moaz Al Homsi | Economist and systems engineer",
    },
    "/projects": {
        "title": "Projects | Moaz Al Homsi",
        "description": (
            "D-LabZ, KROPT Shape Up, four upgraded Heroku apps, and an air-gapped cyber-defense "
            "architecture still on the bench."
        ),
        "og_title": "Projects | Moaz Al Homsi",
    },
    "/analysis": {
        "title": "Analysis | EUR/USD, BTC and applied statistics",
        "description": (
            "Out-of-sample EUR/USD forecasts through November 2026, Granite TTM-R3 quantile "
            "forecasts for BTC, and three applied statistical studies."
        ),
        "og_title": "Analysis | Moaz Al Homsi",
    },
    "/analysis/btc": {
        "title": "BTC/USD with Granite TTM-R3 | Moaz Al Homsi",
        "description": (
            "Walk-forward quantile forecasts for BTC/USD with IBM Granite TinyTimeMixer R3, "
            "compared against a random walk, ARIMA and GPU XGBoost."
        ),
        "og_title": "BTC/USD with Granite TTM-R3",
    },
    "/analysis/studies": {
        "title": "Applied statistical studies | Moaz Al Homsi",
        "description": (
            "Survival analysis on the NCCTG lung trial, Granger causality on the chicken-and-egg "
            "series, and a Bayesian structural time-series study of the 2018 Facebook event."
        ),
        "og_title": "Applied statistical studies",
    },
}


def meta_for(path: str) -> dict[str, str]:
    clean = path.rstrip("/") or "/"
    if clean.startswith("/projects/"):
        clean = "/projects"
    if clean.startswith("/analysis/"):
        candidate = clean
        clean = candidate if candidate in ROUTES else "/analysis"
    data = ROUTES.get(clean, ROUTES["/"])
    canonical = f"{SITE}{'' if clean == '/' else clean}"
    return {
        **data,
        "canonical": canonical,
        "path": clean,
        "site": SITE,
        "robots": "index,follow,max-image-preview:large",
    }


def json_ld(path: str, artifacts: dict[str, Path]) -> str:
    import json

    clean = path.rstrip("/") or "/"
    person = {
        "@type": "Person",
        "@id": f"{SITE}/#person",
        "name": "Moaz Al Homsi",
        "jobTitle": "CTO and VP Business Development",
        "worksFor": {"@type": "Organization", "name": "Valor-Up"},
        "url": SITE,
        "email": "mailto:moaz.alhomsi@outlook.com",
        "address": {"@type": "PostalAddress", "addressLocality": "Borås", "addressCountry": "SE"},
        "sameAs": [
            "https://github.com/moazAlhomsi",
            "https://www.linkedin.com/in/moazalhomsi",
            "https://d-labz.org",
            "https://kropt.app",
        ],
        "knowsAbout": ["Econometrics", "Exchange-rate forecasting", "Machine learning", "AI agents"],
    }

    graph: list[dict] = [person]
    if clean == "/analysis":
        graph.append(
            {
                "@type": "ScholarlyArticle",
                "headline": "Forecasting of Exchange Rate: Autoregressive models vs. XGBoost",
                "author": [
                    {"@type": "Person", "name": "Hinda Ahmed"},
                    {"@type": "Person", "name": "Moaz Al Homsi"},
                ],
                "datePublished": "2020-12-01",
                "publisher": {"@type": "Organization", "name": "Jönköping International Business School"},
                "url": "https://www.diva-portal.org/smash/get/diva2:1514757/FULLTEXT01.pdf",
                "about": "Out-of-sample exchange-rate forecasting",
            }
        )
    if clean == "/projects":
        graph.append(
            {
                "@type": "ItemList",
                "name": "Projects",
                "itemListElement": [
                    {"@type": "SoftwareApplication", "name": "D-LabZ", "url": "https://d-labz.org"},
                    {"@type": "SoftwareApplication", "name": "KROPT Shape Up", "url": "https://kropt.app"},
                ],
            }
        )
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, separators=(",", ":"))


def sitemap(request: HttpRequest) -> HttpResponse:
    today = datetime.now(timezone.utc).date().isoformat()
    entries = []
    for path in ["/", "/projects", "/analysis", "/analysis/btc", "/analysis/studies"]:
        loc = f"{SITE}{'' if path == '/' else path}"
        entries.append(
            f"<url><loc>{loc}</loc><lastmod>{today}</lastmod>"
            f"<changefreq>{'weekly' if path == '/' else 'monthly'}</changefreq>"
            f"<priority>{'1.0' if path == '/' else '0.8'}</priority></url>"
        )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(entries)
        + "</urlset>"
    )
    return HttpResponse(xml, content_type="application/xml; charset=utf-8")
