"""Authoritative server-side multiplayer ranking, WPM calculation, and validation."""
import math
from datetime import datetime, timezone
from typing import Dict, Iterable, List, Optional, Tuple

MAX_POSSIBLE_WPM = 250.0
MIN_FINISH_SECONDS = 0.5
TIE_TIME_EPSILON = 0.01  # Finish times rounded to 0.01s; equal rounded values trigger tie-breaker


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
    """Exact server formula: (correct characters / 5) / minutes."""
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
    """Validates a client progress message and computes authoritative stats on the server.

    Never trusts client-submitted WPM, accuracy, progress, or elapsed finish time.
    """
    passage_len = max(1, int(passage_len))
    if server_elapsed < 0 or not math.isfinite(server_elapsed):
        return False, "Invalid server race clock", None

    # Accept explicit correct_chars / incorrect_chars (required for exact server scoring)
    if "correct_chars" not in msg:
        return False, "Missing correct_chars", None

    correct_chars, err = _to_finite_int(msg.get("correct_chars"), "correct_chars")
    if err or correct_chars is None:
        return False, err or "Invalid correct_chars", None

    incorrect_chars, err = _to_finite_int(msg.get("incorrect_chars", 0), "incorrect_chars")
    if err or incorrect_chars is None:
        return False, err or "Invalid incorrect_chars", None

    # Reject impossible character counts
    if correct_chars > passage_len:
        return False, "correct_chars exceeds passage length", None

    max_incorrect = max(passage_len * 3, 200)
    if incorrect_chars > max_incorrect:
        return False, "incorrect_chars exceeds allowed limit", None

    # Optional typed_chars allows accurate progress even if player has Backspace'd or hit typos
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

    # Check client-submitted finished flag strictly against passage length & server clock
    wants_finish = bool(msg.get("finished", False))
    if wants_finish:
        if typed_chars < passage_len:
            return False, "Cannot finish before reaching end of passage", None
        if server_elapsed < MIN_FINISH_SECONDS:
            return False, "Finish time is impossibly fast", None
        finish_wpm = compute_wpm(correct_chars, server_elapsed)
        if finish_wpm > MAX_POSSIBLE_WPM:
            return False, f"Impossible WPM detected ({finish_wpm})", None
    else:
        # Guard against impossible live bursts once at least 1s has elapsed
        if server_elapsed >= 1.0:
            check_wpm = compute_wpm(correct_chars, server_elapsed)
            if check_wpm > MAX_POSSIBLE_WPM:
                return False, f"Impossible WPM detected ({check_wpm})", None
        elif correct_chars > 20:
            # More than 20 correct chars in < 1 second (> 240 WPM) is impossible
            return False, "Impossible typing speed detected", None

    # Clamp effective elapsed denominator to >= 1.0s for smooth live WPM on the very first key
    wpm_elapsed = server_elapsed if wants_finish else max(server_elapsed, 1.0)
    wpm = compute_wpm(correct_chars, min(wpm_elapsed, float(max_duration_seconds) + 60.0))
    accuracy = compute_accuracy(correct_chars, incorrect_chars)
    progress = round(min(100.0, (typed_chars / passage_len) * 100.0), 1)
    if wants_finish:
        progress = 100.0

    return True, None, {
        "correct_chars": correct_chars,
        "incorrect_chars": incorrect_chars,
        "typed_chars": typed_chars,
        "wpm": wpm,
        "accuracy": accuracy,
        "progress": progress,
        "finished": wants_finish,
        "server_elapsed": round(server_elapsed, 2),
    }


def _participant_finish_time(p) -> float:
    val = getattr(p, "finish_time_seconds", None)
    if val is None:
        return float("inf")
    return float(val)


def recalculate_ranks(participants: Iterable) -> List:
    """Authoritative server ranking algorithm.

    Rules enforced:
    1. Finishers rank above all unfinished players.
    2. Finishers are ordered by server finish_time_seconds (fastest = Rank 1).
    3. Exact finish time ties break by higher accuracy, then higher WPM.
    4. Finished players keep their rank order locked relative to other non-tied finishers.
    5. Unfinished active players rank below finishers by correct_chars desc, then accuracy desc.
    6. Disconnected unfinished players ("Left") always rank last, ordered by correct_chars desc, then accuracy desc.
    """
    items = list(participants)
    if not items:
        return []

    finishers = [p for p in items if getattr(p, "finished", False)]
    active_unfinished = [
        p for p in items
        if not getattr(p, "finished", False) and not getattr(p, "disconnected", False)
    ]
    left_unfinished = [
        p for p in items
        if not getattr(p, "finished", False) and getattr(p, "disconnected", False)
    ]

    # Finishers: sort by rounded server finish time asc, then accuracy desc, then WPM desc,
    # then previous position asc (preserves already-assigned order when fully tied), then user_id asc.
    finishers.sort(
        key=lambda p: (
            round(_participant_finish_time(p), 2),
            -float(getattr(p, "accuracy", 0.0)),
            -float(getattr(p, "wpm", 0.0)),
            int(getattr(p, "position", 999999)),
            int(getattr(p, "user_id", 0)),
        )
    )

    # Unfinished active players: correct_chars desc, then accuracy desc, then progress desc, then user_id asc
    active_unfinished.sort(
        key=lambda p: (
            -int(getattr(p, "correct_chars", 0)),
            -float(getattr(p, "accuracy", 0.0)),
            -float(getattr(p, "progress", 0.0)),
            int(getattr(p, "user_id", 0)),
        )
    )

    # Disconnected unfinished players ("Left"): placed LAST, same tie-break order among themselves
    left_unfinished.sort(
        key=lambda p: (
            -int(getattr(p, "correct_chars", 0)),
            -float(getattr(p, "accuracy", 0.0)),
            -float(getattr(p, "progress", 0.0)),
            int(getattr(p, "user_id", 0)),
        )
    )

    ordered = finishers + active_unfinished + left_unfinished
    for idx, p in enumerate(ordered):
        p.position = idx + 1
        if getattr(p, "finished", False):
            p.rank_locked = True
    return ordered
