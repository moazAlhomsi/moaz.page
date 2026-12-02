from __future__ import annotations

import hashlib
import json
from pathlib import Path

from django.conf import settings
from django.http import HttpRequest, JsonResponse

ARTIFACTS: dict[str, Path] = {
    "eurusd": Path(settings.ARTIFACTS_DIR) / "eurusd_thesis.json",
    "btc": Path(settings.ARTIFACTS_DIR) / "btc_ttm_r3.json",
    "survival": Path(settings.ARTIFACTS_DIR) / "study_survival.json",
    "granger": Path(settings.ARTIFACTS_DIR) / "study_granger.json",
    "causal_impact": Path(settings.ARTIFACTS_DIR) / "study_causalimpact.json",
}

_cache: dict[str, tuple[float, bytes, str, dict]] = {}


def _load(name: str) -> tuple[bytes, str, dict]:
    path = ARTIFACTS[name]
    if not path.exists():
        raise FileNotFoundError(f"artifact {name} not built: {path}")
    mtime = path.stat().st_mtime
    cached = _cache.get(name)
    if cached and cached[0] == mtime:
        return cached[1], cached[2], cached[3]
    raw = path.read_bytes()
    etag = '"' + hashlib.sha256(raw).hexdigest()[:32] + '"'
    data = json.loads(raw)
    _cache[name] = (mtime, raw, etag, data)
    return raw, etag, data


def _json_response(request: HttpRequest, name: str, cache_control: str | None = None) -> JsonResponse:
    try:
        raw, etag, data = _load(name)
    except FileNotFoundError as exc:
        return JsonResponse({"error": str(exc)}, status=503)
    if request.headers.get("If-None-Match") == etag:
        response = JsonResponse({}, status=304)
    else:
        response = JsonResponse(data, safe=False)
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = cache_control or settings.CACHE_CONTROL_ARTIFACT
    response.headers["X-Artifact-Bytes"] = str(len(raw))
    return response


def health(request: HttpRequest) -> JsonResponse:
    present = {name: path.exists() for name, path in ARTIFACTS.items()}
    return JsonResponse(
        {
            "status": "ok" if all(present.values()) else "degraded",
            "artifacts": present,
            "site": settings.SITE_URL,
        }
    )


def manifest(request: HttpRequest) -> JsonResponse:
    rows = []
    for name, path in ARTIFACTS.items():
        if not path.exists():
            continue
        try:
            _, _, data = _load(name)
        except Exception:
            continue
        rows.append(
            {
                "id": name,
                "title": data.get("title") or data.get("methodology", {}).get("data", name),
                "generated_at": data.get("generated_at", ""),
                "size_bytes": path.stat().st_size,
                "endpoint": f"/api/analysis/{'studies/' + name if name in {'survival', 'granger', 'causal_impact'} else name}/",
            }
        )
    return JsonResponse({"artifacts": rows})


def eurusd(request: HttpRequest) -> JsonResponse:
    return _json_response(request, "eurusd")


def btc(request: HttpRequest) -> JsonResponse:
    return _json_response(request, "btc")


def study(request: HttpRequest, slug: str) -> JsonResponse:
    if slug not in {"survival", "granger", "causal_impact", "causalimpact"}:
        return JsonResponse({"error": "unknown study"}, status=404)
    key = "causal_impact" if slug == "causalimpact" else slug
    return _json_response(request, key)
