from typing import Dict, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator

HEX_COLOR_PATTERN = r"^#[0-9a-fA-F]{6}$"
SLUG_PATTERN = r"^[a-z0-9-]+$"

DifficultyType = Literal["beginner", "easy", "medium", "hard", "advanced"]
ContentModeType = Literal[
    "words", "sentences", "paragraphs", "quotes", "code",
    "interview", "vocabulary", "weak_keys", "custom",
]
EngineProfileType = Literal[
    "default", "ferrari_v12", "jaguar_v8", "lamborghini_v10",
    "porsche_flat6", "muscle_v8", "f1_hybrid",
]


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    display_name: Optional[str] = Field(None, min_length=2, max_length=60)

    @field_validator("username", "email", mode="before")
    @classmethod
    def strip_required(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("display_name", mode="before")
    @classmethod
    def clean_display_name(cls, v):
        if isinstance(v, str):
            stripped = v.strip()
            return stripped if stripped else None
        return v


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=120)  # username or email
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("identifier", mode="before")
    @classmethod
    def strip_identifier(cls, v):
        return v.strip() if isinstance(v, str) else v


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def strip_email(cls, v):
        return v.strip() if isinstance(v, str) else v


class GuestSessionRequest(BaseModel):
    nickname: str = Field("Guest Pilot", min_length=2, max_length=24, pattern=r"^[a-zA-Z0-9 _-]+$")


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    is_guest: bool = False
    user: dict


