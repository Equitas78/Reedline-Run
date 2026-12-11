import {
  CHALLENGE_SCORE_STEP,
  COMBO_DURATION,
  DAMAGE_ARMY_BULLET,
  DAMAGE_BIKER_ROCKET,
  DAMAGE_CAR,
  DAMAGE_CRATER,
  DAMAGE_METEOR,
  DAMAGE_POLICE,
  DAMAGE_TRUCK,
  DAY_CYCLE_SECONDS,
  DIFFICULTIES,
  HIT_INVULN_DURATION,
  LANE_CENTERS,
  LANE_COUNT,
  MAX_NITRO_AMMO,
  MAX_OIL_AMMO,
  MAX_PLAYER_HEALTH,
  MAX_ROCKET_AMMO,
  NITRO_DURATION,
  NITRO_SPEED_MULTIPLIER,
  OIL_COOLDOWN,
  PLAYER_BASE_Y,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  POLICE_HEIGHT,
  POLICE_WIDTH,
  ROAD_HALF_WIDTH,
  ROCKET_COOLDOWN,
  VEHICLE_TEMPLATES,
  VIEW_HEIGHT,
} from './constants';
import { getRoadAngle, getRoadSlope } from './roadCurve';
import type {
  CrashReason,
  Difficulty,
  FogBank,
  GameState,
  GameWorld,
  InputState,
  LiveryId,
  PickupKind,
  RainDrop,
  SceneryKind,
  SceneryProp,
  TimePhase,
  TrafficCar,
  WeatherKind,
  WeatherPreset,
  WeatherState,
} from './types';

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function computeTimeLighting(timeOfDay: number): {
  timePhase: TimePhase;
  nightFactor: number;
  sunsetFactor: number;
} {
  const t = ((timeOfDay % 1) + 1) % 1;

  let nightFactor = 0;
  if (t >= 0.3 && t < 0.5) {
    nightFactor = smoothstep(0.3, 0.5, t);
  } else if (t >= 0.5 && t <= 0.78) {
    nightFactor = 1;
  } else if (t > 0.78 && t < 0.94) {
    nightFactor = 1 - smoothstep(0.78, 0.94, t);
  }

  let sunsetFactor = 0;
  if (t >= 0.24 && t <= 0.48) {
    const peak = 0.36;
    sunsetFactor = t < peak ? smoothstep(0.24, peak, t) : 1 - smoothstep(peak, 0.48, t);
  } else if (t >= 0.76 && t <= 0.96) {
    const peak = 0.86;
    sunsetFactor = (t < peak ? smoothstep(0.76, peak, t) : 1 - smoothstep(peak, 0.96, t)) * 0.75;
  }

  let timePhase: TimePhase = 'Day';
  if (t >= 0.27 && t < 0.46) {
    timePhase = 'Sunset';
  } else if (t >= 0.46 && t < 0.8) {
    timePhase = 'Night';
  } else if (t >= 0.8 && t < 0.94) {
    timePhase = 'Dawn';
  }

  return { timePhase, nightFactor, sunsetFactor };
}

function createInitialRainDrops(): RainDrop[] {
  const drops: RainDrop[] = [];
  for (let i = 0; i < 120; i++) {
    drops.push({
      x: randRange(-760, 760),
      y: randRange(-120, VIEW_HEIGHT + 80),
      len: randRange(18, 34),
      speed: randRange(820, 1220),
      alpha: randRange(0.25, 0.62),
    });
  }
  return drops;
}

function createInitialFogBanks(): FogBank[] {
  const banks: FogBank[] = [];
  for (let i = 0; i < 11; i++) {
    banks.push({
      x: randRange(-620, 620),
      y: randRange(-80, VIEW_HEIGHT + 80),
      radiusX: randRange(190, 340),
      radiusY: randRange(75, 145),
      speedX: randRange(24, 58),
      alpha: randRange(0.22, 0.42),
    });
  }
  return banks;
}

export function createWeatherState(preset: WeatherPreset): WeatherState {
  let timeOfDay = 0.08;
  let currentWeather: WeatherKind = 'clear';
  let targetWeather: WeatherKind = 'clear';
  let rainIntensity = 0;
  let fogIntensity = 0;
  let weatherTimer = 11.5;

  if (preset === 'night') {
    timeOfDay = 0.56;
    weatherTimer = 10.5;
  } else if (preset === 'rain') {
    timeOfDay = 0.44;
    currentWeather = 'rain';
    targetWeather = 'rain';
    rainIntensity = 0.95;
    weatherTimer = 18;
  } else if (preset === 'fog') {
    timeOfDay = 0.14;
    currentWeather = 'fog';
    targetWeather = 'fog';
    fogIntensity = 0.92;
    weatherTimer = 18;
  }

  const lighting = computeTimeLighting(timeOfDay);

  return {
    preset,
    timeOfDay,
    timePhase: lighting.timePhase,
    nightFactor: lighting.nightFactor,
    sunsetFactor: lighting.sunsetFactor,
    currentWeather,
    targetWeather,
    rainIntensity,
    fogIntensity,
    weatherTimer,
    lightningFlash: 0,
    lightningCooldown: randRange(4.5, 9),
    rainDrops: createInitialRainDrops(),
    rainSplashes: [],
    fogBanks: createInitialFogBanks(),
  };
}

export function formatWeatherLabel(weather: WeatherState): string {
  if (weather.rainIntensity > 0.35) {
    return weather.rainIntensity > 0.78 ? 'Heavy Rain' : 'Rain';
  }
  if (weather.fogIntensity > 0.35) {
    return 'Coastal Fog';
  }
  return 'Clear';
}

function pickWeightedTemplate() {
  const total = VEHICLE_TEMPLATES.reduce((sum, t) => sum + t.weight, 0);
  let r = Math.random() * total;
  for (const tpl of VEHICLE_TEMPLATES) {
    r -= tpl.weight;
    if (r <= 0) return tpl;
  }
  return VEHICLE_TEMPLATES[0];
}

function createInitialScenery(startId: number): { items: SceneryProp[]; nextId: number } {
  const items: SceneryProp[] = [];
  let id = startId;

  for (let y = -1320; y < VIEW_HEIGHT + 180; y += 72) {
    items.push(makeSceneryProp(id++, 'left', y + randRange(-24, 24)));
    items.push(makeSceneryProp(id++, 'right', y + randRange(-24, 24)));
    if (Math.random() < 0.65) {
      items.push(makeSceneryProp(id++, 'right', y + randRange(-28, 28), true));
    }
  }
  return { items, nextId: id };
}

function makeSceneryProp(
  id: number,
  side: 'left' | 'right',
  y: number,
  farRight = false
): SceneryProp {
  const roll = Math.random();
  let kind: SceneryKind = 'pine';
  let x = 0;
  let scale = randRange(0.85, 1.25);

  if (side === 'left') {
    if (roll < 0.14) {
      kind = 'boat';
      x = -ROAD_HALF_WIDTH - randRange(235, 420);
      scale = randRange(0.85, 1.15);
    } else if (roll < 0.36) {
      kind = 'rock';
      x = -ROAD_HALF_WIDTH - randRange(75, 150);
      scale = randRange(0.75, 1.2);
    } else if (roll < 0.56) {
      kind = 'bush';
      x = -ROAD_HALF_WIDTH - randRange(66, 128);
      scale = randRange(0.8, 1.15);
    } else if (roll < 0.85) {
      kind = 'cypress';
      x = -ROAD_HALF_WIDTH - randRange(72, 138);
      scale = randRange(0.85, 1.25);
    } else {
      kind = 'milepost';
      x = -ROAD_HALF_WIDTH - 48;
      scale = 1;
    }
  } else {
    if (farRight) {
      if (roll < 0.18) {
        kind = 'villa';
        x = ROAD_HALF_WIDTH + randRange(250, 410);
        scale = randRange(0.9, 1.15);
      } else if (roll < 0.68) {
        kind = 'pine';
        x = ROAD_HALF_WIDTH + randRange(185, 440);
        scale = randRange(0.95, 1.45);
      } else {
        kind = 'cypress';
        x = ROAD_HALF_WIDTH + randRange(170, 390);
        scale = randRange(0.9, 1.3);
      }
    } else {
      if (roll < 0.16) {
        kind = 'milepost';
        x = ROAD_HALF_WIDTH + 48;
        scale = 1;
      } else if (roll < 0.45) {
        kind = 'cypress';
        x = ROAD_HALF_WIDTH + randRange(78, 165);
        scale = randRange(0.85, 1.25);
      } else if (roll < 0.78) {
        kind = 'pine';
        x = ROAD_HALF_WIDTH + randRange(95, 195);
        scale = randRange(0.9, 1.3);
      } else {
        kind = 'bush';
        x = ROAD_HALF_WIDTH + randRange(72, 145);
        scale = randRange(0.8, 1.15);
      }
    }
  }

  return {
    id,
    side,
    x,
    y,
    kind,
    scale,
    rotation: randRange(0, Math.PI * 2),
    colorVariant: Math.floor(Math.random() * 3),
  };
}

export function createWorld(
  state: GameState,
  difficulty: Difficulty,
  livery: LiveryId,
  weatherPreset: WeatherPreset = 'dynamic'
): GameWorld {
  const cfg = DIFFICULTIES[difficulty];
  const { items: scenery, nextId } = createInitialScenery(1);

  const world: GameWorld = {
    state,
    difficulty,
    player: {
      x: 0,
      y: PLAYER_BASE_Y,
      vx: 0,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      angle: 0,
      steerAngle: 0,
      braking: false,
      boosting: false,
      livery,
      health: MAX_PLAYER_HEALTH,
      invulnTimer: 0,
      nitroTimer: 0,
      isAirborne: false,
      jumpHeight: 0,
      jumpTotalDistance: 0,
      jumpRemainingDistance: 0,
      jumpLaunchSpeed: 0,
    },
    police: {
      active: false,
      state: 'inactive',
      x: 0,
      y: VIEW_HEIGHT + 140,
      vx: 0,
      width: POLICE_WIDTH,
      height: POLICE_HEIGHT,
      angle: 0,
      sirenPhase: 0,
      spinVel: 0,
      spinVx: 0,
      respawnTimer: cfg.policeStartDelay,
      chaseElapsed: 0,
    },
    traffic: [],
    pickups: [],
    jumpPads: [],
    rockets: [],
    oilSlicks: [],
    meteorites: [],
    craters: [],
    bikers: [],
    armyUnits: [],
    enemyProjectiles: [],
    particles: [],
    skidMarks: [],
    floatingTexts: [],
    scenery,
    weather: createWeatherState(weatherPreset),
    roadScroll: 0,
    roadSpeed: state === 'TITLE_MENU' ? 320 : cfg.startSpeed,
    baseSpeed: cfg.startSpeed,
    maxSpeedReached: cfg.startSpeed,
    distanceUnits: state === 'TITLE_MENU' ? 1150 : 0, // Preview curves gently on title screen
    distanceScore: 0,
    score: 0,
    bonusScore: 0,
    challengeTier: 0,
    meteorTimer: 1.5,
    bikerTimer: 1.5,
    armyTimer: 1.5,
    carsPassed: 0,
    nearMisses: 0,
    carsDestroyed: 0,
    policeEvaded: 0,
    oilAmmo: 1,
    rocketAmmo: 1,
    nitroAmmo: 1,
    oilCooldown: 0,
    rocketCooldown: 0,
    combo: 0,
    comboTimer: 0,
    spawnTimer: 0.45,
    pickupTimer: 3.1,
    jumpPadTimer: 5.5,
    sceneryTimer: 0,
    shakeTime: 0,
    shakeIntensity: 0,
    elapsedTime: 0,
    nextId,
    lastOpenLane: 1,
    crashFlash: 0,
    crashReason: 'traffic',
  };

  if (state === 'TITLE_MENU') {
    spawnTrafficCar(world, 0, -520);
    spawnTrafficCar(world, 2, -120);
    spawnTrafficCar(world, 3, 280);
  } else if (state === 'PLAYING') {
    // Seed distant highway traffic ahead so the longer 42° sightline is active immediately
    spawnTrafficCar(world, 0, -680);
    spawnTrafficCar(world, 3, -320);
  }

  return world;
}

