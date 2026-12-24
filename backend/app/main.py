import asyncio
import json
import logging
import math
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import FastAPI, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text
from app.config import get_settings
from app.database import Base, DB_BACKEND, DB_FALLBACK_REASON, SessionLocal, engine
from app.models import GameRoom, RoomParticipant, User
from app.redis_store import state_store
from app.routers import auth, catalog, friends, leaderboard, races, rooms, settings as settings_router, stats, users
from app.routers.rooms import serialize_room
from app.security import decode_access_token
from app.seed import seed_database
from app.services.ranking import compute_server_elapsed, recalculate_ranks, validate_progress_payload
from app.ws.manager import ws_manager

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
app_settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    # Lightweight safe column migrations for existing databases (static SQL only)
    try:
        inspector = inspect(engine)
        cols = [c["name"] for c in inspector.get_columns("user_settings")]
        if "engine_sound_profile" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE user_settings ADD COLUMN engine_sound_profile VARCHAR(32) NOT NULL DEFAULT 'default'"))

        rp_cols = [c["name"] for c in inspector.get_columns("room_participants")]
        bool_false = "0" if engine.dialect.name == "sqlite" else "FALSE"
        migrations = [
            ("correct_chars", "INTEGER NOT NULL DEFAULT 0"),
            ("incorrect_chars", "INTEGER NOT NULL DEFAULT 0"),
            ("rank_locked", f"BOOLEAN NOT NULL DEFAULT {bool_false}"),
            ("disconnected", f"BOOLEAN NOT NULL DEFAULT {bool_false}"),
        ]
        for col_name, col_def in migrations:
            if col_name not in rp_cols:
                with engine.begin() as conn:
                    conn.execute(text(f"ALTER TABLE room_participants ADD COLUMN {col_name} {col_def}"))
    except Exception as exc:
        logger.warning("Schema migration check skipped: %s", exc)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    await state_store.connect()
    yield
    await state_store.close()


# Disable debug mode and hide interactive schema docs in production
_expose_docs = app_settings.DEBUG or not app_settings.is_production
app = FastAPI(
    title=app_settings.APP_NAME,
    version="1.0.0",
    debug=False,
    docs_url="/docs" if _expose_docs else None,
    redoc_url="/redoc" if _expose_docs else None,
    openapi_url="/openapi.json" if _expose_docs else None,
    lifespan=lifespan,
)

# Restrict CORS strictly to configured FRONTEND_URL (never "*")
app.add_middleware(
    CORSMiddleware,
    allow_origins=app_settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please try again later."},
    )


app.include_router(auth.router)
app.include_router(users.router)
app.include_router(catalog.router)
app.include_router(races.router)
app.include_router(rooms.router)
app.include_router(friends.router)
app.include_router(leaderboard.router)
app.include_router(stats.router)
app.include_router(settings_router.router)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "typeverse-backend",
        "database": DB_BACKEND,
        "persistent": DB_BACKEND != "sqlite",
        "db_note": DB_FALLBACK_REASON or "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def _safe_float(val, default: float, lo: float, hi: float) -> float:
    try:
        num = float(val)
        if not math.isfinite(num):
            return default
        return max(lo, min(hi, num))
    except (TypeError, ValueError):
        return default


