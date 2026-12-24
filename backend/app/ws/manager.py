import asyncio
import json
import logging
import random
import time
from datetime import datetime, timezone
from typing import Dict, List, Optional
from fastapi import WebSocket
from app.database import SessionLocal
from app.models import GameRoom, RoomParticipant, User
from app.redis_store import state_store
from app.routers.rooms import serialize_room
from app.services.ranking import compute_accuracy, compute_server_elapsed, compute_wpm, recalculate_ranks

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self) -> None:
        self.rooms: Dict[str, Dict[int, WebSocket]] = {}
        self.bot_tasks: Dict[str, asyncio.Task] = {}
        self.countdown_tasks: Dict[str, asyncio.Task] = {}
        self.countdown_state: Dict[str, dict] = {}
        self.finalize_tasks: Dict[str, asyncio.Task] = {}

    async def connect(self, room_code: str, user_id: int, ws: WebSocket) -> None:
        await ws.accept()
        code = room_code.upper()
        self.rooms.setdefault(code, {})[user_id] = ws
        await state_store.set_online(user_id)

    async def disconnect(self, room_code: str, user_id: int, ws: Optional[WebSocket] = None) -> None:
        code = room_code.upper()
        # Only remove if this exact socket is still the active one (prevents a stale
        # closed socket from overwriting a freshly reconnected socket for the same user).
        replaced = False
        if code in self.rooms:
            current = self.rooms[code].get(user_id)
            if ws is not None and current is not None and current is not ws:
                replaced = True
            else:
                self.rooms[code].pop(user_id, None)
            if not self.rooms[code]:
                self.rooms.pop(code, None)
                # Do NOT cancel countdown_tasks here: players briefly disconnect while
                # transitioning from the lobby screen into the RaceArena WebSocket.
                task = self.bot_tasks.pop(code, None)
                if task and not task.done():
                    task.cancel()
        await state_store.set_offline(user_id)

        if replaced:
            return

        # Mark unfinished player as disconnected ("Left") during an active race and re-rank!
        db = SessionLocal()
        try:
            room = db.query(GameRoom).filter(GameRoom.code == code).first()
            if not room or room.status != "racing":
                return
            part = (
                db.query(RoomParticipant)
                .filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == user_id)
                .first()
            )
            if not part or part.finished:
                return
            part.disconnected = True
            recalculate_ranks(room.participants)

            all_done = all(p.finished or p.disconnected for p in room.participants)
            if all_done:
                self.cancel_finalize(code)
                room.status = "finished"
                room.finished_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(room)
            serialized = serialize_room(room, db)
        finally:
            db.close()

        await self.broadcast(code, {"type": "room_update", "room": serialized})
        if serialized["status"] == "finished":
            await self.broadcast(code, {"type": "race_finished", "room": serialized})

    def cancel_bot_simulation(self, room_code: str) -> None:
        code = room_code.upper()
        task = self.bot_tasks.pop(code, None)
        if task and not task.done():
            task.cancel()

    def cancel_finalize(self, room_code: str) -> None:
        code = room_code.upper()
        task = self.finalize_tasks.pop(code, None)
        if task and not task.done():
            task.cancel()

    def schedule_finalize(self, room_code: str, timeout_seconds: float = 5.0) -> None:
        """Waits briefly for all connected players to submit final stats,
        then broadcasts ONE authoritative final ranking to everyone.
        """
        code = room_code.upper()
        existing = self.finalize_tasks.get(code)
        if existing and not existing.done():
            return
        self.finalize_tasks[code] = asyncio.create_task(self._finalize_after(code, timeout_seconds))

    async def _finalize_after(self, room_code: str, timeout_seconds: float) -> None:
        try:
            await asyncio.sleep(max(0.5, timeout_seconds))
            await self.finalize_room(room_code)
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("Finalize timer error in room %s: %s", room_code, exc)
        finally:
            self.finalize_tasks.pop(room_code, None)

    async def finalize_room(self, room_code: str) -> None:
        code = room_code.upper()
        self.cancel_finalize(code)
        serialized = None
        db = SessionLocal()
        try:
            room = db.query(GameRoom).filter(GameRoom.code == code).first()
            if not room or room.status == "finished":
                return
            recalculate_ranks(room.participants)
            # Only lock players who actually submitted their final stats; players who timed out
            # before their browser sent final stats can still deliver them within the 8s grace window.
            room.status = "finished"
            room.finished_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(room)
            serialized = serialize_room(room, db)
        finally:
            db.close()

        if serialized is not None:
            await self.broadcast(code, {"type": "race_finished", "room": serialized})

    async def send_personal(self, ws: WebSocket, message: dict) -> None:
        try:
            await ws.send_text(json.dumps(message))
        except Exception:
            pass

    async def broadcast(self, room_code: str, message: dict) -> None:
        code = room_code.upper()
        conns = list(self.rooms.get(code, {}).items())
        raw = json.dumps(message)
        stale: List[int] = []
        for uid, ws in conns:
            try:
                await ws.send_text(raw)
            except Exception:
                stale.append(uid)
        for uid in stale:
            self.rooms.get(code, {}).pop(uid, None)

    def get_active_countdown(self, room_code: str) -> Optional[dict]:
        code = room_code.upper()
        st = self.countdown_state.get(code)
        if not st:
            return None
        remaining = max(1, int(round(st["race_start_at"] - time.monotonic())))
        return {
            "count": min(st["count"], remaining),
            "race_start_in_ms": max(0, int((st["race_start_at"] - time.monotonic()) * 1000)),
        }

    def start_countdown(self, room_code: str, steps: int = 3, step_seconds: float = 0.9) -> bool:
        """Starts a single idempotent background countdown task for a room.
        Never blocks the WebSocket receive loop and never holds a DB session during sleeps.
        """
        code = room_code.upper()
        existing = self.countdown_tasks.get(code)
        if existing and not existing.done():
            return False
        total_seconds = steps * step_seconds
        self.countdown_state[code] = {
            "count": steps,
            "race_start_at": time.monotonic() + total_seconds,
        }
        self.countdown_tasks[code] = asyncio.create_task(self._run_countdown(code, steps, step_seconds))
        return True

    async def _run_countdown(self, room_code: str, steps: int, step_seconds: float) -> None:
        try:
            # Mark room as countdown and grab initial snapshot immediately
            serialized = None
            db = SessionLocal()
            try:
                room = db.query(GameRoom).filter(GameRoom.code == room_code).first()
                if not room:
                    return
                if room.status == "racing":
                    serialized = serialize_room(room, db)
                    await self.broadcast(room_code, {"type": "race_start", "room": serialized})
                    return
                room.status = "countdown"
                db.commit()
                db.refresh(room)
                serialized = serialize_room(room, db)
            finally:
                db.close()

            # Broadcast countdown ticks without holding a DB session open
            for count in range(steps, 0, -1):
                if room_code in self.countdown_state:
                    self.countdown_state[room_code]["count"] = count
                msg = {"type": "countdown", "count": count}
                if count == steps and serialized is not None:
                    msg["room"] = serialized
                await self.broadcast(room_code, msg)
                await asyncio.sleep(step_seconds)

            # Transition to racing and broadcast authoritative race_start
            has_bots = False
            db = SessionLocal()
            try:
                room = db.query(GameRoom).filter(GameRoom.code == room_code).first()
                if not room:
                    return
                room.status = "racing"
                room.started_at = datetime.now(timezone.utc)
                db.commit()
                db.refresh(room)
                serialized = serialize_room(room, db)
                has_bots = any(
                    (db.query(User).filter(User.id == p.user_id).first() or User()).is_bot
                    for p in room.participants
                )
            finally:
                db.close()

            await self.broadcast(room_code, {"type": "race_start", "room": serialized})
            if has_bots:
                self.start_bot_simulation(room_code)
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("Countdown error in room %s: %s", room_code, exc)
        finally:
            self.countdown_state.pop(room_code, None)
            self.countdown_tasks.pop(room_code, None)

    def start_bot_simulation(self, room_code: str) -> None:
        code = room_code.upper()
        if code in self.bot_tasks and not self.bot_tasks[code].done():
            return
        self.bot_tasks[code] = asyncio.create_task(self._run_bots(code))

    async def _run_bots(self, room_code: str) -> None:
        """Advances AI rival racers in public matchmaking rooms when filling open slots."""
        try:
            elapsed = 0.0
            tick = 0.25
            while room_code in self.rooms and elapsed < 180:
                await asyncio.sleep(tick)
                elapsed += tick
                db = SessionLocal()
                try:
                    room = db.query(GameRoom).filter(GameRoom.code == room_code).first()
                    if not room or room.status not in ("racing",):
                        break
                    text_len = max(len(room.passage_text), 80)
                    changed = False
                    all_done = True
                    for part in room.participants:
                        user = db.query(User).filter(User.id == part.user_id).first()
                        if not user:
                            continue
                        if not user.is_bot:
                            if not part.finished:
                                all_done = False
                            continue
                        if part.finished:
                            continue
                        all_done = False
                        target_wpm = max(48.0, min(108.0, (user.profile.avg_wpm if user.profile else 68.0) * 0.85))
                        jitter = random.uniform(0.85, 1.15)
                        chars_per_sec = ((target_wpm * 5.0) / 60.0) * jitter
                        delta_pct = (chars_per_sec * tick / text_len) * 100.0
                        part.progress = min(100.0, part.progress + delta_pct)
                        server_elapsed = max(0.5, compute_server_elapsed(room.started_at) or elapsed)
                        bot_correct = int(round((part.progress / 100.0) * text_len))
                        part.correct_chars = min(text_len, max(int(part.correct_chars or 0), bot_correct))
                        part.incorrect_chars = max(0, int(part.correct_chars * 0.02))
                        part.accuracy = compute_accuracy(part.correct_chars, part.incorrect_chars)
                        part.wpm = compute_wpm(part.correct_chars, server_elapsed)
                        if part.progress >= 100.0:
                            part.finished = True
                            part.correct_chars = text_len
                            part.finish_time_seconds = round(server_elapsed, 2)
                            part.wpm = compute_wpm(part.correct_chars, part.finish_time_seconds)
                            part.rank_locked = True
                        changed = True

                    if changed:
                        recalculate_ranks(room.participants)
                        db.commit()
                        db.refresh(room)
                        await self.broadcast(room_code, {
                            "type": "room_update",
                            "room": serialize_room(room, db),
                        })

                    if all(p.finished or p.disconnected for p in room.participants):
                        room.status = "finished"
                        room.finished_at = datetime.now(timezone.utc)
                        db.commit()
                        await self.broadcast(room_code, {
                            "type": "race_finished",
                            "room": serialize_room(room, db),
                        })
                        break
                finally:
                    db.close()
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("Bot simulation error in room %s: %s", room_code, exc)


ws_manager = ConnectionManager()
