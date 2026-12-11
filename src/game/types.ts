export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type LiveryId = 'crimson' | 'cobalt' | 'saffron' | 'emerald';

export type VehicleKind = 'hatchback' | 'sedan' | 'coupe' | 'van' | 'truck';

export type PickupKind = 'oil' | 'rocket' | 'health' | 'nitro';

export type CrashReason = 'traffic' | 'police' | 'meteor' | 'biker' | 'army';

export type WeatherPreset = 'dynamic' | 'night' | 'rain' | 'fog';

export type MusicTrackId = 'synthwave' | 'turbo_rock' | 'cyber_chase';

export interface AudioSettings {
  musicVolume: number; // 0..1
  musicMuted: boolean;
  sfxVolume: number; // 0..1
  sfxMuted: boolean;
}

export type CameraView = 'chase' | 'top' | 'cockpit';

export type WeatherKind = 'clear' | 'rain' | 'fog';

export type TimePhase = 'Day' | 'Sunset' | 'Night' | 'Dawn';

export interface RainDrop {
  x: number; // world X
  y: number; // world Y
  len: number;
  speed: number;
  alpha: number;
}

export interface RainSplash {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  radius: number;
}

export interface FogBank {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  speedX: number;
  alpha: number;
}

export interface WeatherState {
  preset: WeatherPreset;
  timeOfDay: number; // 0..1 (0.0-0.38 Day, 0.38-0.52 Sunset, 0.52-0.86 Night, 0.86-1.0 Dawn)
  timePhase: TimePhase;
  nightFactor: number; // 0 (full day) .. 1 (deep night)
  sunsetFactor: number; // 0 .. 1 warm sunset/dawn glow
  currentWeather: WeatherKind;
  targetWeather: WeatherKind;
  rainIntensity: number; // 0 .. 1
  fogIntensity: number; // 0 .. 1
  weatherTimer: number;
  lightningFlash: number; // 0 .. 1
  lightningCooldown: number;
  rainDrops: RainDrop[];
  rainSplashes: RainSplash[];
  fogBanks: FogBank[];
}

export interface CarLivery {
  id: LiveryId;
  label: string;
  body: string;
  bodyDark: string;
  stripe: string;
  accent: string;
}

export interface PlayerCar {
  x: number;
  y: number;
  vx: number;
  width: number;
  height: number;
  angle: number;
  steerAngle: number;
  braking: boolean;
  boosting: boolean;
  livery: LiveryId;
  health: number; // 0..100
  invulnTimer: number; // brief grace period after non-fatal impact
  nitroTimer: number; // 0..3s active nitro boost
  isAirborne: boolean;
  jumpHeight: number; // 0..1 visual arc height
  jumpTotalDistance: number;
  jumpRemainingDistance: number;
  jumpLaunchSpeed: number;
}

export type LaneChangeState = 'idle' | 'signaling' | 'changing' | 'done';

export interface TrafficCar {
  id: number;
  lane: number;
  targetLane: number;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  kind: VehicleKind;
  speed: number;
  color: string;
  colorDark: string;
  roofColor: string;
  passed: boolean;
  nearMissed: boolean;
  leapedOver: boolean;
  canChangeLane: boolean;
  laneChangeState: LaneChangeState;
  laneChangeTimer: number;
  laneChangeTriggerY: number;
  turnSignal: 'left' | 'right' | null;
  spunOut: boolean;
  spinVel: number;
  spinVx: number;
}

export interface JumpPad {
  id: number;
  lane: number;
  x: number;
  y: number;
  width: number;
  height: number;
  used: boolean;
}

export type PoliceState = 'inactive' | 'chasing' | 'spun_out';

export interface PoliceCar {
  active: boolean;
  state: PoliceState;
  x: number;
  y: number;
  vx: number;
  width: number;
  height: number;
  angle: number;
  sirenPhase: number;
  spinVel: number;
  spinVx: number;
  respawnTimer: number;
  chaseElapsed: number;
}

export interface PickupItem {
  id: number;
  kind: PickupKind;
  lane: number;
  x: number;
  y: number;
  radius: number;
  pulse: number;
}

export interface RocketProjectile {
  id: number;
  x: number;
  y: number;
  vy: number;
  life: number;
}

export interface OilSlick {
  id: number;
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  rotation: number;
  alpha: number;
}