export function fireRocket(world: GameWorld): boolean {
  if (world.state !== 'PLAYING') return false;
  if (world.rocketAmmo <= 0 || world.rocketCooldown > 0) return false;

  world.rocketAmmo -= 1;
  world.rocketCooldown = ROCKET_COOLDOWN;

  const launchX = world.player.x;
  const launchY = world.player.y - world.player.height * 0.5 - 10;

  world.rockets.push({
    id: world.nextId++,
    x: launchX,
    y: launchY,
    vy: -1020,
    life: 2.0,
  });

  for (let i = 0; i < 8; i++) {
    world.particles.push({
      x: launchX + randRange(-6, 6),
      y: launchY + 4,
      vx: randRange(-65, 65),
      vy: randRange(-120, 80),
      life: 0.2,
      maxLife: 0.2,
      size: randRange(2.5, 5),
      color: i % 2 === 0 ? '#F97316' : '#FEF08A',
    });
  }

  return true;
}

export function dropOil(world: GameWorld): boolean {
  if (world.state !== 'PLAYING') return false;
  if (world.player.isAirborne) return false;
  if (world.oilAmmo <= 0 || world.oilCooldown > 0) return false;

  world.oilAmmo -= 1;
  world.oilCooldown = OIL_COOLDOWN;

  const dropX = world.player.x;
  const dropY = world.player.y + world.player.height * 0.5 + 18;

  world.oilSlicks.push({
    id: world.nextId++,
    x: dropX,
    y: dropY,
    radiusX: 38,
    radiusY: 26,
    rotation: randRange(-0.25, 0.25),
    alpha: 0.92,
  });

  for (let i = 0; i < 8; i++) {
    world.particles.push({
      x: dropX + randRange(-14, 14),
      y: dropY + randRange(-6, 6),
      vx: randRange(-45, 45),
      vy: randRange(40, 140),
      life: 0.28,
      maxLife: 0.28,
      size: randRange(3, 5.5),
      color: '#1E293B',
    });
  }

  return true;
}

export function activateNitro(world: GameWorld): boolean {
  if (world.state !== 'PLAYING') return false;
  if (world.nitroAmmo <= 0 || world.player.nitroTimer > 0.15) return false;

  world.nitroAmmo -= 1;
  world.player.nitroTimer = NITRO_DURATION;
  world.shakeTime = Math.max(world.shakeTime, 0.16);
  world.shakeIntensity = Math.max(world.shakeIntensity, 4.5);

  const exhaustX = world.player.x;
  const exhaustY = world.player.y + world.player.height * 0.5 + 6;
  for (let i = 0; i < 14; i++) {
    world.particles.push({
      x: exhaustX + randRange(-12, 12),
      y: exhaustY + randRange(-4, 8),
      vx: randRange(-70, 70),
      vy: randRange(120, 290),
      life: 0.3,
      maxLife: 0.3,
      size: randRange(3, 6.5),
      color: i % 2 === 0 ? '#38BDF8' : '#E0F2FE',
    });
  }

  world.floatingTexts.push({
    x: Math.max(-ROAD_HALF_WIDTH + 75, Math.min(ROAD_HALF_WIDTH - 75, world.player.x)),
    y: world.player.y - 50,
    text: 'NITRO BOOST',
    subtext: '3s EXTRA SPEED',
    color: '#38BDF8',
    life: 1.0,
    maxLife: 1.0,
  });

  return true;
}

function spawnTrafficCar(world: GameWorld, forcedLane?: number, forcedY?: number): boolean {
  const cfg = DIFFICULTIES[world.difficulty];
  const spawnY = forcedY ?? -1180;

  const blockedLanes = new Set<number>();
  for (const car of world.traffic) {
    if (car.spunOut) continue;
    if (car.y < spawnY + car.height + 205) {
      blockedLanes.add(car.lane);
      blockedLanes.add(car.targetLane);
    }
  }

  const bandBlocked = new Set<number>();
  for (const car of world.traffic) {
    if (car.spunOut) continue;
    if (car.y < spawnY + 265) {
      bandBlocked.add(car.lane);
      bandBlocked.add(car.targetLane);
    }
  }

  const minOpenLanes = world.elapsedTime < 14 && world.difficulty !== 'hard' ? 2 : 1;
  if (forcedLane === undefined && LANE_COUNT - bandBlocked.size <= minOpenLanes) {
    return false;
  }

  const candidateLanes: number[] = [];
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    if (!blockedLanes.has(lane)) {
      candidateLanes.push(lane);
    }
  }

  if (candidateLanes.length === 0) return false;

  let lane: number;
  if (forcedLane !== undefined) {
    lane = forcedLane;
  } else {
    const safeCandidates = candidateLanes.filter((l) => {
      const remainingOpen = LANE_COUNT - bandBlocked.size - (bandBlocked.has(l) ? 0 : 1);
      return remainingOpen >= minOpenLanes;
    });
    const pool = safeCandidates.length > 0 ? safeCandidates : candidateLanes;
    lane = pool[Math.floor(Math.random() * pool.length)];
  }

  const openAfter = [];
  for (let l = 0; l < LANE_COUNT; l++) {
    if (l !== lane && !bandBlocked.has(l)) {
      openAfter.push(l);
    }
  }
  if (openAfter.length > 0) {
    openAfter.sort((a, b) => Math.abs(a - world.lastOpenLane) - Math.abs(b - world.lastOpenLane));
    world.lastOpenLane = openAfter[0];
  }

  const tpl = pickWeightedTemplate();
  const palette = tpl.palettes[Math.floor(Math.random() * tpl.palettes.length)];
  const speedFactor = randRange(cfg.trafficSpeedFactorMin, cfg.trafficSpeedFactorMax) * tpl.speedBias;
  let trafficSpeed = world.baseSpeed * speedFactor;

  for (const other of world.traffic) {
    if (!other.spunOut && other.lane === lane && other.y > spawnY && other.y - spawnY < 460) {
      trafficSpeed = Math.min(trafficSpeed, other.speed);
    }
  }

  const canChangeLane =
    world.state === 'PLAYING' &&
    world.elapsedTime > 3 &&
    tpl.kind !== 'truck' &&
    Math.random() < cfg.laneChangeChance;

  const car: TrafficCar = {
    id: world.nextId++,
    lane,
    targetLane: lane,
    x: LANE_CENTERS[lane] + randRange(-3, 3),
    y: spawnY,
    width: tpl.width,
    height: tpl.height,
    angle: 0,
    kind: tpl.kind,
    speed: trafficSpeed,
    color: palette.body,
    colorDark: palette.dark,
    roofColor: palette.roof,
    passed: false,
    nearMissed: false,
    leapedOver: false,
    canChangeLane,
    laneChangeState: 'idle',
    laneChangeTimer: 0,
    laneChangeTriggerY: randRange(70, 260),
    turnSignal: null,
    spunOut: false,
    spinVel: 0,
    spinVx: 0,
  };

  world.traffic.push(car);
  return true;
}

function spawnPickup(world: GameWorld): void {
  const spawnY = -1120;

  const freeLanes: number[] = [];
  for (let l = 0; l < LANE_COUNT; l++) {
    let blocked = false;
    for (const car of world.traffic) {
      if (Math.abs(car.x - LANE_CENTERS[l]) < 48 && Math.abs(car.y - spawnY) < 130) {
        blocked = true;
        break;
      }
    }
    for (const pad of world.jumpPads) {
      if (pad.lane === l && Math.abs(pad.y - spawnY) < 140) {
        blocked = true;
        break;
      }
    }
    if (!blocked) freeLanes.push(l);
  }
  if (freeLanes.length === 0) return;

  const lane = freeLanes[Math.floor(Math.random() * freeLanes.length)];

  // Weighted selection across oil, rocket, health, and nitro
  const healthMissing = MAX_PLAYER_HEALTH - world.player.health;
  const wHealth =
    healthMissing >= 60 ? 0.42 : healthMissing > 0 ? 0.28 : 0.08;
  const remaining = 1 - wHealth;

  let wOil = remaining * 0.34;
  let wRocket = remaining * 0.34;
  let wNitro = remaining * 0.32;

  if (world.police.active && world.oilAmmo === 0) {
    wOil += remaining * 0.16;
    wRocket -= remaining * 0.08;
    wNitro -= remaining * 0.08;
  } else if (world.nitroAmmo === 0) {
    wNitro += remaining * 0.1;
    wOil -= remaining * 0.05;
    wRocket -= remaining * 0.05;
  }

  const r = Math.random();
  let kind: PickupKind;
  if (r < wHealth) {
    kind = 'health';
  } else if (r < wHealth + wNitro) {
    kind = 'nitro';
  } else if (r < wHealth + wNitro + wOil) {
    kind = 'oil';
  } else {
    kind = 'rocket';
  }

  world.pickups.push({
    id: world.nextId++,
    kind,
    lane,
    x: LANE_CENTERS[lane],
    y: spawnY,
    radius: 21,
    pulse: Math.random() * Math.PI * 2,
  });
}

function spawnJumpPad(world: GameWorld): void {
  const spawnY = -1160;
  const freeLanes: number[] = [];
  for (let l = 0; l < LANE_COUNT; l++) {
    let blocked = false;
    for (const car of world.traffic) {
      if (Math.abs(car.x - LANE_CENTERS[l]) < 52 && Math.abs(car.y - spawnY) < 145) {
        blocked = true;
        break;
      }
    }
    for (const p of world.pickups) {
      if (p.lane === l && Math.abs(p.y - spawnY) < 120) {
        blocked = true;
        break;
      }
    }
    if (!blocked) freeLanes.push(l);
  }
  if (freeLanes.length === 0) return;

  const lane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
  world.jumpPads.push({
    id: world.nextId++,
    lane,
    x: LANE_CENTERS[lane],
    y: spawnY,
    width: 68,
    height: 86,
    used: false,
  });
}

export interface StepEvents {
  crashed: boolean;
  damaged: number | null;
  nearMissCombo: number | null;
  pickedUp: PickupKind | null;
  nitroActivated: boolean;
  explosion: boolean;
  spinOut: boolean;
  thunder: boolean;
  jumped: boolean;
  landed: boolean;
  challengeUnlocked: number | null;
  meteorImpact: boolean;
  enemyRocket: boolean;
  armyShot: boolean;
}

export function getActiveChallenges(tier: number): string[] {
  const list: string[] = [];
  if (tier >= 1) list.push('Meteors');
  if (tier >= 2) list.push('Bikers');
  if (tier >= 3) list.push('Army');
  if (tier >= 4) list.push(`Wave ${tier}`);
  return list;
}

