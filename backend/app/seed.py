import uuid
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from app.config import get_settings
from app.models import (
    Achievement, MapInfo, RaceResult, RaceSession, User, UserProfile,
    UserSettings, VehicleInfo, Friendship
)
from app.security import hash_password

MAPS = [
    {
        "id": "neon-cyber-city",
        "name": "Neon Cyber City",
        "tagline": "Rain-slick megastructure expressway",
        "description": "Race through towering holographic skyscrapers, luminous elevated highways, and electric mist beneath a cobalt midnight sky.",
        "difficulty": "medium",
        "atmosphere": "night-cyber",
        "primary_color": "#00e5ff",
        "secondary_color": "#ff2e93",
        "track_length_m": 1200,
        "unlock_level": 1,
        "order_index": 1,
    },
    {
        "id": "mountain-highway",
        "name": "Mountain Highway",
        "tagline": "Alpine ridge & sunlit valley sweepers",
        "description": "Carve along crisp granite passes flanked by snow-capped peaks, pine valleys, and crisp high-altitude sunlight.",
        "difficulty": "easy",
        "atmosphere": "day-alpine",
        "primary_color": "#38bdf8",
        "secondary_color": "#f59e0b",
        "track_length_m": 1350,
        "unlock_level": 1,
        "order_index": 2,
    },
    {
        "id": "desert-racing",
        "name": "Desert Racing",
        "tagline": "Golden dunes & sunset mirage",
        "description": "Sprint across sweeping crimson sand dunes and sun-baked canyon highways with warm golden-hour dust trails.",
        "difficulty": "medium",
        "atmosphere": "sunset-desert",
        "primary_color": "#fb923c",
        "secondary_color": "#facc15",
        "track_length_m": 1250,
        "unlock_level": 1,
        "order_index": 3,
    },
    {
        "id": "forest-road",
        "name": "Forest Road",
        "tagline": "Sun-dappled redwood canopy sprint",
        "description": "Glide through towering ancient pines and emerald ferns with golden shafts of morning light piercing the timberline.",
        "difficulty": "easy",
        "atmosphere": "day-forest",
        "primary_color": "#34d399",
        "secondary_color": "#a3e635",
        "track_length_m": 1150,
        "unlock_level": 1,
        "order_index": 4,
    },
    {
        "id": "tokyo-night",
        "name": "Tokyo Night",
        "tagline": "Shuto expressway neon corridor",
        "description": "Tear down a bustling midnight expressway surrounded by glowing vertical signage, elevated rail viaducts, and urban ambience.",
        "difficulty": "hard",
        "atmosphere": "night-tokyo",
        "primary_color": "#f43f5e",
        "secondary_color": "#38bdf8",
        "track_length_m": 1300,
        "unlock_level": 1,
        "order_index": 5,
    },
    {
        "id": "space-station",
        "name": "Space Station",
        "tagline": "Orbital ring over a ringed gas giant",
        "description": "Accelerate along a low-gravity magnetic causeway suspended inside a glass-domed orbital ring framed by starfields and distant worlds.",
        "difficulty": "hard",
        "atmosphere": "orbital-space",
        "primary_color": "#818cf8",
        "secondary_color": "#22d3ee",
        "track_length_m": 1450,
        "unlock_level": 1,
        "order_index": 6,
    },
    {
        "id": "racing-circuit",
        "name": "Pro Racing Circuit",
        "tagline": "Grand Prix floodlit stadium track",
        "description": "Compete on a FIA-inspired championship circuit lined with packed grandstands, red-and-white kerbs, sponsor gantries, and stadium towers.",
        "difficulty": "medium",
        "atmosphere": "twilight-circuit",
        "primary_color": "#ef4444",
        "secondary_color": "#e2e8f0",
        "track_length_m": 1500,
        "unlock_level": 1,
        "order_index": 7,
    },
]

