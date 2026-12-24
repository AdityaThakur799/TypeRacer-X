import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Camera, Gauge, Play, RotateCcw, SlidersHorizontal, Volume2, VolumeX, Zap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, buildWsUrl } from '../../lib/api';
import { ENGINE_SOUND_PROFILES, soundEngine } from '../../lib/audio';
import { RaceLaunchConfig, RoomParticipant } from '../../types';
import {
  computeWeakKeyComparisons,
  loadWeakKeys,
  recordGuestKeyStats,
  WeakKeyStat,
} from '../../lib/weakKeys';
import { RacerBlueprint, RacePhysicsState, RaceScene } from '../three/RaceScene';
import { RaceFinishSummary, ResultsModal } from './ResultsModal';

interface RaceArenaProps {
  config: RaceLaunchConfig;
  onExit: (goToMaps?: boolean) => void;
  onStartWeakKeys?: (baseline: WeakKeyStat[]) => void;
}

const BOT_TEMPLATES = [
  { id: 'bot-1', name: 'Kaelen V.', vehicleId: 'valkyrie-x', color: '#f43f5e', baseWpm: 68 },
  { id: 'bot-2', name: 'Sora T.', vehicleId: 'gp-formula', color: '#f59e0b', baseWpm: 58 },
  { id: 'bot-3', name: 'Mira S.', vehicleId: 'hyperion-ev', color: '#10b981', baseWpm: 52 },
  { id: 'bot-4', name: 'Jax M.', vehicleId: 'strada-coupe', color: '#a855f7', baseWpm: 46 },
];

const DIFFICULTY_TIERS = [
  { id: 'beginner', label: 'Beginner', range: '20–30 WPM', mult: 0.44, desc: 'Gentle starter pace & easy words', accent: 'border-teal-400/70 bg-teal-500/15 text-teal-300' },
  { id: 'easy', label: 'Easy', range: '30–48 WPM', mult: 0.72, desc: 'Relaxed pace & simpler sentences', accent: 'border-emerald-400/70 bg-emerald-500/15 text-emerald-300' },
  { id: 'medium', label: 'Medium', range: '50–70 WPM', mult: 1.0, desc: 'Balanced grid & realistic flow', accent: 'border-sky-400/70 bg-sky-500/15 text-sky-300' },
  { id: 'hard', label: 'Hard', range: '75–96 WPM', mult: 1.32, desc: 'Fast rivals & tougher passages', accent: 'border-amber-400/70 bg-amber-500/15 text-amber-300' },
  { id: 'advanced', label: 'Advanced', range: '100–130 WPM', mult: 1.68, desc: 'Pro apex bots & technical text', accent: 'border-rose-400/70 bg-rose-500/15 text-rose-300' },
];

