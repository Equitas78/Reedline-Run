import { useEffect, useRef, type MutableRefObject } from 'react';
import { GameAudio } from '../game/audio';
import {
  CHALLENGE_SCORE_STEP,
  COMBO_DURATION,
  DIFFICULTIES,
  NITRO_DURATION,
  ROAD_HALF_WIDTH,
  VIEW_HEIGHT,
} from '../game/constants';
import {
  activateNitro,
  computePoliceProximity,
  createWeatherState,
  createWorld,
  distanceToMeters,
  dropOil,
  fireRocket,
  formatWeatherLabel,
  getActiveChallenges,
  speedToKmh,
  stepWorld,
} from '../game/engine';
import { unprojectRoadX } from '../game/perspective';
import { computeViewportTransform, renderWorld, type ViewportTransform } from '../game/renderer';
import type {
  AudioSettings,
  CameraView,
  Difficulty,
  GameState,
  GameWorld,
  HudSnapshot,
  InputState,
  LiveryId,
  MusicTrackId,
  RunSummary,
  WeatherPreset,
} from '../game/types';

export interface GadgetActions {
  fireRocket: () => void;
  dropOil: () => void;
  activateNitro: () => void;
}

interface GameCanvasProps {
  gameState: GameState;
  difficulty: Difficulty;
  livery: LiveryId;
  weatherPreset: WeatherPreset;
  musicTrack: MusicTrackId;
  cameraView: CameraView;
  audioSettings: AudioSettings;
  runNonce: number;
  bestScore: number;
  touchSteer: 'left' | 'right' | null;
  gadgetActionsRef: MutableRefObject<GadgetActions | null>;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
  onTogglePause: () => void;
}

