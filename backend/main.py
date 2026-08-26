# ============================================================
# AI Business OS v2 — Backend Entry Point (FastAPI)
# Fixed imports for backend/src/ folder structure
# ============================================================

import os
import sys
import asyncio
if sys.platform == "win32":
    asyncio.set_event_loop_policy(
        asyncio.WindowsSelectorEventLoopPolicy()
    )
from pathlib import Path
from contextlib import asynccontextmanager

from dotenv import load_dotenv
load_dotenv()

# Add src/ to Python path so all imports work
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "src"))

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from src.config.db import create_pool, close_pool
from src.config.logger import logger
from src.services.socket_manager import socket_app, manager
from src.scheduler import start_scheduler

# ── Route imports ─────────────────────────────────────────────
from src.routes.auth import router as auth_router
from src.routes.agents import router as agents_router
from src.routes.tasks import router as tasks_router
from src.routes.messages import router as messages_router
from src.routes.analytics import router as analytics_router
from src.routes.users import router as users_router
from src.routes.assignments import router as assignments_router
from src.routes.whatsapp import router as whatsapp_router
from src.routes.selfRegister import router as self_register_router
from src.routes.attendance import router as attendance_router
import src.routes.agents
print(src.routes.agents.__file__)

# ── Tracking System routes ────────────────────────────────────
from src.routes.work_logs import router as work_logs_router
from src.routes.leaves import router as leaves_router
from src.routes.breaks import router as breaks_router
from src.routes.overtime import router as overtime_router
from src.routes.mood import router as mood_router
from src.routes.my_dashboard import router as my_dashboard_router
from src.routes.goals import router as goals_router
from src.routes.performance import router as performance_router
from src.routes.payroll import router as payroll_router
from src.routes.location import router as location_router
from src.routes.orchestration import router as orchestration_router


# ── Paths ─────────────────────────────────────────────────────
BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / ".." / "frontend"
DIST_DIR = FRONTEND_DIR / "dist"
LANDING_FILE = FRONTEND_DIR / "landing.html"


# ── Lifespan: startup & shutdown ──────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    await create_pool()
    start_scheduler()

    if not DIST_DIR.exists():
        logger.warning("Frontend dist not found — build with: cd frontend && npm run build")

    port = int(os.getenv("PORT", 4000))
    logger.info(f"🚀 AI Business OS v2 running on http://localhost:{port}")
    logger.info(f"📡 LAN access: http://192.168.68.108:{port}")
    yield
    await close_pool()
    logger.info("Server shut down.")


# ── App init ──────────────────────────────────────────────────
app = FastAPI(
    title="AI Business OS v2",
    version="2.0.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
)

# ── Rate limiter ──────────────────────────────────────────────
limiter = Limiter(key_func=get_remote_address, default_limits=["300/minute"])
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# ── CORS ──────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Security headers ──────────────────────────────────────────
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


# ── Health check ──────────────────────────────────────────────
@app.get("/health")
async def health_check():
    from datetime import datetime, timezone
    return {"status": "ok", "ts": datetime.now(timezone.utc).isoformat()}


# ── API routes ────────────────────────────────────────────────
app.include_router(auth_router,          prefix="/api/auth",        tags=["Auth"])
app.include_router(self_register_router, prefix="/api/auth",        tags=["Auth"])
app.include_router(attendance_router,    prefix="/api/attendance",  tags=["Attendance"])
app.include_router(agents_router,        prefix="/api/agents",      tags=["Agents"])
app.include_router(tasks_router,         prefix="/api/tasks",       tags=["Tasks"])
app.include_router(messages_router,      prefix="/api/messages",    tags=["Messages"])
app.include_router(analytics_router,     prefix="/api/analytics",   tags=["Analytics"])
app.include_router(users_router,         prefix="/api/users",       tags=["Users"])
app.include_router(assignments_router,   prefix="/api/assignments", tags=["Assignments"])
app.include_router(whatsapp_router,      prefix="/api/whatsapp",    tags=["WhatsApp"])
app.include_router(orchestration_router, prefix="/api/orchestration", tags=["Orchestration"])

