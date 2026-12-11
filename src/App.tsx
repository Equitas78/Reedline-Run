import { useCallback, useEffect, useRef, useState } from 'react';
import { GameCanvas, type GadgetActions } from './components/GameCanvas';
import { HudOverlay } from './components/HudOverlay';
import { MenuOverlay } from './components/MenuOverlay';
import {
  CAMERA_VIEW_ORDER,
  CHALLENGE_SCORE_STEP,
  DIFFICULTIES,
  MAX_PLAYER_HEALTH,
  MUSIC_TRACK_ORDER,
  STORAGE_KEY_AUDIO_SETTINGS,
  STORAGE_KEY_BEST,
  STORAGE_KEY_CAMERA,
  STORAGE_KEY_LIVERY,
  STORAGE_KEY_MUSIC,
  STORAGE_KEY_MUTED,
  STORAGE_KEY_WEATHER,
} from './game/constants';
import { speedToKmh } from './game/engine';
import type {
  AudioSettings,
  CameraView,
  Difficulty,
  GameState,
  HudSnapshot,
  LiveryId,
  MusicTrackId,
  RunSummary,
  WeatherPreset,
} from './game/types';

type BestScoresMap = Record<Difficulty, number>;

const DEFAULT_BESTS: BestScoresMap = {
  easy: 0,
  normal: 0,
  hard: 0,
};

function loadBestScores(): BestScoresMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BEST);
    if (!raw) return { ...DEFAULT_BESTS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      easy:
        typeof parsed.easy === 'number'
          ? parsed.easy
          : typeof parsed.cruise === 'number'
            ? parsed.cruise
            : 0,
      normal:
        typeof parsed.normal === 'number'
          ? parsed.normal
          : typeof parsed.highway === 'number'
            ? parsed.highway
            : 0,
      hard:
        typeof parsed.hard === 'number'
          ? parsed.hard
          : typeof parsed.redline === 'number'
            ? parsed.redline
            : 0,
    };
  } catch {
    return { ...DEFAULT_BESTS };
  }
}

function loadLivery(): LiveryId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LIVERY);
    if (raw === 'crimson' || raw === 'cobalt' || raw === 'saffron' || raw === 'emerald') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'crimson';
}

function loadWeatherPreset(): WeatherPreset {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_WEATHER);
    if (raw === 'dynamic' || raw === 'night' || raw === 'rain' || raw === 'fog') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'dynamic';
}

function loadMusicTrack(): MusicTrackId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MUSIC);
    if (raw === 'synthwave' || raw === 'turbo_rock' || raw === 'cyber_chase') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'turbo_rock';
}

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  musicVolume: 0.65,
  musicMuted: false,
  sfxVolume: 0.8,
  sfxMuted: false,
};

function clampUnit(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, val));
}

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AUDIO_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        musicVolume: clampUnit(parsed.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume),
        musicMuted: typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : false,
        sfxVolume: clampUnit(parsed.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume),
        sfxMuted: typeof parsed.sfxMuted === 'boolean' ? parsed.sfxMuted : false,
      };
    }
    const legacyMuted = localStorage.getItem(STORAGE_KEY_MUTED) === 'true';
    if (legacyMuted) {
      return {
        ...DEFAULT_AUDIO_SETTINGS,
        musicMuted: true,
        sfxMuted: true,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_AUDIO_SETTINGS };
}

