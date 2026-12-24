const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

export function getToken(): string | null {
  return localStorage.getItem('typeverse_token');
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem('typeverse_token', token);
  } else {
    localStorage.removeItem('typeverse_token');
  }
}

function formatApiError(data: any, status: number): string {
  const detail = data?.detail ?? data?.message;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail.map((item: any) => {
      if (typeof item === 'string') return item;
      const loc = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : '';
      const field = loc === 'username'
        ? 'Username'
        : loc === 'email'
          ? 'Email'
          : loc === 'password'
            ? 'Password'
            : loc === 'display_name'
              ? 'Display name'
              : loc === 'identifier'
                ? 'Username or email'
                : String(loc || '');
      const msg = String(item?.msg || 'is invalid');
      if (loc === 'username' && msg.toLowerCase().includes('pattern')) {
        return 'Username can only use letters, numbers, and underscores (_), with no spaces.';
      }
      return field ? `${field}: ${msg}` : msg;
    });
    return messages.join(' • ');
  }
  return `Request failed (${status})`;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 25000, signal: externalSignal, ...fetchOptions } = options;
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timer = timeoutMs > 0 ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(formatApiError(data, res.status));
    }
    return data as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Server is waking up — please wait a moment and try again.');
    }
    throw err;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export function buildWsUrl(roomCode: string): string {
  const token = getToken() || '';
  const encoded = encodeURIComponent(token);

  // Explicit override if provided
  if (import.meta.env.VITE_WS_URL) {
    const base = String(import.meta.env.VITE_WS_URL).replace(/\/+$/, '');
    return `${base}/rooms/${roomCode}?token=${encoded}`;
  }

  // Auto-derive wss://.../ws from absolute VITE_API_URL (ideal for Vercel + Render!)
  if (/^https?:\/\//i.test(API_BASE)) {
    const wsBase = API_BASE.replace(/^http/i, 'ws').replace(/\/api$/i, '/ws');
    return `${wsBase}/rooms/${roomCode}?token=${encoded}`;
  }

  // Relative local dev proxy fallback
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/rooms/${roomCode}?token=${encoded}`;
}
