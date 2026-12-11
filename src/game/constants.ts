import type { CarLivery, Difficulty, LiveryId, VehicleKind } from './types';

export const LANE_COUNT = 4;
export const LANE_WIDTH = 110;
export const ROAD_WIDTH = LANE_COUNT * LANE_WIDTH; // 440
export const ROAD_HALF_WIDTH = ROAD_WIDTH / 2; // 220
export const CURB_WIDTH = 14;
export const SHOULDER_WIDTH = 34;

export const VIEW_HEIGHT = 860;
export const PLAYER_BASE_Y = 665;
export const PLAYER_WIDTH = 46;
export const PLAYER_HEIGHT = 92;

export const LANE_CENTERS: readonly number[] = [
  -ROAD_HALF_WIDTH + LANE_WIDTH * 0.5, // -165
  -ROAD_HALF_WIDTH + LANE_WIDTH * 1.5, // -55
  -ROAD_HALF_WIDTH + LANE_WIDTH * 2.5, // +55
  -ROAD_HALF_WIDTH + LANE_WIDTH * 3.5, // +165
];

export const COMBO_DURATION = 3.2; // seconds
export const MAX_OIL_AMMO = 3;
export const MAX_ROCKET_AMMO = 3;
export const MAX_NITRO_AMMO = 3;
export const OIL_COOLDOWN = 0.65;
export const ROCKET_COOLDOWN = 0.45;
export const MAX_PLAYER_HEALTH = 100;
export const DAMAGE_CAR = 20;
export const DAMAGE_TRUCK = 30;
export const DAMAGE_POLICE = 50;
export const DAMAGE_METEOR = 25;
export const DAMAGE_CRATER = 15;
export const DAMAGE_BIKER_ROCKET = 25;
export const DAMAGE_ARMY_BULLET = 15;
export const CHALLENGE_SCORE_STEP = 5000;
export const HIT_INVULN_DURATION = 1.15;
export const NITRO_DURATION = 3.0; // exact 3 seconds
export const NITRO_SPEED_MULTIPLIER = 1.54;
export const POLICE_WIDTH = 48;
export const POLICE_HEIGHT = 96;

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  description: string;
  startSpeed: number; // world units/s
  maxSpeed: number;
  speedRampPerSec: number;
  spawnIntervalStart: number; // seconds
  spawnIntervalMin: number;
  scoreMultiplier: number;
  trafficSpeedFactorMin: number;
  trafficSpeedFactorMax: number;
  laneChangeChance: number;
  policeStartDelay: number;
  policeRespawnMin: number;
  policeRespawnMax: number;
  policeMaxLateral: number;
  policeSteerResponsiveness: number;
  policeAvoidSkill: number; // 0..1 how well police avoids traffic
  policeWobble: number; // lateral steering imprecision
  policeCatchupSpeed: number; // vertical closing speed when player is not at full speed
  policeBoostPushback: number; // positive pushes police back during boost; 0 tails at full speed
  policeTailAtFullSpeed: boolean;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    description: 'Rare lane changes · slow, clumsy police',
    startSpeed: 430,
    maxSpeed: 760,
    speedRampPerSec: 4.2,
    spawnIntervalStart: 1.02,
    spawnIntervalMin: 0.54,
    scoreMultiplier: 1.0,
    trafficSpeedFactorMin: 0.36,
    trafficSpeedFactorMax: 0.52,
    laneChangeChance: 0.1,
    policeStartDelay: 10.0,
    policeRespawnMin: 15,
    policeRespawnMax: 20,
    policeMaxLateral: 175,
    policeSteerResponsiveness: 2.8,
    policeAvoidSkill: 0.32,
    policeWobble: 38,
    policeCatchupSpeed: 16,
    policeBoostPushback: 140,
    policeTailAtFullSpeed: false,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    description: 'Regular lane changes · steady police, average driving',
    startSpeed: 505,
    maxSpeed: 930,
    speedRampPerSec: 6.2,
    spawnIntervalStart: 0.82,
    spawnIntervalMin: 0.42,
    scoreMultiplier: 1.25,
    trafficSpeedFactorMin: 0.3,
    trafficSpeedFactorMax: 0.48,
    laneChangeChance: 0.36,
    policeStartDelay: 6.5,
    policeRespawnMin: 10,
    policeRespawnMax: 14,
    policeMaxLateral: 285,
    policeSteerResponsiveness: 4.8,
    policeAvoidSkill: 0.58,
    policeWobble: 20,
    policeCatchupSpeed: 36,
    policeBoostPushback: 90,
    policeTailAtFullSpeed: false,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    description: 'Frequent lane changes · skilled police tails at full speed',
    startSpeed: 585,
    maxSpeed: 1080,
    speedRampPerSec: 8.0,
    spawnIntervalStart: 0.68,
    spawnIntervalMin: 0.34,
    scoreMultiplier: 1.6,
    trafficSpeedFactorMin: 0.25,
    trafficSpeedFactorMax: 0.44,
    laneChangeChance: 0.56,
    policeStartDelay: 4.5,
    policeRespawnMin: 7,
    policeRespawnMax: 10,
    policeMaxLateral: 495,
    policeSteerResponsiveness: 11.5,
    policeAvoidSkill: 0.96,
    policeWobble: 0,
    policeCatchupSpeed: 52,
    policeBoostPushback: 0,
    policeTailAtFullSpeed: true,
  },
};