export function stepWorld(world: GameWorld, input: InputState, dt: number): StepEvents {
  const events: StepEvents = {
    crashed: false,
    damaged: null,
    nearMissCombo: null,
    pickedUp: null,
    nitroActivated: false,
    explosion: false,
    spinOut: false,
    thunder: false,
    jumped: false,
    landed: false,
    challengeUnlocked: null,
    meteorImpact: false,
    enemyRocket: false,
    armyShot: false,
  };

  const clampedDt = Math.min(dt, 0.05);
  if (world.state === 'PAUSED') {
    return events;
  }

  if (world.shakeTime > 0) {
    world.shakeTime = Math.max(0, world.shakeTime - clampedDt);
  }
  if (world.crashFlash > 0) {
    world.crashFlash = Math.max(0, world.crashFlash - clampedDt * 2.6);
  }

  updateParticles(world, clampedDt);
  updateFloatingTexts(world, clampedDt);

  if (world.state === 'GAME_OVER') {
    world.roadSpeed = Math.max(0, world.roadSpeed - 520 * clampedDt);
    const travel = world.roadSpeed * clampedDt;
    world.roadScroll = (world.roadScroll + travel) % 1200;
    world.distanceUnits += travel;
    if (world.police.active) {
      world.police.sirenPhase += clampedDt;
    }
    updateWeather(world, clampedDt, false, events);
    return events;
  }

  const cfg = DIFFICULTIES[world.difficulty];

  if (world.state === 'TITLE_MENU') {
    world.elapsedTime += clampedDt;
    world.roadSpeed = 330;
    const travel = world.roadSpeed * clampedDt;
    world.roadScroll = (world.roadScroll + travel) % 1200;
    world.distanceUnits += travel;

    let targetX = Math.sin(world.elapsedTime * 0.55) * 65;
    for (const car of world.traffic) {
      const dy = world.player.y - car.y;
      if (dy > -40 && dy < 310 && Math.abs(car.x - world.player.x) < 90) {
        let safestLane = 1;
        let bestClearance = -1;
        for (let l = 0; l < LANE_COUNT; l++) {
          const lx = LANE_CENTERS[l];
          let minDist = 9999;
          for (const c of world.traffic) {
            if (c.y > 0 && c.y < VIEW_HEIGHT) {
              const dist = Math.hypot(c.x - lx, (c.y - world.player.y) * 0.6);
              if (dist < minDist) minDist = dist;
            }
          }
          if (minDist > bestClearance) {
            bestClearance = minDist;
            safestLane = l;
          }
        }
        targetX = LANE_CENTERS[safestLane];
        break;
      }
    }
    const diff = targetX - world.player.x;
    world.player.vx += (diff * 4.5 - world.player.vx) * Math.min(1, clampedDt * 6);
    world.player.x += world.player.vx * clampedDt;
    const roadAng = getRoadAngle(world.distanceUnits, world.player.y);
    world.player.steerAngle = Math.max(-0.22, Math.min(0.22, world.player.vx * 0.00055));
    world.player.angle = roadAng + world.player.steerAngle;

    updateScenery(world, clampedDt);
    updateTraffic(world, clampedDt, false);
    updateWeather(world, clampedDt, false, events);

    world.spawnTimer -= clampedDt;
    if (world.spawnTimer <= 0) {
      spawnTrafficCar(world);
      world.spawnTimer = randRange(1.0, 1.5);
    }
    return events;
  }

  // === PLAYING STATE ===
  world.elapsedTime += clampedDt;
  world.oilCooldown = Math.max(0, world.oilCooldown - clampedDt);
  world.rocketCooldown = Math.max(0, world.rocketCooldown - clampedDt);
  if (world.player.invulnTimer > 0) {
    world.player.invulnTimer = Math.max(0, world.player.invulnTimer - clampedDt);
  }
  if (world.player.nitroTimer > 0) {
    world.player.nitroTimer = Math.max(0, world.player.nitroTimer - clampedDt);
  }

  updateWeather(world, clampedDt, true, events);

  world.baseSpeed = Math.min(cfg.maxSpeed, cfg.startSpeed + world.elapsedTime * cfg.speedRampPerSec);

  const airborne = world.player.isAirborne;
  const nitroActive = world.player.nitroTimer > 0;
  const boosting = !airborne && (nitroActive || (input.up && !input.down));
  const braking = !airborne && !nitroActive && input.down && !input.up;
  world.player.boosting = boosting;
  world.player.braking = braking;

  if (airborne) {
    // Maintain launch speed while soaring through the air
    world.roadSpeed = world.player.jumpLaunchSpeed;
  } else {
    const targetRoadSpeed = nitroActive
      ? world.baseSpeed * NITRO_SPEED_MULTIPLIER
      : boosting
        ? world.baseSpeed * 1.24
        : braking
          ? Math.max(260, world.baseSpeed * 0.72)
          : world.baseSpeed;

    const speedLerp = nitroActive ? 7.8 : boosting ? 4.2 : braking ? 6.5 : 3.5;
    world.roadSpeed += (targetRoadSpeed - world.roadSpeed) * Math.min(1, clampedDt * speedLerp);
  }

  if (world.roadSpeed > world.maxSpeedReached) {
    world.maxSpeedReached = world.roadSpeed;
  }

  const targetPlayerY = airborne
    ? PLAYER_BASE_Y - 18
    : nitroActive
      ? PLAYER_BASE_Y - 38
      : boosting
        ? PLAYER_BASE_Y - 26
        : braking
          ? PLAYER_BASE_Y + 22
          : PLAYER_BASE_Y;
  world.player.y += (targetPlayerY - world.player.y) * Math.min(1, clampedDt * 7);

  // Curve geometry at player's current position
  const curveSlope = getRoadSlope(world.distanceUnits, world.player.y);
  const roadAngle = getRoadAngle(world.distanceUnits, world.player.y);

  // Horizontal steering physics (LOCKED while airborne!)
  const rainSlip = world.weather.rainIntensity;
  const maxLateralSpeed = 520 + (world.roadSpeed - 420) * 0.22;
  const steerAccel = 3400 * (1 - rainSlip * 0.14);
  const lateralFriction = 14.5 * (1 - rainSlip * 0.28);

  const prevX = world.player.x;
  const prevY = world.player.y;

  if (airborne) {
    // Cannot steer while flying! Gently bleed off any tiny leftover lateral drift and fly straight.
    world.player.vx *= Math.exp(-3.8 * clampedDt);
    world.player.x += world.player.vx * clampedDt;

    // Advance airborne distance based on launch speed
    const airTravel = world.roadSpeed * clampedDt;
    world.player.jumpRemainingDistance -= airTravel;
    const progressAir =
      1 - Math.max(0, world.player.jumpRemainingDistance) / Math.max(1, world.player.jumpTotalDistance);
    world.player.jumpHeight = Math.sin(Math.min(1, Math.max(0, progressAir)) * Math.PI);

    // Hold smooth nose alignment along flight direction
    world.player.angle += (roadAngle - world.player.angle) * Math.min(1, clampedDt * 6);

    if (world.player.jumpRemainingDistance <= 0) {
      // Touchdown!
      world.player.isAirborne = false;
      world.player.jumpHeight = 0;
      world.player.jumpRemainingDistance = 0;
      world.shakeTime = Math.max(world.shakeTime, 0.14);
      world.shakeIntensity = Math.max(world.shakeIntensity, 4.5);
      events.landed = true;
      spawnLandingPuffs(world, world.player.x, world.player.y + world.player.height * 0.35);
    }
  } else {
    let steerDir = 0;
    if (input.left) steerDir -= 1;
    if (input.right) steerDir += 1;

    // Gentle centrifugal pull toward outside of a curve so the driver steers into bends
    const curveCentrifugal = -curveSlope * world.roadSpeed * 0.34;

    if (steerDir !== 0) {
      const counterBoost =
        Math.sign(world.player.vx) !== 0 && Math.sign(world.player.vx) !== steerDir ? 1.65 : 1;
      world.player.vx += steerDir * steerAccel * counterBoost * clampedDt;
      if (Math.abs(world.player.vx) > maxLateralSpeed) {
        world.player.vx = Math.sign(world.player.vx) * maxLateralSpeed;
      }
    } else if (input.pointerActive && input.pointerTargetX !== null) {
      const dx = input.pointerTargetX - world.player.x;
      const desiredVx = Math.max(-maxLateralSpeed, Math.min(maxLateralSpeed, dx * 12));
      world.player.vx += (desiredVx - world.player.vx) * Math.min(1, clampedDt * (18 - rainSlip * 4));
    } else {
      world.player.vx *= Math.exp(-lateralFriction * clampedDt);
      if (Math.abs(world.player.vx) < 4) world.player.vx = 0;
    }

    world.player.x += (world.player.vx + curveCentrifugal) * clampedDt;

    // Determine effective steering direction (keyboard or pointer)
    const effectiveSteerDir =
      steerDir !== 0 ? steerDir : Math.abs(world.player.vx) > 45 ? Math.sign(world.player.vx) : 0;

    // When on a curve and turning into the curve, accentuate the car's nose turning toward the curve!
    const turningIntoCurve =
      Math.abs(roadAngle) > 0.03 &&
      effectiveSteerDir !== 0 &&
      Math.sign(effectiveSteerDir) === Math.sign(roadAngle);

    const steerYaw = Math.max(-0.24, Math.min(0.24, (world.player.vx / maxLateralSpeed) * 0.22));
    world.player.steerAngle = steerYaw;

    const curveContribution = turningIntoCurve ? roadAngle * 1.25 : roadAngle * 0.85;
    const targetAngle = curveContribution + steerYaw;
    world.player.angle += (targetAngle - world.player.angle) * Math.min(1, clampedDt * 15);
  }

  const minX = -ROAD_HALF_WIDTH + world.player.width * 0.5 + 8;
  const maxX = ROAD_HALF_WIDTH - world.player.width * 0.5 - 8;
  if (world.player.x < minX) {
    world.player.x = minX;
    if (world.player.vx < 0) world.player.vx = 0;
  } else if (world.player.x > maxX) {
    world.player.x = maxX;
    if (world.player.vx > 0) world.player.vx = 0;
  }

  // Skid marks & wet tire spray only when tires are on the asphalt
  if (!world.player.isAirborne) {
    if (
      Math.abs(world.player.vx) > maxLateralSpeed * 0.72 ||
      (braking && Math.abs(world.player.vx) > 120)
    ) {
      const rearY = world.player.y + world.player.height * 0.34;
      const prevRearY = prevY + world.player.height * 0.34 + world.roadSpeed * clampedDt;
      const wheelOffset = world.player.width * 0.36;
      world.skidMarks.push(
        {
          x1: prevX - wheelOffset,
          y1: prevRearY,
          x2: world.player.x - wheelOffset,
          y2: rearY,
          alpha: 0.26,
        },
        {
          x1: prevX + wheelOffset,
          y1: prevRearY,
          x2: world.player.x + wheelOffset,
          y2: rearY,
          alpha: 0.26,
        }
      );
    }

    if (rainSlip > 0.25 && Math.random() < rainSlip * 0.85) {
      const side = Math.random() < 0.5 ? -1 : 1;
      world.particles.push({
        x: world.player.x + side * (world.player.width * 0.42),
        y: world.player.y + world.player.height * 0.46,
        vx: side * randRange(18, 52) + world.player.vx * 0.2,
        vy: world.roadSpeed * 0.28 + randRange(50, 120),
        life: 0.26,
        maxLife: 0.26,
        size: randRange(2.5, 5.5),
        color: 'rgba(203, 213, 225, 0.5)',
      });
    }
  }

  if (nitroActive) {
    for (let k = 0; k < 2; k++) {
      world.particles.push({
        x: world.player.x + (k === 0 ? -7 : 7) + randRange(-2, 2),
        y: world.player.y + world.player.height * 0.5 + 4,
        vx: randRange(-22, 22),
        vy: world.roadSpeed * 0.45 + randRange(90, 190),
        life: 0.24,
        maxLife: 0.24,
        size: randRange(3, 5.5),
        color: Math.random() < 0.6 ? '#38BDF8' : '#E0F2FE',
      });
    }
  } else if (boosting && Math.random() < 0.65) {
    world.particles.push({
      x: world.player.x + randRange(-8, 8),
      y: world.player.y + world.player.height * 0.5 + 2,
      vx: randRange(-25, 25),
      vy: world.roadSpeed * 0.35 + randRange(40, 110),
      life: 0.22,
      maxLife: 0.22,
      size: randRange(2.5, 4.5),
      color: Math.random() < 0.5 ? '#F59E0B' : '#FEF08A',
    });
  }

  // Visible engine damage smoke when health drops to 50 or below
  if (world.player.health <= 50 && world.player.health > 0) {
    const critical = world.player.health <= 25;
    if (Math.random() < (critical ? 0.55 : 0.26)) {
      world.particles.push({
        x: world.player.x + randRange(-10, 10),
        y: world.player.y - world.player.height * 0.28,
        vx: randRange(-24, 24),
        vy: world.roadSpeed * 0.22 + randRange(30, 80),
        life: 0.38,
        maxLife: 0.38,
        size: randRange(4, critical ? 8.5 : 6.5),
        color: critical
          ? Math.random() < 0.22
            ? '#F97316'
            : 'rgba(51, 65, 85, 0.78)'
          : 'rgba(148, 163, 184, 0.58)',
      });
    }
  }

  const travel = world.roadSpeed * clampedDt;
  world.roadScroll = (world.roadScroll + travel) % 1200;
  world.distanceUnits += travel;

  const boostMult = nitroActive ? 1.65 : boosting ? 1.35 : 1.0;
  world.distanceScore += travel * 0.042 * cfg.scoreMultiplier * boostMult;
  world.score = Math.floor(world.distanceScore + world.bonusScore);

  // Escalating challenges every 5,000 score (5k Meteors, 10k Rocket Bikers, 15k Roadside Army, 20k+ Waves)
  const targetTier = Math.floor(world.score / CHALLENGE_SCORE_STEP);
  if (targetTier > world.challengeTier) {
    world.challengeTier = targetTier;
    events.challengeUnlocked = targetTier;
    world.shakeTime = Math.max(world.shakeTime, 0.25);
    world.shakeIntensity = Math.max(world.shakeIntensity, 6);

    let title = `${(targetTier * CHALLENGE_SCORE_STEP).toLocaleString()} PTS · WAVE ${targetTier}`;
    let subtitle = 'ALL HAZARDS INTENSIFY';
    let color = '#F43F5E';

    if (targetTier === 1) {
      title = '5,000 · METEOR SHOWER';
      subtitle = 'DODGE FALLING METEORITES';
      color = '#FB923C';
      world.meteorTimer = 0.7;
    } else if (targetTier === 2) {
      title = '10,000 · ROCKET BIKERS';
      subtitle = 'OUTLAWS FIRING ROCKETS';
      color = '#F87171';
      world.bikerTimer = 0.8;
    } else if (targetTier === 3) {
      title = '15,000 · ARMY AMBUSH';
      subtitle = 'ROADSIDE TROOPS OPENING FIRE';
      color = '#A3E635';
      world.armyTimer = 0.8;
    } else {
      world.meteorTimer = Math.min(world.meteorTimer, 0.8);
      world.bikerTimer = Math.min(world.bikerTimer, 1.2);
      world.armyTimer = Math.min(world.armyTimer, 1.0);
    }

    world.floatingTexts.push({
      x: 0,
      y: 230,
      text: title,
      subtext: subtitle,
      color,
      life: 2.3,
      maxLife: 2.3,
    });
  }

  if (world.combo > 0) {
    world.comboTimer -= clampedDt;
    if (world.comboTimer <= 0) {
      world.combo = 0;
      world.comboTimer = 0;
    }
  }

  for (let i = world.skidMarks.length - 1; i >= 0; i--) {
    const s = world.skidMarks[i];
    s.y1 += travel;
    s.y2 += travel;
    s.alpha -= clampedDt * 0.22;
    if (s.alpha <= 0.01 || s.y1 > VIEW_HEIGHT + 80) {
      world.skidMarks.splice(i, 1);
    }
  }
  if (world.skidMarks.length > 140) {
    world.skidMarks.splice(0, world.skidMarks.length - 140);
  }

  for (let i = world.oilSlicks.length - 1; i >= 0; i--) {
    const slick = world.oilSlicks[i];
    slick.y += travel;
    if (slick.y > VIEW_HEIGHT + 120) {
      world.oilSlicks.splice(i, 1);
    }
  }

  updateScenery(world, clampedDt);
  updateJumpPads(world, clampedDt, events);
  updateTraffic(world, clampedDt, true);
  updatePickups(world, clampedDt, events);
  updateRockets(world, clampedDt, events);
  updateOilInteractions(world, events);
  updatePolice(world, clampedDt, events);
  if (updateChallengeHazards(world, clampedDt, events)) {
    return events;
  }

  const progress = Math.min(1, world.elapsedTime / 75);
  const currentInterval =
    cfg.spawnIntervalStart - (cfg.spawnIntervalStart - cfg.spawnIntervalMin) * progress;

  world.spawnTimer -= clampedDt;
  if (world.spawnTimer <= 0) {
    const spawned = spawnTrafficCar(world);
    world.spawnTimer = spawned ? currentInterval * randRange(0.84, 1.16) : 0.14;
  }

  world.pickupTimer -= clampedDt;
  if (world.pickupTimer <= 0) {
    spawnPickup(world);
    world.pickupTimer = randRange(3.6, 5.6);
  }

  world.jumpPadTimer -= clampedDt;
  if (world.jumpPadTimer <= 0) {
    spawnJumpPad(world);
    world.jumpPadTimer = randRange(7.5, 11.5);
  }

  // Collisions (skipped while flying high over obstacles!)
  const pHalfW = world.player.width * 0.5 - 5;
  const pHalfH = world.player.height * 0.5 - 7;
  const flyingOver = world.player.isAirborne && world.player.jumpHeight > 0.14;

  if (
    !flyingOver &&
    world.player.invulnTimer <= 0 &&
    world.police.active &&
    world.police.state === 'chasing'
  ) {
    const polHalfW = world.police.width * 0.5 - 5;
    const polHalfH = world.police.height * 0.5 - 7;
    if (
      Math.abs(world.player.x - world.police.x) < pHalfW + polHalfW &&
      Math.abs(world.player.y - world.police.y) < pHalfH + polHalfH
    ) {
      const hitX = (world.player.x + world.police.x) * 0.5;
      const hitY = (world.player.y + world.police.y) * 0.5;
      world.player.health = Math.max(0, world.player.health - DAMAGE_POLICE);
      world.combo = 0;
      world.comboTimer = 0;

      if (world.player.health <= 0) {
        world.state = 'GAME_OVER';
        world.crashReason = 'police';
        world.shakeTime = 0.45;
        world.shakeIntensity = 14;
        world.crashFlash = 0.85;
        spawnCrashParticles(world, hitX, hitY);
        events.crashed = true;
        return events;
      }

      world.player.invulnTimer = HIT_INVULN_DURATION;
      world.shakeTime = 0.34;
      world.shakeIntensity = 12;
      world.crashFlash = 0.58;
      events.damaged = DAMAGE_POLICE;

      // Recoil police back slightly so one collision doesn't stick to the bumper
      world.police.y = Math.min(VIEW_HEIGHT - 16, world.player.y + 138);
      world.police.vx = (world.police.x >= world.player.x ? 1 : -1) * 145;
      world.player.vx = (world.player.x < world.police.x ? -1 : 1) * 190;
      spawnImpactSparks(world, hitX, hitY);

      world.floatingTexts.push({
        x: Math.max(-ROAD_HALF_WIDTH + 65, Math.min(ROAD_HALF_WIDTH - 65, world.player.x)),
        y: world.player.y - 44,
        text: `-${DAMAGE_POLICE}`,
        subtext: 'POLICE RAM',
        color: '#FB7185',
        life: 1.05,
        maxLife: 1.05,
      });
    }
  }

  for (const car of world.traffic) {
    if (car.spunOut) continue;

    const cHalfW = car.width * 0.5 - 4;
    const cHalfH = car.height * 0.5 - 6;

    const dx = Math.abs(world.player.x - car.x);
    const dy = Math.abs(world.player.y - car.y);

    if (dx < pHalfW + cHalfW && dy < pHalfH + cHalfH) {
      if (flyingOver) {
        if (!car.leapedOver) {
          car.leapedOver = true;
          const pts = Math.round(100 * cfg.scoreMultiplier);
          world.bonusScore += pts;
          world.floatingTexts.push({
            x: Math.max(-ROAD_HALF_WIDTH + 60, Math.min(ROAD_HALF_WIDTH - 60, car.x)),
            y: car.y - 26,
            text: `+${pts}`,
            subtext: 'LEAP OVER',
            color: '#38BDF8',
            life: 0.9,
            maxLife: 0.9,
          });
        }
        continue;
      }

      if (world.player.invulnTimer > 0) {
        continue;
      }

      const isTruck = car.kind === 'truck';
      const dmg = isTruck ? DAMAGE_TRUCK : DAMAGE_CAR;
      const hitX = (world.player.x + car.x) * 0.5;
      const hitY = (world.player.y + car.y) * 0.5;

      world.player.health = Math.max(0, world.player.health - dmg);
      world.combo = 0;
      world.comboTimer = 0;

      if (world.player.health <= 0) {
        world.state = 'GAME_OVER';
        world.crashReason = 'traffic';
        world.shakeTime = 0.42;
        world.shakeIntensity = 14;
        world.crashFlash = 0.85;
        spawnCrashParticles(world, hitX, hitY);
        events.crashed = true;
        return events;
      }

      // Non-fatal hit: deflect traffic vehicle aside, shake camera, and grant brief grace frames
      world.player.invulnTimer = HIT_INVULN_DURATION;
      world.shakeTime = 0.28;
      world.shakeIntensity = isTruck ? 11 : 8.5;
      world.crashFlash = isTruck ? 0.5 : 0.38;
      events.damaged = dmg;

      const pushSign = car.x >= world.player.x ? 1 : -1;
      car.spunOut = true;
      car.turnSignal = null;
      car.spinVel = pushSign * randRange(5.5, 8.8);
      car.spinVx = pushSign * (isTruck ? 120 : 175);

      world.player.vx = -pushSign * 185;
      if (!nitroActive) {
        world.roadSpeed = Math.max(260, world.roadSpeed * 0.86);
      }

      spawnImpactSparks(world, hitX, hitY);
      world.floatingTexts.push({
        x: Math.max(-ROAD_HALF_WIDTH + 65, Math.min(ROAD_HALF_WIDTH - 65, world.player.x)),
        y: world.player.y - 44,
        text: `-${dmg}`,
        subtext: isTruck ? 'TRUCK HIT' : 'CAR HIT',
        color: '#F87171',
        life: 1.0,
        maxLife: 1.0,
      });
      continue;
    }

    if (!car.passed && car.y - car.height * 0.5 > world.player.y + world.player.height * 0.5) {
      car.passed = true;
      world.carsPassed += 1;
    }

    if (!flyingOver && !car.nearMissed && dy < pHalfH + cHalfH + 14) {
      const edgeGapX = dx - (pHalfW + cHalfW);
      if (edgeGapX >= 0 && edgeGapX < 28) {
        car.nearMissed = true;
        world.nearMisses += 1;
        world.combo = Math.min(5, world.combo + 1);
        world.comboTimer = COMBO_DURATION;
        const points = Math.round(50 * world.combo * cfg.scoreMultiplier);
        world.bonusScore += points;
        world.score = Math.floor(world.distanceScore + world.bonusScore);
        events.nearMissCombo = world.combo;

        const midX = (world.player.x + car.x) * 0.5;
        const midY = world.player.y - 36;
        world.floatingTexts.push({
          x: Math.max(-ROAD_HALF_WIDTH + 60, Math.min(ROAD_HALF_WIDTH - 60, midX)),
          y: midY,
          text: `+${points}`,
          subtext: world.combo > 1 ? `NEAR MISS ×${world.combo}` : 'NEAR MISS',
          color: '#FBBF24',
          life: 0.95,
          maxLife: 0.95,
        });

        spawnNearMissSparks(world, midX, world.player.y);
      }
    }
  }

  return events;
}

