"""Read the Vite build manifest so templates can reference hashed assets."""
from __future__ import annotations

import json
from pathlib import Path

from django.conf import settings

_cache: dict[str, object] = {"mtime": None, "data": {}}


def _manifest() -> dict:
    path = Path(settings.STATICFILES_DIRS[0]) / "dist" / ".vite" / "manifest.json"
    if not path.exists():
        return {}
    mtime = path.stat().st_mtime
    if _cache["mtime"] != mtime:
        _cache["data"] = json.loads(path.read_text(encoding="utf-8"))
        _cache["mtime"] = mtime
    return _cache["data"]  # type: ignore[return-value]


def vite_assets() -> dict[str, str]:
    """Return the entry script and stylesheet paths, or empty strings if unbuilt."""
    manifest = _manifest()
    entry = next((row for row in manifest.values() if row.get("isEntry")), None)
    if not entry:
        return {"script": "", "style": ""}
    css = entry.get("css") or [
        row["file"] for key, row in manifest.items() if key.endswith(".css")
    ]
    return {
        "script": f"/static/dist/{entry['file']}",
        "style": f"/static/dist/{css[0]}" if css else "",
    }
