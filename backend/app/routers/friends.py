from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import FriendRequest, Friendship, User
from app.redis_store import state_store
from app.schemas import FriendRequestCreate, FriendRequestRespond
from app.security import get_current_user

router = APIRouter(prefix="/api/friends", tags=["friends"])


@router.get("")
async def list_friends(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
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
                "online": u.id in online_ids or u.is_bot,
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
