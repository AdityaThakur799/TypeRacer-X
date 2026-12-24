import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from '../lib/api';
import { soundEngine } from '../lib/audio';
import { MapInfo, User, UserSettings, VehicleInfo } from '../types';

export const DEFAULT_SETTINGS: UserSettings = {
  test_duration: 60,
  word_count: 25,
  difficulty: 'medium',
  language: 'en',
  content_mode: 'sentences',
  punctuation: false,
  numbers: false,
  capitalization: true,
  custom_text: '',
  caret_style: 'bar',
  smooth_scrolling: true,
  restart_shortcut: 'Tab+Enter',
  camera_angle: 'chase',
  opponent_count: 3,
  race_difficulty: 'medium',
  master_volume: 0.85,
  music_volume: 0.4,
  engine_volume: 0.65,
  typing_volume: 0.8,
  countdown_volume: 0.85,
  finish_volume: 0.9,
  error_volume: 0.65,
  engine_sound_profile: 'default',
  mute_all: false,
  graphics_quality: 'high',
  fps_limit: 60,
  motion_blur: true,
  shadows: true,
  bloom: true,
  camera_shake: true,
  ui_scale: 1.0,
};

interface AuthContextValue {
  user: User | null;
  isGuest: boolean;
  loading: boolean;
  maps: MapInfo[];
  vehicles: VehicleInfo[];
  settings: UserSettings;
  authView: 'welcome' | 'login' | 'register' | null;
  openAuth: (mode: 'welcome' | 'login' | 'register') => void;
  closeAuth: () => void;
  login: (identifier: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, displayName?: string) => Promise<void>;
  continueAsGuest: (nickname?: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  updateProfile: (patch: Partial<User['profile']> & { username?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [maps, setMaps] = useState<MapInfo[]>([]);
  const [vehicles, setVehicles] = useState<VehicleInfo[]>([]);
  const [settings, setSettings] = useState<UserSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...soundEngine.getStoredPrefs(),
  }));
  const [authView, setAuthView] = useState<'welcome' | 'login' | 'register' | null>(null);

  const isGuest = Boolean(user?.is_guest);

  const refreshCatalog = useCallback(async (timeoutMs = 20000) => {
    const [mRes, vRes] = await Promise.all([
      apiFetch<{ maps: MapInfo[] }>('/maps', { timeoutMs }),
      apiFetch<{ vehicles: VehicleInfo[] }>('/vehicles', { timeoutMs }),
    ]);
    setMaps(mRes.maps);
    setVehicles(vRes.vehicles);
  }, []);

