import React, { useEffect, useState } from 'react';
import { Award, Crown, Trophy } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { AvatarBadge } from '../components/ui/AvatarBadge';
import { APP_NAME } from '../config/brand';

export const LeaderboardPage: React.FC = () => {
  const [scope, setScope] = useState<'global' | 'weekly' | 'monthly' | 'friends'>('global');
  const [metric, setMetric] = useState<'best_wpm' | 'avg_wpm' | 'accuracy'>('best_wpm');
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch(`/leaderboard?scope=${scope}&metric=${metric}`)
      .then((res) => setEntries(res.entries || []))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [scope, metric]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-white flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-400" /> Leaderboards
          </h1>
          <p className="text-sm text-slate-400">Ranked by server-validated WPM and precision across every {APP_NAME} circuit.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="flex gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
            {(['global', 'weekly', 'monthly', 'friends'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                  scope === s ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
            {[
              { id: 'best_wpm', label: 'Peak WPM' },
              { id: 'avg_wpm', label: 'Avg WPM' },
              { id: 'accuracy', label: 'Accuracy' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setMetric(m.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  metric === m.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Podium top 3 */}
      {entries.length >= 3 && (
        <div className="grid md:grid-cols-3 gap-4">
          {entries.slice(0, 3).map((e, i) => (
            <div
              key={e.user_id}
              className={`glass-panel rounded-2xl p-5 border ${
                i === 0 ? 'border-amber-400/50 shadow-[0_0_30px_rgba(251,191,36,0.12)]' : 'border-slate-700/60'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className={`font-mono font-bold text-sm ${i === 0 ? 'text-amber-300' : i === 1 ? 'text-slate-200' : 'text-orange-300'}`}>
                  #{e.rank}
                </span>
                {i === 0 ? <Crown className="w-5 h-5 text-amber-400" /> : <Award className="w-4 h-4 text-slate-400" />}
              </div>
              <div className="flex items-center gap-3">
                <AvatarBadge avatar={e.avatar} color={e.avatar_color} size="lg" />
                <div>
                  <div className="font-display font-bold text-white">{e.display_name}</div>
                  <div className="text-xs font-mono text-slate-400">@{e.username} • Lv.{e.level}</div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-800/80 text-center font-mono">
                <div>
                  <div className="text-[10px] text-slate-500">BEST</div>
                  <div className="text-sm font-bold text-sky-400">{e.best_wpm}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">AVG</div>
                  <div className="text-sm font-bold text-slate-200">{e.avg_wpm}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">ACC</div>
                  <div className="text-sm font-bold text-emerald-400">{e.avg_accuracy}%</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full standings table */}
      <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading rankings...</div>
        ) : entries.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">No entries recorded for this filter yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <th className="text-left pb-3 font-medium">Rank</th>
                <th className="text-left pb-3 font-medium">Pilot</th>
                <th className="text-right pb-3 font-medium">Level</th>
                <th className="text-right pb-3 font-medium">Peak WPM</th>
                <th className="text-right pb-3 font-medium">Avg WPM</th>
                <th className="text-right pb-3 font-medium">Accuracy</th>
                <th className="text-right pb-3 font-medium">Races</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {entries.map((e) => (
                <tr key={e.user_id} className={e.is_me ? 'bg-sky-500/10' : 'hover:bg-slate-800/30 transition'}>
                  <td className="py-3 font-mono font-bold text-slate-300">#{e.rank}</td>
                  <td className="py-3">
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge avatar={e.avatar} color={e.avatar_color} size="sm" />
                      <div>
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          {e.display_name}
                          {e.is_me && <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">YOU</span>}
                        </div>
                        <div className="text-[11px] text-slate-500">@{e.username}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 text-right font-mono text-slate-300">Lv.{e.level}</td>
                  <td className="py-3 text-right font-mono font-bold text-sky-400">{e.best_wpm}</td>
                  <td className="py-3 text-right font-mono text-slate-200">{e.avg_wpm}</td>
                  <td className="py-3 text-right font-mono text-emerald-400">{e.avg_accuracy}%</td>
                  <td className="py-3 text-right font-mono text-slate-400">{e.total_races}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