function updateJumpPads(world: GameWorld, dt: number, events: StepEvents): void {
  const travel = world.roadSpeed * dt;
  for (let i = world.jumpPads.length - 1; i >= 0; i--) {
    const pad = world.jumpPads[i];
    pad.y += travel;

    if (
      !pad.used &&
      !world.player.isAirborne &&
      Math.abs(world.player.x - pad.x) < pad.width * 0.5 + 14 &&
      Math.abs(world.player.y - pad.y) < pad.height * 0.5 + 16
    ) {
      pad.used = true;
      const launchSpeed = world.roadSpeed;
      // Flight distance scales clearly with launch speed!
      const flightDistance = Math.round(
        launchSpeed * 0.72 + Math.pow(launchSpeed / 450, 1.6) * 185
      );
      const flightMeters = distanceToMeters(flightDistance);

      world.player.isAirborne = true;
      world.player.jumpTotalDistance = flightDistance;
      world.player.jumpRemainingDistance = flightDistance;
      world.player.jumpLaunchSpeed = launchSpeed;
      world.player.jumpHeight = 0.04;
      world.player.boosting = false;
      world.player.braking = false;

      events.jumped = true;

      for (let k = 0; k < 14; k++) {
        world.particles.push({
          x: pad.x + randRange(-24, 24),
          y: pad.y + randRange(-10, 20),
          vx: randRange(-95, 95),
          vy: randRange(90, 220),
          life: 0.36,
          maxLife: 0.36,
          size: randRange(3, 6),
          color: k % 2 === 0 ? '#FBBF24' : '#38BDF8',
        });
      }

      world.floatingTexts.push({
        x: Math.max(-ROAD_HALF_WIDTH + 75, Math.min(ROAD_HALF_WIDTH - 75, world.player.x)),
        y: world.player.y - 54,
        text: `JUMP · ${flightMeters}m`,
        subtext: 'NO STEERING IN AIR',
        color: '#38BDF8',
        life: 1.15,
        maxLife: 1.15,
      });
    }

    if (pad.y > VIEW_HEIGHT + 130) {
      world.jumpPads.splice(i, 1);
    }
  }
}

