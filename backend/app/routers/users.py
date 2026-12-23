from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Friendship, MapInfo, RaceResult, User, UserProfile, VehicleInfo
from app.redis_store import state_store
from app.routers.auth import serialize_user
from app.schemas import ProfileUpdateRequest
from app.security import create_access_token, get_current_user

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/dashboard")
async def get_dashboard(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    recent_results = (
        db.query(RaceResult)
        .filter(RaceResult.user_id == current_user.id)
        .order_by(desc(RaceResult.created_at))
        .limit(8)
        .all()
    )
    maps_lookup = {m.id: m.name for m in db.query(MapInfo).all()}

    friend_ids = [
        row.friend_id
        for row in db.query(Friendship).filter(Friendship.user_id == current_user.id).all()
    ]
    online_ids = await state_store.get_online_ids()
    friends_data = []
    if friend_ids:
        friends = db.query(User).filter(User.id.in_(friend_ids)).all()
        for f in friends:
            fp = f.profile
            friends_data.append({
                "id": f.id,
                "username": f.username,
                "display_name": fp.display_name if fp else f.username,
                "avatar": fp.avatar if fp else "apex",
                "avatar_color": fp.avatar_color if fp else "#38bdf8",
                "level": fp.level if fp else 1,
                "best_wpm": round(fp.best_wpm, 1) if fp else 0,
                "online": f.id in online_ids or f.is_bot,
                "is_bot": f.is_bot,
            })

    top_profiles = (
        db.query(User, UserProfile)
        .join(UserProfile, User.id == UserProfile.user_id)
        .filter(~User.email.like("%@guest.typeverse.local"))
        .order_by(desc(UserProfile.best_wpm))
        .limit(6)
        .all()
    )
    leaderboard = [
        {
            "rank": idx + 1,
            "username": u.username,
            "display_name": p.display_name,
            "avatar": p.avatar,
            "avatar_color": p.avatar_color,
            "level": p.level,
            "best_wpm": round(p.best_wpm, 1),
            "avg_accuracy": round(p.avg_accuracy, 1),
            "is_bot": u.is_bot,
        }
        for idx, (u, p) in enumerate(top_profiles)
    ]

    return {
        "user": serialize_user(current_user),
        "recent_matches": [
            {
                "id": r.id,
                "session_id": r.session_id,
                "mode": r.mode,
                "map_id": r.map_id,
                "map_name": maps_lookup.get(r.map_id, r.map_id),
                "vehicle_id": r.vehicle_id,
                "wpm": round(r.wpm, 1),
                "raw_wpm": round(r.raw_wpm, 1),
                "accuracy": round(r.accuracy, 1),
                "position": r.position,
                "total_players": r.total_players,
                "duration_seconds": round(r.duration_seconds, 1),
                "xp_earned": r.xp_earned,
                "is_personal_best": r.is_personal_best,
                "created_at": r.created_at.isoformat(),
            }
            for r in recent_results
        ],
        "friends_online": friends_data,
        "global_top": leaderboard,
    }


@router.put("/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = current_user.profile
    new_token = None
    if payload.username is not None:
        uname = payload.username.strip().lower()
        if uname != current_user.username:
            taken = db.query(User).filter(User.username == uname, User.id != current_user.id).first()
            if taken:
                raise HTTPException(status_code=409, detail="That username is already taken")
            current_user.username = uname
            new_token = create_access_token(current_user.id, current_user.username)
    if payload.display_name is not None:
        profile.display_name = payload.display_name.strip()
    if payload.avatar is not None:
        profile.avatar = payload.avatar.strip()
    if payload.avatar_color is not None:
        profile.avatar_color = payload.avatar_color.strip()
    if payload.bio is not None:
        profile.bio = payload.bio.strip()
    if payload.country is not None:
        profile.country = payload.country.strip().upper()[:8]
    if payload.selected_map_id is not None:
        if db.query(MapInfo).filter(MapInfo.id == payload.selected_map_id).first():
            profile.selected_map_id = payload.selected_map_id
    if payload.selected_vehicle_id is not None:
        veh = db.query(VehicleInfo).filter(VehicleInfo.id == payload.selected_vehicle_id).first()
        if veh:
            unlocked = list(profile.unlocked_vehicles or [])
            if veh.id not in unlocked and profile.level < veh.unlock_level:
                raise HTTPException(status_code=403, detail=f"Unlock at level {veh.unlock_level}")
            profile.selected_vehicle_id = veh.id
    if payload.vehicle_color is not None:
        profile.vehicle_color = payload.vehicle_color.strip()
    if payload.vehicle_accent is not None:
        profile.vehicle_accent = payload.vehicle_accent.strip()

    db.commit()
    db.refresh(current_user)
    resp = {"user": serialize_user(current_user)}
    if new_token:
        resp["access_token"] = new_token
    return resp


@router.get("/search")
async def search_users(
    q: str = Query(..., min_length=1, max_length=40),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    term = f"%{q.strip().lower()}%"
    results = (
        db.query(User, UserProfile)
        .join(UserProfile, User.id == UserProfile.user_id)
        .filter(
            User.id != current_user.id,
            ~User.email.like("%@guest.typeverse.local"),
            or_(User.username.ilike(term), UserProfile.display_name.ilike(term)),
        )
        .limit(12)
        .all()
    )
    friend_ids = {
        row.friend_id
        for row in db.query(Friendship).filter(Friendship.user_id == current_user.id).all()
    }
    online_ids = await state_store.get_online_ids()
    return {
        "users": [
            {
                "id": u.id,
                "username": u.username,
                "display_name": p.display_name,
                "avatar": p.avatar,
                "avatar_color": p.avatar_color,
                "level": p.level,
                "best_wpm": round(p.best_wpm, 1),
                "is_friend": u.id in friend_ids,
                "online": u.id in online_ids or u.is_bot,
                "is_bot": u.is_bot,
            }
            for u, p in results
        ]
    }
