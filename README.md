# TypeRacer X — 3D Multiplayer Typing Racing Game

A full-stack 3D competitive typing racing game combining a Monkeytype-inspired strict typing engine, Nitro Type-style real-time multiplayer racing, and seven distinct procedural Three.js environments.

## Features

- **7 Distinct 3D Racing Worlds**: Neon Cyber City, Mountain Highway, Desert Racing, Forest Road, Tokyo Night, Space Station, and Pro Racing Circuit — each with custom lighting, horizon landmarks, atmosphere, props, and ambient synth beds.
- **8 Procedural 3D Vehicles**: Sports cars, supercars, Formula Zero open-wheel racer, endurance LMP-1, futuristic magnetic EV, superbike, and hubless lightcycle with rotating 3D showroom turntable, custom paint swatches, and level-based unlocks.
- **Strict Typing Engine**: Net WPM, Raw WPM, live accuracy, mistake counter, sliding text window, customizable caret styles (`bar`, `block`, `underline`), `Tab+Enter` quick restart, and 8 content modes (Sentences, Random Words, Vocabulary, Quotes, Code Snippets, Tech Interview, Weak-Key Drill, Custom Text). Incorrect keystrokes hold vehicle position until corrected.
- **Multiplayer & Matchmaking**: Real-time WebSocket rooms (2–8 players) with private shareable room codes, ready/unready states, host start controls, synchronized passages, and instant Public Quick Matchmaking.
- **Progression & Social**: JWT authentication with bcrypt password hashing, XP/level system, daily typing streaks, achievements, daily challenges, friends search/requests/online status, and Global / Weekly / Monthly / Friends leaderboards.
- **Analytics & Settings**: WPM progression charts, daily activity graphs, key-level error heatmaps, Web Audio procedural sound mixer (engine RPM, mechanical clicks, error buzz, countdown, finish fanfare, ambient music), graphics & camera controls persisted to database.

## Quick Start (Local Development)

The backend uses SQLite + an automatic in-memory Redis fallback out of the box when `DATABASE_URL` / `REDIS_URL` are unset, so you can launch immediately with zero external services.

### 1. Backend (FastAPI + WebSockets)
```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + TypeScript + Three.js + Tailwind)
```powershell
cd frontend
npm install
npm run dev
```

- Register a new account or click **Continue without login** with a nickname. *(For local dev, demo account credentials can be configured in `backend/.env` via `DEMO_USER_PASSWORD`.)*

Or run `.\start-dev.ps1` to launch both servers in separate windows.

## Production Deployment (Docker Compose: MySQL 8 + Redis 7 + FastAPI + Nginx)

```bash
docker compose up --build -d
```

- Frontend: `http://localhost`
- Backend API: `http://localhost:8000/api/health`
- API Docs: `http://localhost:8000/docs`

## Project Structure

```
typeverse/
├── docker-compose.yml
├── start-dev.ps1
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py              # FastAPI app + WebSocket /ws/rooms/{code}
│       ├── models.py            # SQLAlchemy schema (13 relational tables)
│       ├── routers/             # auth, users, catalog, races, rooms, friends, leaderboard, stats, settings
│       ├── services/            # text_generator, progression
│       └── ws/manager.py        # Room broadcast & AI rival simulation
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    └── src/
        ├── components/three/    # VehicleMesh, MapEnvironment, RaceScene, VehicleShowcase, MapPreviewScene
        ├── components/ui/       # RaceArena, ResultsModal, AvatarBadge
        ├── pages/               # AuthScreen, HomeDashboard, PlayHub, MultiplayerPage, PracticePage, LeaderboardPage, StatisticsPage, FriendsPage, SettingsPage
        ├── context/AuthContext.tsx
        └── lib/                 # api.ts, audio.ts (Web Audio engine)
```