function updateWeather(
  world: GameWorld,
  dt: number,
  advanceCycle: boolean,
  events: StepEvents
): void {
  const w = world.weather;

  if (advanceCycle) {
    w.timeOfDay = (w.timeOfDay + dt / DAY_CYCLE_SECONDS) % 1;
    const lighting = computeTimeLighting(w.timeOfDay);
    w.timePhase = lighting.timePhase;
    w.nightFactor = lighting.nightFactor;
    w.sunsetFactor = lighting.sunsetFactor;

    w.weatherTimer -= dt;
    if (w.weatherTimer <= 0) {
      const prev = w.targetWeather;
      if (prev === 'clear') {
        w.targetWeather = Math.random() < 0.58 ? 'rain' : 'fog';
        w.weatherTimer = randRange(13, 19);
        world.floatingTexts.push({
          x: 0,
          y: 155,
          text: w.targetWeather === 'rain' ? 'SUDDEN RAIN' : 'COASTAL FOG',
          subtext: w.targetWeather === 'rain' ? 'SLIPPERY ROAD' : 'LOW VISIBILITY',
          color: w.targetWeather === 'rain' ? '#93C5FD' : '#E2E8F0',
          life: 1.45,
          maxLife: 1.45,
        });
      } else {
        w.targetWeather = Math.random() < 0.78 ? 'clear' : prev === 'rain' ? 'fog' : 'rain';
        w.weatherTimer = w.targetWeather === 'clear' ? randRange(10, 15) : randRange(12, 16);
      }
    }
  }

  const targetRain = w.targetWeather === 'rain' ? 1 : 0;
  const targetFog = w.targetWeather === 'fog' ? 1 : 0;
  const blendRate = 0.38;

  if (w.rainIntensity < targetRain) {
    w.rainIntensity = Math.min(targetRain, w.rainIntensity + dt * blendRate);
  } else if (w.rainIntensity > targetRain) {
    w.rainIntensity = Math.max(targetRain, w.rainIntensity - dt * blendRate);
  }

  if (w.fogIntensity < targetFog) {
    w.fogIntensity = Math.min(targetFog, w.fogIntensity + dt * blendRate);
  } else if (w.fogIntensity > targetFog) {
    w.fogIntensity = Math.max(targetFog, w.fogIntensity - dt * blendRate);
  }

  w.currentWeather =
    w.rainIntensity > 0.35 ? 'rain' : w.fogIntensity > 0.35 ? 'fog' : 'clear';

  if (w.lightningFlash > 0) {
    w.lightningFlash = Math.max(0, w.lightningFlash - dt * 3.8);
  }
  if (advanceCycle && w.rainIntensity > 0.72) {
    w.lightningCooldown -= dt;
    if (w.lightningCooldown <= 0) {
      w.lightningFlash = 0.78;
      w.lightningCooldown = randRange(7, 14);
      events.thunder = true;
    }
  }

  if (w.rainIntensity > 0.02) {
    const activeCount = Math.floor(w.rainDrops.length * w.rainIntensity);
    for (let i = 0; i < activeCount; i++) {
      const drop = w.rainDrops[i];
      drop.x -= 170 * dt;
      drop.y += (drop.speed + world.roadSpeed * 0.42) * dt;
      if (drop.y > VIEW_HEIGHT + 60 || drop.x < -740) {
        drop.x = randRange(-640, 740);
        drop.y = randRange(-140, -10);
      }
    }

    if (Math.random() < w.rainIntensity * 0.9 && w.rainSplashes.length < 36) {
      w.rainSplashes.push({
        x: randRange(-ROAD_HALF_WIDTH + 10, ROAD_HALF_WIDTH - 10),
        y: randRange(-760, VIEW_HEIGHT - 20),
        life: 0.24,
        maxLife: 0.24,
        radius: randRange(4, 9),
      });
    }
  }

  for (let i = w.rainSplashes.length - 1; i >= 0; i--) {
    const sp = w.rainSplashes[i];
    sp.y += world.roadSpeed * dt;
    sp.life -= dt;
    if (sp.life <= 0 || sp.y > VIEW_HEIGHT + 40) {
      w.rainSplashes.splice(i, 1);
    }
  }

  if (w.fogIntensity > 0.02) {
    for (const bank of w.fogBanks) {
      bank.x += bank.speedX * dt;
      bank.y += world.roadSpeed * 0.22 * dt;
      if (bank.x - bank.radiusX > 720) {
        bank.x = -720 - bank.radiusX;
      }
      if (bank.y - bank.radiusY > VIEW_HEIGHT + 100) {
        bank.y = -bank.radiusY - randRange(20, 120);
        bank.x = randRange(-580, 580);
      }
    }
  }
}

function isLaneClearForSwitch(world: GameWorld, mover: TrafficCar, targetLane: number): boolean {
  if (targetLane < 0 || targetLane >= LANE_COUNT) return false;

  for (const other of world.traffic) {
    if (other.id === mover.id || other.spunOut) continue;
    const occupiesTarget = other.lane === targetLane || other.targetLane === targetLane;
    if (occupiesTarget && Math.abs(other.y - mover.y) < 185) {
      return false;
    }
  }

  const occupied = new Set<number>([targetLane]);
  for (const other of world.traffic) {
    if (other.id === mover.id || other.spunOut) continue;
    if (Math.abs(other.y - mover.y) < 135) {
      occupied.add(other.lane);
      occupied.add(other.targetLane);
    }
  }
  if (occupied.size >= LANE_COUNT) {
    return false;
  }

  return true;
}

function updateTraffic(world: GameWorld, dt: number, preventOverlap: boolean): void {
  for (let i = world.traffic.length - 1; i >= 0; i--) {
    const car = world.traffic[i];

    if (car.spunOut) {
      car.y += world.roadSpeed * 0.85 * dt;
      car.x += car.spinVx * dt;
      car.angle += car.spinVel * dt;
      if (Math.random() < 0.45) {
        world.particles.push({
          x: car.x + randRange(-14, 14),
          y: car.y + randRange(-14, 14),
          vx: randRange(-30, 30),
          vy: randRange(40, 120),
          life: 0.35,
          maxLife: 0.35,
          size: randRange(4, 8),
          color: 'rgba(203, 213, 225, 0.7)',
        });
      }
      if (car.y > VIEW_HEIGHT + 220 || Math.abs(car.x) > ROAD_HALF_WIDTH + 140) {
        world.traffic.splice(i, 1);
      }
      continue;
    }

    const relativeSpeed = world.roadSpeed - car.speed;
    car.y += relativeSpeed * dt;

    let laneYaw = 0;
    if (car.canChangeLane) {
      if (car.laneChangeState === 'idle' && car.y >= car.laneChangeTriggerY && car.y < 360) {
        const candidates: number[] = [];
        if (car.lane > 0 && isLaneClearForSwitch(world, car, car.lane - 1)) {
          candidates.push(car.lane - 1);
        }
        if (car.lane < LANE_COUNT - 1 && isLaneClearForSwitch(world, car, car.lane + 1)) {
          candidates.push(car.lane + 1);
        }

        if (candidates.length > 0) {
          const playerLane = Math.max(
            0,
            Math.min(LANE_COUNT - 1, Math.floor((world.player.x + ROAD_HALF_WIDTH) / 110))
          );
          candidates.sort((a, b) => Math.abs(a - playerLane) - Math.abs(b - playerLane));
          const chosen = Math.random() < 0.65 ? candidates[0] : candidates[candidates.length - 1];

          car.targetLane = chosen;
          car.turnSignal = chosen < car.lane ? 'left' : 'right';
          car.laneChangeState = 'signaling';
          car.laneChangeTimer = 0.85;
        } else {
          car.laneChangeState = 'done';
        }
      } else if (car.laneChangeState === 'signaling') {
        car.laneChangeTimer -= dt;
        if (car.laneChangeTimer <= 0) {
          if (isLaneClearForSwitch(world, car, car.targetLane)) {
            car.laneChangeState = 'changing';
          } else {
            car.targetLane = car.lane;
            car.turnSignal = null;
            car.laneChangeState = 'done';
          }
        }
      } else if (car.laneChangeState === 'changing') {
        const targetX = LANE_CENTERS[car.targetLane];
        const dx = targetX - car.x;
        const moveStep = 175 * dt;
        if (Math.abs(dx) <= moveStep) {
          car.x = targetX;
          car.lane = car.targetLane;
          car.turnSignal = null;
          car.laneChangeState = 'done';
        } else {
          const dir = Math.sign(dx);
          car.x += dir * moveStep;
          laneYaw = dir * 0.16;
        }
      }
    }

    // Align traffic car smoothly with highway curve tangent + lane change yaw
    const roadAng = getRoadAngle(world.distanceUnits, car.y);
    car.angle += (roadAng + laneYaw - car.angle) * Math.min(1, dt * 12);

    if (car.y > VIEW_HEIGHT + 180) {
      world.traffic.splice(i, 1);
    }
  }

  if (preventOverlap && world.traffic.length > 1) {
    for (let i = 0; i < world.traffic.length; i++) {
      const a = world.traffic[i];
      if (a.spunOut) continue;
      for (let j = i + 1; j < world.traffic.length; j++) {
        const b = world.traffic[j];
        if (b.spunOut || a.lane !== b.lane) continue;
        const ahead = a.y < b.y ? a : b;
        const behind = a.y < b.y ? b : a;
        const minGap = (ahead.height + behind.height) * 0.5 + 34;
        if (behind.y - ahead.y < minGap) {
          behind.speed = Math.min(behind.speed, ahead.speed);
          behind.y = ahead.y + minGap;
        }
      }
    }
  }
}

function updatePickups(world: GameWorld, dt: number, events: StepEvents): void {
  const travel = world.roadSpeed * dt;
  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const p = world.pickups[i];
    p.y += travel * 0.78;
    p.pulse += dt * 5.2;

    if (!world.player.isAirborne || world.player.jumpHeight < 0.25) {
      const dx = world.player.x - p.x;
      const dy = world.player.y - p.y;
      if (Math.hypot(dx, dy) < 46) {
        events.pickedUp = p.kind;
        if (p.kind === 'oil') {
          if (world.oilAmmo < MAX_OIL_AMMO) {
            world.oilAmmo += 1;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: '+1 OIL',
              subtext: 'SHIFT TO DROP',
              color: '#F59E0B',
              life: 0.95,
              maxLife: 0.95,
            });
          } else {
            world.bonusScore += 100;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: '+100',
              subtext: 'OIL FULL',
              color: '#F59E0B',
              life: 0.85,
              maxLife: 0.85,
            });
          }
        } else if (p.kind === 'rocket') {
          if (world.rocketAmmo < MAX_ROCKET_AMMO) {
            world.rocketAmmo += 1;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: '+1 ROCKET',
              subtext: 'SPACE TO FIRE',
              color: '#F87171',
              life: 0.95,
              maxLife: 0.95,
            });
          } else {
            world.bonusScore += 100;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: '+100',
              subtext: 'ROCKETS FULL',
              color: '#F87171',
              life: 0.85,
              maxLife: 0.85,
            });
          }
        } else if (p.kind === 'health') {
          const restored = MAX_PLAYER_HEALTH - world.player.health;
          world.player.health = MAX_PLAYER_HEALTH;
          if (restored > 0) {
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: `+${restored} HP`,
              subtext: 'FULL REPAIR',
              color: '#34D399',
              life: 1.0,
              maxLife: 1.0,
            });
          } else {
            world.bonusScore += 100;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: '+100',
              subtext: 'MAX HEALTH',
              color: '#34D399',
              life: 0.85,
              maxLife: 0.85,
            });
          }
        } else {
          // Nitro pickup
          if (world.nitroAmmo < MAX_NITRO_AMMO) {
            world.nitroAmmo += 1;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: '+1 NITRO',
              subtext: 'N FOR 3s BOOST',
              color: '#38BDF8',
              life: 0.95,
              maxLife: 0.95,
            });
          } else {
            world.bonusScore += 100;
            world.player.nitroTimer = NITRO_DURATION;
            events.nitroActivated = true;
            world.floatingTexts.push({
              x: p.x,
              y: p.y - 16,
              text: 'NITRO OVERDRIVE',
              subtext: '3s EXTRA SPEED',
              color: '#38BDF8',
              life: 1.0,
              maxLife: 1.0,
            });
          }
        }

        const burstColor =
          p.kind === 'oil'
            ? '#F59E0B'
            : p.kind === 'rocket'
              ? '#EF4444'
              : p.kind === 'health'
                ? '#10B981'
                : '#38BDF8';
        spawnPickupBurst(world, p.x, p.y, burstColor);
        world.pickups.splice(i, 1);
        continue;
      }
    }

    if (p.y > VIEW_HEIGHT + 90) {
      world.pickups.splice(i, 1);
    }
  }
}