# ---------- Profile & Settings ----------
class ProfileUpdateRequest(BaseModel):
    username: Optional[str] = Field(None, min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    display_name: Optional[str] = Field(None, min_length=2, max_length=60)
    avatar: Optional[str] = Field(None, min_length=2, max_length=32, pattern=r"^[a-z0-9_-]+$")
    avatar_color: Optional[str] = Field(None, pattern=HEX_COLOR_PATTERN)
    bio: Optional[str] = Field(None, max_length=240)
    country: Optional[str] = Field(None, max_length=8, pattern=r"^[a-zA-Z]{2,8}$")
    selected_map_id: Optional[str] = Field(None, max_length=40, pattern=SLUG_PATTERN)
    selected_vehicle_id: Optional[str] = Field(None, max_length=40, pattern=SLUG_PATTERN)
    vehicle_color: Optional[str] = Field(None, pattern=HEX_COLOR_PATTERN)
    vehicle_accent: Optional[str] = Field(None, pattern=HEX_COLOR_PATTERN)


class UserSettingsPayload(BaseModel):
    test_duration: Optional[int] = Field(None, ge=10, le=600)
    word_count: Optional[int] = Field(None, ge=0, le=500)
    difficulty: Optional[DifficultyType] = None
    language: Optional[str] = Field(None, min_length=2, max_length=16, pattern=r"^[a-zA-Z-]+$")
    content_mode: Optional[ContentModeType] = None
    punctuation: Optional[bool] = None
    numbers: Optional[bool] = None
    capitalization: Optional[bool] = None
    custom_text: Optional[str] = Field(None, max_length=4000)
    caret_style: Optional[Literal["bar", "block", "underline"]] = None
    smooth_scrolling: Optional[bool] = None
    restart_shortcut: Optional[str] = Field(None, max_length=24)
    camera_angle: Optional[Literal["chase", "cockpit", "low", "aerial"]] = None
    opponent_count: Optional[int] = Field(None, ge=0, le=7)
    race_difficulty: Optional[DifficultyType] = None
    master_volume: Optional[float] = Field(None, ge=0, le=1)
    music_volume: Optional[float] = Field(None, ge=0, le=1)
    engine_volume: Optional[float] = Field(None, ge=0, le=1)
    typing_volume: Optional[float] = Field(None, ge=0, le=1)
    countdown_volume: Optional[float] = Field(None, ge=0, le=1)
    finish_volume: Optional[float] = Field(None, ge=0, le=1)
    error_volume: Optional[float] = Field(None, ge=0, le=1)
    engine_sound_profile: Optional[EngineProfileType] = None
    mute_all: Optional[bool] = None
    graphics_quality: Optional[Literal["low", "medium", "high", "ultra"]] = None
    fps_limit: Optional[int] = Field(None, ge=30, le=240)
    motion_blur: Optional[bool] = None
    shadows: Optional[bool] = None
    bloom: Optional[bool] = None
    camera_shake: Optional[bool] = None
    ui_scale: Optional[float] = Field(None, ge=0.8, le=1.3)


# ---------- Text & Race ----------
class TextGenerateRequest(BaseModel):
    content_mode: ContentModeType = "sentences"
    difficulty: DifficultyType = "medium"
    word_limit: int = Field(0, ge=0, le=500)
    duration_seconds: int = Field(60, ge=15, le=600)
    punctuation: bool = False
    numbers: bool = False
    capitalization: bool = True
    custom_text: Optional[str] = Field(None, max_length=4000)
    weak_keys: Optional[list[str]] = Field(None, max_length=5)


class RaceStartRequest(BaseModel):
    mode: Literal["solo", "practice", "private", "public"] = "solo"
    map_id: str = Field("neon-cyber-city", max_length=40, pattern=SLUG_PATTERN)
    room_code: Optional[str] = Field(None, min_length=4, max_length=10, pattern=r"^[a-zA-Z0-9]+$")
    difficulty: DifficultyType = "medium"
    content_mode: ContentModeType = "sentences"
    duration_seconds: int = Field(60, ge=15, le=600)
    word_limit: int = Field(0, ge=0, le=500)
    punctuation: bool = False
    numbers: bool = False
    capitalization: bool = True
    custom_text: Optional[str] = Field(None, max_length=4000)
    weak_keys: Optional[list[str]] = Field(None, max_length=5)


class RaceSubmitRequest(BaseModel):
    session_id: str = Field(..., min_length=8, max_length=40)
    vehicle_id: str = Field("vx-gt", max_length=40, pattern=SLUG_PATTERN)
    correct_chars: int = Field(..., ge=0, le=10000)
    incorrect_chars: int = Field(..., ge=0, le=10000)
    total_chars: int = Field(..., ge=0, le=20000)
    words_typed: int = Field(0, ge=0, le=2000)
    duration_seconds: float = Field(..., gt=0.5, le=600)
    position: int = Field(1, ge=1, le=8)
    total_players: int = Field(1, ge=1, le=8)
    error_map: Dict[str, int] = Field(default_factory=dict)
    hit_map: Dict[str, int] = Field(default_factory=dict)

    @field_validator("error_map", "hit_map")
    @classmethod
    def validate_key_maps(cls, v: Dict[str, int]) -> Dict[str, int]:
        if len(v) > 60:
            raise ValueError("Too many keys in key statistics map")
        cleaned: Dict[str, int] = {}
        for k, count in v.items():
            if len(k) > 4:
                continue
            cleaned[k] = max(0, min(5000, int(count)))
        return cleaned


# ---------- Rooms ----------
class RoomCreateRequest(BaseModel):
    map_id: str = Field("neon-cyber-city", max_length=40, pattern=SLUG_PATTERN)
    max_players: int = Field(8, ge=2, le=8)
    difficulty: DifficultyType = "medium"
    content_mode: ContentModeType = "sentences"
    duration_seconds: int = Field(60, ge=15, le=600)
    word_limit: int = Field(0, ge=0, le=500)
    punctuation: bool = False
    numbers: bool = False
    capitalization: bool = True


class RoomJoinRequest(BaseModel):
    code: str = Field(..., min_length=4, max_length=10, pattern=r"^[a-zA-Z0-9]+$")


class RoomReadyRequest(BaseModel):
    is_ready: bool = True


class MatchmakingRequest(BaseModel):
    map_id: str = Field("neon-cyber-city", max_length=40, pattern=SLUG_PATTERN)
    difficulty: DifficultyType = "medium"
    duration_seconds: int = Field(60, ge=15, le=600)


# ---------- Friends ----------
class FriendRequestCreate(BaseModel):
    username: str = Field(..., min_length=2, max_length=40, pattern=r"^[a-zA-Z0-9_]+$")


class FriendRequestRespond(BaseModel):
    action: Literal["accept", "reject"]


class VehicleUnlockRequest(BaseModel):
    vehicle_id: str = Field(..., min_length=2, max_length=40, pattern=SLUG_PATTERN)
