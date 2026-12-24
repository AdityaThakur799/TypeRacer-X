import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Gauge, Mail, Lock, User as UserIcon, ArrowRight, Play, LogIn, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { MapPreviewScene } from '../components/three/MapPreviewScene';
import { BrandLogo } from '../components/ui/BrandLogo';
import { APP_NAME } from '../config/brand';

interface AuthScreenProps {
  initialMode?: 'welcome' | 'login' | 'register';
  canClose?: boolean;
  onClose?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'welcome',
  canClose = false,
  onClose,
}) => {
  const { login, register, continueAsGuest } = useAuth();
  const [mode, setMode] = useState<'welcome' | 'login' | 'register' | 'forgot'>(initialMode);
  const [guestNickname, setGuestNickname] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setInfo('');
  }, [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const cleanIdentifier = identifier.trim();
    const cleanUsername = username.trim();
    const cleanDisplayName = displayName.trim();
    const cleanEmail = email.trim();

    if (mode === 'register') {
      if (cleanUsername.length < 3 || cleanUsername.length > 32) {
        setError('Username must be between 3 and 32 characters.');
        return;
      }
      if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
        setError('Username can only contain letters, numbers, and underscores (_) — no spaces.');
        return;
      }
      if (cleanDisplayName && cleanDisplayName.length < 2) {
        setError('Display name must be at least 2 characters (or leave it blank to use your username).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
    } else if (mode === 'login') {
      if (cleanIdentifier.length < 2) {
        setError('Please enter your username or email.');
        return;
      }
      if (!password) {
        setError('Please enter your password.');
        return;
      }
    } else if (mode === 'forgot') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid email address.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await login(cleanIdentifier, password);
      } else if (mode === 'register') {
        await register(cleanUsername, cleanEmail, password, cleanDisplayName || undefined);
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string }>('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail }),
        });
        setInfo(res.message);
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setBusy(true);
    try {
      await continueAsGuest(guestNickname || 'Guest Pilot');
    } catch (err: any) {
      setError(err.message || 'Could not start guest session');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#05080f] flex items-center justify-center p-4">
      <div className="absolute inset-0 opacity-55">
        <MapPreviewScene mapId="neon-cyber-city" vehicleId="valkyrie-x" vehicleColor="#38bdf8" />
      </div>
      <div className="absolute inset-0 bg-gradient-to-r from-[#05080f]/95 via-[#05080f]/75 to-[#05080f]/85" />

      <div className="relative z-10 w-full max-w-5xl grid md:grid-cols-2 gap-8 items-center">
        {/* Left brand hero */}
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4 }}
          className="hidden md:block space-y-6"
        >
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-mono uppercase tracking-widest">
            <Gauge className="w-3.5 h-3.5" /> 3D Competitive Typing
          </div>
          <BrandLogo size="lg" />
          <p className="text-slate-300 text-base leading-relaxed max-w-md">
            Jump straight into racing solo, practicing tech definitions, or competing live in multiplayer — no account required. Create an account anytime to save your score history.
          </p>
          <div className="grid grid-cols-3 gap-3 max-w-md pt-2">
            {[
              ['7 Worlds', '3D circuits'],
              ['8 Vehicles', 'Custom paint'],
              ['2–8 Racers', 'Live sync'],
            ].map(([title, sub]) => (
              <div key={title} className="glass-card rounded-2xl p-3.5">
                <div className="font-display font-bold text-white text-sm">{title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right Welcome / Auth card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="glass-panel rounded-3xl p-7 md:p-8 shadow-2xl border border-slate-700/60"
        >
          {mode === 'welcome' ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-display font-bold text-white">Welcome to {APP_NAME}</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Play immediately as a guest, or sign in to save your race history and climb the leaderboard.
                  </p>
                </div>
                {canClose && onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded-lg bg-slate-800/80"
                  >
                    Close
                  </button>
                )}
              </div>

              {/* Continue without login (with multiplayer nickname!) */}
              <form onSubmit={handleGuest} className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <label className="text-xs font-medium text-slate-300 block">
                  Nickname for Multiplayer (optional)
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={guestNickname}
                    onChange={(e) => setGuestNickname(e.target.value)}
                    placeholder="Guest Pilot"
                    maxLength={24}
                    className="w-full bg-slate-950/90 border border-slate-800 focus:border-emerald-400 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white outline-none transition"
                  />
                </div>
                <button
                  disabled={busy}
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-display font-bold text-sm transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {busy ? 'Starting...' : 'Continue without login'}
                </button>
                <div className="text-[11px] text-slate-400 text-center">
                  Play solo, practice & multiplayer right away • Guest scores are not saved
                </div>
              </form>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(''); }}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition"
                >
                  <LogIn className="w-4 h-4" /> Log in
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(''); }}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-sm transition"
                >
                  <UserPlus className="w-4 h-4" /> Create account
                </button>
              </div>

              {error && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">{error}</div>}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-2xl font-display font-bold text-white">
                    {mode === 'login' ? 'Log in' : mode === 'register' ? 'Create account' : 'Reset password'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {mode === 'login'
                      ? 'Save your WPM progression, streaks, and match history'
                      : mode === 'register'
                        ? 'Claim your handle and track every race'
                        : 'Enter your email for reset instructions'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => (canClose && onClose ? onClose() : setMode('welcome'))}
                  className="text-xs text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg bg-slate-800/80"
                >
                  {canClose ? 'Close' : 'Back'}
                </button>
              </div>

              {mode !== 'forgot' && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/70 border border-slate-800 mb-5">
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setError(''); }}
                    className={`py-2 text-xs font-semibold rounded-lg transition ${
                      mode === 'login' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Log in
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('register'); setError(''); }}
                    className={`py-2 text-xs font-semibold rounded-lg transition ${
                      mode === 'register' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Create account
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'login' && (
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Username or email"
                      className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white outline-none transition"
                    />
                  </div>
                )}

                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={32}
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="Username"
                          className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl pl-10 pr-3 py-2.5 text-sm text-white outline-none transition"
                        />
                      </div>
                      <input
                        type="text"
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Display name (optional)"
                        className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none transition"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 px-1">
                      Username: 3–32 characters (letters, numbers, or underscore, no spaces)
                    </p>
                  </div>
                )}

                {(mode === 'register' || mode === 'forgot') && (
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white outline-none transition"
                    />
                  </div>
                )}

                {mode !== 'forgot' && (
                  <div className="space-y-1">
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'register' ? 6 : 1}
                        maxLength={128}
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'Password (min 6 characters)' : 'Password'}
                        className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white outline-none transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-3 text-slate-500 hover:text-slate-300 transition"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {error && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">{error}</div>}
                {info && <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">{info}</div>}

                <button
                  disabled={busy}
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition"
                >
                  {busy ? 'Authenticating...' : mode === 'login' ? 'Log in' : mode === 'register' ? 'Create account' : 'Send reset link'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="w-full mt-3 text-[11px] text-slate-400 hover:text-sky-300 transition"
                >
                  Forgot password?
                </button>
              )}

              <button
                type="button"
                onClick={() => setMode('welcome')}
                className="w-full mt-3 pt-3 border-t border-slate-800 text-xs text-emerald-400 hover:text-emerald-300 transition"
              >
                Or continue without login →
              </button>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
};