@app.websocket("/ws/rooms/{room_code}")
async def room_websocket(
    websocket: WebSocket,
    room_code: str,
    token: str = Query(..., max_length=1024),
):
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        await websocket.close(code=4001)
        return
    try:
        user_id = int(payload["sub"])
        if user_id <= 0:
            await websocket.close(code=4001)
            return
    except (TypeError, ValueError):
        await websocket.close(code=4001)
        return

    code = room_code.strip().upper()[:10]
    await ws_manager.connect(code, user_id, websocket)

    db = SessionLocal()
    try:
        room = db.query(GameRoom).filter(GameRoom.code == code).first()
        if room:
            # If this player previously disconnected mid-race, restore them while keeping progress!
            part = (
                db.query(RoomParticipant)
                .filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == user_id)
                .first()
            )
            if part and part.disconnected:
                part.disconnected = False
                recalculate_ranks(room.participants)
                db.commit()
                db.refresh(room)

            serialized = serialize_room(room, db)
            await ws_manager.broadcast(code, {"type": "room_update", "room": serialized})
            # Immediately sync late-connecting / screen-transitioning clients to live room phase!
            if room.status == "countdown":
                cd = ws_manager.get_active_countdown(code)
                if cd:
                    await ws_manager.send_personal(
                        websocket,
                        {"type": "countdown", "count": cd["count"], "race_start_in_ms": cd["race_start_in_ms"], "room": serialized},
                    )
                else:
                    # Countdown state missing (e.g. server restart mid-countdown); re-drive it cleanly
                    ws_manager.start_countdown(code)
            elif room.status == "racing":
                await ws_manager.send_personal(websocket, {"type": "race_start", "room": serialized})
            elif room.status == "finished":
                await ws_manager.send_personal(websocket, {"type": "race_finished", "room": serialized})
    finally:
        db.close()

    try:
        while True:
            raw = await websocket.receive_text()
            if len(raw) > 4096:
                await websocket.send_text(json.dumps({"type": "error", "message": "Payload too large"}))
                continue
            try:
                msg = json.loads(raw)
                if not isinstance(msg, dict):
                    continue
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "message": "Invalid message format"}))
                continue

            mtype = msg.get("type")

            db = SessionLocal()
            try:
                room = db.query(GameRoom).filter(GameRoom.code == code).first()
                if not room:
                    await websocket.send_text(json.dumps({"type": "error", "message": "Room not found"}))
                    continue

                if mtype == "ready":
                    part = db.query(RoomParticipant).filter(
                        RoomParticipant.room_id == room.id, RoomParticipant.user_id == user_id
                    ).first()
                    if part:
                        part.is_ready = bool(msg.get("is_ready", True))
                        db.commit()
                        db.refresh(room)
                        await ws_manager.broadcast(code, {"type": "room_update", "room": serialize_room(room, db)})

                elif mtype == "start" and room.host_id == user_id:
                    if room.status == "racing":
                        await ws_manager.send_personal(websocket, {"type": "race_start", "room": serialize_room(room, db)})
                    elif room.status == "waiting":
                        ws_manager.start_countdown(code)
                    else:
                        cd = ws_manager.get_active_countdown(code)
                        if cd:
                            await ws_manager.send_personal(
                                websocket,
                                {"type": "countdown", "count": cd["count"], "race_start_in_ms": cd["race_start_in_ms"], "room": serialize_room(room, db)},
                            )
                        else:
                            ws_manager.start_countdown(code)

                elif mtype == "progress":
                    if room.status == "finished":
                        # Allow late first-time final submission within 8s after race_finished
                        # (e.g. backgrounded browser tab finishing slightly after timeout).
                        is_late_final = bool(msg.get("final", False) or msg.get("finished", False))
                        if not is_late_final or not room.finished_at or compute_server_elapsed(room.finished_at) > 8.0:
                            continue
                    elif room.status != "racing":
                        continue
                    part = db.query(RoomParticipant).filter(
                        RoomParticipant.room_id == room.id, RoomParticipant.user_id == user_id
                    ).first()
                    if not part:
                        continue
                    # Already submitted final stats for this race
                    if part.finished and part.rank_locked:
                        continue

                    server_elapsed = compute_server_elapsed(room.started_at)
                    ok, err_msg, stats = validate_progress_payload(
                        msg,
                        passage_len=len(room.passage_text),
                        server_elapsed=server_elapsed,
                        max_duration_seconds=room.duration_seconds,
                    )
                    if not ok or stats is None:
                        await ws_manager.send_personal(
                            websocket,
                            {"type": "error", "message": err_msg or "Invalid progress update"},
                        )
                        continue

                    part.disconnected = False
                    part.correct_chars = stats["correct_chars"]
                    part.incorrect_chars = stats["incorrect_chars"]
                    part.progress = stats["progress"]
                    part.wpm = stats["wpm"]
                    part.accuracy = stats["accuracy"]

                    should_schedule_finalize = False
                    finalize_timeout = 8.0
                    if stats["finished"]:
                        part.finished = True
                        part.finish_time_seconds = stats["server_elapsed"]
                        part.rank_locked = True
                        should_schedule_finalize = True
                        finalize_timeout = 4.0 if stats.get("is_timer_end") else 8.0

                    recalculate_ranks(room.participants)

                    was_finished = room.status == "finished"
                    all_done = all(p.finished or p.disconnected for p in room.participants)
                    if all_done and not was_finished:
                        room.status = "finished"
                        room.finished_at = datetime.now(timezone.utc)
                        ws_manager.cancel_finalize(code)

                    db.commit()
                    db.refresh(room)
                    serialized = serialize_room(room, db)
                    if room.status == "finished":
                        await ws_manager.broadcast(code, {"type": "race_finished", "room": serialized})
                    else:
                        await ws_manager.broadcast(code, {"type": "room_update", "room": serialized})
                        if should_schedule_finalize or server_elapsed >= float(room.duration_seconds):
                            ws_manager.schedule_finalize(
                                code,
                                timeout_seconds=4.0 if server_elapsed >= float(room.duration_seconds) else finalize_timeout,
                            )

                elif mtype == "ping":
                    await state_store.set_online(user_id)
                    await websocket.send_text(json.dumps({"type": "pong"}))
            finally:
                db.close()

    except WebSocketDisconnect:
        await ws_manager.disconnect(code, user_id, websocket)
    except Exception:
        logger.warning("WS connection error in room %s", code)
        await ws_manager.disconnect(code, user_id, websocket)
