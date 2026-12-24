"""Tests for authoritative server-side multiplayer ranking rules."""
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
        # (100 correct chars / 5) / (30 / 60 min) = 20 words / 0.5 min = 40.0 WPM
        self.assertEqual(compute_wpm(100, 30.0), 40.0)
        self.assertEqual(compute_wpm(0, 30.0), 0.0)
        self.assertEqual(compute_accuracy(95, 5), 95.0)
        self.assertEqual(compute_accuracy(0, 0), 100.0)

    def test_normal_three_player_finish_and_rank_lock(self):
        p1 = make_p(1, finished=True, finish_time_seconds=12.34, correct_chars=120, accuracy=96.0, wpm=116.7, position=1, rank_locked=True)
        p2 = make_p(2, finished=True, finish_time_seconds=15.00, correct_chars=120, accuracy=99.0, wpm=96.0)
        p3 = make_p(3, finished=True, finish_time_seconds=18.25, correct_chars=120, accuracy=100.0, wpm=78.9)

        ordered = recalculate_ranks([p3, p1, p2])
        self.assertEqual([p.user_id for p in ordered], [1, 2, 3])
        self.assertEqual([p.position for p in ordered], [1, 2, 3])
        self.assertTrue(all(p.rank_locked for p in ordered))

        # Re-running after an unfinished player updates never changes finished players' ranks
        p4_extra = make_p(4, finished=False, correct_chars=90, accuracy=100.0, progress=75.0)
        ordered_later = recalculate_ranks([p4_extra, p3, p2, p1])
        self.assertEqual([p.user_id for p in ordered_later], [1, 2, 3, 4])
        self.assertEqual((p1.position, p2.position, p3.position), (1, 2, 3))

    def test_tie_on_finish_time_breaks_by_accuracy_then_wpm(self):
        # Equal time 14.50s: user 2 has higher accuracy (98.0 > 95.0) -> Rank 1
        # Between user 1 and user 3 (both 95.0% acc): user 3 has higher WPM (110 > 105) -> Rank 2
        p1 = make_p(1, finished=True, finish_time_seconds=14.50, accuracy=95.0, wpm=105.0)
        p2 = make_p(2, finished=True, finish_time_seconds=14.50, accuracy=98.0, wpm=99.0)
        p3 = make_p(3, finished=True, finish_time_seconds=14.50, accuracy=95.0, wpm=110.0)

        ordered = recalculate_ranks([p1, p2, p3])
        self.assertEqual([p.user_id for p in ordered], [2, 3, 1])
        self.assertEqual([p.position for p in ordered], [1, 2, 3])

    def test_unfinished_ranked_below_finishers_by_correct_chars_then_accuracy(self):
        finisher = make_p(1, finished=True, finish_time_seconds=20.0, correct_chars=100, accuracy=90.0)
        u_more_progress_lower_acc = make_p(2, finished=False, correct_chars=80, accuracy=85.0, progress=85.0)
        u_same_chars_better_acc = make_p(3, finished=False, correct_chars=80, accuracy=96.0, progress=80.0)

        ordered = recalculate_ranks([u_more_progress_lower_acc, u_same_chars_better_acc, finisher])
        self.assertEqual([p.user_id for p in ordered], [1, 3, 2])
        self.assertEqual([p.position for p in ordered], [1, 2, 3])

    def test_disconnected_player_placed_last_even_with_higher_progress(self):
        finisher = make_p(1, finished=True, finish_time_seconds=19.0, correct_chars=100, accuracy=95.0)
        active_behind = make_p(2, finished=False, correct_chars=25, accuracy=90.0, progress=25.0)
        left_ahead = make_p(3, finished=False, correct_chars=90, accuracy=99.0, progress=90.0, disconnected=True)

        ordered = recalculate_ranks([left_ahead, active_behind, finisher])
        self.assertEqual([p.user_id for p in ordered], [1, 2, 3])
        self.assertEqual(left_ahead.position, 3)
        self.assertTrue(left_ahead.disconnected)

        # On reconnect, progress is preserved and player re-enters above lower unfinished player
        left_ahead.disconnected = False
        ordered_after_reconnect = recalculate_ranks([left_ahead, active_behind, finisher])
        self.assertEqual([p.user_id for p in ordered_after_reconnect], [1, 3, 2])
        self.assertEqual(finisher.position, 1)

    def test_reject_impossible_progress_payloads(self):
        # correct_chars > passage_len
        ok, err, _ = validate_progress_payload({"correct_chars": 150, "incorrect_chars": 0, "typed_chars": 150}, 100, 15.0)
        self.assertFalse(ok)
        self.assertIn("exceeds", err.lower())

        # Negative values
        ok, err, _ = validate_progress_payload({"correct_chars": -5, "incorrect_chars": 0}, 100, 10.0)
        self.assertFalse(ok)
        self.assertIn("negative", err.lower())

        # NaN / Inf
        ok, _, _ = validate_progress_payload({"correct_chars": float("inf"), "incorrect_chars": 0}, 100, 10.0)
        self.assertFalse(ok)

        # Impossible WPM (> 250)
        ok, err, _ = validate_progress_payload({"correct_chars": 100, "incorrect_chars": 0, "typed_chars": 100, "finished": True}, 100, 2.0)
        self.assertFalse(ok)
        self.assertIn("impossible wpm", err.lower())

        # Cannot finish before reaching end of passage
        ok, err, _ = validate_progress_payload({"correct_chars": 50, "incorrect_chars": 0, "typed_chars": 50, "finished": True}, 100, 20.0)
        self.assertFalse(ok)
        self.assertIn("end of passage", err.lower())

        # Valid payload ignores spoofed client wpm/elapsed and computes server WPM
        ok, err, stats = validate_progress_payload(
            {"correct_chars": 50, "incorrect_chars": 0, "typed_chars": 50, "wpm": 999, "elapsed": 0.1},
            passage_len=100,
            server_elapsed=15.0,
        )
        self.assertTrue(ok)
        self.assertIsNone(err)
        self.assertEqual(stats["wpm"], 40.0)
        self.assertEqual(stats["server_elapsed"], 15.0)

    def test_websocket_three_player_lifecycle_disconnect_reconnect_and_rematch(self):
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

            def drain_until(ws, pred, max_msgs=40):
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
                        "duration_seconds": 120,
                        "word_limit": 0,
                    },
                    headers=h1,
                )
                self.assertEqual(cr.status_code, 201)
                code = cr.json()["room"]["code"]
                passage_len = len(cr.json()["room"]["passage_text"])
                self.assertEqual(client.post("/api/rooms/join", json={"code": code}, headers=h2).status_code, 200)
                self.assertEqual(client.post("/api/rooms/join", json={"code": code}, headers=h3).status_code, 200)

                # Set room racing with started_at = 60s ago so server WPM is valid for full passage
                db = SessionLocal()
                try:
                    room = db.query(GameRoom).filter(GameRoom.code == code).first()
                    room.status = "racing"
                    room.started_at = datetime.now(timezone.utc) - timedelta(seconds=60)
                    db.commit()
                finally:
                    db.close()

                with client.websocket_connect(f"/ws/rooms/{code}?token={t1}") as ws1, \
                     client.websocket_connect(f"/ws/rooms/{code}?token={t2}") as ws2:
                    # Cara connects, sends 40 correct chars, then disconnects!
                    with client.websocket_connect(f"/ws/rooms/{code}?token={t3}") as ws3:
                        ws3.send_json({"type": "progress", "correct_chars": 40, "incorrect_chars": 0, "typed_chars": 40, "finished": False})
                        drain_until(ws1, lambda m: m.get("type") == "room_update" and any(p["user_id"] == u3["id"] and p["correct_chars"] == 40 for p in m["room"]["participants"]))

                    # After Cara disconnects, she must be marked left=True and ranked last (P3)
                    after_dc = drain_until(
                        ws1,
                        lambda m: m.get("type") == "room_update"
                        and any(p["user_id"] == u3["id"] and p["left"] is True for p in m["room"]["participants"]),
                    )
                    dc_map = {p["user_id"]: p for p in after_dc["room"]["participants"]}
                    self.assertTrue(dc_map[u3["id"]]["left"])
                    self.assertEqual(dc_map[u3["id"]]["position"], 3)

                    # Bob has only 10 correct chars (unfinished), stays above Cara (Left)
                    ws2.send_json({"type": "progress", "correct_chars": 10, "incorrect_chars": 0, "typed_chars": 10, "finished": False})
                    bob_upd = drain_until(
                        ws1,
                        lambda m: m.get("type") == "room_update"
                        and any(p["user_id"] == u2["id"] and p["correct_chars"] == 10 for p in m["room"]["participants"]),
                    )
                    bm = {p["user_id"]: p for p in bob_upd["room"]["participants"]}
                    self.assertLess(bm[u2["id"]]["position"], bm[u3["id"]]["position"])

                    # Reject impossible progress from Alice (correct_chars > passage_len)
                    ws1.send_json({"type": "progress", "correct_chars": passage_len + 50, "incorrect_chars": 0, "typed_chars": passage_len + 50, "finished": True})
                    err_msg = drain_until(ws1, lambda m: m.get("type") == "error")
                    self.assertIn("exceeds", err_msg["message"].lower())

                    # Alice finishes legitimately (server measures ~60s elapsed, locks Rank 1)
                    ws1.send_json({"type": "progress", "correct_chars": passage_len, "incorrect_chars": 0, "typed_chars": passage_len, "finished": True})
                    a_fin = drain_until(
                        ws2,
                        lambda m: m.get("type") == "room_update"
                        and any(p["user_id"] == u1["id"] and p["finished"] is True for p in m["room"]["participants"]),
                    )
                    am = {p["user_id"]: p for p in a_fin["room"]["participants"]}
                    self.assertEqual(am[u1["id"]]["position"], 1)
                    self.assertTrue(am[u1["id"]]["rank_locked"])
                    self.assertGreaterEqual(am[u1["id"]]["finish_time_seconds"], 59.0)

                    # Cara reconnects -> keeps her 40 correct chars, loses Left, moves to P2 above Bob (10 chars)!
                    # Alice stays locked at P1!
                    with client.websocket_connect(f"/ws/rooms/{code}?token={t3}"):
                        reconn = drain_until(
                            ws1,
                            lambda m: m.get("type") == "room_update"
                            and any(p["user_id"] == u3["id"] and p["left"] is False for p in m["room"]["participants"]),
                        )
                        rm = {p["user_id"]: p for p in reconn["room"]["participants"]}
                        self.assertEqual(rm[u1["id"]]["position"], 1)
                        self.assertEqual(rm[u3["id"]]["correct_chars"], 40)
                        self.assertFalse(rm[u3["id"]]["left"])
                        self.assertEqual(rm[u3["id"]]["position"], 2)
                        self.assertEqual(rm[u2["id"]]["position"], 3)

                # Rematch resets everything cleanly
                rem = client.post(f"/api/rooms/{code}/rematch", headers=h1)
                self.assertEqual(rem.status_code, 200)
                rem_room = rem.json()["room"]
                self.assertEqual(rem_room["status"], "countdown")
                self.assertIsNone(rem_room["started_at"])
                for p in rem_room["participants"]:
                    self.assertEqual(p["progress"], 0.0)
                    self.assertEqual(p["correct_chars"], 0)
                    self.assertEqual(p["incorrect_chars"], 0)
                    self.assertEqual(p["wpm"], 0.0)
                    self.assertEqual(p["accuracy"], 100.0)
                    self.assertFalse(p["finished"])
                    self.assertFalse(p["rank_locked"])
                    self.assertFalse(p["left"])
                    self.assertIsNone(p["finish_time_seconds"])
        finally:
            if prev_db is None:
                os.environ.pop("DATABASE_URL", None)
            else:
                os.environ["DATABASE_URL"] = prev_db
            shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