const RACE_DURATIONS = [
  { label: '1 min', seconds: 60 },
  { label: '2 min', seconds: 120 },
  { label: '5 min', seconds: 300 },
  { label: '7 min', seconds: 420 },
  { label: '10 min', seconds: 600 },
];

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`;
}

/** Splits passage into word-aligned fixed pages so characters NEVER move while typing! */
function buildFixedPages(text: string, maxChars = 210): Array<{ start: number; end: number }> {
  if (!text) return [];
  const pages: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(text.length, cursor + maxChars);
    if (end < text.length) {
      const spaceIdx = text.lastIndexOf(' ', end);
      if (spaceIdx > cursor + 40) {
        end = spaceIdx + 1;
      }
    }
    pages.push({ start: cursor, end });
    cursor = end;
  }
  return pages;
}

interface BotRuntime {
  id: string;
  name: string;
  vehicleId: string;
  color: string;
  baseWpm: number;
  currentWpm: number;
  targetWpm: number;
  progress: number;
  speedKmh: number;
  accelState: 'boost' | 'brake' | 'cruise';
  phaseTimer: number;
  brakeTimer: number;
  swayPhase: number;
}

export const RaceArena: React.FC<RaceArenaProps> = ({ config, onExit, onStartWeakKeys }) => {
  const { user, isGuest, maps, settings, updateSettings, refreshUser } = useAuth();
  const mapObj = maps.find((m) => m.id === config.mapId);
  const mapName = mapObj?.name || config.mapId;
  const isMultiplayer = (config.mode === 'private' || config.mode === 'public') && Boolean(config.room);
  const roomCode = config.room?.code || '';
  const isWeakKeysMode = config.contentMode === 'weak_keys';

  const [selectedDifficulty, setSelectedDifficulty] = useState(config.difficulty || 'medium');
  const [selectedDuration, setSelectedDuration] = useState(config.durationSeconds || 60);
  const [activeWeakKeys, setActiveWeakKeys] = useState<string[]>(config.weakKeys || []);
  const [weakKeyBaseline, setWeakKeyBaseline] = useState<WeakKeyStat[]>(config.weakKeyBaseline || []);
  const [weakKeysNotice, setWeakKeysNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<'select' | 'loading' | 'countdown' | 'racing' | 'finished'>(
    isMultiplayer ? 'loading' : 'select'
  );
  const [passage, setPassage] = useState(config.passageText || '');
  const [sessionId, setSessionId] = useState(config.sessionId || '');
  const [countdown, setCountdown] = useState<number | null>(3);

  // Free-flow Monkeytype-style typing buffer (allows moving forward on mistakes + Backspace correction!)
  const [typedText, setTypedText] = useState('');
  const [cameraAngle, setCameraAngle] = useState<'chase' | 'cockpit' | 'low' | 'aerial'>(
    settings.camera_angle || 'chase'
  );
  const [summary, setSummary] = useState<RaceFinishSummary | null>(null);
  const [awaitingFinalResults, setAwaitingFinalResults] = useState(false);
  const [showAudioMixer, setShowAudioMixer] = useState(false);
  const [roomParticipants, setRoomParticipants] = useState<RoomParticipant[]>(config.room?.participants || []);
  const pendingSummaryRef = useRef<RaceFinishSummary | null>(null);
  const lastRaceFinishedRef = useRef<RoomParticipant[] | null>(null);
  const finalizeFallbackTimerRef = useRef<number | null>(null);
  const finishRaceRef = useRef<(d: number) => void>(() => {});
  const lastKeystrokePushRef = useRef<number>(0);

  // Lightweight throttled HUD state (updated ~8Hz so React never stalls 3D rendering!)
  const [hud, setHud] = useState({
    speedKmh: 0,
    accelState: 'cruise' as 'boost' | 'brake' | 'cruise',
    streak: 0,
    elapsed: 0,
    wpm: 0,
    rawWpm: 0,
    accuracy: 100,
    errors: 0,
    botSnapshots: [] as Array<{ id: string; name: string; color: string; progress: number; wpm: number }>,
  });

  // High-frequency 60-144 FPS mutable physics ref read directly by <RaceScene> with ZERO React re-renders!
  const physicsRef = useRef<RacePhysicsState>({
    isRacing: false,
    playerSpeedKmh: 0,
    playerAccelState: 'cruise',
    playerProgress: 0,
    cameraAngle: settings.camera_angle || 'chase',
    cameraShake: settings.camera_shake,
    racerSlots: {},
  });

  const botsRef = useRef<BotRuntime[]>([]);
  const typedTextRef = useRef('');
  const passageRef = useRef('');
  const totalMistakesRef = useRef(0);
  const totalHitsRef = useRef(0);
  const streakRef = useRef(0);
  const startTimeRef = useRef<number | null>(null);
  const lastKeyTimeRef = useRef<number>(0);
  const wasFastRef = useRef<boolean>(false);
  const nitroEndAtRef = useRef<number>(0);
  const accelResetAtRef = useRef<number>(0);
  const errorMapRef = useRef<Record<string, number>>({});
  const hitMapRef = useRef<Record<string, number>>({});
  const firstTrySeenRef = useRef<Set<number>>(new Set());
  const submittedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tabPressedRef = useRef(false);
  const statusRef = useRef(status);
  const hudRef = useRef(hud);
  const serverTickAtRef = useRef<number>(0);

  statusRef.current = status;
  hudRef.current = hud;
  typedTextRef.current = typedText;
  passageRef.current = passage;
  physicsRef.current.cameraAngle = cameraAngle;
  physicsRef.current.cameraShake = settings.camera_shake;

  // Derive exact accuracy / correct / incorrect counts from typedText vs passage
  const { correctMatched, currentMistakes } = useMemo(() => {
    let ok = 0;
    let bad = 0;
    for (let i = 0; i < typedText.length; i++) {
      if (typedText[i] === passage[i]) ok++;
      else bad++;
    }
    return { correctMatched: ok, currentMistakes: bad };
  }, [typedText, passage]);

  const progress = passage.length > 0 ? Math.min(100, (typedText.length / passage.length) * 100) : 0;
  physicsRef.current.playerProgress = progress;

  // Stable racer blueprints passed to memoized <RaceScene> so 3D scene NEVER re-reconciles during typing!
  const [racerBlueprints, setRacerBlueprints] = useState<RacerBlueprint[]>(() => [
    {
      id: 'player',
      name: user?.profile.display_name || 'You',
      vehicleId: config.vehicleId,
      color: config.vehicleColor,
      isPlayer: true,
    },
  ]);

  const setupRace = useCallback(async (diffOverride?: string, durOverride?: number) => {
    const activeDiff = diffOverride || selectedDifficulty;
    const activeDur = durOverride || selectedDuration;
    setStatus('loading');
    setSummary(null);
    setTypedText('');
    typedTextRef.current = '';
    totalMistakesRef.current = 0;
    totalHitsRef.current = 0;
    streakRef.current = 0;
    errorMapRef.current = {};
    hitMapRef.current = {};
    firstTrySeenRef.current = new Set();
    setWeakKeysNotice(null);
    submittedRef.current = false;
    startTimeRef.current = null;
    lastKeyTimeRef.current = 0;
    wasFastRef.current = false;
    nitroEndAtRef.current = 0;
    accelResetAtRef.current = 0;

    physicsRef.current.isRacing = false;
    physicsRef.current.playerSpeedKmh = 0;
    physicsRef.current.playerAccelState = 'cruise';
    physicsRef.current.playerProgress = 0;

    let text = config.passageText || '';
    let sessId = config.sessionId || '';

    if (!isMultiplayer) {
      let keysToSend = config.weakKeys || [];
      let baselineList = config.weakKeyBaseline || [];
      if (config.contentMode === 'weak_keys' && keysToSend.length === 0) {
        const loaded = await loadWeakKeys(isGuest);
        if (!loaded.ready) {
          setWeakKeysNotice('Play a few races first');
        } else {
          keysToSend = loaded.weakKeys.map((w) => w.key);
          baselineList = loaded.weakKeys;
        }
      }
      setActiveWeakKeys(keysToSend);
      setWeakKeyBaseline(baselineList);

      try {
        const res = await apiFetch<{ session_id: string; passage_text: string; weak_keys_used?: string[] }>('/races/start', {
          method: 'POST',
          body: JSON.stringify({
            mode: config.mode,
            map_id: config.mapId,
            difficulty: activeDiff,
            content_mode: config.contentMode,
            duration_seconds: activeDur,
            word_limit: config.wordLimit,
            punctuation: settings.punctuation,
            numbers: settings.numbers,
            capitalization: settings.capitalization,
            custom_text: config.customText || settings.custom_text,
            weak_keys: keysToSend.length ? keysToSend : undefined,
          }),
        });
        text = res.passage_text;
        sessId = res.session_id;
        if (res.weak_keys_used?.length) setActiveWeakKeys(res.weak_keys_used);
      } catch {
        text = 'Keep your hands steady and find a smooth rhythm down the glowing highway toward the finish line';
      }
    }

    setPassage(text);
    passageRef.current = text;
    setSessionId(sessId);

    const playerBlueprint: RacerBlueprint = {
      id: 'player',
      name: user?.profile.display_name || 'You',
      vehicleId: config.vehicleId,
      color: config.vehicleColor,
      isPlayer: true,
    };

    if (config.mode === 'solo') {
      const tier = DIFFICULTY_TIERS.find((t) => t.id === activeDiff) || DIFFICULTY_TIERS[1];
      const count = Math.max(0, Math.min(4, settings.opponent_count || 3));
      const newBots: BotRuntime[] = BOT_TEMPLATES.slice(0, count).map((b, i) => ({
        ...b,
        baseWpm: Math.round(b.baseWpm * tier.mult * (0.94 + Math.random() * 0.14)),
        currentWpm: 0,
        targetWpm: Math.round(b.baseWpm * tier.mult),
        progress: 0,
        speedKmh: 0,
        accelState: 'cruise',
        phaseTimer: 1.5 + i * 0.7,
        brakeTimer: 0,
        swayPhase: Math.random() * Math.PI * 2,
      }));
      botsRef.current = newBots;

      // Initialize mutable slots cleanly
      const slots: RacePhysicsState['racerSlots'] = {
        player: { speedKmh: 0, accelState: 'cruise', zOffset: 0, swayOffset: 0 },
      };
      newBots.forEach((b) => {
        slots[b.id] = { speedKmh: 0, accelState: 'cruise', zOffset: 0, swayOffset: 0 };
      });
      physicsRef.current.racerSlots = slots;

      setRacerBlueprints([
        playerBlueprint,
        ...newBots.map((b) => ({
          id: b.id,
          name: b.name,
          vehicleId: b.vehicleId,
          color: b.color,
          isPlayer: false,
        })),
      ]);
      setHud({
        speedKmh: 0,
        accelState: 'cruise',
        streak: 0,
        elapsed: 0,
        wpm: 0,
        rawWpm: 0,
        accuracy: 100,
        errors: 0,
        botSnapshots: newBots.map((b) => ({ id: b.id, name: b.name, color: b.color, progress: 0, wpm: 0 })),
      });
    } else if (isMultiplayer && config.room) {
      const others = config.room.participants.filter((p) => p.user_id !== user?.id);
      const slots: RacePhysicsState['racerSlots'] = {
        player: { speedKmh: 0, accelState: 'cruise', zOffset: 0, swayOffset: 0 },
      };
      others.forEach((p) => {
        slots[String(p.user_id)] = { speedKmh: 0, accelState: 'cruise', zOffset: 0, swayOffset: 0 };
      });
      physicsRef.current.racerSlots = slots;
      setRacerBlueprints([
        playerBlueprint,
        ...others.map((p) => ({
          id: String(p.user_id),
          name: p.display_name,
          vehicleId: p.vehicle_id,
          color: p.vehicle_color,
          isPlayer: false,
        })),
      ]);
    } else {
      botsRef.current = [];
      physicsRef.current.racerSlots = {
        player: { speedKmh: 0, accelState: 'cruise', zOffset: 0, swayOffset: 0 },
      };
      setRacerBlueprints([playerBlueprint]);
    }

    soundEngine.startMusic(config.mapId);
    // Never overwrite a multiplayer race that already transitioned to 'racing' via WS
    if (isMultiplayer) {
      if (statusRef.current !== 'racing' && statusRef.current !== 'finished') {
        if (config.room?.status === 'racing') {
          setCountdown(null);
          setStatus('racing');
          statusRef.current = 'racing';
          physicsRef.current.isRacing = true;
          startTimeRef.current = performance.now();
          soundEngine.playCountdown(true);
          inputRef.current?.focus();
        } else {
          serverTickAtRef.current = performance.now();
          setCountdown(3);
          setStatus('countdown');
          statusRef.current = 'countdown';
        }
      }
    } else {
      setCountdown(3);
      setStatus('countdown');
    }
  }, [config, isMultiplayer, selectedDifficulty, selectedDuration, settings, user]);

  // Helper: idempotent transition into active multiplayer racing
  const beginMultiplayerRace = useCallback(() => {
    if (statusRef.current === 'racing' || statusRef.current === 'finished') return;
    setCountdown(null);
    setStatus('racing');
    statusRef.current = 'racing';
    physicsRef.current.isRacing = true;
    startTimeRef.current = performance.now();
    soundEngine.playCountdown(true);
    inputRef.current?.focus();
  }, []);

  // Auto-start multiplayer races; solo & practice show pre-race difficulty picker first!
  useEffect(() => {
    if (isMultiplayer) {
      setupRace();
    }
    return () => {
      soundEngine.stopRaceAudio();
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Connect WebSocket for live multiplayer (stable on roomCode only, with auto-reconnect!)
  useEffect(() => {
    if (!isMultiplayer || !roomCode) return;
    let active = true;
    let reconnectTimer: number | null = null;
    let retries = 0;

    const syncRemoteParticipants = (participants: RoomParticipant[]) => {
      setRoomParticipants(participants);
      const others = participants.filter((p) => p.user_id !== user?.id);
      others.forEach((p) => {
        const key = String(p.user_id);
        if (!physicsRef.current.racerSlots[key]) {
          physicsRef.current.racerSlots[key] = {
            speedKmh: 0,
            accelState: 'cruise',
            zOffset: 0,
            swayOffset: 0,
          };
        }
        const slot = physicsRef.current.racerSlots[key];
        slot.speedKmh = Math.min(340, p.wpm * 2.4);
        slot.zOffset = Math.max(-52, Math.min(18, -(p.progress - physicsRef.current.playerProgress) * 1.15));
      });
      setRacerBlueprints((prev) => {
        const known = new Set(prev.map((b) => b.id));
        const missing = others.filter((p) => !known.has(String(p.user_id)));
        if (missing.length === 0) return prev;
        return [
          ...prev,
          ...missing.map((p) => ({
            id: String(p.user_id),
            name: p.display_name,
            vehicleId: p.vehicle_id,
            color: p.vehicle_color,
            isPlayer: false,
          })),
        ];
      });
    };

    const connect = () => {
      if (!active) return;
      const ws = new WebSocket(buildWsUrl(roomCode));
      wsRef.current = ws;

      ws.onopen = () => {
        retries = 0;
        // Only trigger start if host somehow entered RaceArena while room is still 'waiting'.
        // Normal flow starts the countdown inside POST /api/rooms/{code}/start!
        if (config.room?.host_id === user?.id && config.room?.status === 'waiting') {
          ws.send(JSON.stringify({ type: 'start' }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'rematch' && msg.room) {
            // Reset EVERY local race state cleanly for the synchronized rematch!
            submittedRef.current = false;
            typedTextRef.current = '';
            setTypedText('');
            totalMistakesRef.current = 0;
            totalHitsRef.current = 0;
            streakRef.current = 0;
            errorMapRef.current = {};
            hitMapRef.current = {};
            firstTrySeenRef.current = new Set();
            startTimeRef.current = null;
            lastKeyTimeRef.current = 0;
            wasFastRef.current = false;
            nitroEndAtRef.current = 0;
            accelResetAtRef.current = 0;
            physicsRef.current.isRacing = false;
            physicsRef.current.playerSpeedKmh = 0;
            physicsRef.current.playerAccelState = 'cruise';
            physicsRef.current.playerProgress = 0;
            if (finalizeFallbackTimerRef.current !== null) {
              window.clearTimeout(finalizeFallbackTimerRef.current);
              finalizeFallbackTimerRef.current = null;
            }
            pendingSummaryRef.current = null;
            lastRaceFinishedRef.current = null;
            setAwaitingFinalResults(false);
            setSummary(null);
            setPassage(msg.room.passage_text || '');
            passageRef.current = msg.room.passage_text || '';
            if (msg.session_id) setSessionId(msg.session_id);
            syncRemoteParticipants(msg.room.participants || []);
            setHud({
              speedKmh: 0,
              accelState: 'cruise',
              streak: 0,
              elapsed: 0,
              wpm: 0,
              rawWpm: 0,
              accuracy: 100,
              errors: 0,
              botSnapshots: [],
            });
            soundEngine.startMusic(config.mapId);
            setCountdown(3);
            setStatus('countdown');
            statusRef.current = 'countdown';
            return;
          }

          if (msg.type === 'error') {
            console.warn('[MP WS]', msg.message);
            return;
          }

          if (msg.room?.passage_text && !passageRef.current) {
            setPassage(msg.room.passage_text);
            passageRef.current = msg.room.passage_text;
          }
          if (msg.room?.participants) {
            const participants: RoomParticipant[] = msg.room.participants;
            syncRemoteParticipants(participants);

            if (msg.type === 'race_finished') {
              // Authoritative ONE final ranking from the server for EVERY player!
              lastRaceFinishedRef.current = participants;
              if (finalizeFallbackTimerRef.current !== null) {
                window.clearTimeout(finalizeFallbackTimerRef.current);
                finalizeFallbackTimerRef.current = null;
              }
              const serverMe = participants.find((p) => p.user_id === user?.id);
              const base = pendingSummaryRef.current;
              setAwaitingFinalResults(false);
              if (base) {
                const finalPos = serverMe ? serverMe.position : base.position;
                setSummary({
                  ...base,
                  standings: participants,
                  totalPlayers: participants.length,
                  position: finalPos,
                  wpm: serverMe ? serverMe.wpm : base.wpm,
                  accuracy: serverMe ? serverMe.accuracy : base.accuracy,
                  correctChars: serverMe && serverMe.correct_chars != null ? serverMe.correct_chars : base.correctChars,
                  durationSeconds:
                    serverMe && serverMe.finish_time_seconds != null
                      ? serverMe.finish_time_seconds
                      : base.durationSeconds,
                });
                soundEngine.playFinish(finalPos === 1);
              } else {
                setSummary((prev) => {
                  if (!prev) return prev;
                  const finalPos = serverMe ? serverMe.position : prev.position;
                  return {
                    ...prev,
                    standings: participants,
                    totalPlayers: participants.length,
                    position: finalPos,
                    wpm: serverMe ? serverMe.wpm : prev.wpm,
                    accuracy: serverMe ? serverMe.accuracy : prev.accuracy,
                    correctChars: serverMe && serverMe.correct_chars != null ? serverMe.correct_chars : prev.correctChars,
                    durationSeconds:
                      serverMe && serverMe.finish_time_seconds != null
                        ? serverMe.finish_time_seconds
                        : prev.durationSeconds,
                  };
                });
              }
            }
          }

          if (msg.type === 'countdown') {
            if (statusRef.current !== 'racing' && statusRef.current !== 'finished') {
              serverTickAtRef.current = performance.now();
              setStatus('countdown');
              statusRef.current = 'countdown';
              setCountdown(Math.max(1, Number(msg.count) || 1));
              soundEngine.playCountdown(false);
            }
          } else if (
            msg.type === 'race_start' ||
            (msg.room?.status === 'racing' &&
              statusRef.current !== 'racing' &&
              statusRef.current !== 'finished')
          ) {
            beginMultiplayerRace();
          } else if (msg.type === 'race_finished' && statusRef.current === 'racing') {
            const elapsed = startTimeRef.current ? (performance.now() - startTimeRef.current) / 1000 : selectedDuration;
            finishRaceRef.current(elapsed);
          }
        } catch {}
      };

      ws.onclose = () => {
        if (active && statusRef.current !== 'finished' && retries < 8) {
          retries += 1;
          reconnectTimer = window.setTimeout(connect, Math.min(2500, 600 * retries));
        }
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [isMultiplayer, roomCode, user?.id, beginMultiplayerRace]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown sequence (solo/practice normal + multiplayer safety-net so no player can EVER freeze!)
  useEffect(() => {
    if (status !== 'countdown' || countdown === null) return;
    if (!isMultiplayer) {
      if (countdown > 0) {
        soundEngine.playCountdown(false);
        const t = setTimeout(() => setCountdown(countdown - 1), 700);
        return () => clearTimeout(t);
      }
      soundEngine.playCountdown(true);
      setCountdown(null);
      setStatus('racing');
      physicsRef.current.isRacing = true;
      startTimeRef.current = performance.now();
      inputRef.current?.focus();
      return;
    }

    // Multiplayer safety-net: server drives ticks normally (~900ms each).
    // If a WS tick is delayed/dropped, advance locally after 1500ms so screen never freezes.
    const t = setTimeout(() => {
      if (statusRef.current !== 'countdown') return;
      if (countdown > 1) {
        setCountdown(countdown - 1);
        soundEngine.playCountdown(false);
      } else {
        beginMultiplayerRace();
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [status, countdown, isMultiplayer, beginMultiplayerRace]);

  // Finish handler
  const finishRace = useCallback(async (finalDuration: number) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setStatus('finished');
    physicsRef.current.isRacing = false;
    soundEngine.stopRaceAudio();

    const typed = typedTextRef.current;
    const text = passageRef.current;
    let finalCorrect = 0;
    let finalIncorrect = 0;
    for (let i = 0; i < typed.length; i++) {
      if (typed[i] === text[i]) finalCorrect++;
      else finalIncorrect++;
    }
    const totalAttempts = Math.max(totalHitsRef.current + totalMistakesRef.current, finalCorrect + finalIncorrect, 1);
    const safeDur = Math.max(1.0, finalDuration);
    const computedWpm = Math.round((finalCorrect / 5 / (safeDur / 60)) * 10) / 10;
    const computedRaw = Math.round((totalAttempts / 5 / (safeDur / 60)) * 10) / 10;
    const computedAcc = Math.round((Math.max(finalCorrect, 0) / totalAttempts) * 1000) / 10;
    const myProg = text.length > 0 ? Math.min(100, (typed.length / text.length) * 100) : 0;

    let position = 1;
    let totalPlayers = 1;
    let standings: RoomParticipant[] | undefined;

    if (isMultiplayer) {
      // Send exact character counts + final=true over BOTH WebSocket (fast path) and
      // HTTP /rooms/{code}/final (guaranteed delivery fallback + late-tab grace!).
      const serverMe = roomParticipants.find((p) => p.user_id === user?.id);
      const isFullFinish = typed.length >= text.length && text.length > 0;
      const finalPayload = {
        correct_chars: finalCorrect,
        incorrect_chars: totalMistakesRef.current,
        typed_chars: typed.length,
        final: true,
        finished: true,
        reason: isFullFinish ? 'passage' : 'timer',
      };
      const wsOpen = wsRef.current?.readyState === WebSocket.OPEN;
      if (wsOpen) {
        wsRef.current?.send(JSON.stringify({ type: 'progress', ...finalPayload }));
      }
      // Always confirm via HTTP fallback if WS isn't open or room may be finalizing
      if (roomCode && (!wsOpen || lastRaceFinishedRef.current !== null)) {
        apiFetch<{ room?: { participants: RoomParticipant[]; status: string } }>(`/rooms/${roomCode}/final`, {
          method: 'POST',
          body: JSON.stringify(finalPayload),
        })
          .then((res) => {
            if (res.room?.participants) {
              const parts = res.room.participants;
              setRoomParticipants(parts);
              if (res.room.status === 'finished') {
                lastRaceFinishedRef.current = parts;
                const me = parts.find((p) => p.user_id === user?.id);
                setAwaitingFinalResults(false);
                setSummary((prev) => {
                  const base = prev || pendingSummaryRef.current;
                  if (!base) return prev;
                  return {
                    ...base,
                    standings: parts,
                    totalPlayers: parts.length,
                    position: me ? me.position : base.position,
                    wpm: me ? me.wpm : base.wpm,
                    accuracy: me ? me.accuracy : base.accuracy,
                    correctChars: me && me.correct_chars != null ? me.correct_chars : base.correctChars,
                    durationSeconds:
                      me && me.finish_time_seconds != null ? me.finish_time_seconds : base.durationSeconds,
                  };
                });
              }
            }
          })
          .catch(() => {});
      }
      standings = [...roomParticipants].sort((a, b) => a.position - b.position);
      position = serverMe ? serverMe.position : 1;
      totalPlayers = Math.max(1, standings.length);
    } else if (config.mode === 'solo' && botsRef.current.length > 0) {
      const bots = botsRef.current;
      position = bots.filter((b) => b.progress > myProg).length + 1;
      totalPlayers = bots.length + 1;
      standings = [
        {
          user_id: user?.id || 0,
          username: user?.username || 'you',
          display_name: user?.profile.display_name || 'You',
          avatar: user?.profile.avatar || 'apex',
          avatar_color: config.vehicleColor,
          level: user?.profile.level || 1,
          is_bot: false,
          is_ready: true,
          is_host: true,
          vehicle_id: config.vehicleId,
          vehicle_color: config.vehicleColor,
          progress: Math.round(myProg),
          wpm: computedWpm,
          accuracy: computedAcc,
          position,
          finished: true,
        },
        ...bots.map((b, i) => ({
          user_id: 9000 + i,
          username: b.id,
          display_name: b.name,
          avatar: 'bolt',
          avatar_color: b.color,
          level: 4 + i,
          is_bot: true,
          is_ready: true,
          is_host: false,
          vehicle_id: b.vehicleId,
          vehicle_color: b.color,
          progress: Math.round(b.progress),
          wpm: Math.round(b.currentWpm),
          accuracy: 96.2,
          position: i + 1,
          finished: b.progress >= 100,
        })),
      ].sort((a, b) => b.progress - a.progress);
    }

    soundEngine.playFinish(position === 1);
    soundEngine.playBackfire();

    const isPractice = config.mode === 'practice';
    let xpEarned = user && !user.is_guest && !isPractice ? Math.round(computedWpm * 1.4) : 0;
    let isPb = false;
    let newAchievements: Array<{ id: string; title: string; xp_reward: number }> = [];
    let weakKeyComparisons =
      isWeakKeysMode && weakKeyBaseline.length > 0
        ? computeWeakKeyComparisons(weakKeyBaseline, hitMapRef.current, errorMapRef.current)
        : undefined;

    // Guests keep per-letter first-try stats in localStorage (never saved to DB / leaderboard!)
    if (isGuest) {
      recordGuestKeyStats(hitMapRef.current, errorMapRef.current);
    }

    if (sessionId && user && !user.is_guest) {
      try {
        const res = await apiFetch('/races/submit', {
          method: 'POST',
          body: JSON.stringify({
            session_id: sessionId,
            vehicle_id: config.vehicleId,
            correct_chars: finalCorrect,
            incorrect_chars: totalMistakesRef.current,
            total_chars: totalAttempts,
            words_typed: Math.max(0, Math.floor(finalCorrect / 5)),
            duration_seconds: safeDur,
            position,
            total_players: totalPlayers,
            error_map: errorMapRef.current,
            hit_map: hitMapRef.current,
          }),
        });
        xpEarned = res.result?.xp_earned ?? xpEarned;
        isPb = Boolean(res.result?.is_personal_best);
        newAchievements = res.new_achievements || [];
        if (!isPractice) {
          await refreshUser();
        }
      } catch (err) {
        console.error('Result submit failed:', err);
      }
    }

    const builtSummary: RaceFinishSummary = {
      wpm: computedWpm,
      rawWpm: computedRaw,
      accuracy: computedAcc,
      correctChars: finalCorrect,
      incorrectChars: totalMistakesRef.current,
      totalChars: totalAttempts,
      durationSeconds: Math.round(safeDur * 10) / 10,
      position,
      totalPlayers,
      xpEarned,
      isPersonalBest: isPb,
      newAchievements,
      standings,
      mode: config.mode,
      contentMode: config.contentMode,
      mapName,
      isGuest,
      isPractice,
      weakKeyComparisons,
    };

    if (isMultiplayer) {
      if (lastRaceFinishedRef.current) {
        const finalParts = lastRaceFinishedRef.current;
        const serverMe = finalParts.find((p) => p.user_id === user?.id);
        const finalPos = serverMe ? serverMe.position : builtSummary.position;
        setAwaitingFinalResults(false);
        setSummary({
          ...builtSummary,
          standings: finalParts,
          totalPlayers: finalParts.length,
          position: finalPos,
          wpm: serverMe ? serverMe.wpm : builtSummary.wpm,
          accuracy: serverMe ? serverMe.accuracy : builtSummary.accuracy,
          correctChars: serverMe && serverMe.correct_chars != null ? serverMe.correct_chars : builtSummary.correctChars,
          durationSeconds:
            serverMe && serverMe.finish_time_seconds != null
              ? serverMe.finish_time_seconds
              : builtSummary.durationSeconds,
        });
      } else {
        // Wait for the server's single authoritative `race_finished` broadcast before opening ResultsModal
        // so all players see the EXACT same ranking (and only Rank 1 sees "Victory!").
        pendingSummaryRef.current = builtSummary;
        setAwaitingFinalResults(true);
        if (finalizeFallbackTimerRef.current !== null) {
          window.clearTimeout(finalizeFallbackTimerRef.current);
        }
        finalizeFallbackTimerRef.current = window.setTimeout(async () => {
          // Never display stale local rankings if WS dropped — pull the authoritative table from server!
          let syncedParts: RoomParticipant[] | null = lastRaceFinishedRef.current;
          if (!syncedParts && roomCode) {
            try {
              const latest = await apiFetch<{ room?: { participants: RoomParticipant[] } }>(`/rooms/code/${roomCode}`);
              if (latest.room?.participants?.length) {
                syncedParts = latest.room.participants;
                setRoomParticipants(syncedParts);
              }
            } catch {}
          }
          setAwaitingFinalResults(false);
          setSummary((prev) => {
            if (prev) return prev;
            const base = pendingSummaryRef.current;
            if (!base) return prev;
            if (!syncedParts) return base;
            const me = syncedParts.find((p) => p.user_id === user?.id);
            return {
              ...base,
              standings: syncedParts,
              totalPlayers: syncedParts.length,
              position: me ? me.position : base.position,
              wpm: me ? me.wpm : base.wpm,
              accuracy: me ? me.accuracy : base.accuracy,
              correctChars: me && me.correct_chars != null ? me.correct_chars : base.correctChars,
              durationSeconds:
                me && me.finish_time_seconds != null ? me.finish_time_seconds : base.durationSeconds,
            };
          });
        }, 11000);
      }
    } else {
      setSummary(builtSummary);
    }
  }, [config, isGuest, isMultiplayer, isWeakKeysMode, mapName, refreshUser, roomCode, roomParticipants, sessionId, user, weakKeyBaseline]);

  // Keep latest finishRace in a ref so ws.onmessage never invokes a stale mount-time closure
  finishRaceRef.current = finishRace;

  // 60 FPS RequestAnimationFrame Physics Loop (zero React re-render lag!) + Throttled 10Hz HUD updater
  useEffect(() => {
    if (status !== 'racing') return;
    let rafId = 0;
    let lastFrame = performance.now();
    let lastHudUpdate = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;

      const p = physicsRef.current;
      const elapsedSec = startTimeRef.current ? (now - startTimeRef.current) / 1000 : 0;

      // Reset transient boost/brake indicator smoothly
      if (now > accelResetAtRef.current) {
        p.playerAccelState = 'cruise';
      }

      // Smooth exponential aerodynamic drag on player vehicle
      const idleSec = lastKeyTimeRef.current ? (now - lastKeyTimeRef.current) / 1000 : 1;
      const dragPerSec = idleSec > 0.42 ? 0.58 : 0.86;
      p.playerSpeedKmh = Math.max(0, p.playerSpeedKmh * Math.pow(dragPerSec, dt));

      const playerSlot = p.racerSlots['player'];
      if (playerSlot) {
        playerSlot.speedKmh = p.playerSpeedKmh;
        playerSlot.accelState = p.playerAccelState;
        playerSlot.zOffset = p.playerAccelState === 'boost' ? -0.95 : p.playerAccelState === 'brake' ? 0.85 : 0;
        playerSlot.swayOffset = Math.sin(elapsedSec * 1.4) * 0.14 * Math.min(1, p.playerSpeedKmh / 160);
      }

      // Realistic Dynamic Bot AI (launch ramp, sprint bursts, simulated typo braking, lane weaving!)
      const passageLen = Math.max(passageRef.current.length, 60);
      const bots = botsRef.current;
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (b.progress >= 100) {
          b.speedKmh = Math.max(0, b.speedKmh * Math.pow(0.5, dt));
          b.accelState = 'cruise';
        } else {
          b.phaseTimer -= dt;
          if (b.phaseTimer <= 0) {
            const roll = Math.random();
            if (roll < 0.22) {
              // Simulated human typo / hesitation -> brakes briefly!
              b.brakeTimer = 0.5 + Math.random() * 0.65;
              b.targetWpm = b.baseWpm * (0.48 + Math.random() * 0.18);
              b.accelState = 'brake';
              b.phaseTimer = b.brakeTimer;
            } else if (roll > 0.72) {
              // Sprint burst surge!
              b.targetWpm = b.baseWpm * (1.16 + Math.random() * 0.22);
              b.accelState = 'boost';
              b.phaseTimer = 1.6 + Math.random() * 1.8;
            } else {
              // Natural cruising variation
              b.targetWpm = b.baseWpm * (0.86 + Math.random() * 0.24);
              b.accelState = 'cruise';
              b.phaseTimer = 1.8 + Math.random() * 2.2;
            }
          }
          // Smooth launch acceleration from standstill instead of instant constant speed!
          const rampRate = b.targetWpm > b.currentWpm ? 2.1 : 3.2;
          b.currentWpm += (b.targetWpm - b.currentWpm) * Math.min(1, dt * rampRate);
          b.speedKmh = Math.max(15, Math.min(330, b.currentWpm * 2.65));
          const charsPerSec = (b.currentWpm * 5) / 60;
          b.progress = Math.min(100, b.progress + (charsPerSec * dt / passageLen) * 100);
        }

        const slot = p.racerSlots[b.id];
        if (slot) {
          slot.speedKmh = b.speedKmh;
          slot.accelState = b.accelState;
          slot.zOffset = Math.max(-52, Math.min(18, -(b.progress - p.playerProgress) * 1.15));
          slot.swayOffset = Math.sin(elapsedSec * 1.15 + b.swayPhase) * 0.34;
        }
      }

      // Throttled HUD update (~10Hz) keeps DOM light and FPS rock-solid!
      if (now - lastHudUpdate > 95) {
        lastHudUpdate = now;
        const typed = typedTextRef.current;
        const text = passageRef.current;
        let ok = 0;
        for (let i = 0; i < typed.length; i++) {
          if (typed[i] === text[i]) ok++;
        }
        const mins = Math.max(elapsedSec / 60, 0.016);
        const liveWpmVal = elapsedSec > 0.3 ? Math.round(ok / 5 / mins) : 0;
        const totalTries = Math.max(totalHitsRef.current + totalMistakesRef.current, 1);

        // Single looping engine smoothly follows WPM and settles to idle when typing pauses!
        const isTypingIdle = idleSec > 1.1;
        soundEngine.setEngineFromWpm(liveWpmVal, isTypingIdle);

        // Trigger "ra-ta-ta-ta" exhaust crackle when lifting off after fast typing or when nitro ends!
        if (liveWpmVal >= 32 || p.playerSpeedKmh >= 95) {
          wasFastRef.current = true;
        }
        if (isTypingIdle && wasFastRef.current) {
          wasFastRef.current = false;
          soundEngine.playBackfire();
        }
        if (nitroEndAtRef.current > 0 && now >= nitroEndAtRef.current) {
          nitroEndAtRef.current = 0;
          soundEngine.playBackfire();
        }

        setHud({
          speedKmh: Math.round(p.playerSpeedKmh),
          accelState: p.playerAccelState,
          streak: streakRef.current,
          elapsed: elapsedSec,
          wpm: liveWpmVal,
          rawWpm: elapsedSec > 0.3 ? Math.round(totalTries / 5 / mins) : 0,
          accuracy: Math.round((Math.max(ok, 0) / totalTries) * 1000) / 10,
          errors: totalMistakesRef.current,
          botSnapshots: bots.map((b) => ({
            id: b.id,
            name: b.name,
            color: b.color,
            progress: b.progress,
            wpm: Math.round(b.currentWpm),
          })),
        });
      }

      if (elapsedSec >= selectedDuration) {
        finishRace(elapsedSec);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [status, selectedDuration, finishRace]);

  // Multiplayer WS progress sync (sends raw char counts; server computes WPM, accuracy, time & rank!)
  useEffect(() => {
    if (status !== 'racing' || !isMultiplayer || !roomCode) return;
    const t = setInterval(() => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      const typed = typedTextRef.current;
      const text = passageRef.current;
      let correct = 0;
      for (let i = 0; i < typed.length; i++) {
        if (typed[i] === text[i]) correct++;
      }
      wsRef.current.send(
        JSON.stringify({
          type: 'progress',
          correct_chars: correct,
          incorrect_chars: totalMistakesRef.current,
          typed_chars: typed.length,
          finished: typed.length >= text.length && text.length > 0,
        })
      );
    }, 250);
    return () => clearInterval(t);
  }, [status, isMultiplayer, roomCode]);

  // Free-flow keyboard handler: wrong chars ADVANCE forward + Backspace/Ctrl+Backspace corrects!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        tabPressedRef.current = true;
        return;
      }
      if (e.key === 'Enter' && tabPressedRef.current && !isMultiplayer) {
        e.preventDefault();
        tabPressedRef.current = false;
        setupRace();
        return;
      }
      tabPressedRef.current = false;

      if (statusRef.current !== 'racing') return;
      const text = passageRef.current;
      if (!text) return;

      // Backspace & Ctrl+Backspace correction!
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (typedTextRef.current.length === 0) return;
        const cur = typedTextRef.current;
        const next = e.ctrlKey ? cur.replace(/\S+\s*$/, '') : cur.slice(0, -1);
        typedTextRef.current = next;
        setTypedText(next);
        soundEngine.playKeystroke(false);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      e.preventDefault();

      const cur = typedTextRef.current;
      if (cur.length >= text.length) return;

      const charIndex = cur.length;
      const expected = text[charIndex];
      const lk = expected.toLowerCase();
      const isLetter = lk.length === 1 && lk >= 'a' && lk <= 'z';
      const isFirstTry = !firstTrySeenRef.current.has(charIndex);
      if (isFirstTry) {
        firstTrySeenRef.current.add(charIndex);
      }

      const next = cur + e.key;
      typedTextRef.current = next;
      setTypedText(next);
      lastKeyTimeRef.current = performance.now();

      const p = physicsRef.current;
      if (e.key === expected) {
        totalHitsRef.current += 1;
        streakRef.current += 1;
        // Distinct non-stacking cue for clean word completion vs regular key click + nitro milestone!
        if (expected === ' ') {
          soundEngine.playCorrectWord();
        } else {
          soundEngine.playKeystroke(false);
        }
        if (streakRef.current > 0 && streakRef.current % 15 === 0) {
          soundEngine.playNitro();
          nitroEndAtRef.current = performance.now() + 1150;
        }
        // Record letter hit ONLY on the first try for accurate weak-key error rates!
        if (isFirstTry && isLetter) {
          hitMapRef.current[lk] = (hitMapRef.current[lk] || 0) + 1;
        }

        const gain = Math.min(24, 12 + streakRef.current * 0.45);
        p.playerSpeedKmh = Math.min(340, p.playerSpeedKmh + gain);
        p.playerAccelState = 'boost';
        accelResetAtRef.current = performance.now() + 220;
      } else {
        soundEngine.playError();
        totalMistakesRef.current += 1;
        streakRef.current = 0;
        // Record first-try miss for this letter (survives Backspace correction!)
        if (isFirstTry && isLetter) {
          errorMapRef.current[lk] = (errorMapRef.current[lk] || 0) + 1;
        }

        if (p.playerSpeedKmh >= 95) {
          soundEngine.playBackfire();
          wasFastRef.current = false;
        }
        p.playerSpeedKmh = Math.max(0, p.playerSpeedKmh * 0.74 - 10);
        p.playerAccelState = 'brake';
        accelResetAtRef.current = performance.now() + 340;
      }

      if (next.length >= text.length) {
        const finalDur = startTimeRef.current ? (performance.now() - startTimeRef.current) / 1000 : 1;
        finishRace(finalDur);
        return;
      }

      // Immediately push throttled progress on keystrokes too (not only setInterval)
      // so background-tab throttling never freezes a player at 0 WPM for other racers.
      if (isMultiplayer && wsRef.current?.readyState === WebSocket.OPEN) {
        const nowTs = performance.now();
        if (nowTs - lastKeystrokePushRef.current >= 220) {
          lastKeystrokePushRef.current = nowTs;
          let okCount = 0;
          for (let i = 0; i < next.length; i++) {
            if (next[i] === text[i]) okCount++;
          }
          wsRef.current.send(
            JSON.stringify({
              type: 'progress',
              correct_chars: okCount,
              incorrect_chars: totalMistakesRef.current,
              typed_chars: next.length,
              finished: false,
            })
          );
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishRace, isMultiplayer, setupRace]);

  const progressRows = useMemo(() => {
    if (isMultiplayer && roomParticipants.length > 0) {
      // Strictly follow server-assigned positions during multiplayer races!
      return [...roomParticipants]
        .sort((a, b) => a.position - b.position)
        .map((r) => {
          const isPlayer = r.user_id === user?.id;
          return {
            id: isPlayer ? 'player' : String(r.user_id),
            name: r.display_name,
            color: r.vehicle_color,
            progress: isPlayer ? progress : r.progress,
            wpm: isPlayer ? hud.wpm : Math.round(r.wpm),
            position: r.position,
            left: Boolean(r.disconnected || r.left),
            isPlayer,
          };
        });
    }
    const me = {
      id: 'player',
      name: user?.profile.display_name || 'You',
      color: config.vehicleColor,
      progress,
      wpm: hud.wpm,
      position: 1,
      left: false,
      isPlayer: true,
    };
    return [me, ...hud.botSnapshots.map((b, i) => ({ ...b, position: i + 2, left: false, isPlayer: false }))];
  }, [config.vehicleColor, hud.botSnapshots, hud.wpm, isMultiplayer, progress, roomParticipants, user]);

  const myPosition = useMemo(() => {
    if (isMultiplayer && roomParticipants.length > 0) {
      const me = roomParticipants.find((r) => r.user_id === user?.id);
      if (me && me.position > 0) return me.position;
    }
    return progressRows.filter((r) => !r.isPlayer && r.progress > progress).length + 1;
  }, [isMultiplayer, progress, progressRows, roomParticipants, user?.id]);
  const remainingTime = Math.max(0, Math.ceil(selectedDuration - hud.elapsed));

  // Fixed, non-moving word-aligned pages so characters NEVER jump or slide while typing!
  const fixedPages = useMemo(() => buildFixedPages(passage, 210), [passage]);
  const activePage = useMemo(() => {
    if (fixedPages.length === 0) return { start: 0, end: 0 };
    const idx = fixedPages.findIndex((pg) => typedText.length < pg.end);
    return idx >= 0 ? fixedPages[idx] : fixedPages[fixedPages.length - 1];
  }, [fixedPages, typedText.length]);
  const activePageIndex = Math.max(0, fixedPages.findIndex((pg) => pg.start === activePage.start));
  const visibleChars = passage.slice(activePage.start, activePage.end).split('');

  const cycleCamera = () => {
    const order: Array<'chase' | 'cockpit' | 'low' | 'aerial'> = ['chase', 'low', 'cockpit', 'aerial'];
    const next = order[(order.indexOf(cameraAngle) + 1) % order.length];
    setCameraAngle(next);
    updateSettings({ camera_angle: next }).catch(() => {});
  };

  return (
    <div className="relative w-full h-screen bg-[#05080f] overflow-hidden select-none">
      <input ref={inputRef} className="sr-only" aria-label="Typing input" readOnly />

      {/* MEMOIZED 60+ FPS 3D VIEWPORT — zero lag on typing! */}
      <div className="absolute inset-0">
        <RaceScene
          mapId={config.mapId}
          racers={racerBlueprints}
          physicsRef={physicsRef}
          shadows={settings.shadows}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#05080f]/80 via-[#05080f]/25 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#05080f]/92 via-[#05080f]/50 to-transparent" />

      {/* PRE-RACE DIFFICULTY SELECTOR OVERLAY */}
      {status === 'select' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#05080f]/68 backdrop-blur-md p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-2xl glass-panel rounded-3xl p-6 md:p-8 border border-slate-700/70 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-sky-400 mb-1">
                  <Gauge className="w-3.5 h-3.5" /> {mapName} • {config.mode}
                </div>
                <h2 className="text-2xl md:text-3xl font-display font-bold text-white">Choose Race Mode</h2>
                <p className="text-sm text-slate-400 mt-0.5">AI rivals adapt dynamically with acceleration bursts, lane weaving, and typos.</p>
              </div>
              <button onClick={() => onExit(false)} className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300">
                Back
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mb-5">
              {DIFFICULTY_TIERS.map((tier) => {
                const active = selectedDifficulty === tier.id;
                return (
                  <button
                    key={tier.id}
                    onClick={() => setSelectedDifficulty(tier.id)}
                    className={`text-left p-3.5 rounded-2xl border transition ${
                      active ? tier.accent : 'bg-slate-900/70 border-slate-800 hover:border-slate-600 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-display font-bold text-base text-white">{tier.label}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/35 shrink-0">{tier.range}</span>
                    </div>
                    <p className="text-[11px] opacity-80">{tier.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="mb-6">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">Race Duration</div>
              <div className="grid grid-cols-5 gap-2">
                {RACE_DURATIONS.map((d) => {
                  const active = selectedDuration === d.seconds;
                  return (
                    <button
                      key={d.seconds}
                      onClick={() => setSelectedDuration(d.seconds)}
                      className={`py-2.5 rounded-xl font-mono text-sm font-bold border transition ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                          : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={() => {
                soundEngine.unlock();
                setupRace(selectedDifficulty, selectedDuration);
              }}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-base shadow-lg shadow-sky-500/25 transition"
            >
              <Play className="w-4 h-4 fill-current" /> Start {DIFFICULTY_TIERS.find((t) => t.id === selectedDifficulty)?.label} Race • {formatClock(selectedDuration)}
            </button>
          </motion.div>
        </div>
      )}

      {/* TOP HUD (z-40 so live Sound Mixer popover ALWAYS sits cleanly above the bottom deck at every screen height!) */}
      <div className="relative z-40 flex items-start justify-between gap-4 p-4 md:p-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onExit(false)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl glass-card text-xs font-medium text-slate-200 hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" /> Exit
          </button>
          <div className="glass-card px-3.5 py-2 rounded-xl hidden sm:block">
            <div className="text-[10px] font-mono uppercase tracking-widest text-sky-400">
              {config.mode} • {selectedDifficulty}
            </div>
            <div className="text-sm font-display font-semibold text-white">{mapName}</div>
          </div>
        </div>

        {/* Live Race Lanes */}
        {status !== 'select' && (
          <div className="flex-1 max-w-xl glass-card rounded-2xl px-4 py-2.5 hidden md:block">
            <div className="space-y-1.5">
              {progressRows.slice(0, 5).map((r) => (
                <div key={r.id} className={`flex items-center gap-2.5 ${r.left ? 'opacity-55' : ''}`}>
                  <span className={`text-[10px] font-mono font-bold w-6 shrink-0 ${r.position === 1 ? 'text-amber-300' : 'text-slate-400'}`}>
                    P{r.position}
                  </span>
                  <span className={`text-[11px] w-24 truncate ${r.isPlayer ? 'font-bold text-white' : 'text-slate-400'}`}>
                    {r.name}
                  </span>
                  {r.left && (
                    <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 shrink-0">
                      Left
                    </span>
                  )}
                  <div className="relative flex-1 h-2 bg-slate-800/80 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-150"
                      style={{ width: `${Math.min(100, r.progress)}%`, backgroundColor: r.color }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-300 w-14 text-right tabular-nums">{r.wpm} wpm</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="relative flex items-center gap-2">
          <button onClick={cycleCamera} className="flex items-center gap-1.5 px-3 py-2 rounded-xl glass-card text-xs font-mono text-slate-300 hover:text-white transition">
            <Camera className="w-3.5 h-3.5" />
            <span className="capitalize hidden sm:inline">{cameraAngle}</span>
          </button>
          <button
            onClick={() => setShowAudioMixer((v) => !v)}
            title="Live Audio Mixer (Car, Keys, Music)"
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl glass-card text-xs font-mono transition ${
              showAudioMixer ? 'border-sky-400 text-sky-300' : 'text-slate-300 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sound</span>
          </button>
          <button onClick={() => updateSettings({ mute_all: !settings.mute_all })} className="p-2 rounded-xl glass-card text-slate-300 hover:text-white transition">
            {settings.mute_all ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          {!isMultiplayer && status !== 'select' && (
            <button onClick={() => setupRace()} title="Restart (Tab+Enter)" className="p-2 rounded-xl glass-card text-slate-300 hover:text-white transition">
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          {/* LIVE IN-RACE SOUND MIXER POPOVER */}
          {showAudioMixer && (
            <div className="absolute right-0 top-12 w-72 bg-[#070b14] border-2 border-slate-700 rounded-2xl p-4 shadow-2xl z-50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-sky-400 font-bold">Sound Mixer</span>
                <label className="flex items-center gap-1.5 text-[11px] text-rose-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.mute_all}
                    onChange={(e) => updateSettings({ mute_all: e.target.checked })}
                    className="accent-rose-400"
                  />
                  Mute
                </label>
              </div>
              {[
                { label: 'Engine Volume (Your Car)', field: 'engine_volume' as const, isEffects: false },
                { label: 'Effects Volume (Keys, Word, Nitro)', field: 'typing_volume' as const, isEffects: true },
                { label: 'Background Music', field: 'music_volume' as const, isEffects: false },
                { label: 'Master Volume', field: 'master_volume' as const, isEffects: false },
              ].map((s) => (
                <div key={s.field}>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-300">{s.label}</span>
                    <span className="font-mono text-sky-400 tabular-nums">{Math.round(Number(settings[s.field]) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={Number(settings[s.field])}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (s.isEffects) {
                        soundEngine.setEffectsVolume(val);
                        updateSettings({
                          typing_volume: val,
                          error_volume: Math.min(1, val * 0.85),
                          countdown_volume: val,
                          finish_volume: val,
                        });
                      } else {
                        updateSettings({ [s.field]: val });
                      }
                    }}
                    className="w-full accent-sky-400"
                  />
                </div>
              ))}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div>
                  <label className="text-[10px] font-mono uppercase tracking-wider text-amber-300 block mb-1">
                    Engine Sound Profile
                  </label>
                  <select
                    value={settings.engine_sound_profile || 'default'}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSettings({ engine_sound_profile: val });
                      soundEngine.previewEngine(val);
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    {ENGINE_SOUND_PROFILES.map((prof) => (
                      <option key={prof.id} value={prof.id}>{prof.name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    onClick={() => soundEngine.testCategory('typing')}
                    className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-sky-300 transition"
                  >
                    Key
                  </button>
                  <button
                    onClick={() => soundEngine.testCategory('word')}
                    className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-emerald-300 transition"
                  >
                    Word
                  </button>
                  <button
                    onClick={() => soundEngine.testCategory('nitro')}
                    className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-amber-300 transition"
                  >
                    Nitro
                  </button>
                  <button
                    onClick={() => soundEngine.testCategory('error')}
                    className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-rose-300 transition"
                  >
                    Err
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => soundEngine.testCategory('engine')}
                    className="py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[10px] font-mono text-amber-200 transition"
                  >
                    Rev Engine
                  </button>
                  <button
                    onClick={() => soundEngine.testCategory('backfire')}
                    className="py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/40 text-[10px] font-mono text-orange-200 transition"
                  >
                    Test Crackle
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* COUNTDOWN OVERLAY */}
      <AnimatePresence>
        {status === 'countdown' && countdown !== null && (
          <motion.div
            key={countdown}
            initial={{ opacity: 0, scale: 1.45 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.72 }}
            transition={{ duration: 0.3 }}
            className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center"
          >
            <div className="text-center">
              <div className="text-8xl md:text-9xl font-display font-bold tracking-tight text-white drop-shadow-[0_0_40px_rgba(56,189,248,0.85)]">
                {countdown > 0 ? countdown : 'GO!'}
              </div>
              <div className="text-sm font-mono uppercase tracking-[0.35em] text-sky-300 mt-2">
                {selectedDifficulty} Tier • Backspace to Correct
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BOTTOM TYPING HUD DECK */}
      {status !== 'select' && (
        <div className="absolute inset-x-0 bottom-0 z-20 p-3 md:p-5">
          <div className="max-w-5xl mx-auto space-y-2">
            {/* ROCK-STEADY FIXED-GRID TELEMETRY BAR — structure NEVER shifts; only numbers change! */}
            <div className={`grid grid-cols-4 sm:grid-cols-8 gap-2 bg-[#060a12] rounded-xl p-2 border-2 transition-colors ${
              hud.accelState === 'brake' ? 'border-rose-500/80' : hud.accelState === 'boost' ? 'border-sky-500/70' : 'border-slate-700/90'
            }`}>
              <div className="text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Speed</div>
                <div className={`text-sm md:text-base font-mono font-bold tabular-nums leading-tight ${
                  hud.accelState === 'boost' ? 'text-sky-300' : hud.accelState === 'brake' ? 'text-rose-400' : 'text-white'
                }`}>
                  {hud.speedKmh}<span className="text-[10px] text-slate-400 ml-0.5">km/h</span>
                </div>
              </div>

              <div className="text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">WPM</div>
                <div className="text-sm md:text-base font-mono font-bold tabular-nums text-sky-400 leading-tight">{hud.wpm}</div>
              </div>

              <div className="text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Accuracy</div>
                <div className={`text-sm md:text-base font-mono font-bold tabular-nums leading-tight ${
                  hud.accuracy >= 95 ? 'text-emerald-400' : 'text-amber-300'
                }`}>
                  {hud.accuracy.toFixed(1)}%
                </div>
              </div>

              <div className="text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Time</div>
                <div className={`text-sm md:text-base font-mono font-bold tabular-nums leading-tight ${
                  remainingTime <= 10 ? 'text-rose-400' : 'text-white'
                }`}>
                  {formatClock(remainingTime)}
                </div>
              </div>

              <div className="hidden sm:block text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Position</div>
                <div className="text-sm md:text-base font-mono font-bold tabular-nums text-amber-300 leading-tight">
                  P{myPosition}/{progressRows.length}
                </div>
              </div>

              <div className="hidden sm:block text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Errors</div>
                <div className="text-sm md:text-base font-mono font-bold tabular-nums text-rose-400 leading-tight">{currentMistakes}</div>
              </div>

              <div className="hidden sm:block text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Streak</div>
                <div className="text-sm md:text-base font-mono font-bold tabular-nums text-amber-300 leading-tight flex items-center justify-center gap-0.5">
                  <Zap className="w-3 h-3 shrink-0" />{hud.streak}
                </div>
              </div>

              <div className="hidden sm:block text-center py-1 px-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Progress</div>
                <div className="text-sm md:text-base font-mono font-bold tabular-nums text-white leading-tight">{Math.round(progress)}%</div>
              </div>
            </div>

            {/* Highlighted Weak Keys Target Strip (when in Weak Keys Practice mode) */}
            {isWeakKeysMode && activeWeakKeys.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 bg-[#060a12] border border-amber-500/40 rounded-xl px-4 py-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                  Target Weak Keys:
                </span>
                {activeWeakKeys.map((k) => (
                  <span
                    key={k}
                    className="px-2.5 py-0.5 rounded-md font-mono font-bold text-sm bg-amber-500/20 text-amber-200 border border-amber-400/50"
                  >
                    {k.toUpperCase()}
                  </span>
                ))}
                <span className="text-[10px] font-mono text-slate-400 ml-1">• Practice does not affect leaderboard</span>
              </div>
            )}

            {/* 100% SOLID, OPAQUE, BOLD HIGH-CONTRAST TYPING BOX (zero motion illusion from moving 3D road!) */}
            <div
              onClick={() => inputRef.current?.focus()}
              className={`bg-[#060a12] rounded-2xl px-6 py-5 border-2 shadow-[0_14px_45px_rgba(0,0,0,0.9)] transition-colors ${
                hud.accelState === 'brake' ? 'border-rose-500' : 'border-slate-700'
              }`}
            >
              <div className="font-mono font-semibold text-lg md:text-[21px] leading-[1.85] tracking-[0.02em] min-h-[5.8rem] whitespace-pre-wrap">
                {visibleChars.length === 0 ? (
                  <span className="text-slate-500 text-sm font-mono">Preparing track & passage...</span>
                ) : (
                  visibleChars.map((ch, localIdx) => {
                  const absIdx = activePage.start + localIdx;
                  const isTyped = absIdx < typedText.length;
                  const isCorrect = isTyped && typedText[absIdx] === ch;
                  const isCurrent = absIdx === typedText.length;
                  const isWeakTarget = isWeakKeysMode && activeWeakKeys.includes(ch.toLowerCase());
                  return (
                    <span
                      key={absIdx}
                      className={`inline box-decoration-clone ${
                        isTyped
                          ? isCorrect
                            ? 'text-emerald-400'
                            : 'text-rose-300 bg-rose-600/40 rounded-[2px] underline decoration-rose-400 decoration-2'
                          : isCurrent
                            ? 'text-white bg-sky-500/35 rounded-[2px] shadow-[inset_0_-2px_0_#38bdf8]'
                            : isWeakTarget
                              ? 'text-amber-300 bg-amber-500/15 rounded-[2px]'
                              : 'text-slate-200'
                      }`}
                    >
                      {ch}
                    </span>
                  );
                })
                )}
              </div>

              <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-800 text-[11px] font-mono text-slate-300">
                <span>
                  {currentMistakes > 0
                    ? `${currentMistakes} mistyped — press Backspace to fix (Ctrl+Backspace clears word)`
                    : `Correct: ${correctMatched} • Steady text mode`}
                </span>
                <div className="flex items-center gap-3">
                  {fixedPages.length > 1 && (
                    <span className="text-sky-400">Page {activePageIndex + 1}/{fixedPages.length}</span>
                  )}
                  {!isMultiplayer && <span className="hidden sm:inline text-slate-400">Tab + Enter to restart</span>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {awaitingFinalResults && !summary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
          <div className="w-full max-w-md glass-panel rounded-3xl p-6 border border-slate-700/60 text-center space-y-4">
            <div className="text-xs font-mono uppercase tracking-widest text-sky-400">Calculating Final Standings</div>
            <h2 className="text-xl font-display font-bold text-white">Waiting for all racers to finish...</h2>
            <div className="space-y-2 text-left">
              {roomParticipants.map((p) => {
                const isLeft = Boolean(p.disconnected || p.left);
                return (
                  <div
                    key={p.user_id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/75 border border-slate-800 text-xs"
                  >
                    <span className="font-medium text-white truncate">{p.display_name}</span>
                    <span
                      className={`font-mono px-2 py-0.5 rounded ${
                        isLeft
                          ? 'bg-rose-500/20 text-rose-300'
                          : p.finished
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {isLeft ? 'Left' : p.finished ? 'Done' : 'Typing...'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {summary && (
        <ResultsModal
          summary={summary}
          onRaceAgain={async () => {
            if (isMultiplayer && roomCode) {
              try {
                await apiFetch(`/rooms/${roomCode}/rematch`, { method: 'POST' });
              } catch {
                setupRace();
              }
            } else {
              setupRace();
            }
          }}
          onPracticeWeakKeys={async () => {
            const loaded = await loadWeakKeys(isGuest);
            if (!loaded.ready) {
              setWeakKeysNotice('Play a few races first');
              return;
            }
            if (onStartWeakKeys) {
              onStartWeakKeys(loaded.weakKeys);
            }
          }}
          weakKeysNotice={weakKeysNotice}
          onChangeMap={() => onExit(true)}
          onDashboard={() => onExit(false)}
        />
      )}
    </div>
  );
};
