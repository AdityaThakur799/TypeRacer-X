import React, { useState } from 'react';
import { Lock, Map as MapIcon, Play, Palette, Car, Gauge } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RaceLaunchConfig } from '../types';
import { MapPreviewScene } from '../components/three/MapPreviewScene';
import { VehicleShowcase } from '../components/three/VehicleShowcase';

const PAINT_SWATCHES = ['#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#818cf8', '#ef4444', '#e2e8f0', '#00e5ff'];
const DURATIONS = [
  { label: '1 min', value: 60 },
  { label: '2 min', value: 120 },
  { label: '5 min', value: 300 },
  { label: '7 min', value: 420 },
  { label: '10 min', value: 600 },
];
const WORD_LIMITS = [
  { label: 'Auto', value: 0 },
  { label: '10w', value: 10 },
  { label: '25w', value: 25 },
  { label: '50w', value: 50 },
  { label: '100w', value: 100 },
];

interface PlayHubProps {
  onLaunchRace: (cfg: RaceLaunchConfig) => void;
}

export const PlayHub: React.FC<PlayHubProps> = ({ onLaunchRace }) => {
  const { user, maps, vehicles, settings, updateProfile } = useAuth();
  const [tab, setTab] = useState<'maps' | 'garage'>('maps');
  const [selectedMap, setSelectedMap] = useState(user?.profile.selected_map_id || 'neon-cyber-city');
  const [selectedVehicle, setSelectedVehicle] = useState(user?.profile.selected_vehicle_id || 'vx-gt');
  const [paintColor, setPaintColor] = useState(user?.profile.vehicle_color || '#38bdf8');
  const [accentColor, setAccentColor] = useState(user?.profile.vehicle_accent || '#f43f5e');
  const [duration, setDuration] = useState(settings.test_duration || 60);
  const [wordLimit, setWordLimit] = useState(0);
  const [difficulty, setDifficulty] = useState(settings.difficulty || 'medium');

  const mapObj = maps.find((m) => m.id === selectedMap) || maps[0];
  const vehObj = vehicles.find((v) => v.id === selectedVehicle) || vehicles[0];

  const handleSelectMap = (id: string) => {
    setSelectedMap(id);
    updateProfile({ selected_map_id: id }).catch(() => {});
  };

  const handleSelectVehicle = (id: string, unlocked: boolean, defaultCol: string, defaultAcc: string) => {
    if (!unlocked) return;
    setSelectedVehicle(id);
    setPaintColor(defaultCol);
    setAccentColor(defaultAcc);
    updateProfile({ selected_vehicle_id: id, vehicle_color: defaultCol, vehicle_accent: defaultAcc }).catch(() => {});
  };

  const handlePaint = (hex: string) => {
    setPaintColor(hex);
    updateProfile({ vehicle_color: hex }).catch(() => {});
  };

  const handleLaunch = () => {
    onLaunchRace({
      mode: 'solo',
      mapId: selectedMap,
      vehicleId: selectedVehicle,
      vehicleColor: paintColor,
      difficulty,
      contentMode: settings.content_mode || 'sentences',
      durationSeconds: duration,
      wordLimit,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-white">Solo Race & 3D Garage</h1>
          <p className="text-sm text-slate-400">Preview all seven 3D circuits, customize your vehicle, and launch straight onto the grid.</p>
        </div>
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
          <button
            onClick={() => setTab('maps')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'maps' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" /> 3D Circuits ({maps.length})
          </button>
          <button
            onClick={() => setTab('garage')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'garage' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Car className="w-3.5 h-3.5" /> Vehicle Garage ({vehicles.length})
          </button>
        </div>
      </div>

      {/* MAIN 3D PREVIEW + LAUNCH CONTROLS */}
      <div className="grid xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 relative rounded-3xl overflow-hidden border border-slate-700/70 h-[360px] md:h-[410px] bg-[#080d18]">
          {tab === 'maps' ? (
            <MapPreviewScene mapId={selectedMap} vehicleId={selectedVehicle} vehicleColor={paintColor} />
          ) : (
            <VehicleShowcase vehicleId={selectedVehicle} color={paintColor} accent={accentColor} />
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 pt-16 bg-gradient-to-t from-[#05080f] via-[#05080f]/80 to-transparent">
            {tab === 'maps' && mapObj && (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-sky-400">
                    {mapObj.atmosphere} • {mapObj.track_length_m}m • {mapObj.difficulty}
                  </span>
                  <h2 className="text-2xl font-display font-bold text-white">{mapObj.name}</h2>
                  <p className="text-xs text-slate-300 max-w-lg mt-0.5">{mapObj.description}</p>
                </div>
              </div>
            )}
            {tab === 'garage' && vehObj && (
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-sky-400">
                    {vehObj.category} • {vehObj.top_speed_label}
                  </span>
                  <h2 className="text-2xl font-display font-bold text-white">{vehObj.name}</h2>
                  <p className="text-xs text-slate-300 mt-0.5">{vehObj.tagline}</p>
                </div>
                <div className="flex gap-4 font-mono text-xs">
                  <div>
                    <div className="text-slate-400">Handling</div>
                    <div className="text-emerald-400 font-bold text-sm">{vehObj.handling_score}/100</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Accel</div>
                    <div className="text-sky-400 font-bold text-sm">{vehObj.accel_score}/100</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Race Configurator */}
        <div className="glass-panel rounded-3xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-sky-400">
              <Gauge className="w-3.5 h-3.5" /> Race Configuration
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-2">Duration</label>
              <div className="grid grid-cols-5 gap-1.5">
                {DURATIONS.map((d) => (
                  <button
                    key={d.value}
                    onClick={() => setDuration(d.value)}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold border transition ${
                      duration === d.value
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-2">Word Limit</label>
              <div className="grid grid-cols-5 gap-1.5">
                {WORD_LIMITS.map((w) => (
                  <button
                    key={w.value}
                    onClick={() => setWordLimit(w.value)}
                    className={`py-2 rounded-lg text-[11px] font-mono border transition ${
                      wordLimit === w.value
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-2">Difficulty</label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {['beginner', 'easy', 'medium', 'hard', 'advanced'].map((diff) => (
                  <button
                    key={diff}
                    onClick={() => setDifficulty(diff)}
                    className={`py-2 rounded-lg text-[10px] font-semibold capitalize border transition ${
                      difficulty === diff
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 flex items-center gap-1.5 mb-2">
                <Palette className="w-3.5 h-3.5" /> Vehicle Paint
              </label>
              <div className="grid grid-cols-8 gap-1.5">
                {PAINT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => handlePaint(hex)}
                    className={`w-full aspect-square max-w-7 rounded-full border-2 transition ${
                      paintColor === hex ? 'border-white scale-110' : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <button
            onClick={handleLaunch}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm shadow-lg shadow-sky-500/25 transition"
          >
            <Play className="w-4 h-4 fill-current" /> Launch Solo Race
          </button>
        </div>
      </div>

      {/* SELECTOR GRID */}
      {tab === 'maps' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {maps.map((m) => {
            const active = m.id === selectedMap;
            return (
              <button
                key={m.id}
                onClick={() => handleSelectMap(m.id)}
                className={`text-left p-4 rounded-2xl border transition ${
                  active
                    ? 'bg-slate-900/90 border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.18)]'
                    : 'glass-card hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: m.primary_color }} />
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: m.secondary_color }} />
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {m.difficulty}
                  </span>
                </div>
                <div className="font-display font-bold text-white text-sm">{m.name}</div>
                <div className="text-xs text-slate-400 mt-1 line-clamp-2">{m.tagline}</div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {vehicles.map((v) => {
            const active = v.id === selectedVehicle;
            return (
              <button
                key={v.id}
                disabled={!v.unlocked}
                onClick={() => handleSelectVehicle(v.id, v.unlocked, v.default_color, v.default_accent)}
                className={`text-left p-4 rounded-2xl border transition relative ${
                  !v.unlocked
                    ? 'bg-slate-950/60 border-slate-800/80 opacity-65 cursor-not-allowed'
                    : active
                      ? 'bg-slate-900/90 border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.18)]'
                      : 'glass-card hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-sky-300">
                    {v.category}
                  </span>
                  {!v.unlocked ? (
                    <span className="flex items-center gap-1 text-[10px] font-mono text-amber-400">
                      <Lock className="w-3 h-3" /> Lv.{v.unlock_level}
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-400">{v.top_speed_label}</span>
                  )}
                </div>
                <div className="font-display font-bold text-white text-sm">{v.name}</div>
                <div className="text-xs text-slate-400 mt-1">{v.tagline}</div>
                <div className="mt-3 flex items-center gap-1.5">
                  <span className="w-4 h-1.5 rounded-full" style={{ backgroundColor: v.default_color }} />
                  <span className="w-4 h-1.5 rounded-full" style={{ backgroundColor: v.default_accent }} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