VEHICLES = [
    {
        "id": "vx-gt",
        "name": "Apex VX-GT",
        "category": "sports",
        "tagline": "Balanced rear-drive grand tourer",
        "top_speed_label": "312 km/h",
        "handling_score": 86,
        "accel_score": 82,
        "default_color": "#38bdf8",
        "default_accent": "#f43f5e",
        "unlock_level": 1,
        "unlock_xp": 0,
        "order_index": 1,
    },
    {
        "id": "strada-coupe",
        "name": "Strada RS Coupe",
        "category": "sports",
        "tagline": "Razor-sharp twin-turbo track coupe",
        "top_speed_label": "324 km/h",
        "handling_score": 88,
        "accel_score": 85,
        "default_color": "#ef4444",
        "default_accent": "#f8fafc",
        "unlock_level": 1,
        "unlock_xp": 0,
        "order_index": 2,
    },
    {
        "id": "pulse-bike",
        "name": "Pulse R1 Moto",
        "category": "motorcycle",
        "tagline": "Featherweight superbike with instant lean",
        "top_speed_label": "335 km/h",
        "handling_score": 95,
        "accel_score": 94,
        "default_color": "#10b981",
        "default_accent": "#0f172a",
        "unlock_level": 1,
        "unlock_xp": 0,
        "order_index": 3,
    },
    {
        "id": "valkyrie-x",
        "name": "Valkyrie X9",
        "category": "supercar",
        "tagline": "Low-slung carbon hyper-wedge",
        "top_speed_label": "368 km/h",
        "handling_score": 91,
        "accel_score": 93,
        "default_color": "#f59e0b",
        "default_accent": "#0f172a",
        "unlock_level": 2,
        "unlock_xp": 250,
        "order_index": 4,
    },
    {
        "id": "gp-formula",
        "name": "Monza Formula Zero",
        "category": "racecar",
        "tagline": "Open-wheel downforce prototype",
        "top_speed_label": "372 km/h",
        "handling_score": 99,
        "accel_score": 96,
        "default_color": "#e2e8f0",
        "default_accent": "#ef4444",
        "unlock_level": 3,
        "unlock_xp": 650,
        "order_index": 5,
    },
    {
        "id": "hyperion-ev",
        "name": "Hyperion Mag-EV",
        "category": "futuristic",
        "tagline": "Magnetic induction interceptor",
        "top_speed_label": "410 km/h",
        "handling_score": 93,
        "accel_score": 99,
        "default_color": "#818cf8",
        "default_accent": "#22d3ee",
        "unlock_level": 4,
        "unlock_xp": 1100,
        "order_index": 6,
    },
    {
        "id": "tron-moto",
        "name": "Vector Lightcycle",
        "category": "motorcycle",
        "tagline": "Hubless photon trail bike",
        "top_speed_label": "390 km/h",
        "handling_score": 97,
        "accel_score": 98,
        "default_color": "#00e5ff",
        "default_accent": "#ff2e93",
        "unlock_level": 5,
        "unlock_xp": 1700,
        "order_index": 7,
    },
    {
        "id": "lemans-proto",
        "name": "Solstice LMP-1",
        "category": "racecar",
        "tagline": "Endurance night-sprint prototype",
        "top_speed_label": "356 km/h",
        "handling_score": 96,
        "accel_score": 92,
        "default_color": "#f43f5e",
        "default_accent": "#fbbf24",
        "unlock_level": 6,
        "unlock_xp": 2400,
        "order_index": 8,
    },
]

ACHIEVEMENTS = [
    {"id": "first-race", "title": "First Launch", "description": "Complete your first race on any track.", "icon": "Flag", "category": "milestone", "xp_reward": 100, "threshold_type": "races", "threshold_value": 1},
    {"id": "ten-races", "title": "Grid Regular", "description": "Finish 10 total races.", "icon": "Trophy", "category": "milestone", "xp_reward": 250, "threshold_type": "races", "threshold_value": 10},
    {"id": "wpm-50", "title": "Cruising Speed", "description": "Reach 50 WPM in a single race.", "icon": "Gauge", "category": "speed", "xp_reward": 120, "threshold_type": "best_wpm", "threshold_value": 50},
    {"id": "wpm-80", "title": "Redline Driver", "description": "Reach 80 WPM in a single race.", "icon": "Zap", "category": "speed", "xp_reward": 250, "threshold_type": "best_wpm", "threshold_value": 80},
    {"id": "wpm-100", "title": "Apex Century", "description": "Break the 100 WPM barrier.", "icon": "Flame", "category": "speed", "xp_reward": 450, "threshold_type": "best_wpm", "threshold_value": 100},
    {"id": "perfect-acc", "title": "Laser Precision", "description": "Finish a race with 100% accuracy.", "icon": "Target", "category": "accuracy", "xp_reward": 300, "threshold_type": "accuracy", "threshold_value": 100},
    {"id": "first-win", "title": "Checkered Flag", "description": "Win a competitive race against opponents.", "icon": "Crown", "category": "competitive", "xp_reward": 200, "threshold_type": "wins", "threshold_value": 1},
    {"id": "streak-3", "title": "Warm Tires", "description": "Maintain a 3-day typing streak.", "icon": "Calendar", "category": "consistency", "xp_reward": 180, "threshold_type": "streak", "threshold_value": 3},
    {"id": "words-500", "title": "Marathon Pace", "description": "Type 500 cumulative words.", "icon": "BookOpen", "category": "milestone", "xp_reward": 220, "threshold_type": "words", "threshold_value": 500},
]

