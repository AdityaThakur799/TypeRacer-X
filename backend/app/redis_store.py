import json
import logging
import time
from typing import Dict, List, Optional, Set
from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

try:
    import redis.asyncio as aioredis  # type: ignore
except ImportError:
    aioredis = None


class StateStore:
    """Async Redis adapter with seamless in-memory fallback for local dev."""

    def __init__(self) -> None:
        self._redis = None
        self._connected = False
        self._kv: Dict[str, str] = {}
        self._presence: Dict[int, float] = {}
        self._queue: List[dict] = []
        self._invites: Dict[int, List[dict]] = {}

    async def connect(self) -> None:
        if not settings.REDIS_URL or aioredis is None:
            logger.info("Using in-memory state store (REDIS_URL unset or redis package missing)")
            return
        try:
            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
            await client.ping()
            self._redis = client
            self._connected = True
            logger.info("Connected to Redis successfully")
        except Exception as exc:
            logger.warning("Redis unavailable (%s), falling back to in-memory state store", type(exc).__name__)
            self._redis = None
            self._connected = False

    async def close(self) -> None:
        if self._redis is not None:
            await self._redis.close()
            self._redis = None
            self._connected = False

    async def set_online(self, user_id: int, ttl_seconds: int = 90) -> None:
        now = time.time()
        self._presence[user_id] = now + ttl_seconds
        if self._connected and self._redis:
            await self._redis.set(f"presence:{user_id}", "1", ex=ttl_seconds)

    async def set_offline(self, user_id: int) -> None:
        self._presence.pop(user_id, None)
        if self._connected and self._redis:
            await self._redis.delete(f"presence:{user_id}")

    async def is_online(self, user_id: int) -> bool:
        if self._connected and self._redis:
            return bool(await self._redis.exists(f"presence:{user_id}"))
        exp = self._presence.get(user_id, 0)
        if exp > time.time():
            return True
        self._presence.pop(user_id, None)
        return False

    async def get_online_ids(self) -> Set[int]:
        now = time.time()
        active = {uid for uid, exp in list(self._presence.items()) if exp > now}
        for uid, exp in list(self._presence.items()):
            if exp <= now:
                self._presence.pop(uid, None)
        return active

    async def set_room_state(self, room_code: str, state: dict, ttl_seconds: int = 3600) -> None:
        payload = json.dumps(state)
        self._kv[f"room:{room_code}"] = payload
        if self._connected and self._redis:
            await self._redis.set(f"room:{room_code}", payload, ex=ttl_seconds)

    async def get_room_state(self, room_code: str) -> Optional[dict]:
        raw = None
        if self._connected and self._redis:
            raw = await self._redis.get(f"room:{room_code}")
        if raw is None:
            raw = self._kv.get(f"room:{room_code}")
        return json.loads(raw) if raw else None

    async def enqueue_matchmaking(self, entry: dict) -> None:
        # Remove existing entry for same user
        self._queue = [q for q in self._queue if q["user_id"] != entry["user_id"]]
        self._queue.append(entry)
        if self._connected and self._redis:
            await self._redis.set(f"mm:{entry['user_id']}", json.dumps(entry), ex=120)

    async def dequeue_matchmaking(self, user_id: int) -> None:
        self._queue = [q for q in self._queue if q["user_id"] != user_id]
        if self._connected and self._redis:
            await self._redis.delete(f"mm:{user_id}")

    async def list_matchmaking(self) -> List[dict]:
        cutoff = time.time() - 90
        self._queue = [q for q in self._queue if q["joined_at"] > cutoff]
        return list(self._queue)

    # ---------- Race Invites (5-minute TTL) ----------
    async def add_invite(self, target_user_id: int, invite: dict, ttl_seconds: int = 300) -> None:
        now = time.time()
        entry = {**invite, "expires_at": now + ttl_seconds}
        existing = [
            i for i in self._invites.get(target_user_id, [])
            if i.get("expires_at", 0) > now
            and not (i.get("from_user_id") == entry.get("from_user_id") and i.get("room_code") == entry.get("room_code"))
        ]
        existing.insert(0, entry)
        self._invites[target_user_id] = existing[:10]
        if self._connected and self._redis:
            await self._redis.set(
                f"invites:{target_user_id}",
                json.dumps(self._invites[target_user_id]),
                ex=ttl_seconds,
            )

    async def get_invites(self, target_user_id: int) -> List[dict]:
        now = time.time()
        raw_list: Optional[List[dict]] = None
        if self._connected and self._redis:
            raw = await self._redis.get(f"invites:{target_user_id}")
            if raw:
                try:
                    raw_list = json.loads(raw)
                except json.JSONDecodeError:
                    raw_list = []
        if raw_list is None:
            raw_list = self._invites.get(target_user_id, [])
        active = [i for i in raw_list if i.get("expires_at", 0) > now]
        self._invites[target_user_id] = active
        return active

    async def dismiss_invite(self, target_user_id: int, invite_id: str) -> None:
        active = await self.get_invites(target_user_id)
        remaining = [i for i in active if i.get("id") != invite_id]
        self._invites[target_user_id] = remaining
        if self._connected and self._redis:
            await self._redis.set(f"invites:{target_user_id}", json.dumps(remaining), ex=300)


state_store = StateStore()
