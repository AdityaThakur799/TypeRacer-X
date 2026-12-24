from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime, Text, ForeignKey,
    UniqueConstraint, JSON, Index
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(40), unique=True, index=True, nullable=False)
    email = Column(String(120), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    is_bot = Column(Boolean, default=False, nullable=False)
    last_seen = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    profile = relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    settings = relationship("UserSettings", back_populates="user", uselist=False, cascade="all, delete-orphan")
    race_results = relationship("RaceResult", back_populates="user", cascade="all, delete-orphan")
    achievements = relationship("UserAchievement", back_populates="user", cascade="all, delete-orphan")
    key_stats = relationship("TypingStat", back_populates="user", cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    display_name = Column(String(60), nullable=False)
    avatar = Column(String(32), default="apex", nullable=False)
    avatar_color = Column(String(16), default="#38bdf8", nullable=False)
    bio = Column(String(240), default="Chasing apex velocity.", nullable=False)
    country = Column(String(8), default="GL", nullable=False)

    level = Column(Integer, default=1, nullable=False)
    xp = Column(Integer, default=0, nullable=False)
    total_races = Column(Integer, default=0, nullable=False)
    wins = Column(Integer, default=0, nullable=False)
    best_wpm = Column(Float, default=0.0, nullable=False)
    avg_wpm = Column(Float, default=0.0, nullable=False)
    avg_accuracy = Column(Float, default=0.0, nullable=False)
    total_words = Column(Integer, default=0, nullable=False)
    total_time_seconds = Column(Integer, default=0, nullable=False)
    daily_streak = Column(Integer, default=0, nullable=False)
    last_race_date = Column(String(16), nullable=True)

    selected_map_id = Column(String(40), default="neon-cyber-city", nullable=False)
    selected_vehicle_id = Column(String(40), default="vx-gt", nullable=False)
    vehicle_color = Column(String(16), default="#38bdf8", nullable=False)
    vehicle_accent = Column(String(16), default="#f43f5e", nullable=False)
    unlocked_vehicles = Column(JSON, default=lambda: ["vx-gt", "strada-coupe", "pulse-bike"], nullable=False)

    user = relationship("User", back_populates="profile")


class Friendship(Base):
    __tablename__ = "friendships"
    __table_args__ = (UniqueConstraint("user_id", "friend_id", name="uq_friendship_pair"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    friend_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class FriendRequest(Base):
    __tablename__ = "friend_requests"
    __table_args__ = (UniqueConstraint("sender_id", "receiver_id", name="uq_friend_request_pair"),)

    id = Column(Integer, primary_key=True)
    sender_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    receiver_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), default="pending", nullable=False)  # pending, accepted, rejected
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class MapInfo(Base):
    __tablename__ = "maps"

    id = Column(String(40), primary_key=True)
    name = Column(String(80), nullable=False)
    tagline = Column(String(160), nullable=False)
    description = Column(Text, nullable=False)
    difficulty = Column(String(20), default="medium", nullable=False)
    atmosphere = Column(String(40), nullable=False)
    primary_color = Column(String(16), nullable=False)
    secondary_color = Column(String(16), nullable=False)
    track_length_m = Column(Integer, default=1200, nullable=False)
    unlock_level = Column(Integer, default=1, nullable=False)
    order_index = Column(Integer, default=0, nullable=False)


class VehicleInfo(Base):
    __tablename__ = "vehicles"

    id = Column(String(40), primary_key=True)
    name = Column(String(80), nullable=False)
    category = Column(String(30), nullable=False)  # sports, supercar, futuristic, racecar, motorcycle
    tagline = Column(String(140), nullable=False)
    top_speed_label = Column(String(20), nullable=False)
    handling_score = Column(Integer, default=80, nullable=False)
    accel_score = Column(Integer, default=80, nullable=False)
    default_color = Column(String(16), nullable=False)
    default_accent = Column(String(16), nullable=False)
    unlock_level = Column(Integer, default=1, nullable=False)
    unlock_xp = Column(Integer, default=0, nullable=False)
    order_index = Column(Integer, default=0, nullable=False)


class GameRoom(Base):
    __tablename__ = "game_rooms"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(10), unique=True, index=True, nullable=False)
    host_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    mode = Column(String(20), default="private", nullable=False)  # private, public
    map_id = Column(String(40), default="neon-cyber-city", nullable=False)
    status = Column(String(20), default="waiting", nullable=False)  # waiting, countdown, racing, finished
    max_players = Column(Integer, default=8, nullable=False)
    difficulty = Column(String(20), default="medium", nullable=False)
    content_mode = Column(String(30), default="sentences", nullable=False)
    duration_seconds = Column(Integer, default=60, nullable=False)
    word_limit = Column(Integer, default=0, nullable=False)
    passage_text = Column(Text, nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    participants = relationship("RoomParticipant", back_populates="room", cascade="all, delete-orphan")


class RoomParticipant(Base):
    __tablename__ = "room_participants"
    __table_args__ = (UniqueConstraint("room_id", "user_id", name="uq_room_participant"),)

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("game_rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    is_ready = Column(Boolean, default=False, nullable=False)
    vehicle_id = Column(String(40), default="vx-gt", nullable=False)
    vehicle_color = Column(String(16), default="#38bdf8", nullable=False)
    progress = Column(Float, default=0.0, nullable=False)
    correct_chars = Column(Integer, default=0, nullable=False)
    incorrect_chars = Column(Integer, default=0, nullable=False)
    wpm = Column(Float, default=0.0, nullable=False)
    accuracy = Column(Float, default=100.0, nullable=False)
    position = Column(Integer, default=1, nullable=False)
    finished = Column(Boolean, default=False, nullable=False)
    rank_locked = Column(Boolean, default=False, nullable=False)
    disconnected = Column(Boolean, default=False, nullable=False)
    finish_time_seconds = Column(Float, nullable=True)
    joined_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    room = relationship("GameRoom", back_populates="participants")


class RaceSession(Base):
    __tablename__ = "race_sessions"

    id = Column(String(36), primary_key=True)
    mode = Column(String(20), nullable=False)  # solo, private, public, practice
    map_id = Column(String(40), nullable=False)
    room_code = Column(String(10), nullable=True, index=True)
    difficulty = Column(String(20), default="medium", nullable=False)
    content_mode = Column(String(30), default="sentences", nullable=False)
    duration_seconds = Column(Integer, default=60, nullable=False)
    word_limit = Column(Integer, default=0, nullable=False)
    passage_text = Column(Text, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    results = relationship("RaceResult", back_populates="session", cascade="all, delete-orphan")


class RaceResult(Base):
    __tablename__ = "race_results"
    __table_args__ = (
        UniqueConstraint("session_id", "user_id", name="uq_race_result_unique_submission"),
        Index("ix_race_results_user_created", "user_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(36), ForeignKey("race_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    mode = Column(String(20), nullable=False)
    map_id = Column(String(40), nullable=False)
    vehicle_id = Column(String(40), default="vx-gt", nullable=False)

    wpm = Column(Float, nullable=False)
    raw_wpm = Column(Float, nullable=False)
    accuracy = Column(Float, nullable=False)
    correct_chars = Column(Integer, default=0, nullable=False)
    incorrect_chars = Column(Integer, default=0, nullable=False)
    total_chars = Column(Integer, default=0, nullable=False)
    words_typed = Column(Integer, default=0, nullable=False)
    duration_seconds = Column(Float, nullable=False)
    position = Column(Integer, default=1, nullable=False)
    total_players = Column(Integer, default=1, nullable=False)
    xp_earned = Column(Integer, default=0, nullable=False)
    is_personal_best = Column(Boolean, default=False, nullable=False)
    error_map = Column(JSON, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    session = relationship("RaceSession", back_populates="results")
    user = relationship("User", back_populates="race_results")


class TypingStat(Base):
    __tablename__ = "typing_stats"
    __table_args__ = (UniqueConstraint("user_id", "char_key", name="uq_user_key_stat"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    char_key = Column(String(8), nullable=False)
    error_count = Column(Integer, default=0, nullable=False)
    hit_count = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="key_stats")


class Achievement(Base):
    __tablename__ = "achievements"

    id = Column(String(40), primary_key=True)
    title = Column(String(80), nullable=False)
    description = Column(String(200), nullable=False)
    icon = Column(String(32), nullable=False)
    category = Column(String(30), default="milestone", nullable=False)
    xp_reward = Column(Integer, default=100, nullable=False)
    threshold_type = Column(String(30), nullable=False)
    threshold_value = Column(Float, nullable=False)


class UserAchievement(Base):
    __tablename__ = "user_achievements"
    __table_args__ = (UniqueConstraint("user_id", "achievement_id", name="uq_user_achievement"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    achievement_id = Column(String(40), ForeignKey("achievements.id", ondelete="CASCADE"), nullable=False)
    unlocked_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="achievements")
    achievement = relationship("Achievement")


class UserSettings(Base):
    __tablename__ = "user_settings"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)

    # Typing settings
    test_duration = Column(Integer, default=60, nullable=False)
    word_count = Column(Integer, default=25, nullable=False)
    difficulty = Column(String(20), default="medium", nullable=False)
    language = Column(String(16), default="en", nullable=False)
    content_mode = Column(String(30), default="sentences", nullable=False)
    punctuation = Column(Boolean, default=True, nullable=False)
    numbers = Column(Boolean, default=False, nullable=False)
    capitalization = Column(Boolean, default=True, nullable=False)
    custom_text = Column(Text, default="", nullable=False)
    caret_style = Column(String(20), default="bar", nullable=False)  # bar, block, underline
    smooth_scrolling = Column(Boolean, default=True, nullable=False)
    restart_shortcut = Column(String(24), default="Tab+Enter", nullable=False)

    # Gameplay settings
    camera_angle = Column(String(20), default="chase", nullable=False)  # chase, cockpit, low, aerial
    opponent_count = Column(Integer, default=3, nullable=False)
    race_difficulty = Column(String(20), default="medium", nullable=False)

    # Audio settings
    master_volume = Column(Float, default=0.75, nullable=False)
    music_volume = Column(Float, default=0.35, nullable=False)
    engine_volume = Column(Float, default=0.55, nullable=False)
    typing_volume = Column(Float, default=0.65, nullable=False)
    countdown_volume = Column(Float, default=0.8, nullable=False)
    finish_volume = Column(Float, default=0.85, nullable=False)
    error_volume = Column(Float, default=0.5, nullable=False)
    engine_sound_profile = Column(String(32), default="default", nullable=False)
    mute_all = Column(Boolean, default=False, nullable=False)

    # Visual settings
    graphics_quality = Column(String(16), default="high", nullable=False)  # low, medium, high, ultra
    fps_limit = Column(Integer, default=60, nullable=False)
    motion_blur = Column(Boolean, default=True, nullable=False)
    shadows = Column(Boolean, default=True, nullable=False)
    bloom = Column(Boolean, default=True, nullable=False)
    camera_shake = Column(Boolean, default=True, nullable=False)
    ui_scale = Column(Float, default=1.0, nullable=False)

    user = relationship("User", back_populates="settings")
