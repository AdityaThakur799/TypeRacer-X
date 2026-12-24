import random
import string
import time
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import GameRoom, RaceSession, RoomParticipant, User
from app.rate_limiter import rate_limit
from app.redis_store import state_store
from app.schemas import MatchmakingRequest, RoomCreateRequest, RoomJoinRequest, RoomReadyRequest
from app.security import get_current_user
from app.services.ranking import compute_server_elapsed, recalculate_ranks, validate_progress_payload
from app.services.text_generator import generate_passage

router = APIRouter(prefix="/api", tags=["rooms"])


def _generate_room_code(db: Session) -> str:
    chars = string.ascii_uppercase + string.digits
    for _ in range(20):
        code = "".join(random.choice(chars) for _ in range(6))
        if not db.query(GameRoom).filter(GameRoom.code == code).first():
            return code
    return uuid.uuid4().hex[:6].upper()


def serialize_room(room: GameRoom, db: Session) -> dict:
    # Ensure server positions are always normalized & ordered consistently for all clients
    ordered = sorted(
        room.participants,
        key=lambda part: (
            int(getattr(part, "position", 999999)),
            int(getattr(part, "user_id", 0)),
        ),
    )
    participants = []
    for part in ordered:
        user = db.query(User).filter(User.id == part.user_id).first()
        if not user:
            continue
        p = user.profile
        is_disconnected = bool(getattr(part, "disconnected", False))
        participants.append({
            "user_id": user.id,
            "username": user.username,
            "display_name": p.display_name if p else user.username,
            "avatar": p.avatar if p else "apex",
            "avatar_color": p.avatar_color if p else "#38bdf8",
            "level": p.level if p else 1,
            "is_bot": user.is_bot,
            "is_ready": part.is_ready,
            "is_host": user.id == room.host_id,
            "vehicle_id": part.vehicle_id,
            "vehicle_color": part.vehicle_color,
            "progress": round(part.progress, 1),
            "correct_chars": int(getattr(part, "correct_chars", 0)),
            "incorrect_chars": int(getattr(part, "incorrect_chars", 0)),
            "wpm": round(part.wpm, 1),
            "accuracy": round(part.accuracy, 1),
            "position": int(part.position),
            "finished": bool(part.finished),
            "rank_locked": bool(getattr(part, "rank_locked", False)),
            "disconnected": is_disconnected,
            "left": is_disconnected,
            "finish_time_seconds": part.finish_time_seconds,
        })
    return {
        "id": room.id,
        "code": room.code,
        "host_id": room.host_id,
        "mode": room.mode,
        "map_id": room.map_id,
        "status": room.status,
        "max_players": room.max_players,
        "difficulty": room.difficulty,
        "content_mode": room.content_mode,
        "duration_seconds": room.duration_seconds,
        "word_limit": room.word_limit,
        "passage_text": room.passage_text,
        "started_at": room.started_at.isoformat() if room.started_at else None,
        "finished_at": room.finished_at.isoformat() if room.finished_at else None,
        "participants": participants,
        "created_at": room.created_at.isoformat() if room.created_at else None,
    }


