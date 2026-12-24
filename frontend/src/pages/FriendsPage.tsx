import React, { useEffect, useState } from 'react';
import { Check, LogIn, Search, Send, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { GameRoom } from '../types';
import { AvatarBadge } from '../components/ui/AvatarBadge';

interface FriendsPageProps {
  onOpenRoom?: (room: GameRoom) => void;
}

export const FriendsPage: React.FC<FriendsPageProps> = ({ onOpenRoom }) => {
  const { isGuest, openAuth } = useAuth();
  const [friends, setFriends] = useState<any[]>([]);
  const [incoming, setIncoming] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [invitingId, setInvitingId] = useState<number | null>(null);
  const [invitedIds, setInvitedIds] = useState<Record<number, boolean>>({});

  const loadFriends = async () => {
    if (isGuest) return;
    try {
      const res = await apiFetch('/friends');
      setFriends(res.friends || []);
      setIncoming(res.incoming_requests || []);
    } catch {}
  };

  useEffect(() => {
    loadFriends();
    if (isGuest) return;
    // Refresh live ONLINE / OFFLINE status every 8 seconds
    const timer = window.setInterval(loadFriends, 8000);
    return () => window.clearInterval(timer);
  }, [isGuest]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isGuest) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center max-w-lg mx-auto my-12 space-y-4">
        <Users className="w-10 h-10 text-emerald-400 mx-auto" />
        <h1 className="text-2xl font-display font-bold text-white">Friends Require an Account</h1>
        <p className="text-sm text-slate-400">
          You can still race friends right now as a guest using a private room code in Multiplayer! Log in to save a friends list.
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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    const res = await apiFetch(`/users/search?q=${encodeURIComponent(query.trim())}`);
    setSearchResults(res.users || []);
  };

  const sendRequest = async (username: string) => {
    setMessage('');
    try {
      const res = await apiFetch('/friends/request', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      setMessage(res.message);
      await loadFriends();
      setSearchResults((prev) => prev.map((u) => (u.username === username ? { ...u, is_friend: true } : u)));
    } catch (err: any) {
      setMessage(err.message);
    }
  };

  const respond = async (id: number, action: 'accept' | 'reject') => {
    await apiFetch(`/friends/requests/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    loadFriends();
  };

  const remove = async (id: number) => {
    await apiFetch(`/friends/${id}`, { method: 'DELETE' });
    loadFriends();
  };

  const inviteToRace = async (friend: any) => {
    setMessage('');
    setInvitingId(friend.id);
    try {
      const res = await apiFetch<{ message: string; room: GameRoom }>(`/friends/${friend.id}/invite`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setInvitedIds((prev) => ({ ...prev, [friend.id]: true }));
      setMessage(res.message || `Invite sent to ${friend.display_name}!`);
      if (res.room && onOpenRoom) {
        onOpenRoom(res.room);
      }
      window.setTimeout(() => {
        setInvitedIds((prev) => ({ ...prev, [friend.id]: false }));
      }, 3000);
    } catch (err: any) {
      setMessage(err.message || 'Could not send race invite');
    } finally {
      setInvitingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-white flex items-center gap-2.5">
          <Users className="w-7 h-7 text-emerald-400" /> Friends & Rivals
        </h1>
        <p className="text-sm text-slate-400">Find racers by username, manage requests, and race together in private lobbies.</p>
      </div>

      {/* Search bar */}
      <form onSubmit={handleSearch} className="glass-panel rounded-2xl p-4 flex gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search players by username (try: kaelen_v, nova_key, jax_nitro)..."
            className="w-full bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition">
          Search
        </button>
      </form>

      {message && (
        <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2.5">
          {message}
        </div>
      )}

      {searchResults.length > 0 && (
        <div className="glass-panel rounded-2xl p-5">
          <h2 className="font-display font-semibold text-white mb-3">Search Results</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {searchResults.map((u) => (
              <div key={u.id} className="p-3.5 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AvatarBadge avatar={u.avatar} color={u.avatar_color} size="sm" online={u.online} />
                  <div>
                    <div className="text-sm font-semibold text-white">{u.display_name}</div>
                    <div className="text-[11px] font-mono text-slate-400">@{u.username} • {u.best_wpm} WPM</div>
                  </div>
                </div>
                {!u.is_friend && (
                  <button
                    onClick={() => sendRequest(u.username)}
                    className="p-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-400/30 transition"
                    title="Add Friend"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incoming requests */}
      {incoming.length > 0 && (
        <div className="glass-panel rounded-2xl p-5">
          <h2 className="font-display font-semibold text-white mb-3">Pending Requests</h2>
          <div className="space-y-2.5">
            {incoming.map((r) => (
              <div key={r.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="flex items-center gap-3">
                  <AvatarBadge avatar={r.avatar} color={r.avatar_color} size="sm" />
                  <div>
                    <div className="text-sm font-semibold text-white">{r.display_name}</div>
                    <div className="text-[11px] text-slate-400">@{r.username}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => respond(r.id, 'accept')} className="p-2 rounded-lg bg-emerald-500/20 text-emerald-300">
                    <Check className="w-4 h-4" />
                  </button>
                  <button onClick={() => respond(r.id, 'reject')} className="p-2 rounded-lg bg-rose-500/20 text-rose-300">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends list */}
      <div className="glass-panel rounded-2xl p-5">
        <h2 className="font-display font-semibold text-white mb-4">Your Friends ({friends.length})</h2>
        {friends.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">Search above to add friends and build your racing crew.</div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {friends.map((f) => (
              <div key={f.id} className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge avatar={f.avatar} color={f.avatar_color} size="md" online={f.online} />
                    <div className="min-w-0">
                      <div className="font-semibold text-white text-sm truncate">{f.display_name}</div>
                      <div className="text-[11px] font-mono text-slate-400">Lv.{f.level} • {f.best_wpm} WPM</div>
                      <div className={`text-[10px] font-mono flex items-center gap-1.5 mt-0.5 ${f.online ? 'text-emerald-400' : 'text-slate-500'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${f.online ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]' : 'bg-slate-600'}`} />
                        {f.online ? 'ONLINE' : 'OFFLINE'}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => remove(f.id)}
                    className="p-2 rounded-lg hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition shrink-0"
                    title="Remove friend"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  disabled={invitingId === f.id}
                  onClick={() => inviteToRace(f)}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-semibold text-xs transition disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {invitedIds[f.id]
                    ? 'Invite Sent!'
                    : invitingId === f.id
                      ? 'Sending...'
                      : 'Invite to Race'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
