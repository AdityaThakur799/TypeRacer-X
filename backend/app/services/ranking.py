"""Authoritative server-side multiplayer ranking, net WPM calculation, and validation."""
import math
from datetime import datetime, timezone
from typing import Dict, Iterable, List, Optional, Tuple

MAX_POSSIBLE_WPM = 250.0
MIN_FINISH_SECONDS = 0.5


def _to_finite_int(val, name: str) -> Tuple[Optional[int], Optional[str]]:
    if isinstance(val, bool) or val is None:
        return None, f"Invalid integer for {name}"
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None, f"Invalid integer for {name}"
    if not math.isfinite(f):
        return None, f"Non-finite value for {name}"
    n = int(round(f))
    if abs(f - n) > 1e-6:
        return None, f"Value for {name} must be an integer"
    if n < 0:
        return None, f"{name} cannot be negative"
    return n, None


def compute_server_elapsed(started_at: Optional[datetime], now: Optional[datetime] = None) -> float:
    """Computes elapsed race seconds strictly from server timestamps."""
    if not started_at:
        return 0.0
    ref_now = now or datetime.now(timezone.utc)
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)
    if ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=timezone.utc)
    return max(0.0, (ref_now - started_at).total_seconds())


def compute_wpm(correct_chars: int, elapsed_seconds: float) -> float:
    """Exact server net WPM formula: (correct characters / 5) / minutes."""
    if correct_chars <= 0 or elapsed_seconds <= 0:
        return 0.0
    minutes = elapsed_seconds / 60.0
    return round((correct_chars / 5.0) / minutes, 1)


def compute_accuracy(correct_chars: int, incorrect_chars: int) -> float:
    total = correct_chars + incorrect_chars
    if total <= 0:
        return 100.0
    return round((correct_chars / total) * 100.0, 1)


def validate_progress_payload(
    msg: dict,
    passage_len: int,
    server_elapsed: float,
    max_duration_seconds: int = 600,
) -> Tuple[bool, Optional[str], Optional[Dict]]:
    """Validates a client progress/final message and computes authoritative server stats.

    Mistakes never reset a player's score to 0.
    Accepts `final=True` when either the full passage is completed OR the timer ends.
    """
    passage_len = max(1, int(passage_len))
    if server_elapsed < 0 or not math.isfinite(server_elapsed):
        return False, "Invalid server race clock", None

    if "correct_chars" not in msg:
        return False, "Missing correct_chars", None

    correct_chars, err = _to_finite_int(msg.get("correct_chars"), "correct_chars")
    if err or correct_chars is None:
        return False, err or "Invalid correct_chars", None

    incorrect_chars, err = _to_finite_int(msg.get("incorrect_chars", 0), "incorrect_chars")
    if err or incorrect_chars is None:
        return False, err or "Invalid incorrect_chars", None

    if correct_chars > passage_len:
        return False, "correct_chars exceeds passage length", None

    # Allow generous cumulative mistake counts (e.g. player made many typos and corrected them)
    # so mistakes never cause a player's valid score to be rejected or reset to 0.
    max_incorrect = max(passage_len * 10, 500)
    if incorrect_chars > max_incorrect:
        incorrect_chars = max_incorrect

    if "typed_chars" in msg and msg.get("typed_chars") is not None:
        typed_chars, err = _to_finite_int(msg.get("typed_chars"), "typed_chars")
        if err or typed_chars is None:
            return False, err or "Invalid typed_chars", None
        if typed_chars > passage_len:
            return False, "typed_chars exceeds passage length", None
        if typed_chars < correct_chars:
            return False, "typed_chars cannot be less than correct_chars", None
    else:
        typed_chars = min(passage_len, correct_chars + incorrect_chars)

    reason = str(msg.get("reason", "")).lower().strip()
    is_final = bool(msg.get("final", False) or msg.get("finished", False))
    completed_passage = typed_chars >= passage_len
    is_timer_end = reason == "timer"

    if is_final and not is_timer_end and not completed_passage:
        # Allow a player submitting final stats when the server clock is near/past race end
        if server_elapsed < max(0.0, float(max_duration_seconds) - 2.0):
            return False, "Cannot finish before reaching end of passage", None

    if is_final and completed_passage and server_elapsed < MIN_FINISH_SECONDS:
        return False, "Finish time is impossibly fast", None

    # Reject genuinely impossible speeds (> 250 net WPM)
    if server_elapsed >= 1.0:
        check_wpm = compute_wpm(correct_chars, min(server_elapsed, float(max_duration_seconds) + 10.0))
        if check_wpm > MAX_POSSIBLE_WPM:
            return False, f"Impossible WPM detected ({check_wpm})", None
    elif correct_chars > 20:
        return False, "Impossible typing speed detected", None

    # Use capped race duration for final timer stats so network lag doesn't artificially lower WPM
    if is_final and (is_timer_end or server_elapsed > float(max_duration_seconds)):
        wpm_elapsed = max(1.0, min(server_elapsed, float(max_duration_seconds)))
    elif is_final and completed_passage:
        wpm_elapsed = max(MIN_FINISH_SECONDS, server_elapsed)
    else:
        wpm_elapsed = max(1.0, min(server_elapsed, float(max_duration_seconds)))

    wpm = compute_wpm(correct_chars, wpm_elapsed)
    accuracy = compute_accuracy(correct_chars, incorrect_chars)
    progress = 100.0 if completed_passage else round(min(100.0, (typed_chars / passage_len) * 100.0), 1)

    return True, None, {
        "correct_chars": correct_chars,
        "incorrect_chars": incorrect_chars,
        "typed_chars": typed_chars,
        "wpm": wpm,
        "accuracy": accuracy,
        "progress": progress,
        "finished": is_final,
        "completed_passage": completed_passage,
        "is_timer_end": is_timer_end,
        "server_elapsed": round(min(server_elapsed, float(max_duration_seconds) + 5.0), 2),
    }


def recalculate_ranks(participants: Iterable) -> List:
    """Authoritative server ranking by NET WPM, ACCURACY, SPEED & STATS.

    Deterministic order so EVERY browser sees the EXACT same ranking:
    1. Connected players rank above disconnected ("Left") players.
    2. Net WPM (highest first) — combines typing speed and accuracy.
    3. Accuracy % (highest first) — tie-break on equal net WPM.
    4. Correct characters typed (highest first).
    5. Progress % (highest first).
    6. Finish time (fastest first, if finished).
    7. User ID (ascending) — guaranteed deterministic tie-break.
    """
    items = list(participants)
    if not items:
        return []

    connected = [p for p in items if not getattr(p, "disconnected", False)]
    left = [p for p in items if getattr(p, "disconnected", False)]

    def sort_key(p):
        ft = getattr(p, "finish_time_seconds", None)
        finish_val = float(ft) if ft is not None else float("inf")
        return (
            -round(float(getattr(p, "wpm", 0.0)), 1),
            -round(float(getattr(p, "accuracy", 0.0)), 1),
            -int(getattr(p, "correct_chars", 0)),
            -round(float(getattr(p, "progress", 0.0)), 1),
            finish_val,
            int(getattr(p, "user_id", 0)),
        )

    connected.sort(key=sort_key)
    left.sort(key=sort_key)

    ordered = connected + left
    for idx, p in enumerate(ordered):
        p.position = idx + 1
    return ordered
