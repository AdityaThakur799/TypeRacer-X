from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, UserSettings
from app.schemas import UserSettingsPayload
from app.security import get_current_user

router = APIRouter(prefix="/api/settings", tags=["settings"])

SETTING_FIELDS = [
    "test_duration", "word_count", "difficulty", "language", "content_mode",
    "punctuation", "numbers", "capitalization", "custom_text", "caret_style",
    "smooth_scrolling", "restart_shortcut", "camera_angle", "opponent_count",
    "race_difficulty", "master_volume", "music_volume", "engine_volume",
    "typing_volume", "countdown_volume", "finish_volume", "error_volume",
    "engine_sound_profile", "mute_all", "graphics_quality", "fps_limit", "motion_blur", "shadows",
    "bloom", "camera_shake", "ui_scale",
]


def serialize_settings(s: UserSettings) -> dict:
    return {field: getattr(s, field) for field in SETTING_FIELDS}


@router.get("")
def get_settings_endpoint(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = current_user.settings
    if not s:
        s = UserSettings(user_id=current_user.id)
        db.add(s)
        db.commit()
        db.refresh(s)
    return {"settings": serialize_settings(s)}


@router.put("")
def update_settings_endpoint(
    payload: UserSettingsPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = current_user.settings
    if not s:
        s = UserSettings(user_id=current_user.id)
        db.add(s)
        db.flush()

    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        if field in SETTING_FIELDS:
            setattr(s, field, value)

    db.commit()
    db.refresh(s)
    return {"settings": serialize_settings(s)}
