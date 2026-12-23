from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, func
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Friendship, RaceResult, User, UserProfile
from app.security import get_optional_user

router = APIRouter(prefix="/api/leaderboard", tags=["leaderboard"])


@router.get("")
def get_leaderboard(
    scope: str = Query("global", pattern=r"^(global|weekly|monthly|friends)$"),
    metric: str = Query("best_wpm", pattern=r"^(best_wpm|avg_wpm|accuracy)$"),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    entries = []

    if scope in ("weekly", "monthly"):
        days = 7 if scope == "weekly" else 30
        since = datetime.now(timezone.utc) - timedelta(days=days)
        agg = (
            db.query(
                RaceResult.user_id,
                func.max(RaceResult.wpm).label("best_wpm"),
                func.avg(RaceResult.wpm).label("avg_wpm"),
                func.avg(RaceResult.accuracy).label("avg_accuracy"),
                func.count(RaceResult.id).label("races"),
            )
            .filter(RaceResult.created_at >= since, RaceResult.mode != "practice")
            .group_by(RaceResult.user_id)
            .all()
        )
        for row in agg:
            user = db.query(User).filter(User.id == row.user_id).first()
            if not user or not user.profile or (user.email and user.email.endswith("@guest.typeverse.local")):
                continue
            p = user.profile
            entries.append({
                "user_id": user.id,
                "username": user.username,
                "display_name": p.display_name,
                "avatar": p.avatar,
                "avatar_color": p.avatar_color,
                "level": p.level,
                "best_wpm": round(float(row.best_wpm or 0), 1),
                "avg_wpm": round(float(row.avg_wpm or 0), 1),
                "avg_accuracy": round(float(row.avg_accuracy or 0), 1),
                "total_races": int(row.races or 0),
                "wins": p.wins,
                "is_bot": user.is_bot,
                "is_me": bool(current_user and user.id == current_user.id),
            })
    else:
        q = db.query(User, UserProfile).join(UserProfile, User.id == UserProfile.user_id).filter(~User.email.like("%@guest.typeverse.local"))
        if scope == "friends":
            if not current_user:
                return {"scope": scope, "metric": metric, "entries": []}
            f_ids = [
                r.friend_id
                for r in db.query(Friendship).filter(Friendship.user_id == current_user.id).all()
            ]
            f_ids.append(current_user.id)
            q = q.filter(User.id.in_(f_ids))

        rows = q.all()
        for user, p in rows:
            entries.append({
                "user_id": user.id,
                "username": user.username,
                "display_name": p.display_name,
                "avatar": p.avatar,
                "avatar_color": p.avatar_color,
                "level": p.level,
                "best_wpm": round(p.best_wpm, 1),
                "avg_wpm": round(p.avg_wpm, 1),
                "avg_accuracy": round(p.avg_accuracy, 1),
                "total_races": p.total_races,
                "wins": p.wins,
                "is_bot": user.is_bot,
                "is_me": bool(current_user and user.id == current_user.id),
            })

    sort_key = "best_wpm" if metric == "best_wpm" else ("avg_wpm" if metric == "avg_wpm" else "avg_accuracy")
    entries.sort(key=lambda e: (e[sort_key], e["best_wpm"]), reverse=True)
    for idx, entry in enumerate(entries):
        entry["rank"] = idx + 1

    return {"scope": scope, "metric": metric, "entries": entries[:50]}
