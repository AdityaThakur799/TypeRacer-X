import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Play, Plus, RefreshCw, Send, Shield, Users, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, buildWsUrl } from '../lib/api';
import { GameRoom, RaceLaunchConfig } from '../types';
import { AvatarBadge } from '../components/ui/AvatarBadge';
import { MapThumbnail } from '../components/ui/MapThumbnail';
import { APP_NAME } from '../config/brand';

const MP_DURATIONS = [
  { label: '1 min', seconds: 60 },
  { label: '2 min', seconds: 120 },
  { label: '5 min', seconds: 300 },
  { label: '7 min', seconds: 420 },
  { label: '10 min', seconds: 600 },
];

interface MultiplayerPageProps {
  onLaunchRace: (cfg: RaceLaunchConfig) => void;
  initialRoom?: GameRoom | null;
  onClearInitialRoom?: () => void;
}

export const MultiplayerPage: React.FC<MultiplayerPageProps> = ({
  onLaunchRace,
  initialRoom,
  onClearInitialRoom,
}) => {
  const { user, isGuest, maps } = useAuth();
  const [selectedMap, setSelectedMap] = useState(user?.profile.selected_map_id || 'neon-cyber-city');
  const [difficulty, setDifficulty] = useState('medium');
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [joinCode, setJoinCode] = useState('');
  const [activeRooms, setActiveRooms] = useState<GameRoom[]>([]);
  const [room, setRoom] = useState<GameRoom | null>(initialRoom || null);
  const [friends, setFriends] = useState<any[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<number, boolean>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const launchedRef = useRef(false);
  const userRef = useRef(user);
  userRef.current = user;

  const launchFromRoom = (targetRoom: GameRoom, sessionId?: string) => {
    if (launchedRef.current) return;
    launchedRef.current = true;
    const u = userRef.current;
    onLaunchRace({
      mode: targetRoom.mode,
      mapId: targetRoom.map_id,
      vehicleId: u?.profile.selected_vehicle_id || 'vx-gt',
      vehicleColor: u?.profile.vehicle_color || '#38bdf8',
      difficulty: targetRoom.difficulty,
      contentMode: targetRoom.content_mode,
      durationSeconds: targetRoom.duration_seconds,
      wordLimit: targetRoom.word_limit,
      room: targetRoom,
      sessionId,
      passageText: targetRoom.passage_text,
    });
  };

  const fetchActive = async () => {
    try {
      const res = await apiFetch<{ rooms: GameRoom[] }>('/rooms/active');
      setActiveRooms(res.rooms || []);
    } catch {}
  };

  useEffect(() => {
    if (initialRoom) {
      setRoom(initialRoom);
      onClearInitialRoom?.();
    }
  }, [initialRoom]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchActive();
    return () => {
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!room || isGuest) return;
    const loadFriends = async () => {
      try {
        const res = await apiFetch('/friends');
        setFriends(res.friends || []);
      } catch {}
    };
    loadFriends();
    const timer = window.setInterval(loadFriends, 8000);
    return () => window.clearInterval(timer);
  }, [room?.code, isGuest]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleInviteFriend = async (friendId: number) => {
    if (!room) return;
    try {
      await apiFetch(`/friends/${friendId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ room_code: room.code }),
      });
      setInvitedIds((prev) => ({ ...prev, [friendId]: true }));
      window.setTimeout(() => {
        setInvitedIds((prev) => ({ ...prev, [friendId]: false }));
      }, 3000);
    } catch (err: any) {
      setError(err.message || 'Could not send invite');
    }
  };

  useEffect(() => {
    if (!room) {
      launchedRef.current = false;
      return;
    }
    launchedRef.current = false;
    let active = true;
    let reconnectTimer: number | null = null;
    const roomRefCurrent = { latest: room };

    const connect = () => {
      if (!active || launchedRef.current) return;
      const ws = new WebSocket(buildWsUrl(room.code));
      wsRef.current = ws;
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.room) {
            roomRefCurrent.latest = msg.room;
            setRoom(msg.room);
          }
          const latestRoom: GameRoom | undefined = msg.room || (msg.type === 'countdown' || msg.type === 'race_start' ? roomRefCurrent.latest : undefined);
          // Launch RaceArena IMMEDIATELY on countdown OR race_start so joined players
          // never sit frozen in the lobby waiting through the host's countdown!
          if (
            latestRoom &&
            (msg.type === 'countdown' ||
              msg.type === 'race_start' ||
              latestRoom.status === 'countdown' ||
              latestRoom.status === 'racing')
          ) {
            launchFromRoom(latestRoom);
          }
        } catch {}
      };
      ws.onclose = () => {
        if (active && !launchedRef.current) {
          reconnectTimer = window.setTimeout(connect, 1000);
        }
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [room?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleQuickMatch = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ room: GameRoom; session_id: string }>('/matchmaking/join', {
        method: 'POST',
        body: JSON.stringify({ map_id: selectedMap, difficulty, duration_seconds: durationSeconds }),
      });
      onLaunchRace({
        mode: 'public',
        mapId: res.room.map_id,
        vehicleId: user?.profile.selected_vehicle_id || 'vx-gt',
        vehicleColor: user?.profile.vehicle_color || '#38bdf8',
        difficulty: res.room.difficulty,
        contentMode: res.room.content_mode,
        durationSeconds: res.room.duration_seconds,
        wordLimit: res.room.word_limit,
        room: res.room,
        sessionId: res.session_id,
        passageText: res.room.passage_text,
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoom = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ room: GameRoom }>('/rooms/create', {
        method: 'POST',
        body: JSON.stringify({
          map_id: selectedMap,
          max_players: 8,
          difficulty,
          content_mode: 'sentences',
          duration_seconds: durationSeconds,
          word_limit: 0,
        }),
      });
      setRoom(res.room);
      fetchActive();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCode = async (codeOverride?: string) => {
    const code = (codeOverride || joinCode).trim().toUpperCase();
    if (!code) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ room: GameRoom }>('/rooms/join', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setRoom(res.room);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReady = () => {
    if (!room || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const me = room.participants.find((p) => p.user_id === user?.id);
    wsRef.current.send(JSON.stringify({ type: 'ready', is_ready: !me?.is_ready }));
  };

  const handleHostStart = async () => {
    if (!room || busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ room: GameRoom; session_id: string }>(`/rooms/${room.code}/start`, {
        method: 'POST',
      });
      launchFromRoom(res.room, res.session_id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (room) {
    const isHost = room.host_id === user?.id;
    const mapObj = maps.find((m) => m.id === room.map_id);
    const durMins = Math.round(room.duration_seconds / 60);
    return (
      <div className="space-y-6">
        <div className="glass-panel rounded-3xl overflow-hidden">
          <div className="relative h-32">
            <MapThumbnail mapId={room.map_id} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#080d18] via-[#080d18]/65 to-transparent" />
            <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="text-xs font-mono uppercase tracking-widest text-sky-400">
                  Private Lobby • {mapObj?.name || room.map_id} • {durMins} min • {room.difficulty}
                </span>
                <h1 className="text-3xl font-display font-bold text-white flex items-center gap-3 mt-1">
                  Room <span className="font-mono text-emerald-400">{room.code}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(`Join my ${APP_NAME} race! Room code: ${room.code}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </h1>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleToggleReady}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-semibold transition"
                >
                  Toggle Ready
                </button>
                {isHost && (
                  <button
                    onClick={handleHostStart}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-display font-bold transition"
                  >
                    <Play className="w-4 h-4 fill-current" /> Start Race
                  </button>
                )}
                <button
                  onClick={() => setRoom(null)}
                  className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-sm font-medium transition"
                >
                  Leave
                </button>
              </div>
            </div>
          </div>

          <div className="p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {room.participants.map((p) => (
              <div
                key={p.user_id}
                className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <AvatarBadge avatar={p.avatar} color={p.avatar_color} size="md" online />
                  <div className="min-w-0">
                    <div className="font-semibold text-white text-sm truncate flex items-center gap-1.5">
                      {p.display_name}
                      {p.is_host && <Shield className="w-3.5 h-3.5 text-amber-400" />}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">Lv.{p.level} • {p.vehicle_id}</div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-mono uppercase text-center py-1 rounded-lg ${
                    p.is_ready
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {p.is_ready ? 'Ready' : 'Waiting'}
                </span>
              </div>
            ))}
          </div>

          {/* Invite Friends directly into this lobby */}
          {!isGuest && friends.length > 0 && (
            <div className="px-6 pb-6">
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2.5">
                <div className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5" /> Invite Friends to Room {room.code}
                </div>
                <div className="flex flex-wrap gap-2">
                  {friends.map((f) => {
                    const alreadyIn = room.participants.some((p) => p.user_id === f.id);
                    return (
                      <button
                        key={f.id}
                        disabled={alreadyIn}
                        onClick={() => handleInviteFriend(f.id)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
                          alreadyIn
                            ? 'bg-slate-900 border-slate-800 text-slate-500 cursor-default'
                            : invitedIds[f.id]
                              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                              : 'bg-slate-900 hover:bg-emerald-500/15 border-slate-700 hover:border-emerald-400/40 text-white'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${f.online ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                        {f.display_name}
                        <span className="text-[10px] font-mono opacity-80">
                          {alreadyIn ? 'In Room' : invitedIds[f.id] ? 'Sent!' : 'Invite'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-display font-bold text-white">Multiplayer Arena</h1>
        <p className="text-sm text-slate-400">Choose your circuit visually, pick your race length (1–10 min), and race live via WebSockets.</p>
      </div>

      {error && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-2.5">{error}</div>}

      {/* VISUAL MAP FACE PICKER */}
      <div className="glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-semibold text-white text-base">Select Race Map</h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
              {MP_DURATIONS.map((d) => (
                <button
                  key={d.seconds}
                  onClick={() => setDurationSeconds(d.seconds)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition ${
                    durationSeconds === d.seconds
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-white capitalize outline-none"
            >
              {['beginner', 'easy', 'medium', 'hard', 'advanced'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {maps.map((m) => {
            const active = m.id === selectedMap;
            return (
              <button
                key={m.id}
                onClick={() => setSelectedMap(m.id)}
                className={`group text-left rounded-2xl overflow-hidden border-2 transition ${
                  active
                    ? 'border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.22)] bg-slate-900'
                    : 'border-slate-800 hover:border-slate-600 bg-slate-950/70'
                }`}
              >
                <div className="relative">
                  <MapThumbnail mapId={m.id} className="w-full h-24 block" />
                  {active && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-500 text-slate-950">
                      SELECTED
                    </span>
                  )}
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-black/70 text-slate-200">
                    {m.difficulty}
                  </span>
                </div>
                <div className="p-3">
                  <div className="font-display font-bold text-white text-sm">{m.name}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{m.tagline}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* PUBLIC MATCHMAKING & PRIVATE ROOM ACTIONS */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-3xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-emerald-400">
              <Zap className="w-3.5 h-3.5" /> Public Matchmaking
            </div>
            <h2 className="text-xl font-display font-bold text-white">Quick Race Queue</h2>
            <p className="text-sm text-slate-300">
              Launch instantly onto <strong className="text-white">{maps.find((m) => m.id === selectedMap)?.name}</strong> for a <strong className="text-sky-300">{Math.round(durationSeconds / 60)} min</strong> {difficulty} race.
            </p>
          </div>
          <button
            disabled={busy}
            onClick={handleQuickMatch}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm transition"
          >
            <Play className="w-4 h-4 fill-current" /> Find Match • {Math.round(durationSeconds / 60)} min
          </button>
        </div>

        <div className="glass-panel rounded-3xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-sky-400">
              <Users className="w-3.5 h-3.5" /> Private Rooms
            </div>
            <h2 className="text-xl font-display font-bold text-white">Race With Friends</h2>
            <div className="flex gap-2.5">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter 6-char room code"
                maxLength={8}
                className="flex-1 bg-slate-950/80 border border-slate-800 focus:border-sky-400 rounded-xl px-4 py-2.5 text-sm font-mono uppercase text-white outline-none"
              />
              <button
                disabled={busy || !joinCode.trim()}
                onClick={() => handleJoinCode()}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-sm transition"
              >
                Join
              </button>
            </div>
          </div>

          <button
            disabled={busy}
            onClick={handleCreateRoom}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm transition"
          >
            <Plus className="w-4 h-4" /> Create Private Room • {Math.round(durationSeconds / 60)} min
          </button>
        </div>
      </div>

      {/* Active Lobbies */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-semibold text-white">Open Lobbies</h2>
          <button onClick={fetchActive} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        {activeRooms.length === 0 ? (
          <div className="text-sm text-slate-400 py-8 text-center">No waiting rooms yet — create one above to invite friends.</div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeRooms.map((r) => (
              <div key={r.code} className="rounded-xl overflow-hidden bg-slate-900/70 border border-slate-800">
                <MapThumbnail mapId={r.map_id} className="w-full h-16 block" />
                <div className="p-3 flex items-center justify-between">
                  <div>
                    <div className="font-mono font-bold text-sky-400 text-sm">{r.code}</div>
                    <div className="text-[11px] text-slate-400">{Math.round(r.duration_seconds / 60)}m • {r.participants.length}/{r.max_players} players</div>
                  </div>
                  <button
                    onClick={() => handleJoinCode(r.code)}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs font-semibold border border-sky-400/30 transition"
                  >
                    Join
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
