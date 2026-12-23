import React, { useState } from 'react';
import { BookOpen, Code2, Keyboard, Play, Quote, Sparkles, Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { loadWeakKeys } from '../lib/weakKeys';
import { RaceLaunchConfig } from '../types';

const MODES = [
  { id: 'sentences', label: 'Sentences', desc: 'Balanced racing prose', icon: BookOpen },
  { id: 'words', label: 'Random Words', desc: 'Pure Monkeytype rhythm', icon: Keyboard },
  { id: 'vocabulary', label: 'Hard Vocabulary', desc: 'Advanced lexicons', icon: Sparkles },
  { id: 'quotes', label: 'Quotes', desc: 'High-focus passages', icon: Quote },
  { id: 'code', label: 'Code Snippets', desc: 'TS, Python & SQL syntax', icon: Code2 },
  { id: 'interview', label: 'Tech Interview', desc: 'CS & system design text', icon: BookOpen },
  { id: 'weak_keys', label: 'Weak-Key Drill', desc: 'Targets your mistyped keys', icon: Target },
  { id: 'custom', label: 'Custom Text', desc: 'Paste any passage', icon: Keyboard },
];

interface PracticePageProps {
  onLaunchRace: (cfg: RaceLaunchConfig) => void;
}

export const PracticePage: React.FC<PracticePageProps> = ({ onLaunchRace }) => {
  const { user, isGuest, settings, updateSettings } = useAuth();
  const [contentMode, setContentMode] = useState(settings.content_mode || 'sentences');
  const [difficulty, setDifficulty] = useState(settings.difficulty || 'medium');
  const [duration, setDuration] = useState(settings.test_duration || 60);
  const [wordLimit, setWordLimit] = useState(0);
  const [customText, setCustomText] = useState(settings.custom_text || '');
  const [weakNotice, setWeakNotice] = useState<string | null>(null);

  const handleStart = async () => {
    setWeakNotice(null);
    let weakKeys: string[] | undefined;
    let weakKeyBaseline;
    if (contentMode === 'weak_keys') {
      const loaded = await loadWeakKeys(isGuest);
      if (!loaded.ready) {
        setWeakNotice('Play a few races first');
        return;
      }
      weakKeys = loaded.weakKeys.map((w) => w.key);
      weakKeyBaseline = loaded.weakKeys;
    }

    updateSettings({
      content_mode: contentMode,
      difficulty,
      test_duration: duration,
      custom_text: customText,
    }).catch(() => {});

    onLaunchRace({
      mode: 'practice',
      mapId: user?.profile.selected_map_id || 'forest-road',
      vehicleId: user?.profile.selected_vehicle_id || 'vx-gt',
      vehicleColor: user?.profile.vehicle_color || '#10b981',
      difficulty,
      contentMode,
      durationSeconds: duration,
      wordLimit,
      customText,
      weakKeys,
      weakKeyBaseline,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-white">Practice Studio</h1>
        <p className="text-sm text-slate-400">Focused accuracy, speed, code syntax, and weak-key drills with zero opponent pressure.</p>
      </div>

      {/* Mode grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {MODES.map((m) => {
          const active = contentMode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setContentMode(m.id)}
              className={`text-left p-4 rounded-2xl border transition ${
                active
                  ? 'bg-sky-500/15 border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.14)]'
                  : 'glass-card hover:border-slate-600'
              }`}
            >
              <m.icon className={`w-5 h-5 mb-2.5 ${active ? 'text-sky-400' : 'text-slate-400'}`} />
              <div className="font-display font-semibold text-white text-sm">{m.label}</div>
              <div className="text-xs text-slate-400 mt-0.5">{m.desc}</div>
            </button>
          );
        })}
      </div>

      {contentMode === 'custom' && (
        <div className="glass-panel rounded-2xl p-5">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">
            Paste Custom Practice Text
          </label>
          <textarea
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            rows={4}
            placeholder="Paste an article, documentation excerpt, or speech to practice..."
            className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl p-3.5 text-sm font-mono text-white outline-none"
          />
        </div>
      )}

      {weakNotice && (
        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-4 py-2.5">
          {weakNotice}
        </div>
      )}

      {/* Toggles & Launch */}
      <div className="glass-panel rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">Duration</div>
            <div className="flex gap-1.5">
              {[
                { label: '1 min', value: 60 },
                { label: '2 min', value: 120 },
                { label: '5 min', value: 300 },
                { label: '7 min', value: 420 },
                { label: '10 min', value: 600 },
              ].map((d) => (
                <button
                  key={d.value}
                  onClick={() => setDuration(d.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition ${
                    duration === d.value ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">Words</div>
            <div className="flex gap-1.5">
              {[0, 10, 25, 50, 100].map((w) => (
                <button
                  key={w}
                  onClick={() => setWordLimit(w)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition ${
                    wordLimit === w ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {w === 0 ? 'Auto' : w}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">Difficulty</div>
            <div className="flex flex-wrap gap-1.5">
              {['beginner', 'easy', 'medium', 'hard', 'advanced'].map((d) => (
                <button
                  key={d}
                  onClick={() => setDifficulty(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs capitalize border transition ${
                    difficulty === d ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-4">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.punctuation}
                onChange={(e) => updateSettings({ punctuation: e.target.checked })}
                className="accent-sky-400"
              />
              Punctuation
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.numbers}
                onChange={(e) => updateSettings({ numbers: e.target.checked })}
                className="accent-sky-400"
              />
              Numbers
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.capitalization}
                onChange={(e) => updateSettings({ capitalization: e.target.checked })}
                className="accent-sky-400"
              />
              Caps
            </label>
          </div>
        </div>

        <button
          onClick={handleStart}
          className="flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm shrink-0 transition"
        >
          <Play className="w-4 h-4 fill-current" /> Start Practice
        </button>
      </div>
    </div>
  );
};
