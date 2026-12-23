import asyncio
import json
import logging
import random
from datetime import datetime, timezone
from typing import Dict, List
from fastapi import WebSocket
from app.database import SessionLocal
from app.models import GameRoom, RoomParticipant, User
from app.redis_store import state_store
from app.routers.rooms import serialize_room

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self) -> None:
        self.rooms: Dict[str, Dict[int, WebSocket]] = {}
        self.bot_tasks: Dict[str, asyncio.Task] = {}

    async def connect(self, room_code: str, user_id: int, ws: WebSocket) -> None:
        await ws.accept()
        code = room_code.upper()
        self.rooms.setdefault(code, {})[user_id] = ws
        await state_store.set_online(user_id)

    async def disconnect(self, room_code: str, user_id: int) -> None:
        code = room_code.upper()
        if code in self.rooms:
            self.rooms[code].pop(user_id, None)
            if not self.rooms[code]:
                self.rooms.pop(code, None)
                task = self.bot_tasks.pop(code, None)
                if task and not task.done():
                    task.cancel()
        await state_store.set_offline(user_id)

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
                        part.wpm = round(target_wpm * jitter, 1)
                        part.accuracy = round(random.uniform(94.5, 99.4), 1)
                        if part.progress >= 100.0:
                            part.finished = True
                            part.finish_time_seconds = round(elapsed, 2)
                        changed = True

                    if changed:
                        ordered = sorted(
                            room.participants,
                            key=lambda x: (not x.finished, x.finish_time_seconds or 9999, -x.progress),
                        )
                        for idx, p in enumerate(ordered):
                            p.position = idx + 1
                        db.commit()
                        db.refresh(room)
                        await self.broadcast(room_code, {
                            "type": "room_update",
                            "room": serialize_room(room, db),
                        })

                    if all_done:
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
