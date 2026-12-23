import { apiFetch } from './api';

export const MIN_ATTEMPTS_PER_KEY = 10;
const STORAGE_KEY = 'typeverse_weak_keys_v1';

export interface WeakKeyStat {
  key: string; // single lowercase letter a-z
  attempts: number;
  hits: number;
  errors: number;
  error_rate: number;
  accuracy: number;
}

export interface WeakKeyComparison {
  key: string;
  beforeAcc: number;
  afterAcc: number;
  delta: number;
  sessionAttempts: number;
  sessionAccuracy: number;
}

type RawKeyMap = Record<string, { hits: number; errors: number }>;

function readGuestMap(): RawKeyMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getGuestWeakKeys(): WeakKeyStat[] {
  const map = readGuestMap();
  const list: WeakKeyStat[] = [];
  for (const [k, v] of Object.entries(map)) {
    const ch = k.toLowerCase();
    if (ch.length !== 1 || ch < 'a' || ch > 'z') continue;
    const hits = Math.max(0, Number(v?.hits || 0));
    const errors = Math.max(0, Number(v?.errors || 0));
    const attempts = hits + errors;
    if (attempts < MIN_ATTEMPTS_PER_KEY) continue;
    list.push({
      key: ch,
      attempts,
      hits,
      errors,
      error_rate: Math.round((errors / attempts) * 1000) / 10,
      accuracy: Math.round((hits / attempts) * 1000) / 10,
    });
  }
  list.sort((a, b) => b.error_rate - a.error_rate || b.errors - a.errors);
  return list.slice(0, 5);
}

export function recordGuestKeyStats(
  hitMap: Record<string, number>,
  errorMap: Record<string, number>
): void {
  const map = readGuestMap();
  const keys = new Set([...Object.keys(hitMap), ...Object.keys(errorMap)]);
  for (const raw of keys) {
    const ch = raw.toLowerCase();
    if (ch.length !== 1 || ch < 'a' || ch > 'z') continue;
    const prev = map[ch] || { hits: 0, errors: 0 };
    map[ch] = {
      hits: prev.hits + Math.max(0, Math.floor(hitMap[raw] || 0)),
      errors: prev.errors + Math.max(0, Math.floor(errorMap[raw] || 0)),
    };
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export async function loadWeakKeys(isGuest: boolean): Promise<{
  ready: boolean;
  weakKeys: WeakKeyStat[];
  message: string | null;
}> {
  if (isGuest) {
    const list = getGuestWeakKeys();
    return {
      ready: list.length > 0,
      weakKeys: list,
      message: list.length > 0 ? null : 'Play a few races first',
    };
  }
  try {
    const res = await apiFetch<{ ready: boolean; weak_keys: WeakKeyStat[]; message: string | null }>('/stats/weak-keys');
    return {
      ready: Boolean(res.ready && res.weak_keys?.length),
      weakKeys: res.weak_keys || [],
      message: res.message || (res.weak_keys?.length ? null : 'Play a few races first'),
    };
  } catch {
    return { ready: false, weakKeys: [], message: 'Play a few races first' };
  }
}

export function computeWeakKeyComparisons(
  targetedKeys: WeakKeyStat[],
  sessionHits: Record<string, number>,
  sessionErrors: Record<string, number>
): WeakKeyComparison[] {
  return targetedKeys.map((baseline) => {
    const sh = sessionHits[baseline.key] || 0;
    const se = sessionErrors[baseline.key] || 0;
    const sAttempts = sh + se;
    const sessionAcc = sAttempts > 0 ? Math.round((sh / sAttempts) * 1000) / 10 : baseline.accuracy;
    const totalHits = baseline.hits + sh;
    const totalAttempts = baseline.attempts + sAttempts;
    const afterAcc = totalAttempts > 0 ? Math.round((totalHits / totalAttempts) * 1000) / 10 : baseline.accuracy;
    return {
      key: baseline.key,
      beforeAcc: baseline.accuracy,
      afterAcc,
      delta: Math.round((afterAcc - baseline.accuracy) * 10) / 10,
      sessionAttempts: sAttempts,
      sessionAccuracy: sessionAcc,
    };
  });
}