@router.post(
    "/rooms/create",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("room_create", max_requests=12, window_seconds=60))],
)
async def create_room(
    payload: RoomCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    code = _generate_room_code(db)
    text = generate_passage(
        content_mode=payload.content_mode,
        difficulty=payload.difficulty,
        word_limit=payload.word_limit,
        duration_seconds=payload.duration_seconds,
        punctuation=payload.punctuation,
        numbers=payload.numbers,
        capitalization=payload.capitalization,
    )
    room = GameRoom(
        code=code,
        host_id=current_user.id,
        mode="private",
        map_id=payload.map_id,
        status="waiting",
        max_players=payload.max_players,
        difficulty=payload.difficulty,
        content_mode=payload.content_mode,
        duration_seconds=payload.duration_seconds,
        word_limit=payload.word_limit,
        passage_text=text,
    )
    db.add(room)
    db.flush()
    db.add(RoomParticipant(
        room_id=room.id,
        user_id=current_user.id,
        is_ready=True,
        vehicle_id=current_user.profile.selected_vehicle_id,
        vehicle_color=current_user.profile.vehicle_color,
    ))
    db.commit()
    db.refresh(room)
    serialized = serialize_room(room, db)
    await state_store.set_room_state(room.code, {"status": room.status, "map_id": room.map_id})
    return {"room": serialized}


@router.post(
    "/rooms/join",
    dependencies=[Depends(rate_limit("room_join", max_requests=20, window_seconds=60))],
)
def join_room(
    payload: RoomJoinRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    room = db.query(GameRoom).filter(GameRoom.code == code).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room code not found")
    if room.status == "racing":
        raise HTTPException(status_code=400, detail="Race is already in progress")

    existing = (
        db.query(RoomParticipant)
        .filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == current_user.id)
        .first()
    )
    if not existing:
        if len(room.participants) >= room.max_players:
            raise HTTPException(status_code=400, detail="Room is full")
        db.add(RoomParticipant(
            room_id=room.id,
            user_id=current_user.id,
            is_ready=False,
            vehicle_id=current_user.profile.selected_vehicle_id,
            vehicle_color=current_user.profile.vehicle_color,
        ))
        db.commit()
        db.refresh(room)
    return {"room": serialize_room(room, db)}


@router.get("/rooms/active")
def list_active_rooms(db: Session = Depends(get_db)):
    rooms = (
        db.query(GameRoom)
        .filter(GameRoom.status.in_(["waiting", "countdown"]))
        .order_by(desc(GameRoom.created_at))
        .limit(12)
        .all()
    )
    return {"rooms": [serialize_room(r, db) for r in rooms]}


@router.get("/rooms/code/{code}")
def get_room_by_code(code: str, db: Session = Depends(get_db)):
    room = db.query(GameRoom).filter(GameRoom.code == code.strip().upper()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return {"room": serialize_room(room, db)}


@router.post("/rooms/{code}/ready")
def toggle_ready(
    code: str,
    payload: RoomReadyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = db.query(GameRoom).filter(GameRoom.code == code.strip().upper()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    part = (
        db.query(RoomParticipant)
        .filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == current_user.id)
        .first()
    )
    if not part:
        raise HTTPException(status_code=403, detail="Not a participant in this room")
    part.is_ready = payload.is_ready
    db.commit()
    db.refresh(room)
    return {"room": serialize_room(room, db)}


@router.post("/rooms/{code}/start")
async def start_room_race(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.ws.manager import ws_manager

    room = db.query(GameRoom).filter(GameRoom.code == code.strip().upper()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    if room.host_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the room host can start the race")

    # If race is already starting or running, return current state idempotently
    if room.status in ("countdown", "racing"):
        existing_sess = (
            db.query(RaceSession)
            .filter(RaceSession.room_code == room.code)
            .order_by(desc(RaceSession.id))
            .first()
        )
        return {
            "room": serialize_room(room, db),
            "session_id": existing_sess.id if existing_sess else "",
        }

    room.status = "countdown"
    sess = RaceSession(
        id=str(uuid.uuid4()),
        mode=room.mode,
        map_id=room.map_id,
        room_code=room.code,
        difficulty=room.difficulty,
        content_mode=room.content_mode,
        duration_seconds=room.duration_seconds,
        word_limit=room.word_limit,
        passage_text=room.passage_text,
        created_by=current_user.id,
    )
    db.add(sess)
    db.commit()
    db.refresh(room)
    serialized = serialize_room(room, db)
    await state_store.set_room_state(room.code, {"status": room.status, "map_id": room.map_id})

    # Immediately broadcast countdown tick 3 to lobby peers and kick off synchronized server countdown
    ws_manager.start_countdown(room.code)
    return {"room": serialized, "session_id": sess.id}


@router.post("/rooms/{code}/rematch")
async def rematch_room(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Resets every participant and race state cleanly for a fresh rematch."""
    from app.ws.manager import ws_manager

    room = db.query(GameRoom).filter(GameRoom.code == code.strip().upper()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    is_member = any(p.user_id == current_user.id for p in room.participants)
    if not is_member and room.host_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not a participant in this room")

    # Idempotent if a rematch countdown is already underway
    if room.status == "countdown":
        existing_sess = (
            db.query(RaceSession)
            .filter(RaceSession.room_code == room.code)
            .order_by(desc(RaceSession.created_at))
            .first()
        )
        return {
            "room": serialize_room(room, db),
            "session_id": existing_sess.id if existing_sess else "",
        }

    # Cancel any leftover bot or finalize task from the previous race
    ws_manager.cancel_bot_simulation(room.code)
    ws_manager.cancel_finalize(room.code)

    # Fresh passage & clean race clock
    room.passage_text = generate_passage(
        content_mode=room.content_mode,
        difficulty=room.difficulty,
        word_limit=room.word_limit,
        duration_seconds=room.duration_seconds,
    )
    room.status = "countdown"
    room.started_at = None
    room.finished_at = None

    # Reset every participant completely
    for idx, part in enumerate(sorted(room.participants, key=lambda p: p.user_id)):
        part.progress = 0.0
        part.correct_chars = 0
        part.incorrect_chars = 0
        part.wpm = 0.0
        part.accuracy = 100.0
        part.position = idx + 1
        part.finished = False
        part.rank_locked = False
        part.disconnected = False
        part.finish_time_seconds = None
        part.is_ready = True

    recalculate_ranks(room.participants)

    sess = RaceSession(
        id=str(uuid.uuid4()),
        mode=room.mode,
        map_id=room.map_id,
        room_code=room.code,
        difficulty=room.difficulty,
        content_mode=room.content_mode,
        duration_seconds=room.duration_seconds,
        word_limit=room.word_limit,
        passage_text=room.passage_text,
        created_by=current_user.id,
    )
    db.add(sess)
    db.commit()
    db.refresh(room)
    serialized = serialize_room(room, db)
    await state_store.set_room_state(room.code, {"status": room.status, "map_id": room.map_id})

    await ws_manager.broadcast(room.code, {"type": "rematch", "room": serialized, "session_id": sess.id})
    ws_manager.start_countdown(room.code)
    return {"room": serialized, "session_id": sess.id}


@router.post("/rooms/{code}/final")
async def submit_room_final_stats(
    code: str,
    payload: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """HTTP fallback + late-submission grace endpoint for final multiplayer stats.

    Guarantees a player's score is never lost if their WebSocket briefly disconnects
    or their browser tab throttles right as the race ends. Accepts first-time final
    stats while racing OR within 8s after room.finished_at, re-ranks deterministically,
    and broadcasts the authoritative `race_finished` table to everyone.
    """
    from app.ws.manager import ws_manager

    room = db.query(GameRoom).filter(GameRoom.code == code.strip().upper()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    part = (
        db.query(RoomParticipant)
        .filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == current_user.id)
        .first()
    )
    if not part:
        raise HTTPException(status_code=403, detail="Not a participant in this room")

    if part.finished and part.rank_locked:
        return {"room": serialize_room(room, db), "accepted": False}

    if room.status == "finished":
        if not room.finished_at:
            return {"room": serialize_room(room, db), "accepted": False}
        since_finish = compute_server_elapsed(room.finished_at)
        if since_finish > 8.0:
            return {"room": serialize_room(room, db), "accepted": False}
    elif room.status != "racing":
        raise HTTPException(status_code=400, detail="Race has not started")

    msg = dict(payload or {})
    msg["final"] = True
    msg["finished"] = True
    if not msg.get("reason"):
        msg["reason"] = "timer"

    server_elapsed = compute_server_elapsed(room.started_at)
    ok, err_msg, stats = validate_progress_payload(
        msg,
        passage_len=len(room.passage_text),
        server_elapsed=server_elapsed,
        max_duration_seconds=room.duration_seconds,
    )
    if not ok or stats is None:
        raise HTTPException(status_code=400, detail=err_msg or "Invalid final stats")

    part.disconnected = False
    part.correct_chars = stats["correct_chars"]
    part.incorrect_chars = stats["incorrect_chars"]
    part.progress = stats["progress"]
    part.wpm = stats["wpm"]
    part.accuracy = stats["accuracy"]
    part.finished = True
    part.finish_time_seconds = stats["server_elapsed"]
    part.rank_locked = True

    recalculate_ranks(room.participants)
    all_done = all(p.finished or p.disconnected for p in room.participants)
    became_finished = False
    if all_done and room.status != "finished":
        room.status = "finished"
        room.finished_at = datetime.now(timezone.utc)
        ws_manager.cancel_finalize(room.code)
        became_finished = True

    db.commit()
    db.refresh(room)
    serialized = serialize_room(room, db)

    if became_finished or room.status == "finished":
        await ws_manager.broadcast(room.code, {"type": "race_finished", "room": serialized})
    else:
        await ws_manager.broadcast(room.code, {"type": "room_update", "room": serialized})
        ws_manager.schedule_finalize(
            room.code,
            timeout_seconds=4.0 if stats.get("is_timer_end") else 8.0,
        )

    return {"room": serialized, "accepted": True}


@router.post(
    "/matchmaking/join",
    dependencies=[Depends(rate_limit("matchmaking_join", max_requests=12, window_seconds=60))],
)
async def join_matchmaking(
    payload: MatchmakingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    await state_store.enqueue_matchmaking({
        "user_id": current_user.id,
        "username": current_user.username,
        "map_id": payload.map_id,
        "difficulty": payload.difficulty,
        "joined_at": time.time(),
    })

    # Immediately pair queued players (or seed AI rivals for instant competitive racing)
    queue = await state_store.list_matchmaking()
    code = _generate_room_code(db)
    text = generate_passage(
        content_mode="sentences",
        difficulty=payload.difficulty,
        word_limit=0,
        duration_seconds=payload.duration_seconds,
    )
    room = GameRoom(
        code=code,
        host_id=current_user.id,
        mode="public",
        map_id=payload.map_id,
        status="waiting",
        max_players=4,
        difficulty=payload.difficulty,
        content_mode="sentences",
        duration_seconds=payload.duration_seconds,
        word_limit=0,
        passage_text=text,
    )
    db.add(room)
    db.flush()

    added_ids = {current_user.id}
    db.add(RoomParticipant(
        room_id=room.id,
        user_id=current_user.id,
        is_ready=True,
        vehicle_id=current_user.profile.selected_vehicle_id,
        vehicle_color=current_user.profile.vehicle_color,
    ))
    await state_store.dequeue_matchmaking(current_user.id)

    for entry in queue:
        if entry["user_id"] not in added_ids and len(added_ids) < 4:
            other = db.query(User).filter(User.id == entry["user_id"]).first()
            if other and other.profile:
                db.add(RoomParticipant(
                    room_id=room.id,
                    user_id=other.id,
                    is_ready=True,
                    vehicle_id=other.profile.selected_vehicle_id,
                    vehicle_color=other.profile.vehicle_color,
                ))
                added_ids.add(other.id)
                await state_store.dequeue_matchmaking(other.id)

    # Fill remaining grid slots with AI rival racers so matchmaking always starts fast
    if len(added_ids) < 4:
        bots = db.query(User).filter(User.is_bot.is_(True)).all()
        random.shuffle(bots)
        for bot in bots:
            if len(added_ids) >= 4:
                break
            if bot.id not in added_ids:
                db.add(RoomParticipant(
                    room_id=room.id,
                    user_id=bot.id,
                    is_ready=True,
                    vehicle_id=bot.profile.selected_vehicle_id,
                    vehicle_color=bot.profile.vehicle_color,
                ))
                added_ids.add(bot.id)

    sess = RaceSession(
        id=str(uuid.uuid4()),
        mode="public",
        map_id=room.map_id,
        room_code=room.code,
        difficulty=room.difficulty,
        content_mode=room.content_mode,
        duration_seconds=room.duration_seconds,
        word_limit=room.word_limit,
        passage_text=room.passage_text,
        created_by=current_user.id,
    )
    db.add(sess)
    db.commit()
    db.refresh(room)

    return {
        "matched": True,
        "room": serialize_room(room, db),
        "session_id": sess.id,
    }


@router.post("/matchmaking/leave")
async def leave_matchmaking(current_user: User = Depends(get_current_user)):
    await state_store.dequeue_matchmaking(current_user.id)
    return {"left": True}