export function GameCanvas({
  gameState,
  difficulty,
  livery,
  weatherPreset,
  musicTrack,
  cameraView,
  audioSettings,
  runNonce,
  bestScore,
  touchSteer,
  gadgetActionsRef,
  onHudUpdate,
  onGameOver,
  onTogglePause,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<GameWorld>(createWorld(gameState, difficulty, livery, weatherPreset));
  const audioRef = useRef<GameAudio | null>(null);
  const musicTrackRef = useRef<MusicTrackId>(musicTrack);
  const cameraViewRef = useRef<CameraView>(cameraView);
  cameraViewRef.current = cameraView;
  const hasMountedTrackRef = useRef<boolean>(false);
  const vpRef = useRef<ViewportTransform | null>(null);

  const inputRef = useRef<InputState>({
    left: false,
    right: false,
    up: false,
    down: false,
    pointerActive: false,
    pointerTargetX: null,
  });

  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;

  const onHudUpdateRef = useRef(onHudUpdate);
  onHudUpdateRef.current = onHudUpdate;

  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;

  const onTogglePauseRef = useRef(onTogglePause);
  onTogglePauseRef.current = onTogglePause;

  const prevRunNonceRef = useRef(runNonce);
  const prevStateRef = useRef(gameState);

  const triggerFireRocket = () => {
    if (fireRocket(worldRef.current)) {
      audioRef.current?.playRocketLaunch();
    }
  };

  const triggerDropOil = () => {
    if (dropOil(worldRef.current)) {
      audioRef.current?.playOilDrop();
    }
  };

  const triggerActivateNitro = () => {
    if (activateNitro(worldRef.current)) {
      audioRef.current?.playNitro();
    }
  };

  useEffect(() => {
    gadgetActionsRef.current = {
      fireRocket: triggerFireRocket,
      dropOil: triggerDropOil,
      activateNitro: triggerActivateNitro,
    };
    return () => {
      gadgetActionsRef.current = null;
    };
  }, [gadgetActionsRef]);

  useEffect(() => {
    const audio = new GameAudio(audioSettings);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audioRef.current?.setAudioSettings(audioSettings);
  }, [audioSettings]);

  useEffect(() => {
    musicTrackRef.current = musicTrack;
    if (!hasMountedTrackRef.current) {
      hasMountedTrackRef.current = true;
      audioRef.current?.setMusicTrack(musicTrack, false);
      return;
    }
    // Live-switch track (and audibly preview when user picks a track in the menu!)
    audioRef.current?.setMusicTrack(musicTrack, true);
  }, [musicTrack]);

  useEffect(() => {
    worldRef.current.player.livery = livery;
  }, [livery]);

  useEffect(() => {
    if (worldRef.current.state === 'TITLE_MENU') {
      worldRef.current.difficulty = difficulty;
    }
  }, [difficulty]);

  // Live preview selected weather preset on the Title Menu highway
  useEffect(() => {
    if (worldRef.current.state === 'TITLE_MENU') {
      worldRef.current.weather = createWeatherState(weatherPreset);
    }
  }, [weatherPreset]);

  useEffect(() => {
    if (touchSteer === 'left') {
      inputRef.current.left = true;
      inputRef.current.right = false;
    } else if (touchSteer === 'right') {
      inputRef.current.right = true;
      inputRef.current.left = false;
    } else {
      inputRef.current.left = false;
      inputRef.current.right = false;
    }
  }, [touchSteer]);

  useEffect(() => {
    const isFreshRun = runNonce !== prevRunNonceRef.current;
    prevRunNonceRef.current = runNonce;

    const prevState = prevStateRef.current;
    prevStateRef.current = gameState;

    if (isFreshRun && gameState === 'PLAYING') {
      worldRef.current = createWorld('PLAYING', difficulty, livery, weatherPreset);
      inputRef.current.pointerActive = false;
      inputRef.current.pointerTargetX = null;
      audioRef.current?.playStart();
      audioRef.current?.startEngine();
      audioRef.current?.startMusic(musicTrackRef.current);
      audioRef.current?.updateRain(worldRef.current.weather.rainIntensity);
      onHudUpdateRef.current({
        score: 0,
        bestScore: bestScoreRef.current,
        distanceMeters: 0,
        speedKmh: speedToKmh(DIFFICULTIES[difficulty].startSpeed),
        carsPassed: 0,
        nearMisses: 0,
        combo: 0,
        comboProgress: 0,
        boosting: false,
        isNewBest: false,
        oilAmmo: worldRef.current.oilAmmo,
        rocketAmmo: worldRef.current.rocketAmmo,
        nitroAmmo: worldRef.current.nitroAmmo,
        health: worldRef.current.player.health,
        nitroActive: false,
        nitroProgress: 0,
        policeActive: false,
        policeProximity: 0,
        timePhase: worldRef.current.weather.timePhase,
        weatherKind: worldRef.current.weather.currentWeather,
        weatherLabel: formatWeatherLabel(worldRef.current.weather),
        isAirborne: false,
        challengeTier: 0,
        activeChallenges: [],
        nextChallengeScore: CHALLENGE_SCORE_STEP,
      });
      return;
    }

    if (gameState === 'TITLE_MENU') {
      worldRef.current = createWorld('TITLE_MENU', difficulty, livery, weatherPreset);
      audioRef.current?.stopEngine();
      audioRef.current?.stopMusic();
      return;
    }

    if (gameState === 'PAUSED') {
      worldRef.current.state = 'PAUSED';
      audioRef.current?.stopEngine();
      audioRef.current?.setMusicPaused(true);
      return;
    }

    if (gameState === 'PLAYING' && prevState === 'PAUSED') {
      worldRef.current.state = 'PLAYING';
      audioRef.current?.startEngine();
      audioRef.current?.setMusicPaused(false);
      audioRef.current?.updateRain(worldRef.current.weather.rainIntensity);
      return;
    }

    if (gameState === 'GAME_OVER') {
      worldRef.current.state = 'GAME_OVER';
      audioRef.current?.stopEngine();
      audioRef.current?.stopMusic();
    }
  }, [gameState, difficulty, livery, weatherPreset, runNonce]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const isPlaying = worldRef.current.state === 'PLAYING';

      if (
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'Space'
      ) {
        if (isPlaying) {
          e.preventDefault();
        }
      }

      if (code === 'ArrowLeft' || code === 'KeyA') inputRef.current.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') inputRef.current.right = true;
      if (code === 'ArrowUp' || code === 'KeyW') inputRef.current.up = true;
      if (code === 'ArrowDown' || code === 'KeyS') inputRef.current.down = true;

      if (isPlaying && !e.repeat) {
        if (code === 'Space' || code === 'KeyE' || code === 'KeyF') {
          triggerFireRocket();
        }
        if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyQ' || code === 'KeyX') {
          triggerDropOil();
        }
        if (code === 'KeyN' || code === 'KeyC') {
          triggerActivateNitro();
        }
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (worldRef.current.state === 'PLAYING' || worldRef.current.state === 'PAUSED') {
          e.preventDefault();
          onTogglePauseRef.current();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') inputRef.current.left = false;
      if (code === 'ArrowRight' || code === 'KeyD') inputRef.current.right = false;
      if (code === 'ArrowUp' || code === 'KeyW') inputRef.current.up = false;
      if (code === 'ArrowDown' || code === 'KeyS') inputRef.current.down = false;
    };

    const handleBlur = () => {
      inputRef.current.left = false;
      inputRef.current.right = false;
      inputRef.current.up = false;
      inputRef.current.down = false;
      inputRef.current.pointerActive = false;
      inputRef.current.pointerTargetX = null;
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      vpRef.current = computeViewportTransform(width, height, cameraViewRef.current);
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTime = performance.now();
    let hudAccumulator = 0;

    const frame = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const world = worldRef.current;
      const events = stepWorld(world, inputRef.current, dt);

      if (world.state === 'PLAYING') {
        const cfg = DIFFICULTIES[world.difficulty];
        const speedRatio =
          (world.roadSpeed - cfg.startSpeed * 0.65) / (cfg.maxSpeed - cfg.startSpeed * 0.65);
        audioRef.current?.updateEngine(
          speedRatio,
          world.player.boosting,
          world.player.nitroTimer > 0
        );
        const polActive =
          world.police.active &&
          world.police.state === 'chasing' &&
          world.police.y <= VIEW_HEIGHT + 240;
        audioRef.current?.updateSiren(
          polActive,
          computePoliceProximity(world),
          world.police.sirenPhase
        );
        audioRef.current?.updateRain(world.weather.rainIntensity);
      }

      if (events.nearMissCombo !== null) {
        audioRef.current?.playNearMiss(events.nearMissCombo);
      }
      if (events.pickedUp !== null) {
        audioRef.current?.playPickup(events.pickedUp);
      }
      if (events.nitroActivated) {
        audioRef.current?.playNitro();
      }
      if (events.damaged !== null) {
        audioRef.current?.playDamageHit(events.damaged);
      }
      if (events.explosion) {
        audioRef.current?.playExplosion();
      }
      if (events.spinOut) {
        audioRef.current?.playSpinOut();
      }
      if (events.thunder) {
        audioRef.current?.playThunder();
      }
      if (events.jumped) {
        audioRef.current?.playJumpLaunch();
      }
      if (events.landed) {
        audioRef.current?.playLanding();
      }
      if (events.challengeUnlocked !== null) {
        audioRef.current?.playChallengeAlert();
      }
      if (events.meteorImpact) {
        audioRef.current?.playMeteorImpact();
      }
      if (events.enemyRocket) {
        audioRef.current?.playRocketLaunch();
      }
      if (events.armyShot) {
        audioRef.current?.playArmyShot();
      }

      if (events.crashed) {
        audioRef.current?.stopEngine();
        audioRef.current?.stopMusic();
        audioRef.current?.playCrash();
        const isNewBest = world.score > bestScoreRef.current;
        const finalBest = Math.max(bestScoreRef.current, world.score);
        onGameOverRef.current({
          score: world.score,
          bestScore: finalBest,
          distanceMeters: distanceToMeters(world.distanceUnits),
          carsPassed: world.carsPassed,
          nearMisses: world.nearMisses,
          carsDestroyed: world.carsDestroyed,
          policeEvaded: world.policeEvaded,
          maxSpeedKmh: speedToKmh(world.maxSpeedReached),
          isNewBest,
          difficulty: world.difficulty,
          crashReason: world.crashReason,
        });
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      vpRef.current = renderWorld(ctx, world, width, height, cameraViewRef.current);
      ctx.restore();

      hudAccumulator += dt;
      if (world.state === 'PLAYING' && hudAccumulator >= 0.05) {
        hudAccumulator = 0;
        const isNewBest = world.score > bestScoreRef.current && bestScoreRef.current > 0;
        const polActive =
          world.police.active &&
          world.police.state === 'chasing' &&
          world.police.y <= VIEW_HEIGHT + 150;
        onHudUpdateRef.current({
          score: world.score,
          bestScore: Math.max(bestScoreRef.current, world.score),
          distanceMeters: distanceToMeters(world.distanceUnits),
          speedKmh: speedToKmh(world.roadSpeed),
          carsPassed: world.carsPassed,
          nearMisses: world.nearMisses,
          combo: world.combo,
          comboProgress: world.combo > 0 ? Math.max(0, world.comboTimer / COMBO_DURATION) : 0,
          boosting: world.player.boosting,
          isNewBest,
          oilAmmo: world.oilAmmo,
          rocketAmmo: world.rocketAmmo,
          nitroAmmo: world.nitroAmmo,
          health: world.player.health,
          nitroActive: world.player.nitroTimer > 0,
          nitroProgress: Math.max(0, Math.min(1, world.player.nitroTimer / NITRO_DURATION)),
          policeActive: polActive,
          policeProximity: computePoliceProximity(world),
          timePhase: world.weather.timePhase,
          weatherKind: world.weather.currentWeather,
          weatherLabel: formatWeatherLabel(world.weather),
          isAirborne: world.player.isAirborne,
          challengeTier: world.challengeTier,
          activeChallenges: getActiveChallenges(world.challengeTier),
          nextChallengeScore: (world.challengeTier + 1) * CHALLENGE_SCORE_STEP,
        });
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const updatePointerTarget = (clientX: number) => {
    const vp = vpRef.current;
    if (!vp) return;
    const world = worldRef.current;
    let roadX: number;
    if (cameraViewRef.current === 'cockpit') {
      // Map horizontal drag smoothly across the 4 highway lanes in first-person cockpit view
      const halfSpan = Math.max(180, vp.centerX * 0.65);
      const frac = Math.max(-1, Math.min(1, (clientX - vp.centerX) / halfSpan));
      roadX = frac * (ROAD_HALF_WIDTH - 28);
    } else {
      const logicalX = (clientX - vp.centerX) / vp.scale;
      roadX = unprojectRoadX(logicalX, world.player.y, world.distanceUnits);
    }
    const clamped = Math.max(-ROAD_HALF_WIDTH + 28, Math.min(ROAD_HALF_WIDTH - 28, roadX));
    inputRef.current.pointerTargetX = clamped;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (worldRef.current.state !== 'PLAYING') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    inputRef.current.pointerActive = true;
    updatePointerTarget(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!inputRef.current.pointerActive || worldRef.current.state !== 'PLAYING') return;
    updatePointerTarget(e.clientX);
  };

  const handlePointerUp = () => {
    inputRef.current.pointerActive = false;
    inputRef.current.pointerTargetX = null;
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      aria-label="Redline Run top-down highway game canvas"
      className="block w-full h-full cursor-ew-resize"
    />
  );
}