function updateRockets(world: GameWorld, dt: number, events: StepEvents): void {
  const cfg = DIFFICULTIES[world.difficulty];
  for (let i = world.rockets.length - 1; i >= 0; i--) {
    const r = world.rockets[i];
    r.y += r.vy * dt;
    r.life -= dt;

    world.particles.push({
      x: r.x + randRange(-3, 3),
      y: r.y + 16,
      vx: randRange(-18, 18),
      vy: randRange(80, 180),
      life: 0.18,
      maxLife: 0.18,
      size: randRange(3, 5.5),
      color: Math.random() < 0.55 ? '#FB923C' : '#E2E8F0',
    });

    let hit = false;
    for (let j = world.traffic.length - 1; j >= 0; j--) {
      const car = world.traffic[j];
      if (car.spunOut) continue;
      if (
        Math.abs(r.x - car.x) < car.width * 0.5 + 10 &&
        Math.abs(r.y - car.y) < car.height * 0.5 + 16
      ) {
        hit = true;
        const bx = car.x;
        const by = car.y;
        world.traffic.splice(j, 1);
        world.carsDestroyed += 1;
        const pts = Math.round(150 * cfg.scoreMultiplier);
        world.bonusScore += pts;
        world.shakeTime = Math.max(world.shakeTime, 0.18);
        world.shakeIntensity = Math.max(world.shakeIntensity, 6.5);
        events.explosion = true;

        spawnExplosionParticles(world, bx, by);
        world.floatingTexts.push({
          x: Math.max(-ROAD_HALF_WIDTH + 60, Math.min(ROAD_HALF_WIDTH - 60, bx)),
          y: by - 12,
          text: `+${pts}`,
          subtext: 'TARGET BLASTED',
          color: '#FB923C',
          life: 0.95,
          maxLife: 0.95,
        });
        break;
      }
    }

    if (!hit) {
      for (let j = world.bikers.length - 1; j >= 0; j--) {
        const biker = world.bikers[j];
        if (biker.state === 'spun_out') continue;
        if (
          Math.abs(r.x - biker.x) < biker.width * 0.5 + 16 &&
          Math.abs(r.y - biker.y) < biker.height * 0.5 + 18
        ) {
          hit = true;
          const bx = biker.x;
          const by = biker.y;
          world.bikers.splice(j, 1);
          world.carsDestroyed += 1;
          const pts = Math.round(250 * cfg.scoreMultiplier);
          world.bonusScore += pts;
          world.shakeTime = Math.max(world.shakeTime, 0.2);
          world.shakeIntensity = Math.max(world.shakeIntensity, 7);
          events.explosion = true;

          spawnExplosionParticles(world, bx, by);
          world.floatingTexts.push({
            x: Math.max(-ROAD_HALF_WIDTH + 60, Math.min(ROAD_HALF_WIDTH - 60, bx)),
            y: by - 14,
            text: `+${pts}`,
            subtext: 'BIKER DOWN',
            color: '#FB923C',
            life: 1.0,
            maxLife: 1.0,
          });
          break;
        }
      }
    }

    if (hit || r.life <= 0 || r.y < -1280) {
      world.rockets.splice(i, 1);
    }
  }
}

function updateOilInteractions(world: GameWorld, events: StepEvents): void {
  if (world.oilSlicks.length === 0) return;

  for (const slick of world.oilSlicks) {
    if (world.police.active && world.police.state === 'chasing') {
      const dx = Math.abs(world.police.x - slick.x);
      const dy = Math.abs(world.police.y - slick.y);
      if (
        dx < slick.radiusX + world.police.width * 0.36 &&
        dy < slick.radiusY + world.police.height * 0.36
      ) {
        spinOutPolice(world, '+250', 'POLICE SPUN OUT', 250);
        events.spinOut = true;
      }
    }

    for (const car of world.traffic) {
      if (car.spunOut) continue;
      const dx = Math.abs(car.x - slick.x);
      const dy = Math.abs(car.y - slick.y);
      if (dx < slick.radiusX + car.width * 0.35 && dy < slick.radiusY + car.height * 0.35) {
        car.spunOut = true;
        car.turnSignal = null;
        car.spinVel = (Math.random() < 0.5 ? 1 : -1) * randRange(6.5, 10.5);
        car.spinVx = (car.x >= slick.x ? 1 : -1) * randRange(80, 145);
        world.bonusScore += 75;
        events.spinOut = true;
        world.floatingTexts.push({
          x: Math.max(-ROAD_HALF_WIDTH + 60, Math.min(ROAD_HALF_WIDTH - 60, car.x)),
          y: car.y - 18,
          text: '+75',
          subtext: 'OIL SLIP',
          color: '#FBBF24',
          life: 0.85,
          maxLife: 0.85,
        });
      }
    }
    for (const biker of world.bikers) {
      if (biker.state === 'spun_out') continue;
      const dx = Math.abs(biker.x - slick.x);
      const dy = Math.abs(biker.y - slick.y);
      if (dx < slick.radiusX + biker.width * 0.45 && dy < slick.radiusY + biker.height * 0.45) {
        biker.state = 'spun_out';
        biker.spinVel = (Math.random() < 0.5 ? 1 : -1) * randRange(9, 13);
        biker.spinVx = (biker.x >= slick.x ? 1 : -1) * randRange(130, 200);
        world.bonusScore += 150;
        events.spinOut = true;
        world.floatingTexts.push({
          x: Math.max(-ROAD_HALF_WIDTH + 60, Math.min(ROAD_HALF_WIDTH - 60, biker.x)),
          y: biker.y - 18,
          text: '+150',
          subtext: 'BIKER WIPED OUT',
          color: '#FBBF24',
          life: 0.9,
          maxLife: 0.9,
        });
      }
    }
  }
}

function spinOutPolice(world: GameWorld, label: string, subtext: string, points: number): void {
  const pol = world.police;
  pol.state = 'spun_out';
  pol.spinVel = (Math.random() < 0.5 ? 1 : -1) * 9.8;
  pol.spinVx = (pol.x >= 0 ? 1 : -1) * 90;
  world.policeEvaded += 1;
  world.bonusScore += points;
  world.shakeTime = Math.max(world.shakeTime, 0.16);
  world.shakeIntensity = Math.max(world.shakeIntensity, 5.5);

  for (let i = 0; i < 16; i++) {
    world.particles.push({
      x: pol.x + randRange(-18, 18),
      y: pol.y + randRange(-20, 20),
      vx: randRange(-110, 110),
      vy: randRange(-40, 160),
      life: randRange(0.35, 0.65),
      maxLife: 0.65,
      size: randRange(4, 9),
      color: i % 3 === 0 ? '#60A5FA' : '#CBD5E1',
    });
  }

  world.floatingTexts.push({
    x: Math.max(-ROAD_HALF_WIDTH + 70, Math.min(ROAD_HALF_WIDTH - 70, pol.x)),
    y: Math.min(VIEW_HEIGHT - 95, pol.y - 34),
    text: label,
    subtext,
    color: '#38BDF8',
    life: 1.15,
    maxLife: 1.15,
  });
}

function updatePolice(world: GameWorld, dt: number, events: StepEvents): void {
  const cfg = DIFFICULTIES[world.difficulty];
  const pol = world.police;

  if (!pol.active) {
    pol.respawnTimer -= dt;
    if (pol.respawnTimer <= 0) {
      pol.active = true;
      pol.state = 'chasing';
      pol.x = Math.max(-ROAD_HALF_WIDTH + 50, Math.min(ROAD_HALF_WIDTH - 50, world.player.x));
      pol.y = VIEW_HEIGHT + 115;
      pol.vx = 0;
      pol.angle = 0;
      pol.chaseElapsed = 0;
      pol.sirenPhase = 0;

      world.floatingTexts.push({
        x: 0,
        y: VIEW_HEIGHT - 84,
        text: 'POLICE PURSUIT',
        subtext: cfg.policeTailAtFullSpeed ? 'HOLD BOOST OR DROP OIL' : 'DROP OIL OR BOOST AWAY',
        color: '#60A5FA',
        life: 1.5,
        maxLife: 1.5,
      });
    }
    return;
  }

  pol.sirenPhase += dt;

  if (pol.state === 'spun_out') {
    pol.y += 370 * dt;
    pol.x += pol.spinVx * dt;
    pol.angle += pol.spinVel * dt;

    if (Math.random() < 0.55) {
      world.particles.push({
        x: pol.x + randRange(-14, 14),
        y: pol.y + randRange(-14, 14),
        vx: randRange(-35, 35),
        vy: randRange(50, 130),
        life: 0.35,
        maxLife: 0.35,
        size: randRange(4, 8),
        color: '#CBD5E1',
      });
    }

    if (pol.y > VIEW_HEIGHT + 170) {
      pol.active = false;
      pol.state = 'inactive';
      pol.respawnTimer = randRange(cfg.policeRespawnMin, cfg.policeRespawnMax);
    }
    return;
  }

  // === CHASING STATE ===
  pol.chaseElapsed += dt;

  // Imperfect driving wobble for Easy / Normal; zero wobble for Hard pro driver
  const wobbleOffset =
    cfg.policeWobble > 0 ? Math.sin(pol.chaseElapsed * 2.1) * cfg.policeWobble : 0;
  let desiredX = world.player.x + wobbleOffset;

  // Traffic avoidance scaled cleanly by difficulty skill
  const lookAheadDist = cfg.policeAvoidSkill > 0.85 ? 270 : cfg.policeAvoidSkill > 0.5 ? 185 : 120;
  if (cfg.policeAvoidSkill > 0.85) {
    // Hard difficulty: smart multi-lane pathfinding avoiding traffic AND oil slicks?
    // (Still hits oil slicks dropped right in front of it so oil remains rewarding!)
    let bestLaneX = world.player.x;
    let blockedAhead = false;
    for (const car of world.traffic) {
      if (car.spunOut) continue;
      const dy = pol.y - car.y;
      if (dy > -30 && dy < lookAheadDist && Math.abs(car.x - pol.x) < 62) {
        blockedAhead = true;
        break;
      }
    }

    if (blockedAhead) {
      // Score all 4 lanes to pick the cleanest path closest to the player
      let bestScore = -99999;
      for (let l = 0; l < LANE_COUNT; l++) {
        const lx = LANE_CENTERS[l];
        let minThreat = 999;
        for (const car of world.traffic) {
          if (car.spunOut) continue;
          const dy = pol.y - car.y;
          if (dy > -45 && dy < lookAheadDist + 40 && Math.abs(car.x - lx) < 58) {
            minThreat = Math.min(minThreat, Math.max(0, dy));
          }
        }
        const score = minThreat * 2.4 - Math.abs(lx - world.player.x);
        if (score > bestScore) {
          bestScore = score;
          bestLaneX = lx;
        }
      }
      desiredX = bestLaneX;
    }
  } else {
    // Easy & Normal: clumsy / late single-obstacle dodge
    for (const car of world.traffic) {
      if (car.spunOut) continue;
      const dy = pol.y - car.y;
      // On Easy, police only reacts when very close and sometimes picks poorly
      if (dy > -20 && dy < lookAheadDist && Math.abs(car.x - pol.x) < 54) {
        if (Math.sin(car.id * 1.7) * 0.5 + 0.5 < cfg.policeAvoidSkill) {
          const dodgeRight = car.x + 84;
          const dodgeLeft = car.x - 84;
          if (
            dodgeRight < ROAD_HALF_WIDTH - 36 &&
            Math.abs(dodgeRight - world.player.x) <= Math.abs(dodgeLeft - world.player.x)
          ) {
            desiredX = dodgeRight;
          } else if (dodgeLeft > -ROAD_HALF_WIDTH + 36) {
            desiredX = dodgeLeft;
          } else {
            desiredX = dodgeRight;
          }
        }
        break;
      }
    }
  }

  const dx = desiredX - pol.x;
  const targetVx = Math.max(-cfg.policeMaxLateral, Math.min(cfg.policeMaxLateral, dx * cfg.policeSteerResponsiveness * 0.85));
  pol.vx += (targetVx - pol.vx) * Math.min(1, dt * cfg.policeSteerResponsiveness);
  pol.x += pol.vx * dt;

  const minX = -ROAD_HALF_WIDTH + pol.width * 0.5 + 8;
  const maxX = ROAD_HALF_WIDTH - pol.width * 0.5 - 8;
  pol.x = Math.max(minX, Math.min(maxX, pol.x));

  const polRoadAng = getRoadAngle(world.distanceUnits, pol.y);
  const polSteerYaw = Math.max(-0.22, Math.min(0.22, (pol.vx / cfg.policeMaxLateral) * 0.18));
  pol.angle = polRoadAng + polSteerYaw;

  // Vertical pursuit pacing:
  // Police NEVER lose the chase unless Nitro is used, and always catch back up once Nitro completes!
  const nitroRunning = world.player.nitroTimer > 0;
  const isAtFullSpeed =
    world.player.boosting ||
    nitroRunning ||
    (world.player.isAirborne && world.player.jumpLaunchSpeed > world.baseSpeed * 1.12);

  if (nitroRunning) {
    // Only Nitro pulls real distance away from the police car!
    pol.chaseElapsed = Math.max(pol.chaseElapsed, 2.5);
    const pushRate = cfg.policeTailAtFullSpeed ? 275 : 330;
    pol.y = Math.min(VIEW_HEIGHT + 460, pol.y + pushRate * dt);
  } else if (pol.y > VIEW_HEIGHT - 45) {
    // Catch back up into the chase after Nitro finishes (or initial spawn roll-in)
    const baseCatchup =
      world.difficulty === 'hard' ? 165 : world.difficulty === 'normal' ? 125 : 95;
    const brakeBonus = world.player.braking ? 95 : 0;
    pol.y -= (baseCatchup + brakeBonus) * dt;
  } else if (cfg.policeTailAtFullSpeed) {
    // HARD MODE: Tails right behind at full speed and closes in whenever NOT at full speed
    const tailY = world.player.y + 114;
    if (isAtFullSpeed) {
      const diffY = tailY - pol.y;
      pol.y += Math.max(-95, Math.min(75, diffY * 2.2)) * dt;
    } else if (world.player.braking) {
      pol.y -= (cfg.policeCatchupSpeed + 115) * dt;
    } else {
      const aligned = Math.abs(pol.x - world.player.x) < 68;
      pol.y -= (cfg.policeCatchupSpeed + (aligned ? 22 : 0)) * dt;
    }
  } else {
    // EASY & NORMAL MODE: Normal boost pushes police only to the bottom tailing edge, never losing the chase!
    if (isAtFullSpeed) {
      pol.y = Math.min(VIEW_HEIGHT - 16, pol.y + cfg.policeBoostPushback * dt);
    } else if (world.player.braking) {
      pol.y -= (cfg.policeCatchupSpeed + 95) * dt;
    } else {
      const aligned = Math.abs(pol.x - world.player.x) < 60;
      const lunge = aligned && pol.chaseElapsed > 3.8 ? (world.difficulty === 'normal' ? 16 : 6) : 0;
      pol.y -= (cfg.policeCatchupSpeed + lunge) * dt;
    }
  }

  // Only check traffic wrecks while police is within active on-screen chase view
  if (pol.y <= VIEW_HEIGHT + 80) {
    for (const car of world.traffic) {
      if (car.spunOut) continue;
      const cdx = Math.abs(pol.x - car.x);
      const cdy = Math.abs(pol.y - car.y);
      if (cdx < (pol.width + car.width) * 0.5 - 10 && cdy < (pol.height + car.height) * 0.5 - 12) {
        car.spunOut = true;
        car.turnSignal = null;
        car.spinVel = (Math.random() < 0.5 ? 1 : -1) * 8.5;
        car.spinVx = (car.x >= pol.x ? 1 : -1) * 120;
        spinOutPolice(world, '+200', 'POLICE WRECKED', 200);
        events.spinOut = true;
        break;
      }
    }
  }
}