RIVALS = [
    ("kaelen_v", "Kaelen Vance", "nova", "#38bdf8", "valkyrie-x", 118.4, 98.2, 42, 21, 9, 4800),
    ("sora_drift", "Sora Takahashi", "sakura", "#f43f5e", "gp-formula", 109.7, 97.6, 36, 15, 8, 3950),
    ("mira_pulse", "Mira Solis", "pulse", "#10b981", "hyperion-ev", 101.2, 99.1, 29, 12, 7, 3200),
    ("jax_nitro", "Jax Mercer", "bolt", "#f59e0b", "strada-coupe", 94.5, 95.8, 25, 8, 6, 2600),
    ("nova_key", "Aria Chen", "orbit", "#818cf8", "tron-moto", 88.3, 96.4, 19, 5, 5, 1950),
    ("dante_gt", "Dante Rossi", "apex", "#ef4444", "vx-gt", 79.6, 94.9, 14, 3, 4, 1300),
]


def seed_database(db: Session) -> None:
    for data in MAPS:
        if not db.query(MapInfo).filter(MapInfo.id == data["id"]).first():
            db.add(MapInfo(**data))
    for data in VEHICLES:
        if not db.query(VehicleInfo).filter(VehicleInfo.id == data["id"]).first():
            db.add(VehicleInfo(**data))
    for data in ACHIEVEMENTS:
        if not db.query(Achievement).filter(Achievement.id == data["id"]).first():
            db.add(Achievement(**data))
    db.commit()

    # Seed realistic rival accounts once so leaderboards, matchmaking, and friends search work immediately
    bot_pw = hash_password(uuid.uuid4().hex)
    now = datetime.now(timezone.utc)
    created_rivals = []
    for username, display_name, avatar, color, vehicle, best_wpm, acc, races, wins, level, xp in RIVALS:
        user = db.query(User).filter(User.username == username).first()
        if not user:
            user = User(
                username=username,
                email=f"{username}@rivals.typeverse.local",
                password_hash=bot_pw,
                is_bot=True,
                last_seen=now,
            )
            db.add(user)
            db.flush()
            db.add(UserProfile(
                user_id=user.id,
                display_name=display_name,
                avatar=avatar,
                avatar_color=color,
                bio=f"Pro circuit rival averaging {round(best_wpm * 0.88, 1)} WPM.",
                level=level,
                xp=xp,
                total_races=races,
                wins=wins,
                best_wpm=best_wpm,
                avg_wpm=round(best_wpm * 0.89, 1),
                avg_accuracy=acc,
                total_words=races * 48,
                total_time_seconds=races * 52,
                daily_streak=max(2, level // 2),
                selected_vehicle_id=vehicle,
                vehicle_color=color,
                unlocked_vehicles=[v["id"] for v in VEHICLES],
            ))
            db.add(UserSettings(user_id=user.id))

            # Add 3 recent results for weekly/monthly leaderboards
            for days_ago in (1, 4, 12):
                sess_id = str(uuid.uuid4())
                map_id = MAPS[(races + days_ago) % len(MAPS)]["id"]
                db.add(RaceSession(
                    id=sess_id,
                    mode="public",
                    map_id=map_id,
                    difficulty="medium",
                    content_mode="sentences",
                    duration_seconds=60,
                    passage_text="Telemetry rival benchmark session.",
                    created_by=user.id,
                    created_at=now - timedelta(days=days_ago),
                ))
                wpm_val = round(best_wpm - days_ago * 1.4, 1)
                db.add(RaceResult(
                    session_id=sess_id,
                    user_id=user.id,
                    mode="public",
                    map_id=map_id,
                    vehicle_id=vehicle,
                    wpm=wpm_val,
                    raw_wpm=round(wpm_val + 3.2, 1),
                    accuracy=round(max(92.0, acc - days_ago * 0.2), 1),
                    correct_chars=int(wpm_val * 5),
                    incorrect_chars=6,
                    total_chars=int(wpm_val * 5) + 6,
                    words_typed=int(wpm_val),
                    duration_seconds=60.0,
                    position=1 if days_ago == 1 else 2,
                    total_players=4,
                    xp_earned=180,
                    is_personal_best=(days_ago == 1),
                    created_at=now - timedelta(days=days_ago),
                ))
            created_rivals.append(user)
    db.commit()

    # Create a friendly demo account only in non-production environments when explicitly enabled & configured
    app_settings = get_settings()
    if app_settings.is_production or not app_settings.ENABLE_DEMO_USER or not app_settings.DEMO_USER_PASSWORD:
        return
    demo = db.query(User).filter(User.username == "pilot_demo").first()
    if not demo:
        demo = User(
            username="pilot_demo",
            email="demo@typeverse.gg",
            password_hash=hash_password(app_settings.DEMO_USER_PASSWORD),
            is_bot=False,
            last_seen=now,
        )
        db.add(demo)
        db.flush()
        db.add(UserProfile(
            user_id=demo.id,
            display_name="Demo Pilot",
            avatar="apex",
            avatar_color="#38bdf8",
            bio="Ready to race across every circuit in TYPEVERSE.",
            level=2,
            xp=380,
            total_races=4,
            wins=2,
            best_wpm=84.2,
            avg_wpm=76.5,
            avg_accuracy=96.8,
            total_words=192,
            total_time_seconds=210,
            daily_streak=3,
            last_race_date=now.date().isoformat(),
            selected_map_id="neon-cyber-city",
            selected_vehicle_id="vx-gt",
            vehicle_color="#38bdf8",
            unlocked_vehicles=["vx-gt", "strada-coupe", "pulse-bike", "valkyrie-x"],
        ))
        db.add(UserSettings(user_id=demo.id))
        # Seed 4 recent race sessions so charts render immediately for demo user
        history_points = [
            (6, "mountain-highway", 66.4, 94.5, 2, 4),
            (4, "desert-racing", 72.8, 96.2, 1, 2),
            (2, "tokyo-night", 79.5, 97.4, 1, 3),
            (0, "neon-cyber-city", 84.2, 98.6, 1, 4),
        ]
        for days_ago, map_id, wpm_val, acc, pos, total_p in history_points:
            sess_id = str(uuid.uuid4())
            ts = now - timedelta(days=days_ago, hours=2)
            db.add(RaceSession(
                id=sess_id,
                mode="solo" if days_ago % 2 == 0 else "public",
                map_id=map_id,
                difficulty="medium",
                content_mode="sentences",
                duration_seconds=45,
                passage_text="Historical telemetry session.",
                created_by=demo.id,
                created_at=ts,
            ))
            db.add(RaceResult(
                session_id=sess_id,
                user_id=demo.id,
                mode="solo" if days_ago % 2 == 0 else "public",
                map_id=map_id,
                vehicle_id="vx-gt",
                wpm=wpm_val,
                raw_wpm=round(wpm_val + 4.1, 1),
                accuracy=acc,
                correct_chars=int(wpm_val * 3.75),
                incorrect_chars=max(2, int((100 - acc) * 1.4)),
                total_chars=int(wpm_val * 3.75) + max(2, int((100 - acc) * 1.4)),
                words_typed=int(wpm_val * 0.75),
                duration_seconds=45.0,
                position=pos,
                total_players=total_p,
                xp_earned=95,
                is_personal_best=(days_ago == 0),
                error_map={"q": 2, "p": 3, "z": 1, "x": 2},
                created_at=ts,
            ))
        # Add 2 seeded friends so Friends tab feels alive for demo user
        for rival_username in ("sora_drift", "mira_pulse"):
            r = db.query(User).filter(User.username == rival_username).first()
            if r:
                db.add(Friendship(user_id=demo.id, friend_id=r.id))
                db.add(Friendship(user_id=r.id, friend_id=demo.id))
        db.commit()
