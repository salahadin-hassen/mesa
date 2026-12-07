from collections.abc import Awaitable, Callable
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from app.analytics.router import router as analytics_router
from app.auth.router import router as auth_router
from app.core.config import get_settings
from app.kitchen.router import router as kitchen_router
from app.menu.router import router as menu_router
from app.orders.router import router as orders_router
from app.restaurant.router import router as restaurant_router


def _validation_handler(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    errors = [
        {
            "field": ".".join(str(p) for p in e["loc"][1:]) or None,
            "message": str(e["msg"]).removeprefix("Value error, "),
        }
        for e in exc.errors()
    ]
    first = errors[0]["message"] if errors else "Invalid request"
    return JSONResponse(
        status_code=422, content={"detail": {"code": "validation_error", "message": first, "details": errors}}
    )


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="MESA API",
        version="1.0.0",
        description="Ordering, menu, kitchen and analytics API for the MESA restaurant.",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
    )
    app.add_exception_handler(RequestValidationError, _validation_handler)
    if not settings.is_production:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.middleware("http")
    async def security_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.url.path.startswith("/api/") and request.method == "GET":
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    for r in (auth_router, restaurant_router, menu_router, orders_router, kitchen_router, analytics_router):
        app.include_router(r, prefix="/api")

    @app.get("/api/health", tags=["meta"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    settings.media_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/media", StaticFiles(directory=settings.media_dir), name="media")

    # Production: serve the built SPA from the same origin.
    dist = settings.frontend_dist
    if dist and Path(dist).is_dir():
        app.mount("/assets", StaticFiles(directory=Path(dist) / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str) -> FileResponse:
            if path.startswith(("api/", "media/")):
                raise HTTPException(status_code=404)
            candidate = (Path(dist) / path).resolve()
            if path and candidate.is_file() and Path(dist).resolve() in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(Path(dist) / "index.html")

    return app


app = create_app()
