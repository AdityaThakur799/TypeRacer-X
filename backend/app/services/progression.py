from datetime import date, timedelta
from typing import List, Tuple
from sqlalchemy.orm import Session
from app.models import Achievement, UserAchievement, UserProfile, VehicleInfo


def xp_for_level(level: int) -> int:
    """Cumulative XP threshold to reach a given level."""
    if level <= 1:
        return 0
    return int(250 * (level - 1) ** 1.35)


def compute_level(xp: int) -> Tuple[int, int, int]:
    """Returns (level, current_level_xp_floor, next_level_xp_ceil)."""
    level = 1
    while xp >= xp_for_level(level + 1) and level < 100:
        level += 1
    return level, xp_for_level(level), xp_for_level(level + 1)


def calculate_xp_reward(
    wpm: float,
    accuracy: float,
    mode: str,
    position: int,
    total_players: int,
    duration_seconds: float,
) -> int:
    base = max(18, int(wpm * (accuracy / 100.0) * 1.35))
    time_bonus = int(min(60, duration_seconds * 0.6))
    mode_mult = 1.0
    if mode == "public":
        mode_mult = 1.35
    elif mode == "private":
        mode_mult = 1.25
    elif mode == "practice":
        mode_mult = 0.8
    placement_bonus = 0
    if total_players > 1 and position == 1:
        placement_bonus = 90
    elif total_players > 1 and position == 2:
        placement_bonus = 50
    elif total_players > 1 and position == 3:
        placement_bonus = 25
    accuracy_bonus = 40 if accuracy >= 99.0 else (20 if accuracy >= 96.0 else 0)
    return max(20, int((base + time_bonus + accuracy_bonus) * mode_mult) + placement_bonus)


def update_streak(profile: UserProfile) -> None:
    today = date.today()
    today_str = today.isoformat()
    if profile.last_race_date == today_str:
        return
    if profile.last_race_date == (today - timedelta(days=1)).isoformat():
        profile.daily_streak += 1
    else:
        profile.daily_streak = 1
    profile.last_race_date = today_str


def check_and_award_achievements(db: Session, user_id: int, profile: UserProfile, latest_accuracy: float) -> List[dict]:
    existing_ids = {
        row.achievement_id
        for row in db.query(UserAchievement).filter(UserAchievement.user_id == user_id).all()
    }
    achievements = db.query(Achievement).all()
    newly_unlocked: List[dict] = []

    for ach in achievements:
        if ach.id in existing_ids:
            continue
        met = False
        if ach.threshold_type == "races":
            met = profile.total_races >= ach.threshold_value
        elif ach.threshold_type == "best_wpm":
            met = profile.best_wpm >= ach.threshold_value
        elif ach.threshold_type == "accuracy":
            met = latest_accuracy >= ach.threshold_value
        elif ach.threshold_type == "wins":
            met = profile.wins >= ach.threshold_value
        elif ach.threshold_type == "streak":
            met = profile.daily_streak >= ach.threshold_value
        elif ach.threshold_type == "words":
            met = profile.total_words >= ach.threshold_value

        if met:
            db.add(UserAchievement(user_id=user_id, achievement_id=ach.id))
            profile.xp += ach.xp_reward
            newly_unlocked.append({
                "id": ach.id,
                "title": ach.title,
                "description": ach.description,
                "icon": ach.icon,
                "xp_reward": ach.xp_reward,
            })

    # Auto-unlock level-gated vehicles
    new_level, _, _ = compute_level(profile.xp)
    profile.level = new_level
    unlocked = list(profile.unlocked_vehicles or [])
    vehicles = db.query(VehicleInfo).filter(VehicleInfo.unlock_level <= new_level).all()
    changed = False
    for v in vehicles:
        if v.id not in unlocked:
            unlocked.append(v.id)
            changed = True
    if changed:
        profile.unlocked_vehicles = unlocked

    return newly_unlocked
