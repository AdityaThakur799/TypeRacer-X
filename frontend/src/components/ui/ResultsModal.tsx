import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Award, Check, Copy, Map, RotateCcw, Target, Trophy, Home } from 'lucide-react';
import { RoomParticipant } from '../../types';
import { WeakKeyComparison } from '../../lib/weakKeys';
import { APP_NAME } from '../../config/brand';
import { AvatarBadge } from './AvatarBadge';

export interface RaceFinishSummary {
  wpm: number;
  rawWpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  totalChars: number;
  durationSeconds: number;
  position: number;
  totalPlayers: number;
  xpEarned: number;
  isPersonalBest: boolean;
  newAchievements: Array<{ id: string; title: string; xp_reward: number }>;
  standings?: RoomParticipant[];
  mode: string;
  contentMode?: string;
  mapName: string;
  isGuest?: boolean;
  isPractice?: boolean;
  weakKeyComparisons?: WeakKeyComparison[];
}

interface ResultsModalProps {
  summary: RaceFinishSummary;
  onRaceAgain: () => void;
  onPracticeWeakKeys?: () => void;
  weakKeysNotice?: string | null;
  onChangeMap: () => void;
  onDashboard: () => void;
}

export const ResultsModal: React.FC<ResultsModalProps> = ({
  summary,
  onRaceAgain,
  onPracticeWeakKeys,
  weakKeysNotice,
  onChangeMap,
  onDashboard,
}) => {
  const [copied, setCopied] = useState(false);

  const handleShare = () => {
    const text = `${APP_NAME} Result (${summary.mapName}): ${summary.wpm} WPM | ${summary.accuracy}% ACC | P${summary.position}/${summary.totalPlayers}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        className="w-full max-w-2xl glass-panel rounded-3xl p-6 md:p-8 shadow-2xl border border-slate-700/60 max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-sky-400 mb-1">
              <Trophy className="w-3.5 h-3.5" />
              {summary.contentMode === 'weak_keys'
                ? 'Weak Keys Practice Complete'
                : `${summary.mode} race complete`}
            </div>
            <h2 className="text-2xl md:text-3xl font-display font-bold text-white">
              {summary.isPractice
                ? 'Practice Complete!'
                : summary.position === 1
                  ? 'Victory!'
                  : `Finished P${summary.position}`}
            </h2>
            <p className="text-sm text-slate-400">{summary.mapName}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {summary.isPersonalBest && !summary.isPractice && (
              <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                New Personal Best
              </span>
            )}
            {summary.isPractice ? (
              <span className="px-3 py-1.5 rounded-full text-xs font-mono font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                Not ranked
              </span>
            ) : summary.isGuest ? (
              <span className="px-3 py-1.5 rounded-full text-xs font-mono font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                Guest • Not saved
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-full text-xs font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                +{summary.xpEarned} XP
              </span>
            )}
          </div>
        </div>

        {/* Core metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Net WPM</div>
            <div className="text-3xl font-display font-bold text-sky-400 mt-1">{summary.wpm}</div>
          </div>
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Accuracy</div>
            <div className="text-3xl font-display font-bold text-emerald-400 mt-1">{summary.accuracy}%</div>
          </div>
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Raw WPM</div>
            <div className="text-3xl font-display font-bold text-slate-100 mt-1">{summary.rawWpm}</div>
          </div>
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Duration</div>
            <div className="text-3xl font-display font-bold text-slate-100 mt-1">{summary.durationSeconds}s</div>
          </div>
        </div>

        {/* Weak Keys Before vs. After Comparison */}
        {summary.weakKeyComparisons && summary.weakKeyComparisons.length > 0 && (
          <div className="mb-5 rounded-2xl bg-slate-950/80 border border-amber-500/30 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-3 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" /> Weak Key Accuracy: Before vs. After
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {summary.weakKeyComparisons.map((c) => (
                <div key={c.key} className="rounded-xl bg-slate-900 border border-slate-800 p-3 text-center font-mono">
                  <div className="text-lg font-bold text-amber-300">{c.key.toUpperCase()}</div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {c.beforeAcc}% → <span className="text-white font-semibold">{c.afterAcc}%</span>
                  </div>
                  <div
                    className={`text-[10px] font-bold mt-0.5 ${
                      c.delta > 0 ? 'text-emerald-400' : c.delta < 0 ? 'text-rose-400' : 'text-slate-400'
                    }`}
                  >
                    {c.delta > 0 ? `+${c.delta}%` : `${c.delta}%`}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {c.sessionAttempts} tries
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Characters breakdown */}
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-xl px-4 py-2.5 mb-5">
          <span>Chars: <strong className="text-white">{summary.totalChars}</strong></span>
          <span className="text-emerald-400">Correct: {summary.correctChars}</span>
          <span className="text-rose-400">Mistakes: {summary.incorrectChars}</span>
          {!summary.isPractice && (
            <span>Position: <strong className="text-sky-300">P{summary.position} / {summary.totalPlayers}</strong></span>
          )}
        </div>

        {summary.newAchievements.length > 0 && (
          <div className="mb-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" /> Achievements Unlocked
            </div>
            <div className="flex flex-wrap gap-2">
              {summary.newAchievements.map((a) => (
                <span key={a.id} className="px-3 py-1 rounded-full text-xs bg-amber-500/15 border border-amber-400/30 text-amber-200">
                  {a.title} (+{a.xp_reward} XP)
                </span>
              ))}
            </div>
          </div>
        )}

        {summary.standings && summary.standings.length > 1 && (
          <div className="mb-6">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Race Classification
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {summary.standings.map((p, idx) => (
                <div
                  key={p.user_id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/60 border border-slate-800 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`font-mono font-bold w-6 ${idx === 0 ? 'text-amber-300' : 'text-slate-400'}`}>
                      P{idx + 1}
                    </span>
                    <AvatarBadge avatar={p.avatar} color={p.avatar_color} size="sm" />
                    <span className="font-medium text-white">{p.display_name}</span>
                    {p.is_bot && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">AI</span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 font-mono text-xs">
                    <span className="text-sky-300">{p.wpm} WPM</span>
                    <span className="text-emerald-300">{p.accuracy}%</span>
                    <span className="text-slate-400">{Math.round(p.progress)}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {weakKeysNotice && (
          <div className="mb-3 text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3.5 py-2 text-center">
            {weakKeysNotice}
          </div>
        )}

        {/* Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <button
            onClick={onRaceAgain}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Race Again
          </button>
          {onPracticeWeakKeys && (
            <button
              onClick={onPracticeWeakKeys}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 font-semibold text-xs transition"
            >
              <Target className="w-3.5 h-3.5" /> Practice weak keys
            </button>
          )}
          <button
            onClick={onChangeMap}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-xs border border-slate-700 transition"
          >
            <Map className="w-3.5 h-3.5" /> Change Map
          </button>
          <button
            onClick={handleShare}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-xs border border-slate-700 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Share'}
          </button>
          <button
            onClick={onDashboard}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 font-medium text-xs border border-slate-700/80 transition"
          >
            <Home className="w-3.5 h-3.5" /> Dashboard
          </button>
        </div>
      </motion.div>
    </div>
  );
};
