import React, { useEffect, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Award, CheckCircle2, LogIn, Target, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

export const StatisticsPage: React.FC = () => {
  const { isGuest, openAuth } = useAuth();
  const [overview, setOverview] = useState<any>(null);
  const [achievements, setAchievements] = useState<any[]>([]);
  const [challenges, setChallenges] = useState<any[]>([]);

  useEffect(() => {
    if (isGuest) return;
    Promise.all([
      apiFetch('/stats/overview'),
      apiFetch('/stats/achievements'),
      apiFetch('/stats/challenges'),
    ])
      .then(([ov, ach, ch]) => {
        setOverview(ov);
        setAchievements(ach.achievements || []);
        setChallenges(ch.challenges || []);
      })
      .catch(() => {});
  }, [isGuest]);

  if (isGuest) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center max-w-lg mx-auto my-12 space-y-4">
        <TrendingUp className="w-10 h-10 text-sky-400 mx-auto" />
        <h1 className="text-2xl font-display font-bold text-white">Statistics Are for Logged-In Players</h1>
        <p className="text-sm text-slate-400">
          Guest scores are not saved. Log in or create a free account to track WPM charts, accuracy history, weak keys, and achievements.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            onClick={() => openAuth('login')}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition"
          >
            <LogIn className="w-4 h-4" /> Log in
          </button>
          <button
            onClick={() => openAuth('register')}
            className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-sm transition"
          >
            Create account
          </button>
        </div>
      </div>
    );
  }

  if (!overview) {
    return <div className="py-16 text-center text-sm text-slate-400">Loading telemetry analytics...</div>;
  }

  const t = overview.totals;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-white flex items-center gap-2.5">
          <TrendingUp className="w-7 h-7 text-sky-400" /> Statistics & Telemetry
        </h1>
        <p className="text-sm text-slate-400">Track WPM velocity, precision trends, weak-key heatmaps, daily challenges, and achievements.</p>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="glass-card rounded-2xl p-4">
          <div className="text-[11px] uppercase text-slate-400">Weekly Avg WPM</div>
          <div className="text-2xl font-display font-bold text-sky-400 mt-1">{overview.weekly.avg_wpm}</div>
          <div className="text-xs text-slate-500 mt-1">{overview.weekly.races} races in 7d</div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-[11px] uppercase text-slate-400">Monthly Avg WPM</div>
          <div className="text-2xl font-display font-bold text-indigo-400 mt-1">{overview.monthly.avg_wpm}</div>
          <div className="text-xs text-slate-500 mt-1">{overview.monthly.races} races in 30d</div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-[11px] uppercase text-slate-400">Total Words Typed</div>
          <div className="text-2xl font-display font-bold text-emerald-400 mt-1">{t.total_words.toLocaleString()}</div>
          <div className="text-xs text-slate-500 mt-1">{Math.round(t.total_time_seconds / 60)} min active</div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-[11px] uppercase text-slate-400">Peak Record</div>
          <div className="text-2xl font-display font-bold text-amber-400 mt-1">{t.best_wpm} WPM</div>
          <div className="text-xs text-slate-500 mt-1">{t.wins} competitive wins</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-2xl p-5">
          <h2 className="font-display font-semibold text-white mb-4">WPM Progression</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.progression}>
                <defs>
                  <linearGradient id="wpmGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #334155', borderRadius: 12 }} />
                <Area type="monotone" dataKey="wpm" stroke="#38bdf8" strokeWidth={2.5} fill="url(#wpmGrad)" name="Net WPM" />
                <Area type="monotone" dataKey="raw_wpm" stroke="#818cf8" strokeWidth={1.5} fill="none" name="Raw WPM" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <h2 className="font-display font-semibold text-white mb-4">Accuracy (%) & Daily Activity</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.daily_activity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #334155', borderRadius: 12 }} />
                <Bar dataKey="words" fill="#10b981" radius={[6, 6, 0, 0]} name="Words Typed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Weak Keys + Daily Challenges */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-2xl p-5">
          <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
            <Target className="w-4 h-4 text-rose-400" /> Most Difficult Keys
          </h2>
          {overview.weak_keys.length === 0 ? (
            <div className="text-sm text-slate-400 py-8 text-center">Complete a few races to populate your key-level error heatmap.</div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {overview.weak_keys.map((k: any) => (
                <div key={k.key} className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 text-center">
                  <div className="font-mono font-bold text-lg text-rose-400">{k.key}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{k.errors} misses</div>
                  <div className="text-[10px] font-mono text-slate-500">{k.error_rate}% err</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Daily Challenges
          </h2>
          <div className="space-y-3">
            {challenges.map((c) => (
              <div key={c.id} className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
                <div className="flex items-center justify-between mb-1">
                  <div className="font-semibold text-white text-sm">{c.title}</div>
                  <span className="text-[11px] font-mono text-emerald-400">+{c.xp_reward} XP</span>
                </div>
                <div className="text-xs text-slate-400 mb-2">{c.description}</div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${c.completed ? 'bg-emerald-400' : 'bg-sky-400'}`}
                    style={{ width: `${Math.min(100, (c.progress / c.target) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Achievements */}
      <div className="glass-panel rounded-2xl p-5">
        <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-400" /> Achievements ({achievements.filter((a) => a.unlocked).length}/{achievements.length})
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {achievements.map((a) => (
            <div
              key={a.id}
              className={`rounded-2xl p-4 border transition ${
                a.unlocked
                  ? 'bg-amber-500/10 border-amber-400/40'
                  : 'bg-slate-950/60 border-slate-800 opacity-70'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="font-display font-semibold text-white text-sm">{a.title}</div>
                <span className="text-[10px] font-mono text-amber-300">+{a.xp_reward} XP</span>
              </div>
              <p className="text-xs text-slate-400 mb-2.5">{a.description}</p>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${a.unlocked ? 'bg-amber-400' : 'bg-sky-500'}`}
                  style={{ width: `${a.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
