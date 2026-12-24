export interface UserProfile {
  display_name: string;
  avatar: string;
  avatar_color: string;
  bio: string;
  country: string;
  level: number;
  xp: number;
  level_floor_xp: number;
  level_ceil_xp: number;
  total_races: number;
  wins: number;
  best_wpm: number;
  avg_wpm: number;
  avg_accuracy: number;
  total_words: number;
  total_time_seconds: number;
  daily_streak: number;
  selected_map_id: string;
  selected_vehicle_id: string;
  vehicle_color: string;
  vehicle_accent: string;
  unlocked_vehicles: string[];
}

export interface User {
  id: number;
  username: string;
  email: string;
  is_bot: boolean;
  is_guest?: boolean;
  created_at?: string;
  profile: UserProfile;
}

export interface MapInfo {
  id: string;
  name: string;
  tagline: string;
  description: string;
  difficulty: string;
  atmosphere: string;
  primary_color: string;
  secondary_color: string;
  track_length_m: number;
  unlock_level: number;
}

export interface VehicleInfo {
  id: string;
  name: string;
  category: 'sports' | 'supercar' | 'futuristic' | 'racecar' | 'motorcycle' | string;
  tagline: string;
  top_speed_label: string;
  handling_score: number;
  accel_score: number;
  default_color: string;
  default_accent: string;
  unlock_level: number;
  unlock_xp: number;
  unlocked: boolean;
}

export interface UserSettings {
  test_duration: number;
  word_count: number;
  difficulty: string;
  language: string;
  content_mode: string;
  punctuation: boolean;
  numbers: boolean;
  capitalization: boolean;
  custom_text: string;
  caret_style: 'bar' | 'block' | 'underline';
  smooth_scrolling: boolean;
  restart_shortcut: string;
  camera_angle: 'chase' | 'cockpit' | 'low' | 'aerial';
  opponent_count: number;
  race_difficulty: string;
  master_volume: number;
  music_volume: number;
  engine_volume: number;
  typing_volume: number;
  countdown_volume: number;
  finish_volume: number;
  error_volume: number;
  engine_sound_profile: string;
  mute_all: boolean;
  graphics_quality: 'low' | 'medium' | 'high' | 'ultra';
  fps_limit: number;
  motion_blur: boolean;
  shadows: boolean;
  bloom: boolean;
  camera_shake: boolean;
  ui_scale: number;
}

export interface RoomParticipant {
  user_id: number;
  username: string;
  display_name: string;
  avatar: string;
  avatar_color: string;
  level: number;
  is_bot: boolean;
  is_ready: boolean;
  is_host: boolean;
  vehicle_id: string;
  vehicle_color: string;
  progress: number;
  correct_chars?: number;
  incorrect_chars?: number;
  wpm: number;
  accuracy: number;
  position: number;
  finished: boolean;
  rank_locked?: boolean;
  disconnected?: boolean;
  left?: boolean;
  finish_time_seconds?: number | null;
}

export interface GameRoom {
  id: number;
  code: string;
  host_id: number | null;
  mode: 'private' | 'public';
  map_id: string;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  max_players: number;
  difficulty: string;
  content_mode: string;
  duration_seconds: number;
  word_limit: number;
  passage_text: string;
  started_at?: string | null;
  finished_at?: string | null;
  participants: RoomParticipant[];
  created_at?: string;
}

export interface RaceLaunchConfig {
  mode: 'solo' | 'private' | 'public' | 'practice';
  mapId: string;
  vehicleId: string;
  vehicleColor: string;
  difficulty: string;
  contentMode: string;
  durationSeconds: number;
  wordLimit: number;
  room?: GameRoom;
  sessionId?: string;
  passageText?: string;
  customText?: string;
  weakKeys?: string[];
  weakKeyBaseline?: Array<{
    key: string;
    attempts: number;
    hits: number;
    errors: number;
    error_rate: number;
    accuracy: number;
  }>;
}

export type NavPage =
  | 'home'
  | 'play'
  | 'multiplayer'
  | 'practice'
  | 'leaderboard'
  | 'statistics'
  | 'friends'
  | 'settings';
