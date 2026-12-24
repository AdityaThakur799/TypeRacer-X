"""Tests for authoritative server-side multiplayer ranking by net WPM then accuracy."""
import os
import shutil
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.services.ranking import (
    compute_accuracy,
    compute_wpm,
    recalculate_ranks,
    validate_progress_payload,
)


def make_p(
    user_id,
    *,
    finished=False,
    finish_time_seconds=None,
    correct_chars=0,
    incorrect_chars=0,
    accuracy=100.0,
    wpm=0.0,
    progress=0.0,
    position=99,
    disconnected=False,
    rank_locked=False,
):
    return SimpleNamespace(
        user_id=user_id,
        finished=finished,
        finish_time_seconds=finish_time_seconds,
        correct_chars=correct_chars,
        incorrect_chars=incorrect_chars,
        accuracy=accuracy,
        wpm=wpm,
        progress=progress,
        position=position,
        disconnected=disconnected,
        rank_locked=rank_locked,
    )


class TestMultiplayerRanking(unittest.TestCase):
    def test_wpm_and_accuracy_formula(self):
        self.assertEqual(compute_wpm(100, 30.0), 40.0)
        self.assertEqual(compute_wpm(0, 30.0), 0.0)
        self.assertEqual(compute_accuracy(95, 5), 95.0)
        self.assertEqual(compute_accuracy(0, 0), 100.0)

    def test_ranks_by_net_wpm_highest_first_ignoring_finish_time(self):
        # Player 2 finished slightly later, but has higher net WPM -> Rank 1!
        p1 = make_p(1, finished=True, finish_time_seconds=12.0, wpm=62.0, accuracy=95.0, correct_chars=62)
        p2 = make_p(2, finished=True, finish_time_seconds=14.0, wpm=84.5, accuracy=98.0, correct_chars=98)
        p3 = make_p(3, finished=True, finish_time_seconds=11.0, wpm=48.0, accuracy=90.0, correct_chars=44)

        ordered = recalculate_ranks([p3, p1, p2])
        self.assertEqual([p.user_id for p in ordered], [2, 1, 3])
        self.assertEqual([p.position for p in ordered], [1, 2, 3])

    def test_tie_on_net_wpm_breaks_by_higher_accuracy(self):
        p1 = make_p(1, finished=True, wpm=70.0, accuracy=91.5, correct_chars=70)
        p2 = make_p(2, finished=True, wpm=70.0, accuracy=97.2, correct_chars=70)
        p3 = make_p(3, finished=True, wpm=70.0, accuracy=94.0, correct_chars=70)

        ordered = recalculate_ranks([p1, p2, p3])
        self.assertEqual([p.user_id for p in ordered], [2, 3, 1])
        self.assertEqual([p.position for p in ordered], [1, 2, 3])

    def test_disconnected_player_marked_left_and_placed_last_even_with_higher_wpm(self):
        p1 = make_p(1, finished=True, wpm=55.0, accuracy=96.0, correct_chars=55)
        p2 = make_p(2, finished=True, wpm=35.0, accuracy=88.0, correct_chars=35)
        p3_left = make_p(3, finished=False, wpm=95.0, accuracy=99.0, correct_chars=95, disconnected=True)

        ordered = recalculate_ranks([p3_left, p2, p1])
        self.assertEqual([p.user_id for p in ordered], [1, 2, 3])
        self.assertTrue(p3_left.disconnected)
        self.assertEqual(p3_left.position, 3)

    def test_mistakes_never_reset_score_to_zero_and_timer_final_allowed(self):
        # Player typed 60 chars at timer end with 45 correct and 15 mistakes
        ok, err, stats = validate_progress_payload(
            {
                "correct_chars": 45,
                "incorrect_chars": 15,
                "typed_chars": 60,
                "final": True,
                "finished": True,
                "reason": "timer",
            },
            passage_len=200,
            server_elapsed=60.0,
            max_duration_seconds=60,
        )
        self.assertTrue(ok)
        self.assertIsNone(err)
        self.assertEqual(stats["correct_chars"], 45)
        self.assertEqual(stats["incorrect_chars"], 15)
        self.assertEqual(stats["wpm"], 9.0)  # (45 / 5) / 1.0 min
        self.assertGreater(stats["wpm"], 0.0)
        self.assertEqual(stats["accuracy"], 75.0)
        self.assertTrue(stats["finished"])

    def test_reject_impossible_progress_payloads(self):
        ok, err, _ = validate_progress_payload({"correct_chars": 150, "incorrect_chars": 0, "typed_chars": 150}, 100, 15.0)
        self.assertFalse(ok)
        self.assertIn("exceeds", err.lower())

        ok, err, _ = validate_progress_payload({"correct_chars": -5, "incorrect_chars": 0}, 100, 10.0)
        self.assertFalse(ok)
        self.assertIn("negative", err.lower())

        ok, _, _ = validate_progress_payload({"correct_chars": float("inf"), "incorrect_chars": 0}, 100, 10.0)
        self.assertFalse(ok)

        ok, err, _ = validate_progress_payload({"correct_chars": 100, "incorrect_chars": 0, "typed_chars": 100, "finished": True}, 100, 2.0)
        self.assertFalse(ok)
        self.assertIn("impossible wpm", err.lower())

    def test_websocket_three_players_different_wpm_mistakes_and_single_final_ranking(self):
        tmp_dir = tempfile.mkdtemp(prefix="tr_rank_test_")
        db_path = os.path.join(tmp_dir, "rank_test.db").replace("\\", "/")
        prev_db = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        os.environ["APP_ENV"] = "development"

        try:
            for mod in list(sys.modules.keys()):
                if mod == "app" or mod.startswith("app."):
                    del sys.modules[mod]

            from fastapi.testclient import TestClient
            from app.database import SessionLocal
            from app.main import app
            from app.models import GameRoom

            def drain_until(ws, pred, max_msgs=50):
                for _ in range(max_msgs):
                    m = ws.receive_json()
                    if pred(m):
                        return m
                raise AssertionError("Expected WebSocket message not received")

            with TestClient(app) as client:
                guests = []
                for name in ("Alice", "Bob", "Cara"):
                    r = client.post("/api/auth/guest", json={"nickname": name})
                    self.assertEqual(r.status_code, 201)
                    guests.append((r.json()["access_token"], r.json()["user"]))

                (t1, u1), (t2, u2), (t3, u3) = guests
                h1 = {"Authorization": f"Bearer {t1}"}
                h2 = {"Authorization": f"Bearer {t2}"}
                h3 = {"Authorization": f"Bearer {t3}"}

                cr = client.post(
                    "/api/rooms/create",
                    json={
                        "map_id": "neon-cyber-city",
                        "max_players": 8,
                        "difficulty": "medium",
                        "content_mode": "sentences",
                        "duration_seconds": 60,
                        "word_limit": 0,
                    },
                    headers=h1,
                )
                self.assertEqual(cr.status_code, 201)
                code = cr.json()["room"]["code"]
                passage_len = len(cr.json()["room"]["passage_text"])
                self.assertEqual(client.post("/api/rooms/join", json={"code": code}, headers=h2).status_code, 200)
                self.assertEqual(client.post("/api/rooms/join", json={"code": code}, headers=h3).status_code, 200)

                # Simulate timer end (started 60s ago) so all 3 submit final timer stats
                db = SessionLocal()
                try:
                    room = db.query(GameRoom).filter(GameRoom.code == code).first()
                    room.status = "racing"
                    room.started_at = datetime.now(timezone.utc) - timedelta(seconds=60)
                    db.commit()
                finally:
                    db.close()

                c1 = min(passage_len, 180)  # Alice: 36 WPM, 12 mistakes -> 93.8% acc (Rank 2)
                c2 = min(passage_len, 220)  # Bob:   44 WPM, 4 mistakes  -> 98.2% acc (Rank 1 - Victory!)
                c3 = min(passage_len, 140)  # Cara:  28 WPM, 25 mistakes -> 84.8% acc (Rank 3)

                with client.websocket_connect(f"/ws/rooms/{code}?token={t1}") as ws1, \
                     client.websocket_connect(f"/ws/rooms/{code}?token={t2}") as ws2, \
                     client.websocket_connect(f"/ws/rooms/{code}?token={t3}") as ws3:
                    # Wait for connect sync messages
                    drain_until(ws1, lambda m: m.get("type") == "race_start")
                    drain_until(ws2, lambda m: m.get("type") == "race_start")
                    drain_until(ws3, lambda m: m.get("type") == "race_start")

                    # Alice & Bob send final stats (with mistakes!) — server MUST wait for Cara!
                    ws1.send_json({"type": "progress", "correct_chars": c1, "incorrect_chars": 12, "typed_chars": c1, "final": True, "finished": True, "reason": "timer"})
                    ws2.send_json({"type": "progress", "correct_chars": c2, "incorrect_chars": 4, "typed_chars": c2, "final": True, "finished": True, "reason": "timer"})

                    upd = drain_until(
                        ws1,
                        lambda m: m.get("type") == "room_update"
                        and sum(1 for p in m["room"]["participants"] if p["finished"]) == 2,
                    )
                    self.assertEqual(upd["room"]["status"], "racing")  # Still waiting for Cara!

                    # Cara sends final stats with 25 mistakes (score MUST NOT be reset to 0!)
                    ws3.send_json({"type": "progress", "correct_chars": c3, "incorrect_chars": 25, "typed_chars": c3, "final": True, "finished": True, "reason": "timer"})

                    # ALL 3 players receive the EXACT same authoritative race_finished ranking!
                    fin1 = drain_until(ws1, lambda m: m.get("type") == "race_finished")
                    fin2 = drain_until(ws2, lambda m: m.get("type") == "race_finished")
                    fin3 = drain_until(ws3, lambda m: m.get("type") == "race_finished")

                    order1 = [(p["user_id"], p["position"], p["wpm"], p["accuracy"]) for p in fin1["room"]["participants"]]
                    order2 = [(p["user_id"], p["position"], p["wpm"], p["accuracy"]) for p in fin2["room"]["participants"]]
                    order3 = [(p["user_id"], p["position"], p["wpm"], p["accuracy"]) for p in fin3["room"]["participants"]]

                    self.assertEqual(order1, order2)
                    self.assertEqual(order2, order3)
                    # Bob (Rank 1) > Alice (Rank 2) > Cara (Rank 3), none reset to 0!
                    self.assertEqual([x[0] for x in order1], [u2["id"], u1["id"], u3["id"]])
                    self.assertEqual([x[1] for x in order1], [1, 2, 3])
                    self.assertTrue(all(x[2] > 0 for x in order1))

                # Also test HTTP /final fallback with late grace: simulate room finalized while Cara had NOT submitted yet
                cr2 = client.post(
                    "/api/rooms/create",
                    json={
                        "map_id": "neon-cyber-city",
                        "max_players": 8,
                        "difficulty": "medium",
                        "content_mode": "sentences",
                        "duration_seconds": 60,
                        "word_limit": 0,
                    },
                    headers=h1,
                )
                code2 = cr2.json()["room"]["code"]
                plen2 = len(cr2.json()["room"]["passage_text"])
                self.assertEqual(client.post("/api/rooms/join", json={"code": code2}, headers=h2).status_code, 200)
                self.assertEqual(client.post("/api/rooms/join", json={"code": code2}, headers=h3).status_code, 200)
                db = SessionLocal()
                try:
                    room2 = db.query(GameRoom).filter(GameRoom.code == code2).first()
                    room2.status = "finished"
                    room2.started_at = datetime.now(timezone.utc) - timedelta(seconds=60)
                    room2.finished_at = datetime.now(timezone.utc) - timedelta(seconds=1)
                    db.commit()
                finally:
                    db.close()

                # Cara submits late via HTTP /final within the 8s grace window -> accepted & ranked!
                rf_a = client.post(
                    f"/api/rooms/{code2}/final",
                    json={"correct_chars": min(plen2, 160), "incorrect_chars": 8, "typed_chars": min(plen2, 160), "reason": "timer"},
                    headers=h1,
                )
                rf_c = client.post(
                    f"/api/rooms/{code2}/final",
                    json={"correct_chars": min(plen2, 210), "incorrect_chars": 2, "typed_chars": min(plen2, 210), "reason": "timer"},
                    headers=h3,
                )
                self.assertEqual(rf_a.status_code, 200)
                self.assertEqual(rf_c.status_code, 200)
                self.assertTrue(rf_c.json()["accepted"])
                # GET /rooms/code/{code2} returns identical authoritative table (Cara P1 > Alice P2 > Bob P3)
                final_room = client.get(f"/api/rooms/code/{code2}").json()["room"]["participants"]
                self.assertEqual([p["user_id"] for p in final_room], [u3["id"], u1["id"], u2["id"]])
                self.assertEqual([p["position"] for p in final_room], [1, 2, 3])
                self.assertGreater(final_room[0]["wpm"], final_room[1]["wpm"])
        finally:
            if prev_db is None:
                os.environ.pop("DATABASE_URL", None)
            else:
                os.environ["DATABASE_URL"] = prev_db
            shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