export interface Meteorite {
  id: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  z: number; // altitude above asphalt, starts high and drops to 0
  startX: number;
  startY: number;
  startZ: number;
  timer: number; // remaining seconds to impact
  duration: number; // total fall time
  radius: number;
  impacted: boolean;
}

export interface MeteorCrater {
  id: number;
  x: number;
  y: number;
  radius: number;
  glow: number; // 1 -> 0 cooling embers
}

export interface BikerEnemy {
  id: number;
  x: number;
  y: number;
  vx: number;
  targetY: number;
  width: number;
  height: number;
  angle: number;
  state: 'entering' | 'aiming' | 'leaving' | 'spun_out';
  fireTimer: number;
  aimTelegraph: number; // 0..1 laser warning flash before firing rocket
  shotsRemaining: number;
  spinVel: number;
  spinVx: number;
}

export interface ArmyUnit {
  id: number;
  side: 'left' | 'right';
  x: number;
  y: number;
  fireCooldown: number;
  burstRemaining: number;
  burstTimer: number;
  muzzleFlash: number;
  aimAngle: number;
}

export type EnemyProjectileKind = 'biker_rocket' | 'army_bullet';

export interface EnemyProjectile {
  id: number;
  kind: EnemyProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
}

export type SceneryKind = 'cypress' | 'pine' | 'bush' | 'rock' | 'milepost' | 'villa' | 'boat';

export interface SceneryProp {
  id: number;
  side: 'left' | 'right';
  x: number;
  y: number;
  kind: SceneryKind;
  scale: number;
  rotation: number;
  colorVariant: number;
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  pointerActive: boolean;
  pointerTargetX: number | null;
}

export interface HudSnapshot {
  score: number;
  bestScore: number;
  distanceMeters: number;
  speedKmh: number;
  carsPassed: number;
  nearMisses: number;
  combo: number;
  comboProgress: number;
  boosting: boolean;
  isNewBest: boolean;
  oilAmmo: number;
  rocketAmmo: number;
  nitroAmmo: number;
  health: number;
  nitroActive: boolean;
  nitroProgress: number; // 0..1 remaining fraction of 3s nitro
  policeActive: boolean;
  policeProximity: number; // 0..1 how close the police car is behind
  timePhase: TimePhase;
  weatherKind: WeatherKind;
  weatherLabel: string;
  isAirborne: boolean;
  challengeTier: number; // 0: base, 1: 5k meteors, 2: 10k bikers, 3: 15k army, 4+: overdrive
  activeChallenges: string[];
  nextChallengeScore: number;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  distanceMeters: number;
  carsPassed: number;
  nearMisses: number;
  carsDestroyed: number;
  policeEvaded: number;
  maxSpeedKmh: number;
  isNewBest: boolean;
  difficulty: Difficulty;
  crashReason: CrashReason;
}

export interface GameWorld {
  state: GameState;
  difficulty: Difficulty;
  player: PlayerCar;
  police: PoliceCar;
  traffic: TrafficCar[];
  pickups: PickupItem[];
  jumpPads: JumpPad[];
  rockets: RocketProjectile[];
  oilSlicks: OilSlick[];
  meteorites: Meteorite[];
  craters: MeteorCrater[];
  bikers: BikerEnemy[];
  armyUnits: ArmyUnit[];
  enemyProjectiles: EnemyProjectile[];
  particles: Particle[];
  skidMarks: SkidMark[];
  floatingTexts: FloatingText[];
  scenery: SceneryProp[];
  weather: WeatherState;
  roadScroll: number;
  roadSpeed: number;
  baseSpeed: number;
  maxSpeedReached: number;
  distanceUnits: number;
  distanceScore: number;
  score: number;
  bonusScore: number;
  challengeTier: number;
  meteorTimer: number;
  bikerTimer: number;
  armyTimer: number;
  carsPassed: number;
  nearMisses: number;
  carsDestroyed: number;
  policeEvaded: number;
  oilAmmo: number;
  rocketAmmo: number;
  nitroAmmo: number;
  oilCooldown: number;
  rocketCooldown: number;
  combo: number;
  comboTimer: number;
  spawnTimer: number;
  pickupTimer: number;
  jumpPadTimer: number;
  sceneryTimer: number;
  shakeTime: number;
  shakeIntensity: number;
  elapsedTime: number;
  nextId: number;
  lastOpenLane: number;
  crashFlash: number;
  crashReason: CrashReason;
}
