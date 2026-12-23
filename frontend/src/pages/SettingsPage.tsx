import React, { useState } from 'react';
import { Keyboard, Monitor, Settings as SettingsIcon, Volume2, Gamepad2, Maximize2, Check, User as UserIcon, Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ENGINE_SOUND_PROFILES, soundEngine } from '../lib/audio';
import { AvatarBadge } from '../components/ui/AvatarBadge';
import { APP_NAME } from '../config/brand';

const AVATARS = ['apex', 'nova', 'sakura', 'pulse', 'bolt', 'orbit', 'crown', 'trophy'];
const AVATAR_COLORS = ['#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#818cf8', '#ef4444', '#22d3ee', '#e2e8f0'];

export const SettingsPage: React.FC = () => {
  const { user, isGuest, openAuth, settings, updateSettings, updateProfile } = useAuth();
  const [savedNotice, setSavedNotice] = useState(false);
  const [displayName, setDisplayName] = useState(user?.profile.display_name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.profile.bio || '');
  const [avatar, setAvatar] = useState(user?.profile.avatar || 'apex');
  const [avatarColor, setAvatarColor] = useState(user?.profile.avatar_color || '#38bdf8');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [audioMeter, setAudioMeter] = useState({ state: 'ready', rms: 0, peak: 0 });

  React.useEffect(() => {
    const t = window.setInterval(() => {
      const st = soundEngine.getStatus();
      setAudioMeter({ state: st.contextState, rms: st.rms, peak: st.peak });
    }, 120);
    return () => window.clearInterval(t);
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    try {
      await updateProfile({
        username: username.trim().toLowerCase(),
        display_name: displayName.trim(),
        bio: bio.trim(),
        avatar,
        avatar_color: avatarColor,
      });
      setProfileMsg('Profile updated!');
      setTimeout(() => setProfileMsg(''), 2000);
    } catch (err: any) {
      setProfileErr(err.message || 'Could not update profile');
    }
  };

  const patch = async (obj: any) => {
    await updateSettings(obj);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1200);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const Slider = ({ label, field }: { label: string; field: keyof typeof settings }) => {
    const val = Number(settings[field] ?? 0.5);
    return (
      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-slate-300">{label}</span>
          <span className="font-mono text-sky-400">{Math.round(val * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={val}
          onChange={(e) => patch({ [field]: Number(e.target.value) })}
          className="w-full accent-sky-400"
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-white flex items-center gap-2.5">
            <SettingsIcon className="w-7 h-7 text-sky-400" /> Settings
          </h1>
          <p className="text-sm text-slate-400">Preferences sync directly to your {APP_NAME} profile in the database.</p>
        </div>
        {savedNotice && (
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-mono">
            <Check className="w-3.5 h-3.5" /> Saved
          </span>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* Driver Profile & Username Editor */}
        {isGuest ? (
          <div className="lg:col-span-2 glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display font-semibold text-white flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-sky-400" /> Guest Session ({user?.profile.display_name})
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Audio, engine sounds, and typing settings still work right now. Log in to save preferences and pick a permanent username.
              </p>
            </div>
            <button
              onClick={() => openAuth('login')}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition"
            >
              Log in / Create account
            </button>
          </div>
        ) : (
        <form onSubmit={handleSaveProfile} className="lg:col-span-2 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display font-semibold text-white flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-sky-400" /> Driver Profile & Username
            </h2>
            <div className="flex items-center gap-2">
              {profileMsg && <span className="text-xs text-emerald-400 font-mono">{profileMsg}</span>}
              {profileErr && <span className="text-xs text-rose-400 font-mono">{profileErr}</span>}
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition"
              >
                Save Profile
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-4 items-start">
            <div className="flex items-center gap-4">
              <AvatarBadge avatar={avatar} color={avatarColor} size="xl" online />
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {AVATARS.map((a) => (
                    <button
                      type="button"
                      key={a}
                      onClick={() => setAvatar(a)}
                      className={`px-2 py-1 rounded text-[10px] font-mono capitalize border transition ${
                        avatar === a ? 'border-sky-400 bg-sky-500/20 text-sky-300' : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      type="button"
                      key={hex}
                      onClick={() => setAvatarColor(hex)}
                      className={`w-5 h-5 rounded-full border-2 ${avatarColor === hex ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Display Name</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  minLength={2}
                  maxLength={60}
                  required
                  className="w-full bg-slate-950 border border-slate-800 focus:border-sky-400 rounded-xl px-3 py-2 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Username (@handle)</label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                  minLength={3}
                  maxLength={32}
                  required
                  className="w-full bg-slate-950 border border-slate-800 focus:border-sky-400 rounded-xl px-3 py-2 text-sm font-mono text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Driver Bio</label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={4}
                maxLength={240}
                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-400 rounded-xl px-3 py-2 text-sm text-white outline-none"
              />
            </div>
          </div>
        </form>
        )}

        {/* Typing Settings */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="font-display font-semibold text-white flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-sky-400" /> Typing Engine
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Default Duration</label>
              <select
                value={settings.test_duration}
                onChange={(e) => patch({ test_duration: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
              >
                {[15, 30, 60, 120].map((v) => <option key={v} value={v}>{v} seconds</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Caret Style</label>
              <select
                value={settings.caret_style}
                onChange={(e) => patch({ caret_style: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="bar">Bar</option>
                <option value="block">Block</option>
                <option value="underline">Underline</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            {[
              { label: 'Punctuation', field: 'punctuation' },
              { label: 'Numbers', field: 'numbers' },
              { label: 'Capitalisation', field: 'capitalization' },
              { label: 'Smooth Scroll', field: 'smooth_scrolling' },
            ].map((item) => (
              <label key={item.field} className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean((settings as any)[item.field])}
                  onChange={(e) => patch({ [item.field]: e.target.checked })}
                  className="accent-sky-400"
                />
                {item.label}
              </label>
            ))}
          </div>
        </div>

        {/* Gameplay Settings */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="font-display font-semibold text-white flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-emerald-400" /> Gameplay
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Camera Angle</label>
              <select
                value={settings.camera_angle}
                onChange={(e) => patch({ camera_angle: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="chase">Dynamic Chase</option>
                <option value="low">Low Bumper</option>
                <option value="cockpit">Cockpit Hood</option>
                <option value="aerial">Aerial Broadcast</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Solo AI Opponents</label>
              <select
                value={settings.opponent_count}
                onChange={(e) => patch({ opponent_count: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
              >
                {[0, 1, 2, 3, 4].map((v) => <option key={v} value={v}>{v} rivals</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Default Difficulty</label>
            <div className="grid grid-cols-3 gap-2">
              {['easy', 'medium', 'hard'].map((d) => (
                <button
                  key={d}
                  onClick={() => patch({ difficulty: d, race_difficulty: d })}
                  className={`py-2 rounded-xl text-xs font-semibold capitalize border transition ${
                    settings.difficulty === d ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Audio Settings */}
        <div className="glass-panel rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-white flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-amber-400" /> Audio Mixer
            </h2>
            <label className="flex items-center gap-2 text-xs text-rose-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.mute_all}
                onChange={(e) => patch({ mute_all: e.target.checked })}
                className="accent-rose-400"
              />
              Mute All
            </label>
          </div>
          <Slider label="Master Volume" field="master_volume" />
          <Slider label="Background Music" field="music_volume" />
          <Slider label="Vehicle Engine" field="engine_volume" />
          <Slider label="Keyboard Click" field="typing_volume" />
          <Slider label="Countdown & Start" field="countdown_volume" />
          <Slider label="Finish & Victory" field="finish_volume" />
          <Slider label="Error Feedback" field="error_volume" />

          {/* Famous Car Engine Sound Profiles */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Car Engine Sound Profile
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                <button
                  type="button"
                  onClick={() => soundEngine.playBackfire(settings.engine_sound_profile)}
                  className="px-2 py-0.5 rounded-md bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/40 text-orange-200 transition"
                >
                  Test sound
                </button>
                <span className={audioMeter.state === 'running' ? 'text-emerald-400' : 'text-slate-400'}>
                  {audioMeter.state}
                </span>
                <div className="w-16 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-400 transition-all duration-75"
                    style={{ width: `${Math.min(100, Math.round(audioMeter.rms * 240))}%` }}
                  />
                </div>
                <span className="tabular-nums w-10 text-right">{Math.round(audioMeter.peak * 100)}%</span>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {ENGINE_SOUND_PROFILES.map((prof) => {
                const active = (settings.engine_sound_profile || 'default') === prof.id;
                return (
                  <div
                    key={prof.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                      active ? 'border-amber-400/70 bg-amber-500/10' : 'border-slate-800 bg-slate-950/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        patch({ engine_sound_profile: prof.id });
                        soundEngine.previewEngine(prof.id);
                      }}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-semibold text-white truncate">{prof.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{prof.tagline}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        patch({ engine_sound_profile: prof.id });
                        soundEngine.previewEngine(prof.id);
                      }}
                      title="Rev preview"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-300 shrink-0"
                    >
                      <Play className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Visual Settings */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="font-display font-semibold text-white flex items-center gap-2">
            <Monitor className="w-4 h-4 text-indigo-400" /> Graphics & Display
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Graphics Quality</label>
              <select
                value={settings.graphics_quality}
                onChange={(e) => patch({ graphics_quality: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="ultra">Ultra</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Target FPS Limit</label>
              <select
                value={settings.fps_limit}
                onChange={(e) => patch({ fps_limit: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
              >
                {[30, 60, 120, 144].map((v) => <option key={v} value={v}>{v} FPS</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            {[
              { label: 'Shadows', field: 'shadows' },
              { label: 'Bloom', field: 'bloom' },
              { label: 'Motion Blur', field: 'motion_blur' },
              { label: 'Camera Shake', field: 'camera_shake' },
            ].map((item) => (
              <label key={item.field} className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean((settings as any)[item.field])}
                  onChange={(e) => patch({ [item.field]: e.target.checked })}
                  className="accent-sky-400"
                />
                {item.label}
              </label>
            ))}
          </div>

          <button
            onClick={toggleFullscreen}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white transition"
          >
            <Maximize2 className="w-3.5 h-3.5" /> Toggle Fullscreen Mode
          </button>
        </div>
      </div>
    </div>
  );
};
