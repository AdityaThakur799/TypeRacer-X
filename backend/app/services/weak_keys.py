from typing import List
from sqlalchemy.orm import Session
from app.models import TypingStat

MIN_ATTEMPTS_PER_KEY = 10
TOP_WEAK_KEYS_COUNT = 5


def get_top_weak_keys(db: Session, user_id: int) -> List[dict]:
    """Returns up to 5 weakest a-z letters by error rate, ignoring letters with < 10 attempts."""
    rows = db.query(TypingStat).filter(TypingStat.user_id == user_id).all()
    candidates: List[dict] = []

    for row in rows:
        k = (row.char_key or "").lower()
        if len(k) != 1 or not ("a" <= k <= "z"):
            continue
        hits = max(0, int(row.hit_count or 0))
        errors = max(0, int(row.error_count or 0))
        attempts = hits + errors
        if attempts < MIN_ATTEMPTS_PER_KEY:
            continue
        error_rate = round((errors / attempts) * 100.0, 1)
        accuracy = round((hits / attempts) * 100.0, 1)
        candidates.append({
            "key": k,
            "attempts": attempts,
            "hits": hits,
            "errors": errors,
            "error_rate": error_rate,
            "accuracy": accuracy,
        })

    # Sort primarily by error rate descending, tie-break by total errors
    candidates.sort(key=lambda item: (item["error_rate"], item["errors"]), reverse=True)
    return candidates[:TOP_WEAK_KEYS_COUNT]