function applyHazardDamage(
  world: GameWorld,
  damage: number,
  reason: CrashReason,
  subtext: string,
  hitX: number,
  hitY: number,
  events: StepEvents
): boolean {
  world.player.health = Math.max(0, world.player.health - damage);
  world.combo = 0;
  world.comboTimer = 0;

  if (world.player.health <= 0) {
    world.state = 'GAME_OVER';
    world.crashReason = reason;
    world.shakeTime = 0.45;
    world.shakeIntensity = 15;
    world.crashFlash = 0.88;
    spawnCrashParticles(world, hitX, hitY);
    events.crashed = true;
    return true;
  }

  world.player.invulnTimer = HIT_INVULN_DURATION;
  world.shakeTime = Math.max(world.shakeTime, 0.28);
  world.shakeIntensity = Math.max(world.shakeIntensity, damage >= 25 ? 11 : 7.5);
  world.crashFlash = Math.max(world.crashFlash, damage >= 25 ? 0.5 : 0.34);
  events.damaged = damage;
  spawnImpactSparks(world, hitX, hitY);

  world.floatingTexts.push({
    x: Math.max(-ROAD_HALF_WIDTH + 70, Math.min(ROAD_HALF_WIDTH - 70, world.player.x)),
    y: world.player.y - 46,
    text: `-${damage}`,
    subtext,
    color: '#F87171',
    life: 1.0,
    maxLife: 1.0,
  });

  return false;
}

function spawnMeteorite(world: GameWorld, avoidLane?: number): number {
  const playerLane = Math.max(
    0,
    Math.min(LANE_COUNT - 1, Math.floor((world.player.x + ROAD_HALF_WIDTH) / 110))
  );
  let lane =
    Math.random() < 0.48
      ? playerLane
      : Math.floor(Math.random() * LANE_COUNT);
  if (avoidLane !== undefined && lane === avoidLane) {
    lane = (lane + 1 + Math.floor(Math.random() * (LANE_COUNT - 1))) % LANE_COUNT;
  }

  const targetX = LANE_CENTERS[lane] + randRange(-16, 16);
  const targetY = world.player.y - randRange(70, 220);
  const sideDir = Math.random() < 0.5 ? -1 : 1;
  const startX = targetX + sideDir * randRange(160, 270);
  const startY = targetY - randRange(220, 320);
  const startZ = randRange(520, 620);
  const duration = randRange(1.3, 1.6);

  world.meteorites.push({
    id: world.nextId++,
    targetX,
    targetY,
    x: startX,
    y: startY,
    z: startZ,
    startX,
    startY,
    startZ,
    timer: duration,
    duration,
    radius: 36,
    impacted: false,
  });

  return lane;
}

function spawnBiker(world: GameWorld): void {
  const lane = Math.floor(Math.random() * LANE_COUNT);
  const extraShots = world.challengeTier >= 4 ? 3 : 2;
  world.bikers.push({
    id: world.nextId++,
    x: LANE_CENTERS[lane],
    y: -980,
    vx: 0,
    targetY: randRange(195, 315),
    width: 26,
    height: 58,
    angle: 0,
    state: 'entering',
    fireTimer: randRange(1.25, 1.7),
    aimTelegraph: 0,
    shotsRemaining: extraShots,
    spinVel: 0,
    spinVx: 0,
  });
}

function spawnArmyUnit(world: GameWorld, forcedSide?: 'left' | 'right'): void {
  const side: 'left' | 'right' = forcedSide ?? (Math.random() < 0.5 ? 'right' : 'left');
  const x = side === 'right' ? ROAD_HALF_WIDTH + 92 : -ROAD_HALF_WIDTH - 92;
  world.armyUnits.push({
    id: world.nextId++,
    side,
    x,
    y: -1160,
    fireCooldown: 0.4,
    burstRemaining: 0,
    burstTimer: 0,
    muzzleFlash: 0,
    aimAngle: side === 'right' ? Math.PI : 0,
  });
}

