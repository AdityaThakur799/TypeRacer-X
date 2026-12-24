"""Tests for user registration, login, trimming, and clear conflict/validation errors."""
import os
import shutil
import sys
import tempfile
import unittest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


class TestAuthFlows(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.mkdtemp(prefix="tr_auth_test_")
        db_path = os.path.join(self.tmp_dir, "auth_test.db").replace("\\", "/")
        self.prev_db = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        os.environ["APP_ENV"] = "development"

        for mod in list(sys.modules.keys()):
            if mod == "app" or mod.startswith("app."):
                del sys.modules[mod]

        from fastapi.testclient import TestClient
        from app.main import app

        self.client_cm = TestClient(app)
        self.client = self.client_cm.__enter__()

    def tearDown(self):
        self.client_cm.__exit__(None, None, None)
        if self.prev_db is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = self.prev_db
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_register_trims_whitespace_and_empty_display_name(self):
        r = self.client.post(
            "/api/auth/register",
            json={
                "username": "  Speed_Pilot  ",
                "email": "  SpeedPilot@Example.COM  ",
                "password": "StrongPassword123",
                "display_name": "   ",
            },
        )
        self.assertEqual(r.status_code, 201, r.text)
        data = r.json()
        self.assertIn("access_token", data)
        self.assertEqual(data["user"]["username"], "speed_pilot")
        self.assertEqual(data["user"]["email"], "speedpilot@example.com")
        self.assertEqual(data["user"]["profile"]["display_name"], "Speed_Pilot")

        # Login with uppercase username & spaces
        l1 = self.client.post(
            "/api/auth/login",
            json={"identifier": "  SPEED_PILOT ", "password": "StrongPassword123"},
        )
        self.assertEqual(l1.status_code, 200, l1.text)
        self.assertIn("access_token", l1.json())

        # Login with email
        l2 = self.client.post(
            "/api/auth/login",
            json={"identifier": "speedpilot@example.com", "password": "StrongPassword123"},
        )
        self.assertEqual(l2.status_code, 200, l2.text)

    def test_distinct_conflict_messages_for_username_and_email(self):
        r1 = self.client.post(
            "/api/auth/register",
            json={"username": "alpha_user", "email": "alpha@example.com", "password": "Password123"},
        )
        self.assertEqual(r1.status_code, 201)

        dup_user = self.client.post(
            "/api/auth/register",
            json={"username": "ALPHA_USER", "email": "other@example.com", "password": "Password123"},
        )
        self.assertEqual(dup_user.status_code, 409)
        self.assertIn("username", dup_user.json()["detail"].lower())

        dup_email = self.client.post(
            "/api/auth/register",
            json={"username": "beta_user", "email": "ALPHA@example.com", "password": "Password123"},
        )
        self.assertEqual(dup_email.status_code, 409)
        self.assertIn("email", dup_email.json()["detail"].lower())

    def test_validation_rejects_bad_username_and_short_password(self):
        bad_user = self.client.post(
            "/api/auth/register",
            json={"username": "bad name", "email": "b@example.com", "password": "Password123"},
        )
        self.assertEqual(bad_user.status_code, 422)

        short_pw = self.client.post(
            "/api/auth/register",
            json={"username": "good_user", "email": "g@example.com", "password": "123"},
        )
        self.assertEqual(short_pw.status_code, 422)


if __name__ == "__main__":
    unittest.main()