export const LIVERIES: Record<LiveryId, CarLivery> = {
  crimson: {
    id: 'crimson',
    label: 'Rosso',
    body: '#DC2626',
    bodyDark: '#991B1B',
    stripe: '#FFF7ED',
    accent: '#FCA5A5',
  },
  cobalt: {
    id: 'cobalt',
    label: 'Cobalt',
    body: '#2563EB',
    bodyDark: '#1E3A8A',
    stripe: '#F8FAFC',
    accent: '#93C5FD',
  },
  saffron: {
    id: 'saffron',
    label: 'Saffron',
    body: '#EA580C',
    bodyDark: '#9A3412',
    stripe: '#18181B',
    accent: '#FDBA74',
  },
  emerald: {
    id: 'emerald',
    label: 'British Green',
    body: '#059669',
    bodyDark: '#065F46',
    stripe: '#FEF3C7',
    accent: '#6EE7B7',
  },
};

export interface VehicleTemplate {
  kind: VehicleKind;
  width: number;
  height: number;
  weight: number;
  speedBias: number; // multiplier on traffic speed
  palettes: Array<{ body: string; dark: string; roof: string }>;
}

export const VEHICLE_TEMPLATES: VehicleTemplate[] = [
  {
    kind: 'hatchback',
    width: 44,
    height: 80,
    weight: 28,
    speedBias: 1.0,
    palettes: [
      { body: '#E2E8F0', dark: '#94A3B8', roof: '#F8FAFC' },
      { body: '#38BDF8', dark: '#0284C7', roof: '#7DD3FC' },
      { body: '#FDE68A', dark: '#D97706', roof: '#FEF3C7' },
      { body: '#CBD5E1', dark: '#64748B', roof: '#E2E8F0' },
    ],
  },
  {
    kind: 'sedan',
    width: 48,
    height: 94,
    weight: 30,
    speedBias: 1.04,
    palettes: [
      { body: '#64748B', dark: '#334155', roof: '#94A3B8' },
      { body: '#F1F5F9', dark: '#94A3B8', roof: '#FFFFFF' },
      { body: '#475569', dark: '#1E293B', roof: '#64748B' },
      { body: '#0D9488', dark: '#115E59', roof: '#14B8A6' },
      { body: '#A16207', dark: '#713F12', roof: '#CA8A04' },
    ],
  },
  {
    kind: 'coupe',
    width: 46,
    height: 88,
    weight: 16,
    speedBias: 1.24,
    palettes: [
      { body: '#F59E0B', dark: '#B45309', roof: '#FBBF24' },
      { body: '#F97316', dark: '#C2410C', roof: '#FB923C' },
      { body: '#EAB308', dark: '#A16207', roof: '#FACC15' },
    ],
  },
  {
    kind: 'van',
    width: 54,
    height: 112,
    weight: 15,
    speedBias: 0.86,
    palettes: [
      { body: '#F8FAFC', dark: '#CBD5E1', roof: '#FFFFFF' },
      { body: '#E0E7FF', dark: '#94A3B8', roof: '#F8FAFC' },
      { body: '#FEF3C7', dark: '#D97706', roof: '#FFFBEB' },
    ],
  },
  {
    kind: 'truck',
    width: 58,
    height: 152,
    weight: 11,
    speedBias: 0.72,
    palettes: [
      { body: '#E2E8F0', dark: '#64748B', roof: '#F8FAFC' },
      { body: '#D6D3D1', dark: '#78716C', roof: '#E7E5E4' },
      { body: '#DBEAFE', dark: '#3B82F6', roof: '#EFF6FF' },
    ],
  },
];

