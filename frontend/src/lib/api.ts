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

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || `Request failed (${res.status})`);
  }
  return data as T;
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
