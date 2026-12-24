import uuid
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import FriendRequest, Friendship, GameRoom, RoomParticipant, User
from app.redis_store import state_store
from app.routers.rooms import _generate_room_code, serialize_room
from app.schemas import FriendRequestCreate, FriendRequestRespond
from app.security import get_current_user
from app.services.text_generator import generate_passage

router = APIRouter(prefix="/api/friends", tags=["friends"])

ONLINE_WINDOW_SECONDS = 60


def _is_user_online(user: User, online_ids: set) -> bool:
    if user.is_bot or user.id in online_ids:
        return True
    last_seen = user.last_seen
    if not last_seen:
        return False
    if last_seen.tzinfo is None:
        last_seen = last_seen.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - last_seen).total_seconds() <= ONLINE_WINDOW_SECONDS


class FriendInviteRequest(BaseModel):
    room_code: Optional[str] = Field(None, max_length=10)
    map_id: Optional[str] = Field(None, max_length=40)
    difficulty: Optional[str] = Field("medium", max_length=20)
    duration_seconds: Optional[int] = Field(60, ge=15, le=600)


@router.post("/heartbeat")
async def presence_heartbeat(current_user: User = Depends(get_current_user)):
    """Marks the logged-in user online and returns any pending race invites."""
    await state_store.set_online(current_user.id, ttl_seconds=90)
    invites = await state_store.get_invites(current_user.id)
    return {"online": True, "invites": invites}


@router.get("/invites")
async def list_invites(current_user: User = Depends(get_current_user)):
    await state_store.set_online(current_user.id, ttl_seconds=90)
    invites = await state_store.get_invites(current_user.id)
    return {"invites": invites}


@router.post("/invites/{invite_id}/dismiss")
async def dismiss_invite(invite_id: str, current_user: User = Depends(get_current_user)):
    await state_store.dismiss_invite(current_user.id, invite_id)
    return {"dismissed": True}


