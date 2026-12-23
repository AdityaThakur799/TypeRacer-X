import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import GameRoom, MapInfo, RaceResult, RaceSession, RoomParticipant, TypingStat, User
from app.rate_limiter import rate_limit
from app.schemas import RaceStartRequest, RaceSubmitRequest
from app.security import get_current_user, is_guest_user
from app.services.progression import (
    calculate_xp_reward,
    check_and_award_achievements,
    compute_level,
    update_streak,
)
from app.services.text_generator import generate_passage
from app.services.weak_keys import get_top_weak_keys

router = APIRouter(prefix="/api/races", tags=["races"])


@router.post(
    "/start",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("race_start", max_requests=30, window_seconds=60))],
)
def start_race(
    payload: RaceStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    weak_keys = []
    if payload.content_mode == "weak_keys":
        if payload.weak_keys:
            weak_keys = [k.lower() for k in payload.weak_keys if len(k) == 1 and "a" <= k.lower() <= "z"][:5]
        elif not is_guest_user(current_user):
            weak_keys = [item["key"] for item in get_top_weak_keys(db, current_user.id)]

    text = generate_passage(
        content_mode=payload.content_mode,
        difficulty=payload.difficulty,
        word_limit=payload.word_limit,
        duration_seconds=payload.duration_seconds,
        punctuation=payload.punctuation,
        numbers=payload.numbers,
        capitalization=payload.capitalization,
        custom_text=payload.custom_text,
        weak_keys=weak_keys,
    )
    session = RaceSession(
        id=str(uuid.uuid4()),
        mode=payload.mode,
        map_id=payload.map_id,
        room_code=payload.room_code,
        difficulty=payload.difficulty,
        content_mode=payload.content_mode,
        duration_seconds=payload.duration_seconds,
        word_limit=payload.word_limit,
        passage_text=text,
        created_by=current_user.id,
    )
    db.add(session)
    db.commit()
    return {
        "session_id": session.id,
        "mode": session.mode,
        "map_id": session.map_id,
        "difficulty": session.difficulty,
        "duration_seconds": session.duration_seconds,
        "word_limit": session.word_limit,
        "passage_text": session.passage_text,
        "word_count": len(text.split()),
        "weak_keys_used": weak_keys,
    }


@router.post(
    "/submit",
    dependencies=[Depends(rate_limit("race_submit", max_requests=15, window_seconds=60))],
)
def submit_race(
    payload: RaceSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = db.query(RaceSession).filter(RaceSession.id == payload.session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Race session not found")

    # Verify session ownership / multiplayer participation so users cannot submit arbitrary sessions
    total_players = payload.total_players
    position = payload.position
    if session.mode in ("solo", "practice"):
        if session.created_by != current_user.id:
            raise HTTPException(status_code=403, detail="You do not own this race session")
    elif session.room_code:
        room = db.query(GameRoom).filter(GameRoom.code == session.room_code).first()
        if room:
            is_member = db.query(RoomParticipant).filter(
                RoomParticipant.room_id == room.id,
                RoomParticipant.user_id == current_user.id,
            ).first()
            if not is_member:
                raise HTTPException(status_code=403, detail="You are not a participant in this room")
            total_players = max(1, min(len(room.participants), 8))
            position = max(1, min(payload.position, total_players))

    # Guest runs are never saved to score history, stats, XP, or leaderboards
    if is_guest_user(current_user):
        return {
            "duplicate": False,
            "guest": True,
            "saved": False,
            "message": "Guest score not saved. Create an account to save your history.",
            "new_achievements": [],
        }

    # Practice runs MUST NOT count on the leaderboard, XP, wins, or personal bests —
    # only record per-key accuracy stats for logged-in users!
    if session.mode == "practice":
        before_stats = {item["key"]: item for item in get_top_weak_keys(db, current_user.id)}
        now = datetime.now(timezone.utc)
        merged_keys = {}
        for key, count in list(payload.error_map.items())[:40]:
            ck = str(key).lower()[:4]
            if ck and int(count) > 0:
                merged_keys.setdefault(ck, [0, 0])[0] += int(count)
        for key, count in list(payload.hit_map.items())[:40]:
            ck = str(key).lower()[:4]
            if ck and int(count) > 0:
                merged_keys.setdefault(ck, [0, 0])[1] += int(count)
        for ck, (err_inc, hit_inc) in merged_keys.items():
            stat = db.query(TypingStat).filter(TypingStat.user_id == current_user.id, TypingStat.char_key == ck).first()
            if not stat:
                db.add(TypingStat(user_id=current_user.id, char_key=ck, error_count=err_inc, hit_count=hit_inc, updated_at=now))
            else:
                stat.error_count += err_inc
                stat.hit_count += hit_inc
                stat.updated_at = now
        db.commit()
        after_stats = {item["key"]: item for item in get_top_weak_keys(db, current_user.id)}
        return {
            "duplicate": False,
            "practice": True,
            "saved": True,
            "leaderboard_counted": False,
            "result": {
                "wpm": round((min(payload.correct_chars, max(len(session.passage_text), 1)) / 5.0) / (max(1.0, payload.duration_seconds) / 60.0), 1),
                "raw_wpm": round((max(payload.correct_chars + payload.incorrect_chars, 1) / 5.0) / (max(1.0, payload.duration_seconds) / 60.0), 1),
                "accuracy": round((min(payload.correct_chars, max(len(session.passage_text), 1)) / max(payload.correct_chars + payload.incorrect_chars, 1)) * 100.0, 1),
                "position": 1,
                "xp_earned": 0,
                "is_personal_best": False,
            },
            "before_weak_keys": list(before_stats.values()),
            "after_weak_keys": list(after_stats.values()),
            "new_achievements": [],
        }

    # Prevent duplicate submissions for the same user + session
    existing = (
        db.query(RaceResult)
        .filter(RaceResult.session_id == session.id, RaceResult.user_id == current_user.id)
        .first()
    )
    if existing:
        return {
            "duplicate": True,
            "result": {
                "id": existing.id,
                "wpm": round(existing.wpm, 1),
                "raw_wpm": round(existing.raw_wpm, 1),
                "accuracy": round(existing.accuracy, 1),
                "position": existing.position,
                "xp_earned": existing.xp_earned,
                "is_personal_best": existing.is_personal_best,
            },
            "new_achievements": [],
        }

    # Authoritative server-side metrics verification & anti-cheat checks
    passage_len = max(len(session.passage_text), 1)
    correct_chars = min(payload.correct_chars, passage_len)
    incorrect_chars = min(payload.incorrect_chars, max(passage_len * 2, 1000))
    total_chars = max(correct_chars + incorrect_chars, 1)

    # Cross-check claimed duration against actual server-side elapsed time since session creation
    now_utc = datetime.now(timezone.utc)
    created_at = session.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    server_elapsed = max(1.0, (now_utc - created_at).total_seconds())
    # Allow small network/countdown slack (+2.5s), never accept durations impossibly longer than server clock
    duration = max(1.0, min(payload.duration_seconds, server_elapsed + 2.5, 600.0))
    minutes = duration / 60.0

    computed_wpm = round((correct_chars / 5.0) / minutes, 1)
    computed_raw_wpm = round((total_chars / 5.0) / minutes, 1)
    # Sanity ceiling against impossible automated injection
    if computed_wpm > 240.0 or computed_raw_wpm > 320.0:
        raise HTTPException(status_code=400, detail="Submitted typing speed failed validation checks")

    computed_accuracy = round((correct_chars / total_chars) * 100.0, 1)
    words_typed = max(0, min(payload.words_typed, max(1, correct_chars // 2))) if payload.words_typed > 0 else max(0, correct_chars // 5)

    profile = current_user.profile
    is_pb = computed_wpm > profile.best_wpm and correct_chars >= 15

    xp_earned = calculate_xp_reward(
        wpm=computed_wpm,
        accuracy=computed_accuracy,
        mode=session.mode,
        position=position,
        total_players=total_players,
        duration_seconds=duration,
    )

    result = RaceResult(
        session_id=session.id,
        user_id=current_user.id,
        mode=session.mode,
        map_id=session.map_id,
        vehicle_id=payload.vehicle_id,
        wpm=computed_wpm,
        raw_wpm=computed_raw_wpm,
        accuracy=computed_accuracy,
        correct_chars=correct_chars,
        incorrect_chars=incorrect_chars,
        total_chars=total_chars,
        words_typed=words_typed,
        duration_seconds=duration,
        position=position,
        total_players=total_players,
        xp_earned=xp_earned,
        is_personal_best=is_pb,
        error_map={k[:4]: int(v) for k, v in list(payload.error_map.items())[:40]},
    )
    db.add(result)

    # Update rolling profile statistics
    prev_races = profile.total_races
    new_races = prev_races + 1
    profile.total_races = new_races
    if total_players > 1 and position == 1:
        profile.wins += 1
    if is_pb:
        profile.best_wpm = computed_wpm
    profile.avg_wpm = round(((profile.avg_wpm * prev_races) + computed_wpm) / new_races, 1)
    profile.avg_accuracy = round(((profile.avg_accuracy * prev_races) + computed_accuracy) / new_races, 1)
    profile.total_words += words_typed
    profile.total_time_seconds += int(round(duration))
    profile.xp += xp_earned
    update_streak(profile)

    # Update per-key typing statistics (merge error_map + hit_map per key to avoid duplicate inserts)
    now = datetime.now(timezone.utc)
    merged_keys = {}
    for key, count in list(payload.error_map.items())[:40]:
        ck = str(key).lower()[:4]
        if ck and int(count) > 0:
            merged_keys.setdefault(ck, [0, 0])[0] += int(count)
    for key, count in list(payload.hit_map.items())[:40]:
        ck = str(key).lower()[:4]
        if ck and int(count) > 0:
            merged_keys.setdefault(ck, [0, 0])[1] += int(count)

    for ck, (err_inc, hit_inc) in merged_keys.items():
        stat = db.query(TypingStat).filter(TypingStat.user_id == current_user.id, TypingStat.char_key == ck).first()
        if not stat:
            db.add(TypingStat(user_id=current_user.id, char_key=ck, error_count=err_inc, hit_count=hit_inc, updated_at=now))
        else:
            stat.error_count += err_inc
            stat.hit_count += hit_inc
            stat.updated_at = now

    db.flush()
    new_achievements = check_and_award_achievements(db, current_user.id, profile, computed_accuracy)
    new_level, floor_xp, ceil_xp = compute_level(profile.xp)
    profile.level = new_level

    db.commit()
    db.refresh(result)

    return {
        "duplicate": False,
        "result": {
            "id": result.id,
            "session_id": result.session_id,
            "mode": result.mode,
            "map_id": result.map_id,
            "wpm": computed_wpm,
            "raw_wpm": computed_raw_wpm,
            "accuracy": computed_accuracy,
            "correct_chars": correct_chars,
            "incorrect_chars": incorrect_chars,
            "total_chars": total_chars,
            "words_typed": words_typed,
            "duration_seconds": round(duration, 1),
            "position": result.position,
            "total_players": result.total_players,
            "xp_earned": xp_earned,
            "is_personal_best": is_pb,
            "previous_best": round(profile.best_wpm if not is_pb else computed_wpm, 1),
        },
        "progression": {
            "level": new_level,
            "xp": profile.xp,
            "level_floor_xp": floor_xp,
            "level_ceil_xp": ceil_xp,
            "daily_streak": profile.daily_streak,
        },
        "new_achievements": new_achievements,
    }


@router.get("/history")
def get_race_history(
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    results = (
        db.query(RaceResult)
        .filter(RaceResult.user_id == current_user.id)
        .order_by(desc(RaceResult.created_at))
        .limit(min(limit, 100))
        .all()
    )
    maps_lookup = {m.id: m.name for m in db.query(MapInfo).all()}
    return {
        "history": [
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
                "duration_seconds": round(r.duration_seconds, 1),
                "position": r.position,
                "total_players": r.total_players,
                "xp_earned": r.xp_earned,
                "is_personal_best": r.is_personal_best,
                "created_at": r.created_at.isoformat(),
            }
            for r in results
        ]
    }
