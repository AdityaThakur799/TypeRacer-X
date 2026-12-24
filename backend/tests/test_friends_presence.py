"""Tests for live friend ONLINE/OFFLINE presence and race invite notifications."""
import os
import shutil
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


class TestFriendsPresenceAndInvites(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.mkdtemp(prefix="tr_friends_test_")
        db_path = os.path.join(self.tmp_dir, "friends_test.db").replace("\\", "/")
        self.prev_db = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        os.environ["APP_ENV"] = "development"

        for mod in list(sys.modules.keys()):
            if mod == "app" or mod.startswith("app."):
                del sys.modules[mod]

        from fastapi.testclient import TestClient
        from app.database import SessionLocal
        from app.main import app
        from app.models import User

        self.SessionLocal = SessionLocal
        self.User = User
        self.client_cm = TestClient(app)
        self.client = self.client_cm.__enter__()

    def tearDown(self):
        self.client_cm.__exit__(None, None, None)
        if self.prev_db is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = self.prev_db
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_presence_online_and_race_invite_lifecycle(self):
        r1 = self.client.post(
            "/api/auth/register",
            json={"username": "aditya_r", "email": "aditya@example.com", "password": "Password123", "display_name": "Aditya"},
        )
        r2 = self.client.post(
            "/api/auth/register",
            json={"username": "vishal_r", "email": "vishal@example.com", "password": "Password123", "display_name": "Vishal"},
        )
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 201)
        t1, u1 = r1.json()["access_token"], r1.json()["user"]
        t2, u2 = r2.json()["access_token"], r2.json()["user"]
        h1 = {"Authorization": f"Bearer {t1}"}
        h2 = {"Authorization": f"Bearer {t2}"}

        # Connect as friends
        req = self.client.post("/api/friends/request", json={"username": "vishal_r"}, headers=h1)
        self.assertEqual(req.status_code, 200)
        incoming = self.client.get("/api/friends", headers=h2).json()["incoming_requests"]
        self.assertEqual(len(incoming), 1)
        self.assertEqual(
            self.client.post(f"/api/friends/requests/{incoming[0]['id']}/respond", json={"action": "accept"}, headers=h2).status_code,
            200,
        )

        # Force Vishal's last_seen to 10 minutes ago and clear in-memory presence
        from app.redis_store import state_store
        state_store._presence.pop(u2["id"], None)
        db = self.SessionLocal()
        try:
            u = db.query(self.User).filter(self.User.id == u2["id"]).first()
            u.last_seen = datetime.now(timezone.utc) - timedelta(minutes=10)
            db.commit()
        finally:
            db.close()

        f_off = self.client.get("/api/friends", headers=h1).json()["friends"]
        self.assertFalse(f_off[0]["online"])

        # Vishal sends heartbeat -> immediately shows ONLINE to Aditya!
        hb = self.client.post("/api/friends/heartbeat", headers=h2)
        self.assertEqual(hb.status_code, 200)
        self.assertTrue(hb.json()["online"])
        f_on = self.client.get("/api/friends", headers=h1).json()["friends"]
        self.assertTrue(f_on[0]["online"])

        # Aditya clicks Invite to Race -> creates room & queues notification for Vishal
        inv_res = self.client.post(f"/api/friends/{u2['id']}/invite", json={}, headers=h1)
        self.assertEqual(inv_res.status_code, 200, inv_res.text)
        room_code = inv_res.json()["room"]["code"]
        invite_id = inv_res.json()["invite"]["id"]

        # Vishal receives invite notification on next heartbeat
        hb2 = self.client.post("/api/friends/heartbeat", headers=h2).json()
        self.assertEqual(len(hb2["invites"]), 1)
        self.assertEqual(hb2["invites"][0]["room_code"], room_code)
        self.assertEqual(hb2["invites"][0]["from_display_name"], "Aditya")

        # Vishal joins the room & dismisses invite
        self.assertEqual(self.client.post("/api/rooms/join", json={"code": room_code}, headers=h2).status_code, 200)
        self.assertEqual(self.client.post(f"/api/friends/invites/{invite_id}/dismiss", headers=h2).status_code, 200)
        self.assertEqual(self.client.get("/api/friends/invites", headers=h2).json()["invites"], [])


if __name__ == "__main__":
    unittest.main()
