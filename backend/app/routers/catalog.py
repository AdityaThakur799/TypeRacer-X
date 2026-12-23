from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import asc, desc
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import MapInfo, TypingStat, User, VehicleInfo
from app.schemas import TextGenerateRequest, VehicleUnlockRequest
from app.security import get_current_user, get_optional_user
from app.services.text_generator import generate_passage
from app.services.weak_keys import get_top_weak_keys

router = APIRouter(prefix="/api", tags=["catalog"])


@router.get("/maps")
def list_maps(db: Session = Depends(get_db)):
    maps = db.query(MapInfo).order_by(asc(MapInfo.order_index)).all()
    return {
        "maps": [
            {
                "id": m.id,
                "name": m.name,
                "tagline": m.tagline,
                "description": m.description,
                "difficulty": m.difficulty,
                "atmosphere": m.atmosphere,
                "primary_color": m.primary_color,
                "secondary_color": m.secondary_color,
                "track_length_m": m.track_length_m,
                "unlock_level": m.unlock_level,
            }
            for m in maps
        ]
    }


@router.get("/vehicles")
def list_vehicles(
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    vehicles = db.query(VehicleInfo).order_by(asc(VehicleInfo.order_index)).all()
    unlocked = set(current_user.profile.unlocked_vehicles or []) if current_user and current_user.profile else {"vx-gt", "strada-coupe", "pulse-bike"}
    user_level = current_user.profile.level if current_user and current_user.profile else 1
    return {
        "vehicles": [
            {
                "id": v.id,
                "name": v.name,
                "category": v.category,
                "tagline": v.tagline,
                "top_speed_label": v.top_speed_label,
                "handling_score": v.handling_score,
                "accel_score": v.accel_score,
                "default_color": v.default_color,
                "default_accent": v.default_accent,
                "unlock_level": v.unlock_level,
                "unlock_xp": v.unlock_xp,
                "unlocked": (v.id in unlocked) or (user_level >= v.unlock_level),
            }
            for v in vehicles
        ]
    }


@router.post("/vehicles/unlock")
def unlock_vehicle(
    payload: VehicleUnlockRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    veh = db.query(VehicleInfo).filter(VehicleInfo.id == payload.vehicle_id).first()
    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    profile = current_user.profile
    unlocked = list(profile.unlocked_vehicles or [])
    if veh.id in unlocked:
        return {"unlocked": True, "unlocked_vehicles": unlocked}
    if profile.level < veh.unlock_level and profile.xp < veh.unlock_xp:
        raise HTTPException(
            status_code=403,
            detail=f"Requires Level {veh.unlock_level} ({veh.unlock_xp} XP) to unlock.",
        )
    unlocked.append(veh.id)
    profile.unlocked_vehicles = unlocked
    db.commit()
    return {"unlocked": True, "unlocked_vehicles": unlocked}


@router.post("/texts/generate")
def generate_text(
    payload: TextGenerateRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    weak_keys = []
    if payload.content_mode == "weak_keys":
        if payload.weak_keys:
            weak_keys = [k.lower() for k in payload.weak_keys if len(k) == 1 and "a" <= k.lower() <= "z"][:5]
        elif current_user:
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
    return {
        "text": text,
        "word_count": len(text.split()),
        "char_count": len(text),
        "weak_keys_used": weak_keys,
    }
