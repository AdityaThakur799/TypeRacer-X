import React, { useEffect, useState } from 'react';
import {
  Clock, Flame, Flag, Gauge, Play, Target, Trophy, Users, Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { loadWeakKeys } from '../lib/weakKeys';
import { NavPage, RaceLaunchConfig } from '../types';
import { MapPreviewScene } from '../components/three/MapPreviewScene';
import { AvatarBadge } from '../components/ui/AvatarBadge';

interface HomeDashboardProps {
  onNavigate: (page: NavPage) => void;
  onLaunchRace: (cfg: RaceLaunchConfig) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ onNavigate, onLaunchRace }) => {
  const { user, isGuest, openAuth, maps, settings } = useAuth();
  const [recentMatches, setRecentMatches] = useState<any[]>([]);
  const [friendsOnline, setFriendsOnline] = useState<any[]>([]);
  const [globalTop, setGlobalTop] = useState<any[]>([]);
  const [loadingDash, setLoadingDash] = useState(true);
  const [weakNotice, setWeakNotice] = useState<string | null>(null);

  const handlePracticeWeakKeys = async () => {
    setWeakNotice(null);
    const loaded = await loadWeakKeys(isGuest);
    if (!loaded.ready) {
      setWeakNotice('Play a few races first');
      return;
    }
    onLaunchRace({
      mode: 'practice',
      mapId: user?.profile.selected_map_id || 'neon-cyber-city',
      vehicleId: user?.profile.selected_vehicle_id || 'vx-gt',
      vehicleColor: user?.profile.vehicle_color || '#f59e0b',
      difficulty: 'medium',
      contentMode: 'weak_keys',
      durationSeconds: 60,
      wordLimit: 0,
      weakKeys: loaded.weakKeys.map((w) => w.key),
      weakKeyBaseline: loaded.weakKeys,
    });
  };

  useEffect(() => {
    if (isGuest) {
      apiFetch('/leaderboard?scope=global&metric=best_wpm')
        .then((res) => setGlobalTop((res.entries || []).slice(0, 6)))
        .catch(() => {})
        .finally(() => setLoadingDash(false));
      return;
    }
    apiFetch('/users/dashboard')
      .then((res) => {
        setRecentMatches(res.recent_matches || []);
        setFriendsOnline(res.friends_online || []);
        setGlobalTop(res.global_top || []);
      })
      .catch(() => {})
      .finally(() => setLoadingDash(false));
  }, [isGuest]);

  if (!user) return null;
  const p = user.profile;
  const activeMap = maps.find((m) => m.id === p.selected_map_id) || maps[0];
  const xpSpan = Math.max(1, p.level_ceil_xp - p.level_floor_xp);
  const xpProgress = Math.min(100, Math.max(0, ((p.xp - p.level_floor_xp) / xpSpan) * 100));
  const totalMins = Math.round(p.total_time_seconds / 60);

  const launchQuickRace = () => {
    onLaunchRace({
      mode: 'solo',
      mapId: p.selected_map_id || 'neon-cyber-city',
      vehicleId: p.selected_vehicle_id || 'vx-gt',
      vehicleColor: p.vehicle_color || '#38bdf8',
      difficulty: settings.difficulty || 'medium',
      contentMode: settings.content_mode || 'sentences',
      durationSeconds: settings.test_duration || 45,
      wordLimit: 0,
    });
  };

  return (
    <div className="space-y-6">
      {/* HERO LAUNCHER BANNER WITH LIVE 3D CIRCUIT */}
      <div className="relative rounded-3xl overflow-hidden border border-slate-700/60 min-h-[260px] flex items-end">
        <div className="absolute inset-0">
          <MapPreviewScene
            mapId={p.selected_map_id || 'neon-cyber-city'}
            vehicleId={p.selected_vehicle_id || 'vx-gt'}
            vehicleColor={p.vehicle_color || '#38bdf8'}
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-[#05080f] via-[#05080f]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#05080f]/90 via-[#05080f]/35 to-transparent" />

        <div className="relative z-10 w-full p-6 md:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <div className="flex items-center gap-3">
              <AvatarBadge avatar={p.avatar} color={p.avatar_color} size="lg" online />
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-sky-400">
                  Level {p.level} Pilot • {p.xp.toLocaleString()} XP
                </div>
                <h1 className="text-2xl md:text-4xl font-display font-bold text-white flex flex-wrap items-center gap-3">
                  {p.display_name}
                  <button
                    onClick={() => (isGuest ? openAuth('login') : onNavigate('settings'))}
                    className="text-[11px] font-mono font-medium px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-sky-300 transition"
                  >
                    {isGuest ? 'Guest • Log in to save' : `@${user.username} • Edit`}
                  </button>
                </h1>
              </div>
            </div>

            <div className="max-w-sm">
              <div className="flex justify-between text-[11px] font-mono text-slate-300 mb-1">
                <span>Level {p.level}</span>
                <span>{Math.round(xpProgress)}% to Lv.{p.level + 1}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-all"
                  style={{ width: `${xpProgress}%` }}
                />
              </div>
            </div>
            <p className="text-sm text-slate-300">
              Active Circuit: <strong className="text-white">{activeMap?.name || 'Neon Cyber City'}</strong> — {activeMap?.tagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={launchQuickRace}
              className="flex items-center gap-2 px-6 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm shadow-lg shadow-sky-500/25 transition"
            >
              <Play className="w-4 h-4 fill-current" /> Instant Solo Race
            </button>
            <button
              onClick={handlePracticeWeakKeys}
              className="flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold text-sm transition"
            >
              <Target className="w-4 h-4" /> Practice weak keys
            </button>
            <button
              onClick={() => onNavigate('multiplayer')}
              className="flex items-center gap-2 px-4 py-3 rounded-xl glass-card text-white font-semibold text-sm transition"
            >
              <Users className="w-4 h-4 text-emerald-400" /> Multiplayer
            </button>
            <button
              onClick={() => onNavigate('play')}
              className="flex items-center gap-2 px-4 py-3 rounded-xl glass-card text-slate-200 font-medium text-sm transition"
            >
              Garage & Maps
            </button>
            {weakNotice && (
              <span className="w-full text-xs font-mono text-amber-300 mt-1">{weakNotice}</span>
            )}
          </div>
        </div>
      </div>

      {/* KPI TELEMETRY GRID */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: 'Best WPM', value: p.best_wpm, icon: Zap, color: 'text-sky-400' },
          { label: 'Avg WPM', value: p.avg_wpm, icon: Gauge, color: 'text-indigo-400' },
          { label: 'Avg Accuracy', value: `${p.avg_accuracy}%`, icon: Target, color: 'text-emerald-400' },
          { label: 'Races Done', value: p.total_races, icon: Flag, color: 'text-slate-100' },
          { label: 'Typing Time', value: `${totalMins}m`, icon: Clock, color: 'text-slate-200' },
          { label: 'Daily Streak', value: `${p.daily_streak}d`, icon: Flame, color: 'text-amber-400' },
        ].map((stat) => (
          <div key={stat.label} className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] uppercase tracking-wider text-slate-400">{stat.label}</span>
              <stat.icon className={`w-4 h-4 ${stat.color}`} />
            </div>
            <div className={`text-2xl font-display font-bold ${stat.color}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      {/* LOWER 3-COLUMN LAUNCHER PANELS */}
      <div className="grid lg:grid-cols-3 gap-5">
        {/* Recent Match History */}
        <div className="lg:col-span-2 glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-white text-base">Recent Match History</h2>
            <button onClick={() => onNavigate('statistics')} className="text-xs text-sky-400 hover:text-sky-300">
              Full Analytics →
            </button>
          </div>
          {loadingDash ? (
            <div className="py-10 text-center text-sm text-slate-400">Loading match history...</div>
          ) : recentMatches.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No races logged yet. Launch your first race above!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800/80">
                    <th className="text-left pb-2.5 font-medium">Track</th>
                    <th className="text-left pb-2.5 font-medium">Mode</th>
                    <th className="text-right pb-2.5 font-medium">WPM</th>
                    <th className="text-right pb-2.5 font-medium">Accuracy</th>
                    <th className="text-right pb-2.5 font-medium">Pos</th>
                    <th className="text-right pb-2.5 font-medium">XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {recentMatches.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-800/30 transition">
                      <td className="py-2.5 font-medium text-white">{m.map_name}</td>
                      <td className="py-2.5">
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                          {m.mode}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-sky-400 font-semibold">{m.wpm}</td>
                      <td className="py-2.5 text-right font-mono text-emerald-400">{m.accuracy}%</td>
                      <td className="py-2.5 text-right font-mono text-amber-300">
                        P{m.position}/{m.total_players}
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-300">+{m.xp_earned}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right column: Leaderboard + Friends Online */}
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-semibold text-white text-base flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" /> Global Top
              </h2>
              <button onClick={() => onNavigate('leaderboard')} className="text-xs text-sky-400 hover:text-sky-300">
                View all
              </button>
            </div>
            <div className="space-y-2">
              {globalTop.map((row) => (
                <div key={row.username} className="flex items-center justify-between py-1.5 text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`font-mono text-xs w-5 ${row.rank <= 3 ? 'text-amber-300 font-bold' : 'text-slate-500'}`}>
                      #{row.rank}
                    </span>
                    <AvatarBadge avatar={row.avatar} color={row.avatar_color} size="sm" />
                    <span className="text-slate-100 truncate">{row.display_name}</span>
                  </div>
                  <span className="font-mono text-xs text-sky-400 font-semibold">{row.best_wpm} WPM</span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-semibold text-white text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" /> Friends Online
              </h2>
              <button onClick={() => onNavigate('friends')} className="text-xs text-sky-400 hover:text-sky-300">
                Manage
              </button>
            </div>
            {friendsOnline.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">Add friends to challenge them in private rooms.</div>
            ) : (
              <div className="space-y-2.5">
                {friendsOnline.map((f) => (
                  <div key={f.id} className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge avatar={f.avatar} color={f.avatar_color} size="sm" online={f.online} />
                      <div>
                        <div className="text-sm font-medium text-white">{f.display_name}</div>
                        <div className="text-[11px] font-mono text-slate-400">Lv.{f.level} • {f.best_wpm} WPM</div>
                      </div>
                    </div>
                    <button
                      onClick={() => onNavigate('multiplayer')}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-sky-500/20 text-sky-300 border border-slate-700 transition"
                    >
                      Invite
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
