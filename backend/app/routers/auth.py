import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, UserProfile, UserSettings
from app.rate_limiter import rate_limit
from app.schemas import AuthResponse, ForgotPasswordRequest, GuestSessionRequest, LoginRequest, RegisterRequest
from app.security import create_access_token, get_current_user, hash_password, is_guest_user, verify_password
from app.services.progression import compute_level

router = APIRouter(prefix="/api/auth", tags=["auth"])


def serialize_user(user: User) -> dict:
    p = user.profile
    level, floor_xp, ceil_xp = compute_level(p.xp if p else 0)
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "is_bot": user.is_bot,
        "is_guest": is_guest_user(user),
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "profile": {
            "display_name": p.display_name if p else user.username,
            "avatar": p.avatar if p else "apex",
            "avatar_color": p.avatar_color if p else "#38bdf8",
            "bio": p.bio if p else "",
            "country": p.country if p else "GL",
            "level": level,
            "xp": p.xp if p else 0,
            "level_floor_xp": floor_xp,
            "level_ceil_xp": ceil_xp,
            "total_races": p.total_races if p else 0,
            "wins": p.wins if p else 0,
            "best_wpm": round(p.best_wpm, 1) if p else 0.0,
            "avg_wpm": round(p.avg_wpm, 1) if p else 0.0,
            "avg_accuracy": round(p.avg_accuracy, 1) if p else 0.0,
            "total_words": p.total_words if p else 0,
            "total_time_seconds": p.total_time_seconds if p else 0,
            "daily_streak": p.daily_streak if p else 0,
            "selected_map_id": p.selected_map_id if p else "neon-cyber-city",
            "selected_vehicle_id": p.selected_vehicle_id if p else "vx-gt",
            "vehicle_color": p.vehicle_color if p else "#38bdf8",
            "vehicle_accent": p.vehicle_accent if p else "#f43f5e",
            "unlocked_vehicles": p.unlocked_vehicles if p else ["vx-gt", "strada-coupe", "pulse-bike"],
        },
    }


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("auth_register", max_requests=15, window_seconds=60))],
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    email = payload.email.strip().lower()

    username_taken = db.query(User.id).filter(User.username == username).first()
    if username_taken:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username is already taken. Please choose another username.",
        )

    email_taken = db.query(User.id).filter(User.email == email).first()
    if email_taken:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists. Try logging in instead.",
        )

    display_name = (payload.display_name or payload.username).strip()
    try:
        user = User(
            username=username,
            email=email,
            password_hash=hash_password(payload.password),
            last_seen=datetime.now(timezone.utc),
        )
        db.add(user)
        db.flush()

        profile = UserProfile(
            user_id=user.id,
            display_name=display_name,
            avatar="apex",
            avatar_color="#38bdf8",
            unlocked_vehicles=["vx-gt", "strada-coupe", "pulse-bike"],
        )
        db.add(profile)
        db.add(UserSettings(user_id=user.id))
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username or email is already registered.",
        )

    token = create_access_token(user.id, user.username)
    return AuthResponse(access_token=token, user=serialize_user(user))


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit("auth_login", max_requests=25, window_seconds=60))],
)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    identifier = payload.identifier.strip().lower()
    user = db.query(User).filter(
        or_(User.username == identifier, User.email == identifier),
        User.is_bot.is_(False),
    ).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password",
        )
    user.last_seen = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.username)
    return AuthResponse(access_token=token, user=serialize_user(user))


@router.post(
    "/guest",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("auth_guest", max_requests=20, window_seconds=60))],
)
def create_guest_session(payload: GuestSessionRequest, db: Session = Depends(get_db)):
    """Creates a temporary guest identity so existing WebSocket multiplayer works with a nickname.
    Guest scores are NEVER saved to race_results or leaderboards."""
    tag = uuid.uuid4().hex[:8]
    nickname = " ".join(payload.nickname.strip().split()) or "Guest Pilot"
    username = f"guest_{tag}"
    user = User(
        username=username,
        email=f"{username}@guest.typeverse.local",
        password_hash=hash_password(uuid.uuid4().hex),
        is_bot=False,
        last_seen=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(
        user_id=user.id,
        display_name=nickname,
        avatar="bolt",
        avatar_color="#38bdf8",
        bio="Guest racer",
        unlocked_vehicles=["vx-gt", "strada-coupe", "pulse-bike"],
    ))
    db.add(UserSettings(user_id=user.id))
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.username, is_guest=True)
    return AuthResponse(access_token=token, is_guest=True, user=serialize_user(user))


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {"user": serialize_user(current_user)}


@router.post(
    "/forgot-password",
    dependencies=[Depends(rate_limit("auth_forgot", max_requests=5, window_seconds=60))],
)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    # Avoid leaking account existence
    return {
        "message": "If an account matches that email, password reset instructions have been queued.",
        "email": payload.email,
    }


@router.post("/logout")
def logout():
    return {"message": "Signed out"}
