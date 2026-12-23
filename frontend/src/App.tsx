import React, { useState } from 'react';
import {
  BarChart3, Flag, Gauge, Home, Keyboard, LogIn, LogOut, Menu, Settings, Trophy, Users, X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NavPage, RaceLaunchConfig } from './types';
import { AuthScreen } from './pages/AuthScreen';
import { HomeDashboard } from './pages/HomeDashboard';
import { PlayHub } from './pages/PlayHub';
import { MultiplayerPage } from './pages/MultiplayerPage';
import { PracticePage } from './pages/PracticePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { FriendsPage } from './pages/FriendsPage';
import { SettingsPage } from './pages/SettingsPage';
import { RaceArena } from './components/ui/RaceArena';
import { AvatarBadge } from './components/ui/AvatarBadge';
import { BrandLogo } from './components/ui/BrandLogo';
import { APP_NAME } from './config/brand';
import { soundEngine } from './lib/audio';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'play', label: 'Play', icon: Flag },
  { id: 'multiplayer', label: 'Multiplayer', icon: Users },
  { id: 'practice', label: 'Practice', icon: Keyboard },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'statistics', label: 'Statistics', icon: BarChart3 },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const Shell: React.FC = () => {
  const { user, isGuest, loading, authView, openAuth, closeAuth, logout } = useAuth();
  const [page, setPage] = useState<NavPage>('home');
  const [activeRace, setActiveRace] = useState<RaceLaunchConfig | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#05080f] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <BrandLogo size="md" />
          </div>
          <div className="text-xs font-mono text-slate-400">Initializing {APP_NAME}...</div>
        </div>
      </div>
    );
  }

  // First visit welcome screen OR explicitly opened Login / Create account view
  if (!user || authView) {
    return (
      <AuthScreen
        initialMode={authView || 'welcome'}
        canClose={Boolean(user)}
        onClose={closeAuth}
      />
    );
  }

  if (activeRace) {
    return (
      <RaceArena
        key={`${activeRace.mode}-${activeRace.room?.code || ''}-${activeRace.contentMode}-${(activeRace.weakKeys || []).join('')}`}
        config={activeRace}
        onStartWeakKeys={(baseline) => {
          setActiveRace({
            mode: 'practice',
            mapId: user.profile.selected_map_id || 'neon-cyber-city',
            vehicleId: user.profile.selected_vehicle_id || 'vx-gt',
            vehicleColor: user.profile.vehicle_color || '#f59e0b',
            difficulty: 'medium',
            contentMode: 'weak_keys',
            durationSeconds: 60,
            wordLimit: 0,
            weakKeys: baseline.map((b) => b.key),
            weakKeyBaseline: baseline,
          });
        }}
        onExit={(goToMaps) => {
          setActiveRace(null);
          if (goToMaps) setPage('play');
        }}
      />
    );
  }

  const navigate = (p: NavPage) => {
    soundEngine.playClick();
    setPage(p);
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <div className="min-h-screen bg-[#05080f] bg-grid-subtle text-slate-100 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-slate-800/80 bg-[#070b14]/95 backdrop-blur-xl p-5 sticky top-0 h-screen">
        <div className="px-2 mb-8">
          <BrandLogo size="md" showTagline />
        </div>

        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-400/30 shadow-[0_0_20px_rgba(56,189,248,0.08)]'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Bottom Pilot Card */}
        <div className="mt-6 pt-4 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarBadge avatar={user.profile.avatar} color={user.profile.avatar_color} size="sm" online />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{user.profile.display_name}</div>
                <div className="text-[10px] font-mono text-slate-400">
                  {isGuest ? 'Guest • Not saved' : `Lv.${user.profile.level} • ${user.profile.best_wpm} WPM`}
                </div>
              </div>
            </div>
            {isGuest ? (
              <button
                onClick={() => openAuth('login')}
                title="Log in"
                className="p-2 rounded-lg text-sky-400 hover:bg-sky-500/15 transition"
              >
                <LogIn className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={logout}
                title="Log out"
                className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column with Top Header containing Login / Logout button */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between px-4 md:px-7 py-3 bg-[#070b14]/92 border-b border-slate-800/80 backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <div className="lg:hidden flex items-center">
              <BrandLogo size="sm" />
            </div>
            <span className="hidden lg:inline text-xs font-mono uppercase tracking-widest text-slate-400">
              {isGuest ? `Guest: ${user.profile.display_name} • Scores Not Saved` : `Signed in as @${user.username}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isGuest ? (
              <>
                <button
                  onClick={() => openAuth('login')}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition"
                >
                  <LogIn className="w-3.5 h-3.5" /> Log in
                </button>
                <button
                  onClick={() => openAuth('register')}
                  className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-medium text-xs transition"
                >
                  Create account
                </button>
              </>
            ) : (
              <button
                onClick={logout}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-200 hover:text-rose-300 font-medium text-xs transition"
              >
                <LogOut className="w-3.5 h-3.5" /> Log out
              </button>
            )}
            <button onClick={() => setMobileMenu(!mobileMenu)} className="lg:hidden p-2 rounded-lg bg-slate-900 text-slate-200">
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {mobileMenu && (
          <div className="lg:hidden fixed inset-x-0 top-14 z-40 bg-[#070b14]/98 border-b border-slate-800 p-3 grid grid-cols-2 gap-1.5 backdrop-blur-xl">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium ${
                  page === item.id ? 'bg-sky-500/20 text-sky-300' : 'text-slate-300 bg-slate-900/60'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-5 md:p-7 lg:p-8 max-w-7xl w-full mx-auto">
          {page === 'home' && <HomeDashboard onNavigate={navigate} onLaunchRace={setActiveRace} />}
          {page === 'play' && <PlayHub onLaunchRace={setActiveRace} />}
          {page === 'multiplayer' && <MultiplayerPage onLaunchRace={setActiveRace} />}
          {page === 'practice' && <PracticePage onLaunchRace={setActiveRace} />}
          {page === 'leaderboard' && <LeaderboardPage />}
          {page === 'statistics' && <StatisticsPage />}
          {page === 'friends' && <FriendsPage />}
          {page === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
