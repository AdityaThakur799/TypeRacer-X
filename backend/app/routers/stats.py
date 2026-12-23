from collections import defaultdict
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import asc, desc
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Achievement, RaceResult, TypingStat, User, UserAchievement
from app.security import get_current_user
from app.services.weak_keys import MIN_ATTEMPTS_PER_KEY, get_top_weak_keys

router = APIRouter(prefix="/api/stats", tags=["stats"])


@router.get("/overview")
def get_stats_overview(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = current_user.profile
    results = (
        db.query(RaceResult)
        .filter(RaceResult.user_id == current_user.id)
        .order_by(asc(RaceResult.created_at))
        .all()
    )

    progression = [
        {
            "index": idx + 1,
            "date": r.created_at.strftime("%b %d"),
            "wpm": round(r.wpm, 1),
            "raw_wpm": round(r.raw_wpm, 1),
            "accuracy": round(r.accuracy, 1),
            "mode": r.mode,
        }
        for idx, r in enumerate(results[-30:])
    ]

    # Daily activity for last 14 days
    now = datetime.now(timezone.utc)
    daily_buckets = defaultdict(lambda: {"races": 0, "words": 0, "seconds": 0})
    for r in results:
        if r.created_at and (now - r.created_at.replace(tzinfo=timezone.utc if r.created_at.tzinfo is None else r.created_at.tzinfo)).days < 14:
            key = r.created_at.strftime("%b %d")
            daily_buckets[key]["races"] += 1
            daily_buckets[key]["words"] += r.words_typed
            daily_buckets[key]["seconds"] += int(r.duration_seconds)

    daily_activity = []
    for i in range(13, -1, -1):
        d = now - timedelta(days=i)
        key = d.strftime("%b %d")
        bucket = daily_buckets[key]
        daily_activity.append({
            "date": key,
            "races": bucket["races"],
            "words": bucket["words"],
            "minutes": round(bucket["seconds"] / 60.0, 1),
        })

    # Key error analytics (letters sorted by error rate, >= 10 attempts highlighted as weak keys)
    top_weak = get_top_weak_keys(db, current_user.id)
    key_stats = (
        db.query(TypingStat)
        .filter(TypingStat.user_id == current_user.id)
        .order_by(desc(TypingStat.error_count))
        .limit(12)
        .all()
    )
    weak_keys = []
    for ks in key_stats:
        total = max(ks.error_count + ks.hit_count, 1)
        weak_keys.append({
            "key": ks.char_key.upper() if ks.char_key != " " else "SPACE",
            "errors": ks.error_count,
            "hits": ks.hit_count,
            "attempts": ks.error_count + ks.hit_count,
            "error_rate": round((ks.error_count / total) * 100.0, 1),
        })

    # Weekly vs Monthly summary
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=30)
    def _summary(items):
        if not items:
            return {"races": 0, "avg_wpm": 0.0, "best_wpm": 0.0, "avg_accuracy": 0.0}
        return {
            "races": len(items),
            "avg_wpm": round(sum(x.wpm for x in items) / len(items), 1),
            "best_wpm": round(max(x.wpm for x in items), 1),
            "avg_accuracy": round(sum(x.accuracy for x in items) / len(items), 1),
        }

    def _aware(dt):
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt

    weekly_items = [r for r in results if _aware(r.created_at) >= week_ago]
    monthly_items = [r for r in results if _aware(r.created_at) >= month_ago]

    return {
        "totals": {
            "total_races": profile.total_races,
            "wins": profile.wins,
            "best_wpm": round(profile.best_wpm, 1),
            "avg_wpm": round(profile.avg_wpm, 1),
            "avg_accuracy": round(profile.avg_accuracy, 1),
            "total_words": profile.total_words,
            "total_time_seconds": profile.total_time_seconds,
            "daily_streak": profile.daily_streak,
        },
        "weekly": _summary(weekly_items),
        "monthly": _summary(monthly_items),
        "progression": progression,
        "daily_activity": daily_activity,
        "weak_keys": weak_keys,
        "top_weak_keys": top_weak,
    }


@router.get("/weak-keys")
def get_weak_keys_endpoint(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    top = get_top_weak_keys(db, current_user.id)
    return {
        "ready": len(top) > 0,
        "min_attempts": MIN_ATTEMPTS_PER_KEY,
        "weak_keys": top,
        "message": None if top else "Play a few races first",
    }


@router.get("/achievements")
def get_achievements(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    all_ach = db.query(Achievement).all()
    unlocked_rows = (
        db.query(UserAchievement)
        .filter(UserAchievement.user_id == current_user.id)
        .all()
    )
    unlocked_map = {r.achievement_id: r.unlocked_at.isoformat() for r in unlocked_rows}
    profile = current_user.profile

    def _progress(ach: Achievement) -> float:
        if ach.threshold_type == "races":
            return min(100.0, (profile.total_races / max(ach.threshold_value, 1)) * 100.0)
        if ach.threshold_type == "best_wpm":
            return min(100.0, (profile.best_wpm / max(ach.threshold_value, 1)) * 100.0)
        if ach.threshold_type == "wins":
            return min(100.0, (profile.wins / max(ach.threshold_value, 1)) * 100.0)
        if ach.threshold_type == "streak":
            return min(100.0, (profile.daily_streak / max(ach.threshold_value, 1)) * 100.0)
        if ach.threshold_type == "words":
            return min(100.0, (profile.total_words / max(ach.threshold_value, 1)) * 100.0)
        return 100.0 if ach.id in unlocked_map else 0.0

    return {
        "achievements": [
            {
                "id": a.id,
                "title": a.title,
                "description": a.description,
                "icon": a.icon,
                "category": a.category,
                "xp_reward": a.xp_reward,
                "unlocked": a.id in unlocked_map,
                "unlocked_at": unlocked_map.get(a.id),
                "progress": round(100.0 if a.id in unlocked_map else _progress(a), 1),
            }
            for a in all_ach
        ]
    }


@router.get("/challenges")
def get_daily_challenges(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_races = (
        db.query(RaceResult)
        .filter(RaceResult.user_id == current_user.id, RaceResult.created_at >= today_start)
        .all()
    )
    races_count = len(today_races)
    best_acc = max((r.accuracy for r in today_races), default=0.0)
    best_wpm = max((r.wpm for r in today_races), default=0.0)

    return {
        "challenges": [
            {
                "id": "daily-3-races",
                "title": "Warm-Up Sprint",
                "description": "Complete 3 races today.",
                "progress": min(races_count, 3),
                "target": 3,
                "completed": races_count >= 3,
                "xp_reward": 150,
            },
            {
                "id": "daily-clean-run",
                "title": "Precision Lap",
                "description": "Finish a race with 97%+ accuracy today.",
                "progress": round(min(best_acc, 97.0), 1),
                "target": 97,
                "completed": best_acc >= 97.0,
                "xp_reward": 180,
            },
            {
                "id": "daily-speed-push",
                "title": "Velocity Check",
                "description": "Hit 70+ WPM in any mode today.",
                "progress": round(min(best_wpm, 70.0), 1),
                "target": 70,
                "completed": best_wpm >= 70.0,
                "xp_reward": 200,
            },
        ]
    }