@router.post("/{friend_id}/invite")
async def invite_friend_to_race(
    friend_id: int,
    payload: Optional[FriendInviteRequest] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sends a live join-race notification to a friend.

    If `room_code` is provided (host already in a lobby), invites them to that room.
    Otherwise creates a fresh private room for the sender and returns both `{invite, room}`.
    """
    if friend_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot invite yourself")

    target = db.query(User).filter(User.id == friend_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Friend not found")

    is_friend = (
        db.query(Friendship)
        .filter(Friendship.user_id == current_user.id, Friendship.friend_id == target.id)
        .first()
    )
    if not is_friend:
        raise HTTPException(status_code=403, detail="You can only invite players from your friends list")

    await state_store.set_online(current_user.id, ttl_seconds=90)
    body = payload or FriendInviteRequest()
    room = None

    if body.room_code:
        code = body.room_code.strip().upper()
        room = db.query(GameRoom).filter(GameRoom.code == code).first()
        if not room:
            raise HTTPException(status_code=404, detail="Room not found")
        if room.status == "racing":
            raise HTTPException(status_code=400, detail="That race has already started")
    else:
        map_id = body.map_id or (current_user.profile.selected_map_id if current_user.profile else "neon-cyber-city")
        diff = body.difficulty or "medium"
        dur = int(body.duration_seconds or 60)
        code = _generate_room_code(db)
        text = generate_passage(
            content_mode="sentences",
            difficulty=diff,
            word_limit=0,
            duration_seconds=dur,
        )
        room = GameRoom(
            code=code,
            host_id=current_user.id,
            mode="private",
            map_id=map_id,
            status="waiting",
            max_players=8,
            difficulty=diff,
            content_mode="sentences",
            duration_seconds=dur,
            word_limit=0,
            passage_text=text,
        )
        db.add(room)
        db.flush()
        db.add(RoomParticipant(
            room_id=room.id,
            user_id=current_user.id,
            is_ready=True,
            vehicle_id=current_user.profile.selected_vehicle_id if current_user.profile else "vx-gt",
            vehicle_color=current_user.profile.vehicle_color if current_user.profile else "#38bdf8",
        ))
        db.commit()
        db.refresh(room)
        await state_store.set_room_state(room.code, {"status": room.status, "map_id": room.map_id})

    sender_profile = current_user.profile
    invite = {
        "id": uuid.uuid4().hex[:12],
        "room_code": room.code,
        "map_id": room.map_id,
        "difficulty": room.difficulty,
        "duration_seconds": room.duration_seconds,
        "from_user_id": current_user.id,
        "from_username": current_user.username,
        "from_display_name": sender_profile.display_name if sender_profile else current_user.username,
        "from_avatar": sender_profile.avatar if sender_profile else "apex",
        "from_avatar_color": sender_profile.avatar_color if sender_profile else "#38bdf8",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await state_store.add_invite(target.id, invite, ttl_seconds=300)

    return {
        "sent": True,
        "message": f"Race invite sent to {target.profile.display_name if target.profile else target.username}!",
        "invite": invite,
        "room": serialize_room(room, db),
    }


@router.get("")
async def list_friends(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    await state_store.set_online(current_user.id, ttl_seconds=90)
    rows = db.query(Friendship).filter(Friendship.user_id == current_user.id).all()
    friend_ids = [r.friend_id for r in rows]
    online_ids = await state_store.get_online_ids()

    friends = []
    if friend_ids:
        users = db.query(User).filter(User.id.in_(friend_ids)).all()
        for u in users:
            p = u.profile
            friends.append({
                "id": u.id,
                "username": u.username,
                "display_name": p.display_name if p else u.username,
                "avatar": p.avatar if p else "apex",
                "avatar_color": p.avatar_color if p else "#38bdf8",
                "level": p.level if p else 1,
                "best_wpm": round(p.best_wpm, 1) if p else 0,
                "avg_accuracy": round(p.avg_accuracy, 1) if p else 0,
                "total_races": p.total_races if p else 0,
                "online": _is_user_online(u, online_ids),
                "is_bot": u.is_bot,
            })

    incoming = (
        db.query(FriendRequest)
        .filter(FriendRequest.receiver_id == current_user.id, FriendRequest.status == "pending")
        .all()
    )
    outgoing = (
        db.query(FriendRequest)
        .filter(FriendRequest.sender_id == current_user.id, FriendRequest.status == "pending")
        .all()
    )

    def _serialize_req(req: FriendRequest, other_id: int):
        u = db.query(User).filter(User.id == other_id).first()
        if not u or not u.profile:
            return None
        return {
            "id": req.id,
            "user_id": u.id,
            "username": u.username,
            "display_name": u.profile.display_name,
            "avatar": u.profile.avatar,
            "avatar_color": u.profile.avatar_color,
            "level": u.profile.level,
            "best_wpm": round(u.profile.best_wpm, 1),
            "created_at": req.created_at.isoformat(),
        }

    return {
        "friends": friends,
        "incoming_requests": [x for x in (_serialize_req(r, r.sender_id) for r in incoming) if x],
        "outgoing_requests": [x for x in (_serialize_req(r, r.receiver_id) for r in outgoing) if x],
    }


@router.post("/request")
def send_friend_request(
    payload: FriendRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username == payload.username.strip().lower()).first()
    if not target:
        raise HTTPException(status_code=404, detail="Player username not found")
    if target.id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot add yourself")

    already = (
        db.query(Friendship)
        .filter(Friendship.user_id == current_user.id, Friendship.friend_id == target.id)
        .first()
    )
    if already:
        raise HTTPException(status_code=409, detail="Already friends")

    # Auto-accept rival bot accounts so users can test friend leaderboards & invites smoothly
    if target.is_bot:
        db.add(Friendship(user_id=current_user.id, friend_id=target.id))
        db.add(Friendship(user_id=target.id, friend_id=current_user.id))
        db.commit()
        return {"status": "accepted", "message": f"{target.profile.display_name} accepted your friend request!"}

    existing_req = (
        db.query(FriendRequest)
        .filter(
            or_(
                and_(FriendRequest.sender_id == current_user.id, FriendRequest.receiver_id == target.id),
                and_(FriendRequest.sender_id == target.id, FriendRequest.receiver_id == current_user.id),
            ),
            FriendRequest.status == "pending",
        )
        .first()
    )
    if existing_req:
        raise HTTPException(status_code=409, detail="Friend request already pending")

    db.add(FriendRequest(sender_id=current_user.id, receiver_id=target.id, status="pending"))
    db.commit()
    return {"status": "pending", "message": f"Friend request sent to {target.username}"}


@router.post("/requests/{request_id}/respond")
def respond_friend_request(
    request_id: int,
    payload: FriendRequestRespond,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = (
        db.query(FriendRequest)
        .filter(FriendRequest.id == request_id, FriendRequest.receiver_id == current_user.id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=404, detail="Friend request not found")

    if payload.action == "accept":
        req.status = "accepted"
        for a, b in ((current_user.id, req.sender_id), (req.sender_id, current_user.id)):
            if not db.query(Friendship).filter(Friendship.user_id == a, Friendship.friend_id == b).first():
                db.add(Friendship(user_id=a, friend_id=b))
    else:
        req.status = "rejected"

    db.commit()
    return {"status": req.status}


@router.delete("/{friend_id}")
def remove_friend(
    friend_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Friendship).filter(
        or_(
            and_(Friendship.user_id == current_user.id, Friendship.friend_id == friend_id),
            and_(Friendship.user_id == friend_id, Friendship.friend_id == current_user.id),
        )
    ).delete(synchronize_session=False)
    db.commit()
    return {"removed": True}