function loadCameraView(): CameraView {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CAMERA);
    if (raw === 'chase' || raw === 'top' || raw === 'cockpit') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'chase';
}

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [livery, setLivery] = useState<LiveryId>(loadLivery);
  const [weatherPreset, setWeatherPreset] = useState<WeatherPreset>(loadWeatherPreset);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>(loadMusicTrack);
  const [cameraView, setCameraView] = useState<CameraView>(loadCameraView);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(loadAudioSettings);
  const [bestScores, setBestScores] = useState<BestScoresMap>(loadBestScores);
  const [runNonce, setRunNonce] = useState<number>(0);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [touchSteer, setTouchSteer] = useState<'left' | 'right' | null>(null);

  const gadgetActionsRef = useRef<GadgetActions | null>(null);

  const currentBest = bestScores[difficulty];

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    bestScore: currentBest,
    distanceMeters: 0,
    speedKmh: speedToKmh(DIFFICULTIES.normal.startSpeed),
    carsPassed: 0,
    nearMisses: 0,
    combo: 0,
    comboProgress: 0,
    boosting: false,
    isNewBest: false,
    oilAmmo: 1,
    rocketAmmo: 1,
    nitroAmmo: 1,
    health: MAX_PLAYER_HEALTH,
    nitroActive: false,
    nitroProgress: 0,
    policeActive: false,
    policeProximity: 0,
    timePhase: 'Day',
    weatherKind: 'clear',
    weatherLabel: 'Clear',
    isAirborne: false,
    challengeTier: 0,
    activeChallenges: [],
    nextChallengeScore: CHALLENGE_SCORE_STEP,
  });

  const handleSelectLivery = useCallback((next: LiveryId) => {
    setLivery(next);
    try {
      localStorage.setItem(STORAGE_KEY_LIVERY, next);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectWeatherPreset = useCallback((next: WeatherPreset) => {
    setWeatherPreset(next);
    try {
      localStorage.setItem(STORAGE_KEY_WEATHER, next);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectMusicTrack = useCallback((next: MusicTrackId) => {
    setMusicTrack(next);
    try {
      localStorage.setItem(STORAGE_KEY_MUSIC, next);
    } catch {
      // ignore
    }
  }, []);

  const handleCycleMusicTrack = useCallback(() => {
    setMusicTrack((prev) => {
      const idx = MUSIC_TRACK_ORDER.indexOf(prev);
      const next = MUSIC_TRACK_ORDER[(idx + 1) % MUSIC_TRACK_ORDER.length];
      try {
        localStorage.setItem(STORAGE_KEY_MUSIC, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleCycleCameraView = useCallback(() => {
    setCameraView((prev) => {
      const idx = CAMERA_VIEW_ORDER.indexOf(prev);
      const next = CAMERA_VIEW_ORDER[(idx + 1) % CAMERA_VIEW_ORDER.length];
      try {
        localStorage.setItem(STORAGE_KEY_CAMERA, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleUpdateAudioSettings = useCallback((patch: Partial<AudioSettings>) => {
    setAudioSettings((prev) => {
      const next: AudioSettings = {
        ...prev,
        ...patch,
      };
      try {
        localStorage.setItem(STORAGE_KEY_AUDIO_SETTINGS, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleStartGame = useCallback(() => {
    setSummary(null);
    setTouchSteer(null);
    setRunNonce((n) => n + 1);
    setGameState('PLAYING');
  }, []);

  const handleTogglePause = useCallback(() => {
    setTouchSteer(null);
    setGameState((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const handleResumeGame = useCallback(() => {
    setGameState('PLAYING');
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setSummary(null);
    setTouchSteer(null);
    setGameState('TITLE_MENU');
  }, []);

  const handleFireRocket = useCallback(() => {
    gadgetActionsRef.current?.fireRocket();
  }, []);

  const handleDropOil = useCallback(() => {
    gadgetActionsRef.current?.dropOil();
  }, []);

  const handleActivateNitro = useCallback(() => {
    gadgetActionsRef.current?.activateNitro();
  }, []);

  const handleGameOver = useCallback((runSummary: RunSummary) => {
    setTouchSteer(null);
    setSummary(runSummary);
    setGameState('GAME_OVER');
    setBestScores((prev) => {
      if (runSummary.score <= prev[runSummary.difficulty]) return prev;
      const updated: BestScoresMap = {
        ...prev,
        [runSummary.difficulty]: runSummary.score,
      };
      try {
        localStorage.setItem(STORAGE_KEY_BEST, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        if (!e.repeat) {
          handleCycleCameraView();
        }
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        handleCycleMusicTrack();
        return;
      }
      if (e.code === 'Enter') {
        if (gameState === 'TITLE_MENU' || gameState === 'GAME_OVER') {
          const activeTag = document.activeElement?.tagName;
          if (activeTag === 'BUTTON') return;
          e.preventDefault();
          handleStartGame();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, handleStartGame, handleCycleMusicTrack, handleCycleCameraView]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#12161E]">
      <GameCanvas
        gameState={gameState}
        difficulty={difficulty}
        livery={livery}
        weatherPreset={weatherPreset}
        musicTrack={musicTrack}
        cameraView={cameraView}
        audioSettings={audioSettings}
        runNonce={runNonce}
        bestScore={currentBest}
        touchSteer={touchSteer}
        gadgetActionsRef={gadgetActionsRef}
        onHudUpdate={setHud}
        onGameOver={handleGameOver}
        onTogglePause={handleTogglePause}
      />

      <HudOverlay
        gameState={gameState}
        hud={hud}
        musicTrack={musicTrack}
        cameraView={cameraView}
        audioSettings={audioSettings}
        onCycleMusicTrack={handleCycleMusicTrack}
        onCycleCameraView={handleCycleCameraView}
        onUpdateAudioSettings={handleUpdateAudioSettings}
        onTogglePause={handleTogglePause}
        onTouchSteer={setTouchSteer}
        onFireRocket={handleFireRocket}
        onDropOil={handleDropOil}
        onActivateNitro={handleActivateNitro}
      />

      <MenuOverlay
        gameState={gameState}
        difficulty={difficulty}
        livery={livery}
        weatherPreset={weatherPreset}
        musicTrack={musicTrack}
        bestScore={currentBest}
        summary={summary}
        onSelectDifficulty={setDifficulty}
        onSelectLivery={handleSelectLivery}
        onSelectWeatherPreset={handleSelectWeatherPreset}
        onSelectMusicTrack={handleSelectMusicTrack}
        onStartGame={handleStartGame}
        onResumeGame={handleResumeGame}
        onReturnToTitle={handleReturnToTitle}
      />
    </main>
  );
}
