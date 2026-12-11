import {
  DIFFICULTIES,
  LIVERIES,
  MUSIC_TRACKS,
  MUSIC_TRACK_ORDER,
  WEATHER_PRESETS,
} from '../game/constants';
import type {
  Difficulty,
  GameState,
  LiveryId,
  MusicTrackId,
  RunSummary,
  WeatherPreset,
} from '../game/types';

interface MenuOverlayProps {
  gameState: GameState;
  difficulty: Difficulty;
  livery: LiveryId;
  weatherPreset: WeatherPreset;
  musicTrack: MusicTrackId;
  bestScore: number;
  summary: RunSummary | null;
  onSelectDifficulty: (d: Difficulty) => void;
  onSelectLivery: (l: LiveryId) => void;
  onSelectWeatherPreset: (w: WeatherPreset) => void;
  onSelectMusicTrack: (m: MusicTrackId) => void;
  onStartGame: () => void;
  onResumeGame: () => void;
  onReturnToTitle: () => void;
}

const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'normal', 'hard'];
const LIVERY_ORDER: LiveryId[] = ['crimson', 'cobalt', 'saffron', 'emerald'];
const WEATHER_ORDER: WeatherPreset[] = ['dynamic', 'night', 'rain', 'fog'];

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters} m`;
}

export function MenuOverlay({
  gameState,
  difficulty,
  livery,
  weatherPreset,
  musicTrack,
  bestScore,
  summary,
  onSelectDifficulty,
  onSelectLivery,
  onSelectWeatherPreset,
  onSelectMusicTrack,
  onStartGame,
  onResumeGame,
  onReturnToTitle,
}: MenuOverlayProps) {
  if (gameState === 'PLAYING') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0C1017]/40 backdrop-blur-[2px] p-4 sm:p-6">
      {gameState === 'TITLE_MENU' && (
        <section
          aria-labelledby="title-heading"
          className="w-full max-w-[460px] rounded-2xl bg-[#141923]/92 border border-white/12 p-6 sm:p-7 shadow-2xl text-slate-100"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h1
              id="title-heading"
              className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white [text-wrap:balance]"
            >
              Redline Run
            </h1>
            {bestScore > 0 && (
              <div className="text-right shrink-0">
                <div className="text-xs text-slate-400">Best</div>
                <div className="font-mono-tabular text-lg font-semibold text-white">
                  {bestScore.toLocaleString()}
                </div>
              </div>
            )}
          </div>

          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Carve through curving coastal bends, launch off jump pads, and outrun police chases through shifting day-to-night weather.
          </p>

          {/* Difficulty Selector */}
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <span className="text-xs font-medium text-slate-300 shrink-0">Difficulty</span>
              <span className="text-xs text-slate-400 text-right">
                {DIFFICULTIES[difficulty].description}
              </span>
            </div>
            <div
              role="group"
              aria-label="Select difficulty"
              className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0D1118] p-1 border border-white/8"
            >
              {DIFFICULTY_ORDER.map((id) => {
                const active = difficulty === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectDifficulty(id)}
                    className={`h-10 rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      active
                        ? 'bg-white text-[#111621] shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {DIFFICULTIES[id].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Starting Weather & Lighting Selector */}
          <div className="mt-4">
            <div className="flex items-baseline justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-300">Conditions</span>
              <span className="text-xs text-slate-400 truncate max-w-[260px]">
                {WEATHER_PRESETS[weatherPreset].description}
              </span>
            </div>
            <div
              role="group"
              aria-label="Select starting weather and lighting"
              className="grid grid-cols-4 gap-1 rounded-xl bg-[#0D1118] p-1 border border-white/8"
            >
              {WEATHER_ORDER.map((id) => {
                const active = weatherPreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectWeatherPreset(id)}
                    className={`h-10 rounded-lg px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      active
                        ? 'bg-white text-[#111621] shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {WEATHER_PRESETS[id].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Car Color Selector */}
          <div className="mt-4">
            <div className="flex items-baseline justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-300">Car Paint</span>
              <span className="text-xs text-slate-400">{LIVERIES[livery].label}</span>
            </div>
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Select car paint">
              {LIVERY_ORDER.map((id) => {
                const item = LIVERIES[id];
                const active = livery === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectLivery(id)}
                    aria-label={item.label}
                    aria-pressed={active}
                    className={`group flex h-10 items-center justify-center rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      active
                        ? 'border-white bg-white/10'
                        : 'border-white/10 bg-[#0D1118]/70 hover:border-white/30'
                    }`}
                  >
                    <span
                      className="h-4.5 w-10 rounded-sm border border-black/30 shadow-inner flex items-center justify-center"
                      style={{ backgroundColor: item.body }}
                    >
                      <span
                        className="h-full w-1.5 opacity-90"
                        style={{ backgroundColor: item.stripe }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Soundtrack Selector (3 Tracks) */}
          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <span className="text-xs font-medium text-slate-300 shrink-0">Music</span>
              <span className="text-xs text-slate-400 truncate max-w-[260px]">
                {MUSIC_TRACKS[musicTrack].description}
              </span>
            </div>
            <div
              role="group"
              aria-label="Select soundtrack music"
              className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0D1118] p-1 border border-white/8"
            >
              {MUSIC_TRACK_ORDER.map((id) => {
                const active = musicTrack === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectMusicTrack(id)}
                    className={`h-9 rounded-lg px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      active
                        ? 'bg-white text-[#111621] shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {MUSIC_TRACKS[id].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Action */}
          <button
            type="button"
            onClick={onStartGame}
            className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-[#DC2626] px-6 text-base font-semibold text-white hover:bg-[#EF4444] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Start Game
          </button>

          {/* Clean Controls Legend */}
          <div className="mt-4 border-t border-white/10 pt-3.5 text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span>Steer: Arrows, A/D, or Drag</span>
              <span>Boost / Brake: Up / Down</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-300">
              <span>Rocket: Space</span>
              <span>Oil: Shift</span>
              <span>Nitro: N</span>
              <span>View: Tab</span>
              <span>Music: M</span>
            </div>
          </div>
        </section>
      )}

      {gameState === 'PAUSED' && (
        <section
          aria-labelledby="pause-heading"
          className="w-full max-w-[360px] rounded-2xl bg-[#141923]/94 border border-white/12 p-6 sm:p-7 shadow-2xl text-slate-100"
        >
          <h2 id="pause-heading" className="font-display text-3xl font-bold text-white">
            Paused
          </h2>
          <p className="mt-1.5 text-sm text-slate-300">
            Take a breather. Traffic and pursuit are holding right where you left them.
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResumeGame}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-[#DC2626] px-5 text-sm font-semibold text-white hover:bg-[#EF4444] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onStartGame}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-white/8 border border-white/12 px-5 text-sm font-medium text-white hover:bg-white/14 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="flex h-11 w-full items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-300 hover:text-white hover:bg-white/6 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Main Menu
            </button>
          </div>
        </section>
      )}

      {gameState === 'GAME_OVER' && summary && (
        <section
          aria-labelledby="gameover-heading"
          className="w-full max-w-[432px] rounded-2xl bg-[#141923]/95 border border-white/12 p-6 sm:p-8 shadow-2xl text-slate-100"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="gameover-heading" className="font-display text-4xl font-bold text-white">
              {summary.crashReason === 'police'
                ? 'Busted'
                : summary.crashReason === 'meteor'
                  ? 'Meteor Strike'
                  : summary.crashReason === 'biker'
                    ? 'Ambush Hit'
                    : summary.crashReason === 'army'
                      ? 'Shot Down'
                      : 'Crash'}
            </h2>
            <span className="text-xs font-medium text-slate-400">
              {DIFFICULTIES[summary.difficulty].label}
              {summary.isNewBest ? ' · New Best' : ''}
            </span>
          </div>

          <div className="mt-5 border-y border-white/10 py-5">
            <div className="text-xs font-medium text-slate-400">Final Score</div>
            <div className="mt-1 flex items-baseline justify-between gap-4">
              <span className="font-mono-tabular text-4xl font-semibold text-white">
                {summary.score.toLocaleString()}
              </span>
              <span className="text-xs text-slate-400">
                Best{' '}
                <strong className="font-mono-tabular text-slate-200 font-semibold">
                  {summary.bestScore.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-3 gap-x-4 gap-y-4 text-sm">
            <div>
              <dt className="text-xs text-slate-400">Distance</dt>
              <dd className="mt-0.5 font-mono-tabular text-base font-semibold text-white">
                {formatDistance(summary.distanceMeters)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Top Speed</dt>
              <dd className="mt-0.5 font-mono-tabular text-base font-semibold text-white">
                {summary.maxSpeedKmh} km/h
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Cars Passed</dt>
              <dd className="mt-0.5 font-mono-tabular text-base font-semibold text-white">
                {summary.carsPassed}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Near Misses</dt>
              <dd className="mt-0.5 font-mono-tabular text-base font-semibold text-amber-300">
                {summary.nearMisses}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Blasted</dt>
              <dd className="mt-0.5 font-mono-tabular text-base font-semibold text-orange-300">
                {summary.carsDestroyed}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Police Evaded</dt>
              <dd className="mt-0.5 font-mono-tabular text-base font-semibold text-sky-300">
                {summary.policeEvaded}
              </dd>
            </div>
          </dl>

          <div className="mt-7 flex items-center gap-3">
            <button
              type="button"
              onClick={onStartGame}
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#DC2626] px-6 text-sm font-semibold text-white hover:bg-[#EF4444] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Play Again
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="flex h-12 items-center justify-center rounded-xl bg-white/8 border border-white/12 px-5 text-sm font-medium text-slate-100 hover:bg-white/14 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Main Menu
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