  const refreshUser = useCallback(async (timeoutMs = 20000) => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const meRes = await apiFetch<{ user: User }>('/auth/me', { timeoutMs });
      setUser(meRes.user);
      if (!meRes.user.is_guest) {
        const sRes = await apiFetch<{ settings: UserSettings }>('/settings', { timeoutMs });
        const merged = { ...DEFAULT_SETTINGS, ...sRes.settings, ...soundEngine.getStoredPrefs() };
        setSettings(merged);
        soundEngine.updateSettings(merged);
      }
    } catch (err: any) {
      // Only clear token on real auth errors, NOT when the server is briefly waking up
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('waking up') || msg.includes('failed to fetch')) {
        return;
      }
      setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    // Fast initial timeout (4s) so the UI NEVER freezes on "Initializing TypeRacer X..."
    // during a Render free-tier cold start (~40-80s).
    (async () => {
      try {
        await refreshCatalog(4000);
        if (alive && getToken()) {
          await refreshUser(4000);
        }
      } catch {
        // Server is likely waking up — unlock the UI right away and retry silently in background
        if (alive) setLoading(false);
        try {
          await refreshCatalog(75000);
          if (alive && getToken()) {
            await refreshUser(30000);
          }
        } catch (err) {
          console.error('Background bootstrap error:', err);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [refreshCatalog, refreshUser]);

  const login = async (identifier: string, password: string) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setToken(res.access_token);
    setUser(res.user);
    setAuthView(null);
    const [sRes] = await Promise.all([
      apiFetch<{ settings: UserSettings }>('/settings'),
      refreshCatalog(),
    ]);
    setSettings({ ...DEFAULT_SETTINGS, ...sRes.settings });
    soundEngine.updateSettings(sRes.settings);
  };

  const register = async (username: string, email: string, password: string, displayName?: string) => {
    const cleanUsername = username.trim();
    const cleanEmail = email.trim();
    const cleanDisplayName = displayName?.trim() || undefined;
    const res = await apiFetch<{ access_token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: cleanUsername,
        email: cleanEmail,
        password,
        display_name: cleanDisplayName,
      }),
    });
    setToken(res.access_token);
    setUser(res.user);
    setAuthView(null);
    await Promise.all([
      refreshCatalog().catch(() => {}),
      apiFetch<{ settings: UserSettings }>('/settings')
        .then((sRes) => {
          const merged = { ...DEFAULT_SETTINGS, ...sRes.settings, ...soundEngine.getStoredPrefs() };
          setSettings(merged);
          soundEngine.updateSettings(merged);
        })
        .catch(() => {}),
    ]);
  };

  const continueAsGuest = async (nickname = 'Guest Pilot') => {
    const safeName = nickname.trim().replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 24) || 'Guest Pilot';
    try {
      const res = await apiFetch<{ access_token: string; user: User }>('/auth/guest', {
        method: 'POST',
        body: JSON.stringify({ nickname: safeName }),
      });
      setToken(res.access_token);
      setUser({ ...res.user, is_guest: true });
      setAuthView(null);
      await refreshCatalog().catch(() => {});
    } catch {
      // Fallback: let guest play Solo, Practice & Weak Keys locally even if backend is unreachable
      setToken(null);
      setUser({
        id: 0,
        username: `guest_local`,
        email: '',
        is_bot: false,
        is_guest: true,
        profile: {
          display_name: safeName,
          avatar: 'bolt',
          avatar_color: '#38bdf8',
          bio: 'Guest racer',
          country: 'GL',
          level: 1,
          xp: 0,
          level_floor_xp: 0,
          level_ceil_xp: 250,
          total_races: 0,
          wins: 0,
          best_wpm: 0,
          avg_wpm: 0,
          avg_accuracy: 100,
          total_words: 0,
          total_time_seconds: 0,
          daily_streak: 0,
          selected_map_id: 'neon-cyber-city',
          selected_vehicle_id: 'vx-gt',
          vehicle_color: '#38bdf8',
          vehicle_accent: '#f43f5e',
          unlocked_vehicles: ['vx-gt', 'strada-coupe', 'pulse-bike'],
        },
      });
      setAuthView(null);
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    setAuthView('welcome');
    soundEngine.stopRaceAudio();
  };

  const openAuth = (mode: 'welcome' | 'login' | 'register') => setAuthView(mode);
  const closeAuth = () => {
    if (user) setAuthView(null);
  };

  const updateSettings = async (patch: Partial<UserSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    soundEngine.updateSettings(next);
    if (getToken() && user && !user.is_guest) {
      const res = await apiFetch<{ settings: UserSettings }>('/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setSettings({ ...DEFAULT_SETTINGS, ...res.settings });
      soundEngine.updateSettings(res.settings);
    }
  };

  const updateProfile = async (patch: Partial<User['profile']> & { username?: string }) => {
    if (user?.is_guest) {
      // Update local guest display name/vehicle/map cleanly without DB profile error
      setUser({
        ...user,
        profile: { ...user.profile, ...patch },
      });
      return;
    }
    const res = await apiFetch<{ user: User; access_token?: string }>('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    if (res.access_token) {
      setToken(res.access_token);
    }
    setUser(res.user);
    await refreshCatalog();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isGuest,
        loading,
        maps,
        vehicles,
        settings,
        authView,
        openAuth,
        closeAuth,
        login,
        register,
        continueAsGuest,
        logout,
        refreshUser,
        refreshCatalog,
        updateSettings,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