# ── Tracking System routes ────────────────────────────────────
app.include_router(work_logs_router,    prefix="/api/work-logs",    tags=["Work Logs"])
app.include_router(leaves_router,       prefix="/api/leaves",       tags=["Leaves"])
app.include_router(breaks_router,       prefix="/api/breaks",       tags=["Breaks"])
app.include_router(overtime_router,     prefix="/api/overtime",     tags=["Overtime"])
app.include_router(mood_router,         prefix="/api/mood",         tags=["Mood"])
app.include_router(my_dashboard_router, prefix="/api/me",           tags=["My Dashboard"])
app.include_router(goals_router,        prefix="/api/goals",        tags=["Goals"])
app.include_router(performance_router,  prefix="/api/performance",  tags=["Performance"])
app.include_router(payroll_router,      prefix="/api/payroll",      tags=["Payroll"])
app.include_router(location_router,     prefix="/api/location",     tags=["Location"])

# ── Socket.IO ─────────────────────────────────────────────────
app.mount("/socket.io", socket_app)

# ── Serve Frontend ────────────────────────────────────────────
if DIST_DIR.exists() and (DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="static-assets")

@app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def serve_frontend(request: Request, full_path: str):
    if full_path.startswith(("api/", "ws/", "health")):
        # This catch-all matches "api/agents" (no trailing slash) before
        # Starlette's normal redirect_slashes logic can run for the router-
        # registered "/api/agents/" route. Try the slashed version first,
        # for whatever HTTP method was actually used (GET, POST, etc).
        if not full_path.endswith("/"):
            slashed_path = f"/{full_path}/"
            for route in request.app.routes:
                if getattr(route, "path", None) == slashed_path:
                    route_methods = getattr(route, "methods", None)
                    if route_methods and request.method in route_methods:
                        query = f"?{request.url.query}" if request.url.query else ""
                        return RedirectResponse(url=f"{slashed_path}{query}", status_code=307)
        return JSONResponse({"error": "Not found"}, status_code=404)
    # Everything below this point only makes sense for GET requests
    # (serving the built frontend / landing page as HTML/static files).
    if request.method != "GET":
        return JSONResponse({"error": "Not found"}, status_code=404)
    if full_path == "" or full_path == "/":
        if LANDING_FILE.exists():
            return FileResponse(str(LANDING_FILE))
    if DIST_DIR.exists():
        exact_file = DIST_DIR / full_path
        if exact_file.is_file():
            return FileResponse(str(exact_file))
    index_file = DIST_DIR / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    if LANDING_FILE.exists():
        return FileResponse(str(LANDING_FILE))
    return JSONResponse({"message": "AI Business OS v2 — API running"})


# ── Global error handler ──────────────────────────────────────
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"{exc}", exc_info=True)
    return JSONResponse(status_code=500, content={"error": "Internal server error"})

print("\n REGISTERED ROUTES ")
for route in app.routes:
    methods = ",".join(route.methods) if hasattr(route, "methods") else ""
    print(f"{methods:15} {route.path}")
print("=\n")

# ── Run ───────────────────────────────────────────────────────
# if __name__ == "__main__":
#     import uvicorn
#     port = int(os.getenv("PORT", 4000))
#     uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)

if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", 4000))

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=port,
        reload=False,
    )
# if __name__ == "__main__":
#     import uvicorn
#     import selectors

#     port = int(os.getenv("PORT", 4000))

#     if sys.platform == "win32":
#         selector = selectors.SelectSelector()
#         loop = asyncio.SelectorEventLoop(selector)
#         asyncio.set_event_loop(loop)

#         config = uvicorn.Config(
#             app,
#             host="0.0.0.0",
#             port=port,
#             reload=False,
#             loop="asyncio",
#         )

#         server = uvicorn.Server(config)
#         loop.run_until_complete(server.serve())

#     else:
#         uvicorn.run(
#             app,
#             host="0.0.0.0",
#             port=port,
#             reload=False,
#         )