function updateChallengeHazards(world: GameWorld, dt: number, events: StepEvents): boolean {
  const tier = world.challengeTier;
  const travel = world.roadSpeed * dt;
  const overdrive = Math.max(0, tier - 3);
  const diffScale = world.difficulty === 'hard' ? 0.8 : world.difficulty === 'normal' ? 0.92 : 1.08;
  const flyingOver = world.player.isAirborne && world.player.jumpHeight > 0.14;

  // === TIER 1+ (5,000+): METEORITES ===
  if (tier >= 1) {
    world.meteorTimer -= dt;
    if (world.meteorTimer <= 0) {
      const firstLane = spawnMeteorite(world);
      if (tier >= 4 && Math.random() < 0.45) {
        spawnMeteorite(world, firstLane);
      }
      const baseInterval = Math.max(1.35, 3.1 - overdrive * 0.28) * diffScale;
      world.meteorTimer = randRange(baseInterval * 0.82, baseInterval * 1.18);
    }
  }

  for (let i = world.meteorites.length - 1; i >= 0; i--) {
    const m = world.meteorites[i];
    m.timer -= dt;
    // Target zone drifts slightly down with highway flow so impact zone stays readable ahead
    const driftY = world.roadSpeed * 0.18 * dt;
    m.targetY += driftY;
    m.startY += driftY;

    const progress = 1 - Math.max(0, m.timer) / m.duration;
    const ease = progress * progress; // accelerating fall
    m.x = m.startX + (m.targetX - m.startX) * progress;
    m.y = m.startY + (m.targetY - m.startY) * progress;
    m.z = Math.max(0, m.startZ * (1 - ease));

    // Fiery streak particles along falling meteor
    if (Math.random() < 0.75) {
      world.particles.push({
        x: m.x + randRange(-8, 8),
        y: m.y + randRange(-8, 8),
        vx: randRange(-40, 40),
        vy: randRange(-60, 40),
        life: 0.22,
        maxLife: 0.22,
        size: randRange(3, 6.5),
        color: Math.random() < 0.55 ? '#F97316' : '#FEF08A',
      });
    }

    if (m.timer <= 0) {
      events.meteorImpact = true;
      world.shakeTime = Math.max(world.shakeTime, 0.24);
      world.shakeIntensity = Math.max(world.shakeIntensity, 8.5);
      spawnExplosionParticles(world, m.targetX, m.targetY);

      // Leave a glowing scorched crater on the road
      world.craters.push({
        id: world.nextId++,
        x: m.targetX,
        y: m.targetY,
        radius: m.radius,
        glow: 1,
      });

      // Meteor blast also knocks out any traffic vehicle caught in impact zone
      for (const car of world.traffic) {
        if (car.spunOut) continue;
        if (Math.hypot(car.x - m.targetX, car.y - m.targetY) < m.radius + 38) {
          car.spunOut = true;
          car.turnSignal = null;
          car.spinVel = (Math.random() < 0.5 ? 1 : -1) * 9.5;
          car.spinVx = (car.x >= m.targetX ? 1 : -1) * 165;
        }
      }

      // Check player damage at meteor impact
      if (!flyingOver && world.player.invulnTimer <= 0) {
        const distToPlayer = Math.hypot(world.player.x - m.targetX, world.player.y - m.targetY);
        if (distToPlayer < m.radius + 26) {
          world.meteorites.splice(i, 1);
          if (
            applyHazardDamage(
              world,
              DAMAGE_METEOR,
              'meteor',
              'METEOR STRIKE',
              m.targetX,
              m.targetY,
              events
            )
          ) {
            return true;
          }
          continue;
        }
      }

      world.meteorites.splice(i, 1);
    }
  }

  for (let i = world.craters.length - 1; i >= 0; i--) {
    const c = world.craters[i];
    c.y += travel;
    c.glow = Math.max(0, c.glow - dt * 0.35);

    if (!flyingOver && world.player.invulnTimer <= 0 && c.glow > 0.2) {
      const dist = Math.hypot(world.player.x - c.x, world.player.y - c.y);
      if (dist < c.radius * 0.72 + 12) {
        c.glow = 0.15;
        if (
          applyHazardDamage(
            world,
            DAMAGE_CRATER,
            'meteor',
            'MOLTEN CRATER',
            c.x,
            c.y,
            events
          )
        ) {
          return true;
        }
      }
    }

    if (c.y > VIEW_HEIGHT + 140) {
      world.craters.splice(i, 1);
    }
  }

  // === TIER 2+ (10,000+): ROCKET BIKERS ===
  if (tier >= 2) {
    const maxBikers = tier >= 4 ? 2 : 1;
    world.bikerTimer -= dt;
    if (world.bikerTimer <= 0 && world.bikers.length < maxBikers) {
      spawnBiker(world);
      const baseBikerInterval = Math.max(3.8, 7.2 - overdrive * 0.65) * diffScale;
      world.bikerTimer = randRange(baseBikerInterval * 0.85, baseBikerInterval * 1.15);
    }
  }

  for (let i = world.bikers.length - 1; i >= 0; i--) {
    const b = world.bikers[i];

    if (b.state === 'spun_out') {
      b.y += world.roadSpeed * 0.85 * dt;
      b.x += b.spinVx * dt;
      b.angle += b.spinVel * dt;
      if (b.y > VIEW_HEIGHT + 180 || Math.abs(b.x) > ROAD_HALF_WIDTH + 130) {
        world.bikers.splice(i, 1);
      }
      continue;
    }

    if (b.state === 'entering') {
      b.y += 380 * dt;
      if (b.y >= b.targetY) {
        b.y = b.targetY;
        b.state = 'aiming';
      }
    } else if (b.state === 'aiming') {
      // Pace smoothly around targetY ahead of the player
      const dy = b.targetY - b.y;
      b.y += dy * Math.min(1, dt * 3.5);

      // Track player's lane while dodging nearby traffic
      let desiredX = world.player.x;
      for (const car of world.traffic) {
        if (car.spunOut) continue;
        if (Math.abs(car.y - b.y) < 120 && Math.abs(car.x - desiredX) < 58) {
          desiredX = car.x < 0 ? Math.min(ROAD_HALF_WIDTH - 36, car.x + 95) : Math.max(-ROAD_HALF_WIDTH + 36, car.x - 95);
          break;
        }
      }
      const targetVx = Math.max(-290, Math.min(290, (desiredX - b.x) * 4.5));
      b.vx += (targetVx - b.vx) * Math.min(1, dt * 7);
      b.x = Math.max(-ROAD_HALF_WIDTH + 28, Math.min(ROAD_HALF_WIDTH - 28, b.x + b.vx * dt));

      b.fireTimer -= dt;
      b.aimTelegraph = b.fireTimer < 0.78 ? Math.min(1, (0.78 - b.fireTimer) / 0.78) : 0;

      if (b.fireTimer <= 0) {
        // Launch hostile rocket straight down the road toward the player!
        world.enemyProjectiles.push({
          id: world.nextId++,
          kind: 'biker_rocket',
          x: b.x,
          y: b.y + 34,
          vx: 0,
          vy: 540 + (world.difficulty === 'hard' ? 75 : 0),
          life: 2.2,
        });
        events.enemyRocket = true;
        b.shotsRemaining -= 1;
        b.aimTelegraph = 0;

        for (let k = 0; k < 6; k++) {
          world.particles.push({
            x: b.x + randRange(-5, 5),
            y: b.y + 30,
            vx: randRange(-45, 45),
            vy: randRange(-60, 80),
            life: 0.22,
            maxLife: 0.22,
            size: randRange(3, 5.5),
            color: k % 2 === 0 ? '#F97316' : '#FEF08A',
          });
        }

        if (b.shotsRemaining <= 0) {
          b.state = 'leaving';
        } else {
          b.fireTimer = randRange(1.85, 2.45) * diffScale;
        }
      }
    } else if (b.state === 'leaving') {
      b.y -= 420 * dt;
      b.vx *= Math.exp(-4 * dt);
      b.x += b.vx * dt;
      if (b.y < -1260) {
        world.bikers.splice(i, 1);
        continue;
      }
    }

    const roadAng = getRoadAngle(world.distanceUnits, b.y);
    b.angle = roadAng + Math.max(-0.26, Math.min(0.26, b.vx * 0.0008));

    // Player colliding directly with biker
    if (!flyingOver && world.player.invulnTimer <= 0) {
      if (
        Math.abs(world.player.x - b.x) < (world.player.width + b.width) * 0.5 - 4 &&
        Math.abs(world.player.y - b.y) < (world.player.height + b.height) * 0.5 - 6
      ) {
        const pushSign = b.x >= world.player.x ? 1 : -1;
        b.state = 'spun_out';
        b.spinVel = pushSign * 11;
        b.spinVx = pushSign * 195;
        if (
          applyHazardDamage(
            world,
            DAMAGE_CAR,
            'biker',
            'BIKER CRASH',
            (world.player.x + b.x) * 0.5,
            (world.player.y + b.y) * 0.5,
            events
          )
        ) {
          return true;
        }
      }
    }
  }

  // === TIER 3+ (15,000+): ROADSIDE ARMY AMBUSH ===
  if (tier >= 3) {
    world.armyTimer -= dt;
    if (world.armyTimer <= 0) {
      const side: 'left' | 'right' = Math.random() < 0.5 ? 'right' : 'left';
      spawnArmyUnit(world, side);
      if (tier >= 4 && Math.random() < 0.42) {
        spawnArmyUnit(world, side === 'right' ? 'left' : 'right');
      }
      const baseArmyInterval = Math.max(2.2, 4.4 - overdrive * 0.4) * diffScale;
      world.armyTimer = randRange(baseArmyInterval * 0.85, baseArmyInterval * 1.15);
    }
  }

  for (let i = world.armyUnits.length - 1; i >= 0; i--) {
    const unit = world.armyUnits[i];
    unit.y += travel;
    if (unit.muzzleFlash > 0) {
      unit.muzzleFlash = Math.max(0, unit.muzzleFlash - dt * 9);
    }

    const dxToPlayer = world.player.x - unit.x;
    const dyToPlayer = world.player.y - unit.y;
    unit.aimAngle = Math.atan2(dyToPlayer, dxToPlayer);

    const inFiringZone = unit.y > -40 && unit.y < world.player.y + 40;
    if (inFiringZone) {
      if (unit.burstRemaining > 0) {
        unit.burstTimer -= dt;
        if (unit.burstTimer <= 0) {
          unit.burstRemaining -= 1;
          unit.burstTimer = 0.16;
          unit.muzzleFlash = 1;

          // Aim toward player's current position with slight spread so steering dodges cleanly
          const dist = Math.max(1, Math.hypot(dxToPlayer, dyToPlayer));
          const bulletSpeed = 620 + (world.difficulty === 'hard' ? 75 : 0);
          const spread = randRange(-0.07, 0.07);
          const ang = Math.atan2(dyToPlayer / dist, dxToPlayer / dist) + spread;

          world.enemyProjectiles.push({
            id: world.nextId++,
            kind: 'army_bullet',
            x: unit.x + (unit.side === 'right' ? -22 : 22),
            y: unit.y,
            vx: Math.cos(ang) * bulletSpeed,
            vy: Math.sin(ang) * bulletSpeed,
            life: 1.6,
          });
          events.armyShot = true;
        }
      } else {
        unit.fireCooldown -= dt;
        if (unit.fireCooldown <= 0) {
          unit.burstRemaining = 3;
          unit.burstTimer = 0.04;
          unit.fireCooldown = randRange(1.2, 1.65) * diffScale;
        }
      }
    }

    if (unit.y > VIEW_HEIGHT + 160) {
      world.armyUnits.splice(i, 1);
    }
  }

  // === UPDATE ENEMY PROJECTILES (BIKER ROCKETS & ARMY TRACERS) ===
  for (let i = world.enemyProjectiles.length - 1; i >= 0; i--) {
    const p = world.enemyProjectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    if (p.kind === 'biker_rocket' && Math.random() < 0.8) {
      world.particles.push({
        x: p.x + randRange(-3, 3),
        y: p.y - 14,
        vx: randRange(-20, 20),
        vy: randRange(-90, -20),
        life: 0.2,
        maxLife: 0.2,
        size: randRange(3, 5.5),
        color: Math.random() < 0.55 ? '#F97316' : '#CBD5E1',
      });
    }

    if (!flyingOver && world.player.invulnTimer <= 0) {
      const hitHalfW = p.kind === 'biker_rocket' ? world.player.width * 0.5 + 4 : world.player.width * 0.45;
      const hitHalfH = p.kind === 'biker_rocket' ? world.player.height * 0.5 + 8 : world.player.height * 0.42;
      if (Math.abs(p.x - world.player.x) < hitHalfW && Math.abs(p.y - world.player.y) < hitHalfH) {
        const isRocket = p.kind === 'biker_rocket';
        const px = p.x;
        const py = p.y;
        world.enemyProjectiles.splice(i, 1);
        if (isRocket) {
          spawnExplosionParticles(world, px, py);
          events.explosion = true;
        }
        if (
          applyHazardDamage(
            world,
            isRocket ? DAMAGE_BIKER_ROCKET : DAMAGE_ARMY_BULLET,
            isRocket ? 'biker' : 'army',
            isRocket ? 'BIKER ROCKET' : 'ARMY FIRE',
            px,
            py,
            events
          )
        ) {
          return true;
        }
        continue;
      }
    }

    if (
      p.life <= 0 ||
      p.y > VIEW_HEIGHT + 160 ||
      p.y < -1280 ||
      Math.abs(p.x) > ROAD_HALF_WIDTH + 220
    ) {
      world.enemyProjectiles.splice(i, 1);
    }
  }

  return false;
}

function updateScenery(world: GameWorld, dt: number): void {
  const travel = world.roadSpeed * dt;
  for (let i = world.scenery.length - 1; i >= 0; i--) {
    const prop = world.scenery[i];
    prop.y += prop.kind === 'boat' ? travel * 0.72 : travel;
    if (prop.y > VIEW_HEIGHT + 180) {
      world.scenery.splice(i, 1);
    }
  }

  world.sceneryTimer += travel;
  if (world.sceneryTimer >= 76) {
    world.sceneryTimer -= 76;
    world.scenery.push(makeSceneryProp(world.nextId++, 'left', -1300 - randRange(0, 40)));
    world.scenery.push(makeSceneryProp(world.nextId++, 'right', -1300 - randRange(0, 40)));
    if (Math.random() < 0.7) {
      world.scenery.push(makeSceneryProp(world.nextId++, 'right', -1300 - randRange(0, 50), true));
    }
  }
}

function spawnLandingPuffs(world: GameWorld, x: number, y: number): void {
  for (let i = 0; i < 12; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    world.particles.push({
      x: x + side * randRange(12, 24),
      y: y + randRange(-8, 10),
      vx: side * randRange(40, 120),
      vy: randRange(30, 110),
      life: 0.35,
      maxLife: 0.35,
      size: randRange(4, 8),
      color: 'rgba(226, 232, 240, 0.75)',
    });
  }
}

function spawnNearMissSparks(world: GameWorld, x: number, y: number): void {
  for (let i = 0; i < 10; i++) {
    const angle = randRange(0, Math.PI * 2);
    const spd = randRange(70, 210);
    world.particles.push({
      x,
      y: y + randRange(-24, 24),
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd + 120,
      life: randRange(0.25, 0.45),
      maxLife: 0.45,
      size: randRange(2.5, 5),
      color: Math.random() < 0.6 ? '#FBBF24' : '#FEF3C7',
    });
  }
}

function spawnPickupBurst(world: GameWorld, x: number, y: number, color: string): void {
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const spd = randRange(80, 175);
    world.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 0.34,
      maxLife: 0.34,
      size: randRange(3, 5),
      color: i % 2 === 0 ? color : '#FEF9C3',
    });
  }
}

function spawnExplosionParticles(world: GameWorld, x: number, y: number): void {
  const colors = ['#F97316', '#EF4444', '#FDE047', '#FB923C', '#475569'];
  for (let i = 0; i < 34; i++) {
    const angle = randRange(0, Math.PI * 2);
    const spd = randRange(50, 340);
    world.particles.push({
      x: x + randRange(-14, 14),
      y: y + randRange(-18, 18),
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd + 60,
      life: randRange(0.28, 0.72),
      maxLife: 0.72,
      size: randRange(4, 10),
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
}

function spawnImpactSparks(world: GameWorld, x: number, y: number): void {
  const colors = ['#F97316', '#FDE047', '#F87171', '#E2E8F0'];
  for (let i = 0; i < 18; i++) {
    const angle = randRange(0, Math.PI * 2);
    const spd = randRange(70, 260);
    world.particles.push({
      x: x + randRange(-10, 10),
      y: y + randRange(-12, 12),
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd + 80,
      life: randRange(0.22, 0.48),
      maxLife: 0.48,
      size: randRange(2.5, 6),
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
}

function spawnCrashParticles(world: GameWorld, x: number, y: number): void {
  const colors = ['#F97316', '#EF4444', '#FDE047', '#E2E8F0', '#334155'];
  for (let i = 0; i < 36; i++) {
    const angle = randRange(0, Math.PI * 2);
    const spd = randRange(60, 360);
    world.particles.push({
      x: x + randRange(-14, 14),
      y: y + randRange(-18, 18),
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: randRange(0.35, 0.85),
      maxLife: 0.85,
      size: randRange(3, 8),
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
}

function updateParticles(world: GameWorld, dt: number): void {
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-3.5 * dt);
    p.vy *= Math.exp(-2.5 * dt);
    p.life -= dt;
    if (p.life <= 0) {
      world.particles.splice(i, 1);
    }
  }
}

function updateFloatingTexts(world: GameWorld, dt: number): void {
  for (let i = world.floatingTexts.length - 1; i >= 0; i--) {
    const f = world.floatingTexts[i];
    f.y -= 58 * dt;
    f.life -= dt;
    if (f.life <= 0) {
      world.floatingTexts.splice(i, 1);
    }
  }
}

export function speedToKmh(roadSpeed: number): number {
  return Math.round(roadSpeed * 0.245);
}

export function distanceToMeters(distanceUnits: number): number {
  return Math.floor(distanceUnits * 0.085);
}

export function computePoliceProximity(world: GameWorld): number {
  if (!world.police.active || world.police.state !== 'chasing') return 0;
  const dist = Math.max(0, world.police.y - world.player.y - 80);
  return Math.max(0, Math.min(1, 1 - dist / 240));
}