export interface WeatherPresetConfig {
  id: 'dynamic' | 'night' | 'rain' | 'fog';
  label: string;
  description: string;
}

export const WEATHER_PRESETS: Record<'dynamic' | 'night' | 'rain' | 'fog', WeatherPresetConfig> = {
  dynamic: {
    id: 'dynamic',
    label: 'Dynamic',
    description: 'Day-to-night cycle with sudden rain & fog',
  },
  night: {
    id: 'night',
    label: 'Night',
    description: 'Start after dark with headlights & streetlamps',
  },
  rain: {
    id: 'rain',
    label: 'Rainstorm',
    description: 'Start in heavy coastal rain & wet reflections',
  },
  fog: {
    id: 'fog',
    label: 'Fog',
    description: 'Start in drifting sea mist along the highway',
  },
};

export interface MusicTrackConfig {
  id: 'synthwave' | 'turbo_rock' | 'cyber_chase';
  label: string;
  shortLabel: string;
  bpm: number;
  description: string;
}

export const MUSIC_TRACKS: Record<'synthwave' | 'turbo_rock' | 'cyber_chase', MusicTrackConfig> = {
  turbo_rock: {
    id: 'turbo_rock',
    label: 'Quick or Dead',
    shortLabel: 'Quick/Dead',
    bpm: 186,
    description: 'Blistering live speed-metal & thrash riffs',
  },
  synthwave: {
    id: 'synthwave',
    label: 'Iron Gallop',
    shortLabel: 'Gallop',
    bpm: 172,
    description: 'Fast galloping twin-guitar arena metal',
  },
  cyber_chase: {
    id: 'cyber_chase',
    label: 'Midnight Riot',
    shortLabel: 'Riot',
    bpm: 180,
    description: 'Relentless live hard-rock pursuit overdrive',
  },
};

export const MUSIC_TRACK_ORDER: readonly ('synthwave' | 'turbo_rock' | 'cyber_chase')[] = [
  'turbo_rock',
  'synthwave',
  'cyber_chase',
];

export interface CameraViewConfig {
  id: 'chase' | 'top' | 'cockpit';
  label: string;
  shortLabel: string;
  description: string;
}

export const CAMERA_VIEWS: Record<'chase' | 'top' | 'cockpit', CameraViewConfig> = {
  chase: {
    id: 'chase',
    label: 'Chase Cam',
    shortLabel: 'Chase',
    description: 'Angled 3D chase view behind the car',
  },
  top: {
    id: 'top',
    label: 'Top View',
    shortLabel: 'Top',
    description: 'Classic overhead highway view',
  },
  cockpit: {
    id: 'cockpit',
    label: 'Inside Car',
    shortLabel: 'Inside',
    description: 'First-person driver cockpit view',
  },
};

export const CAMERA_VIEW_ORDER: readonly ('chase' | 'top' | 'cockpit')[] = [
  'chase',
  'top',
  'cockpit',
];

export const DAY_CYCLE_SECONDS = 68;

export const STORAGE_KEY_BEST = 'redline_run_best_scores_v1';
export const STORAGE_KEY_LIVERY = 'redline_run_livery_v1';
export const STORAGE_KEY_MUTED = 'redline_run_muted_v1';
export const STORAGE_KEY_WEATHER = 'redline_run_weather_v1';
export const STORAGE_KEY_MUSIC = 'redline_run_music_v1';
export const STORAGE_KEY_AUDIO_SETTINGS = 'redline_run_audio_settings_v1';
export const STORAGE_KEY_CAMERA = 'redline_run_camera_view_v1';
