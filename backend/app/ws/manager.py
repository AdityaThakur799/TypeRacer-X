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
        self.live_rooms: Dict[str, dict] = {}
        self.bot_tasks: Dict[str, asyncio.Task] = {}
        self.countdown_tasks: Dict[str, asyncio.Task] = {}
        self.countdown_state: Dict[str, dict] = {}
        self.finalize_tasks: Dict[str, asyncio.Task] = {}

    def cache_live_room(self, serialized: dict) -> dict:
        """Caches an authoritative room snapshot in RAM so live typing ticks
        perform ZERO blocking PostgreSQL round-trips!"""
        code = serialized["code"].upper()
        from types import SimpleNamespace
        parts: Dict[int, SimpleNamespace] = {}
        for p in serialized.get("participants", []):
            uid = int(p["user_id"])
            parts[uid] = SimpleNamespace(
                user_id=uid,
                username=p.get("username", ""),
                display_name=p.get("display_name", ""),
                avatar=p.get("avatar", "apex"),
                avatar_color=p.get("avatar_color", "#38bdf8"),
                level=int(p.get("level", 1)),
                is_bot=bool(p.get("is_bot", False)),
                is_ready=bool(p.get("is_ready", False)),
                is_host=bool(p.get("is_host", False)),
                vehicle_id=p.get("vehicle_id", "vx-gt"),
                vehicle_color=p.get("vehicle_color", "#38bdf8"),
                progress=float(p.get("progress", 0.0)),
                correct_chars=int(p.get("correct_chars", 0)),
                incorrect_chars=int(p.get("incorrect_chars", 0)),
                wpm=float(p.get("wpm", 0.0)),
                accuracy=float(p.get("accuracy", 100.0)),
                position=int(p.get("position", 1)),
                finished=bool(p.get("finished", False)),
                rank_locked=bool(p.get("rank_locked", False)),
                disconnected=bool(p.get("disconnected", False)),
                finish_time_seconds=p.get("finish_time_seconds"),
            )
        started_raw = serialized.get("started_at")
        finished_raw = serialized.get("finished_at")
        started_at = datetime.fromisoformat(started_raw) if isinstance(started_raw, str) else started_raw
        finished_at = datetime.fromisoformat(finished_raw) if isinstance(finished_raw, str) else finished_raw
        live = {
            "id": serialized.get("id"),
            "code": code,
            "host_id": serialized.get("host_id"),
            "mode": serialized.get("mode", "private"),
            "map_id": serialized.get("map_id", "neon-cyber-city"),
            "status": serialized.get("status", "waiting"),
            "max_players": int(serialized.get("max_players", 8)),
            "difficulty": serialized.get("difficulty", "medium"),
            "content_mode": serialized.get("content_mode", "sentences"),
            "duration_seconds": int(serialized.get("duration_seconds", 60)),
            "word_limit": int(serialized.get("word_limit", 0)),
            "passage_text": serialized.get("passage_text", ""),
            "started_at": started_at,
            "finished_at": finished_at,
            "created_at": serialized.get("created_at"),
            "participants": parts,
        }
        self.live_rooms[code] = live
        return live

    def drop_live_room(self, room_code: str) -> None:
        self.live_rooms.pop(room_code.upper(), None)

    def ensure_live_room(self, room_code: str) -> Optional[dict]:
        code = room_code.upper()
        live = self.live_rooms.get(code)
        if live is not None:
            return live
        db = SessionLocal()
        try:
            room = db.query(GameRoom).filter(GameRoom.code == code).first()
            if not room:
                return None
            return self.cache_live_room(serialize_room(room, db))
        finally:
            db.close()

    def serialize_live_room(self, room_code: str) -> Optional[dict]:
        live = self.live_rooms.get(room_code.upper())
        if live is None:
            return None
        ordered = sorted(
            live["participants"].values(),
            key=lambda p: (int(p.position), int(p.user_id)),
        )
        participants = [
            {
                "user_id": p.user_id,
                "username": p.username,
                "display_name": p.display_name,
                "avatar": p.avatar,
                "avatar_color": p.avatar_color,
                "level": p.level,
                "is_bot": p.is_bot,
                "is_ready": p.is_ready,
                "is_host": p.is_host,
                "vehicle_id": p.vehicle_id,
                "vehicle_color": p.vehicle_color,
                "progress": round(p.progress, 1),
                "correct_chars": int(p.correct_chars),
                "incorrect_chars": int(p.incorrect_chars),
                "wpm": round(p.wpm, 1),
                "accuracy": round(p.accuracy, 1),
                "position": int(p.position),
                "finished": bool(p.finished),
                "rank_locked": bool(p.rank_locked),
                "disconnected": bool(p.disconnected),
                "left": bool(p.disconnected),
                "finish_time_seconds": p.finish_time_seconds,
            }
            for p in ordered
        ]
        return {
            "id": live["id"],
            "code": live["code"],
            "host_id": live["host_id"],
            "mode": live["mode"],
            "map_id": live["map_id"],
            "status": live["status"],
            "max_players": live["max_players"],
            "difficulty": live["difficulty"],
            "content_mode": live["content_mode"],
            "duration_seconds": live["duration_seconds"],
            "word_limit": live["word_limit"],
            "passage_text": live["passage_text"],
            "started_at": live["started_at"].isoformat() if live["started_at"] else None,
            "finished_at": live["finished_at"].isoformat() if live["finished_at"] else None,
            "participants": participants,
            "created_at": live["created_at"],
        }

    def _persist_live_sync(self, room_code: str) -> None:
        """Writes the in-memory room snapshot to PostgreSQL once (finish/disconnect/final)."""
        code = room_code.upper()
        live = self.live_rooms.get(code)
        if not live:
            return
        db = SessionLocal()
        try:
            room = db.query(GameRoom).filter(GameRoom.code == code).first()
            if not room:
                return
            room.status = live["status"]
            room.started_at = live["started_at"]
            room.finished_at = live["finished_at"]
            part_rows = {p.user_id: p for p in room.participants}
            for uid, lp in live["participants"].items():
                row = part_rows.get(uid)
                if not row:
                    continue
                row.progress = float(lp.progress)
                row.correct_chars = int(lp.correct_chars)
                row.incorrect_chars = int(lp.incorrect_chars)
                row.wpm = float(lp.wpm)
                row.accuracy = float(lp.accuracy)
                row.position = int(lp.position)
                row.finished = bool(lp.finished)
                row.rank_locked = bool(lp.rank_locked)
                row.disconnected = bool(lp.disconnected)
                row.finish_time_seconds = lp.finish_time_seconds
            db.commit()
        except Exception as exc:
            logger.exception("Failed persisting live room %s: %s", code, exc)
        finally:
            db.close()

    async def persist_live_room(self, room_code: str) -> None:
        await asyncio.to_thread(self._persist_live_sync, room_code)

    async def apply_progress_live(self, room_code: str, user_id: int, msg: dict):
        """Processes a typing progress/final update purely in RAM (< 1ms, ZERO DB during typing!).
        Returns (ok, error_message, serialized_room_or_None).
        """
        from app.services.ranking import validate_progress_payload

        code = room_code.upper()
        live = self.live_rooms.get(code)
        if live is None:
            live = await asyncio.to_thread(self.ensure_live_room, code)
        if live is None:
            return False, "Room not found", None

        if live["status"] == "finished":
            is_late_final = bool(msg.get("final", False) or msg.get("finished", False))
            if not is_late_final or not live["finished_at"] or compute_server_elapsed(live["finished_at"]) > 8.0:
                return True, None, self.serialize_live_room(code)
        elif live["status"] != "racing":
            return True, None, None

        part = live["participants"].get(user_id)
        if not part:
            return False, "Not a participant in this room", None
        if part.finished and part.rank_locked:
            return True, None, self.serialize_live_room(code)

        server_elapsed = compute_server_elapsed(live["started_at"])
        ok, err_msg, stats = validate_progress_payload(
            msg,
            passage_len=len(live["passage_text"]),
            server_elapsed=server_elapsed,
            max_duration_seconds=live["duration_seconds"],
        )
        if not ok or stats is None:
            return False, err_msg or "Invalid progress update", None

        part.disconnected = False
        part.correct_chars = stats["correct_chars"]
        part.incorrect_chars = stats["incorrect_chars"]
        part.progress = stats["progress"]
        part.wpm = stats["wpm"]
        part.accuracy = stats["accuracy"]

        should_persist = False
        should_schedule_finalize = False
        finalize_timeout = 8.0
        if stats["finished"]:
            part.finished = True
            part.finish_time_seconds = stats["server_elapsed"]
            part.rank_locked = True
            should_persist = True
            should_schedule_finalize = True
            finalize_timeout = 4.0 if stats.get("is_timer_end") else 8.0

        recalculate_ranks(live["participants"].values())

        was_finished = live["status"] == "finished"
        all_done = all(p.finished or p.disconnected for p in live["participants"].values())
        if all_done and not was_finished:
            live["status"] = "finished"
            live["finished_at"] = datetime.now(timezone.utc)
            self.cancel_finalize(code)
            should_persist = True

        serialized = self.serialize_live_room(code)
        if live["status"] == "finished":
            await self.broadcast(code, {"type": "race_finished", "room": serialized})
        else:
            await self.broadcast(code, {"type": "room_update", "room": serialized})
            if should_schedule_finalize or server_elapsed >= float(live["duration_seconds"]):
                self.schedule_finalize(
                    code,
                    timeout_seconds=4.0 if server_elapsed >= float(live["duration_seconds"]) else finalize_timeout,
                )

        if should_persist:
            # Flush off the event loop so WS broadcasting stays instant
            asyncio.create_task(self.persist_live_room(code))

        return True, None, serialized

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

        # Mark unfinished player as disconnected ("Left") during an active race and re-rank in RAM!
        live = self.live_rooms.get(code)
        if live is None:
            live = await asyncio.to_thread(self.ensure_live_room, code)
        if not live or live["status"] != "racing":
            return
        part = live["participants"].get(user_id)
        if not part or part.finished:
            return
        part.disconnected = True
        recalculate_ranks(live["participants"].values())

        all_done = all(p.finished or p.disconnected for p in live["participants"].values())
        if all_done:
            self.cancel_finalize(code)
            live["status"] = "finished"
            live["finished_at"] = datetime.now(timezone.utc)

        serialized = self.serialize_live_room(code)
        asyncio.create_task(self.persist_live_room(code))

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
        live = self.live_rooms.get(code)
        if live is None:
            live = await asyncio.to_thread(self.ensure_live_room, code)
        if not live or live["status"] == "finished":
            return
        recalculate_ranks(live["participants"].values())
        live["status"] = "finished"
        live["finished_at"] = datetime.now(timezone.utc)
        serialized = self.serialize_live_room(code)
        asyncio.create_task(self.persist_live_room(code))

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

            # Cache authoritative racing snapshot in RAM before broadcasting race_start
            self.cache_live_room(serialized)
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
