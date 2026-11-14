"""
FastAPI uygulaması — Heyelan Dijital Twin API
=============================================

Çalıştırma (dev):
    cd "digital twin"
    python3 -m uvicorn backend.main:app --reload --port 8000

Prod'da (frontend build edilmişse) frontend/dist otomatik `/` altında sunulur.
"""
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from backend.routers import predict, map as map_router, results, figures, inventory

@asynccontextmanager
async def _lifespan(_app):
    # Modeli süreç başlangıcında yükle (ilk istek gecikmesini önler)
    from service import get_model
    get_model()
    yield


app = FastAPI(
    lifespan=_lifespan,
    title="Heyelan Dijital Twin API",
    description="Fizik tabanlı hibrit PINN heyelan duyarlılık servisi "
                "(Kahramanmaraş 6 Şubat 2023).",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(predict.router)
app.include_router(map_router.router)
app.include_router(results.router)
app.include_router(figures.router)
app.include_router(inventory.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


# --- Prod: build edilmiş frontend'i servis et (varsa) ---
_DIST = _ROOT / "frontend" / "dist"
if _DIST.exists():
    from fastapi.staticfiles import StaticFiles
    from starlette.exceptions import HTTPException as _StarletteHTTPException

    class _SPAStaticFiles(StaticFiles):
        """İstemci tarafı rotalar (/results, /map …) yenilenince index.html döner."""

        async def get_response(self, path, scope):
            try:
                return await super().get_response(path, scope)
            except _StarletteHTTPException as e:
                if e.status_code != 404 or path.startswith("api/") or "." in path.rsplit("/", 1)[-1]:
                    raise
                return await super().get_response("index.html", scope)

    app.mount("/", _SPAStaticFiles(directory=str(_DIST), html=True), name="frontend")
