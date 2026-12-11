import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Droplets,
  Eye,
  Flame,
  Music,
  Pause,
  Play,
  Siren,
  Volume1,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CAMERA_VIEWS,
  MAX_NITRO_AMMO,
  MAX_OIL_AMMO,
  MAX_PLAYER_HEALTH,
  MAX_ROCKET_AMMO,
  MUSIC_TRACKS,
  NITRO_DURATION,
} from '../game/constants';
import type { AudioSettings, CameraView, GameState, HudSnapshot, MusicTrackId } from '../game/types';

interface HudOverlayProps {
  gameState: GameState;
  hud: HudSnapshot;
  musicTrack: MusicTrackId;
  cameraView: CameraView;
  audioSettings: AudioSettings;
  onCycleMusicTrack: () => void;
  onCycleCameraView: () => void;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  onTogglePause: () => void;
  onTouchSteer: (dir: 'left' | 'right' | null) => void;
  onFireRocket: () => void;
  onDropOil: () => void;
  onActivateNitro: () => void;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters} m`;
}

export function HudOverlay({
  gameState,
  hud,
  musicTrack,
  cameraView,
  audioSettings,
  onCycleMusicTrack,
  onCycleCameraView,
  onUpdateAudioSettings,
  onTogglePause,
  onTouchSteer,
  onFireRocket,
  onDropOil,
  onActivateNitro,
}: HudOverlayProps) {
  const [mixerOpen, setMixerOpen] = useState(false);
  const mixerContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mixerOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (mixerContainerRef.current && !mixerContainerRef.current.contains(e.target as Node)) {
        setMixerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setMixerOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mixerOpen]);

  const musicEffectivelyOff = audioSettings.musicMuted || audioSettings.musicVolume <= 0.005;
  const sfxEffectivelyOff = audioSettings.sfxMuted || audioSettings.sfxVolume <= 0.005;
  const allMuted = musicEffectivelyOff && sfxEffectivelyOff;
  const partiallyMuted = !allMuted && (musicEffectivelyOff || sfxEffectivelyOff);

  const musicPct = Math.round(audioSettings.musicVolume * 100);
  const sfxPct = Math.round(audioSettings.sfxVolume * 100);

  const isActivePlay = gameState === 'PLAYING' || gameState === 'PAUSED';
  const healthPct = Math.max(0, Math.min(100, (hud.health / MAX_PLAYER_HEALTH) * 100));
  const healthBarColor =
    hud.health > 60 ? 'bg-emerald-400' : hud.health > 30 ? 'bg-amber-400' : 'bg-rose-500';
  const healthTextColor =
    hud.health > 60 ? 'text-emerald-300' : hud.health > 30 ? 'text-amber-300' : 'text-rose-400';
  const nitroSecondsLeft = (hud.nitroProgress * NITRO_DURATION).toFixed(1);

  return (
    <>
      {/* Top Unobtrusive Telemetry Header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 bg-gradient-to-b from-[#0E1219]/85 via-[#0E1219]/45 to-transparent px-4 sm:px-6 pt-3.5 pb-7">
        <div className="mx-auto flex max-w-[1440px] items-start justify-between gap-4">
          {/* Left Zone: Brand & Active Score */}
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline gap-4">
              <span className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                Redline Run
              </span>

              {isActivePlay && (
                <div className="hidden sm:flex items-center gap-2.5 text-xs text-slate-300 font-medium">
                  <span>Best</span>
                  <span className="font-mono-tabular text-white font-semibold">
                    {hud.bestScore.toLocaleString()}
                  </span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span>Distance</span>
                  <span className="font-mono-tabular text-white font-semibold">
                    {formatDistance(hud.distanceMeters)}
                  </span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-slate-200 whitespace-nowrap">
                    {hud.timePhase} · {hud.weatherLabel}
                  </span>
                </div>
              )}
            </div>

            {isActivePlay && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <div className="flex items-baseline gap-2.5">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-medium text-slate-300">Score</span>
                    <span className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                      {hud.score.toLocaleString()}
                    </span>
                  </div>

                  {hud.isNewBest && (
                    <span className="text-xs font-semibold text-amber-300 whitespace-nowrap">
                      New Best
                    </span>
                  )}
                </div>

                {/* Car Health / Damage Bar (100 down to 0) */}
                <div
                  className="flex items-center gap-2.5"
                  role="progressbar"
                  aria-label="Car health"
                  aria-valuenow={hud.health}
                  aria-valuemin={0}
                  aria-valuemax={MAX_PLAYER_HEALTH}
                >
                  <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                    Damage
                  </span>
                  <div className="h-2.5 w-28 sm:w-36 overflow-hidden rounded-full bg-white/15 border border-white/10">
                    <div
                      className={`h-full transition-all duration-150 ${healthBarColor}`}
                      style={{ width: `${healthPct}%` }}
                    />
                  </div>
                  <span className={`font-mono-tabular text-xs font-semibold ${healthTextColor} whitespace-nowrap`}>
                    {hud.health}
                  </span>
                </div>
              </div>
            )}

            {/* Active Near-Miss Streak, Nitro Overdrive, Police Pursuit, Active Challenges, or Airborne Alert */}
            {isActivePlay &&
              (hud.combo > 0 ||
                hud.nitroActive ||
                hud.policeActive ||
                hud.isAirborne ||
                hud.challengeTier > 0) && (
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {hud.challengeTier > 0 && (
                    <span className="text-xs font-semibold text-orange-300 whitespace-nowrap">
                      Threats: {hud.activeChallenges.join(' · ')}
                    </span>
                  )}

                  {hud.nitroActive && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-sky-300 whitespace-nowrap">
                        Nitro {nitroSecondsLeft}s
                      </span>
                      <div className="h-1.5 w-20 overflow-hidden bg-white/15">
                        <div
                          className="h-full bg-sky-400 origin-left transition-transform duration-75"
                          style={{ transform: `scaleX(${hud.nitroProgress})` }}
                        />
                      </div>
                    </div>
                  )}

                  {hud.combo > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-amber-300 whitespace-nowrap">
                        Near Miss ×{hud.combo}
                      </span>
                      <div className="h-1.5 w-20 overflow-hidden bg-white/15">
                        <div
                          className="h-full bg-amber-400 origin-left transition-transform duration-75"
                          style={{ transform: `scaleX(${hud.comboProgress})` }}
                        />
                      </div>
                    </div>
                  )}

                  {hud.policeActive && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300 whitespace-nowrap">
                      <Siren className="h-3.5 w-3.5 text-rose-400" />
                      <span>Police chasing</span>
                    </div>
                  )}

                  {hud.isAirborne && (
                    <span className="text-xs font-semibold text-cyan-300 whitespace-nowrap">
                      Airborne · Steering locked
                    </span>
                  )}
                </div>
              )}
          </div>

          {/* Right Zone: Speed Readout + Real Controls */}
          <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-4 shrink-0">
            {isActivePlay && (
              <div className="flex items-baseline gap-1.5 pr-1 sm:pr-2 text-right">
                <span
                  className={`font-mono-tabular text-xl sm:text-2xl font-semibold ${
                    hud.nitroActive
                      ? 'text-sky-300'
                      : hud.boosting
                        ? 'text-amber-300'
                        : 'text-white'
                  }`}
                >
                  {hud.speedKmh}
                </span>
                <span className="text-xs font-medium text-slate-300 whitespace-nowrap">km/h</span>
              </div>
            )}

            <button
              type="button"
              onClick={onCycleCameraView}
              aria-label={`Switch camera view, currently ${CAMERA_VIEWS[cameraView].label}`}
              title={`View: ${CAMERA_VIEWS[cameraView].label} (Press Tab to switch)`}
              className="inline-flex h-10 min-w-[40px] items-center justify-center gap-2 rounded-lg bg-[#141923]/80 border border-white/15 px-3 text-xs font-medium text-slate-100 hover:bg-[#1E2534] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="h-4 w-4 text-sky-400 shrink-0" />
              <span className="hidden md:inline">{CAMERA_VIEWS[cameraView].shortLabel}</span>
            </button>

            {isActivePlay && (
              <button
                type="button"
                onClick={onCycleMusicTrack}
                aria-label={`Switch music track, currently ${MUSIC_TRACKS[musicTrack].label}`}
                title={`Music: ${MUSIC_TRACKS[musicTrack].label} (Press M to switch)`}
                className="inline-flex h-10 min-w-[40px] items-center justify-center gap-2 rounded-lg bg-[#141923]/80 border border-white/15 px-3 text-xs font-medium text-slate-100 hover:bg-[#1E2534] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Music className="h-4 w-4 text-rose-400 shrink-0" />
                <span className="hidden md:inline">{MUSIC_TRACKS[musicTrack].shortLabel}</span>
              </button>
            )}

            <div ref={mixerContainerRef} className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMixerOpen((prev) => !prev);
                }}
                aria-label="Audio volume and mute settings"
                aria-expanded={mixerOpen}
                aria-haspopup="dialog"
                title="Adjust Music & Effects volume or mute"
                className={`inline-flex h-10 min-w-[40px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  mixerOpen
                    ? 'bg-[#1F2737] border-white/35 text-white'
                    : 'bg-[#141923]/80 border-white/15 text-slate-100 hover:bg-[#1E2534]'
                }`}
              >
                {allMuted ? (
                  <VolumeX className="h-4 w-4 text-rose-400 shrink-0" />
                ) : partiallyMuted ? (
                  <Volume1 className="h-4 w-4 text-amber-300 shrink-0" />
                ) : (
                  <Volume2 className="h-4 w-4 shrink-0" />
                )}
                <span className="hidden md:inline">{allMuted ? 'Muted' : 'Audio'}</span>
              </button>

              {mixerOpen && (
                <div
                  role="dialog"
                  aria-label="Audio mixer"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute right-0 top-12 z-30 w-64 rounded-xl bg-[#141923]/95 border border-white/15 p-3.5 shadow-2xl backdrop-blur-md text-slate-100"
                >
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/10">
                    <span className="text-xs font-semibold tracking-wide text-slate-200">
                      Sound Mixer
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (allMuted) {
                          onUpdateAudioSettings({
                            musicMuted: false,
                            sfxMuted: false,
                            musicVolume: audioSettings.musicVolume <= 0.005 ? 0.65 : audioSettings.musicVolume,
                            sfxVolume: audioSettings.sfxVolume <= 0.005 ? 0.8 : audioSettings.sfxVolume,
                          });
                        } else {
                          onUpdateAudioSettings({ musicMuted: true, sfxMuted: true });
                        }
                      }}
                      className="text-[11px] font-semibold text-rose-300 hover:text-rose-200 transition-colors cursor-pointer"
                    >
                      {allMuted ? 'Unmute All' : 'Mute All'}
                    </button>
                  </div>

                  {/* Music Volume & Mute */}
                  <div className="space-y-1.5 mb-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAudioSettings({
                            musicMuted: !audioSettings.musicMuted,
                            musicVolume:
                              audioSettings.musicMuted && audioSettings.musicVolume <= 0.005
                                ? 0.65
                                : audioSettings.musicVolume,
                          })
                        }
                        aria-label={audioSettings.musicMuted ? 'Unmute music' : 'Mute music'}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        {musicEffectivelyOff ? (
                          <VolumeX className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                        ) : (
                          <Music className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                        )}
                        <span>Music</span>
                      </button>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {musicEffectivelyOff ? 'Muted' : `${musicPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      aria-label="Music volume"
                      value={audioSettings.musicMuted ? 0 : musicPct}
                      onChange={(e) => {
                        const val = Number(e.target.value) / 100;
                        onUpdateAudioSettings({
                          musicVolume: val,
                          musicMuted: val <= 0.005,
                        });
                      }}
                      className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-rose-500 cursor-pointer"
                    />
                  </div>

                  {/* Sound Effects Volume & Mute */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAudioSettings({
                            sfxMuted: !audioSettings.sfxMuted,
                            sfxVolume:
                              audioSettings.sfxMuted && audioSettings.sfxVolume <= 0.005
                                ? 0.8
                                : audioSettings.sfxVolume,
                          })
                        }
                        aria-label={audioSettings.sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        {sfxEffectivelyOff ? (
                          <VolumeX className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                        )}
                        <span>Effects</span>
                      </button>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {sfxEffectivelyOff ? 'Muted' : `${sfxPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      aria-label="Sound effects volume"
                      value={audioSettings.sfxMuted ? 0 : sfxPct}
                      onChange={(e) => {
                        const val = Number(e.target.value) / 100;
                        onUpdateAudioSettings({
                          sfxVolume: val,
                          sfxMuted: val <= 0.005,
                        });
                      }}
                      className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-sky-400 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {isActivePlay && (
              <button
                type="button"
                onClick={onTogglePause}
                aria-label={gameState === 'PAUSED' ? 'Resume game' : 'Pause game'}
                className="inline-flex h-10 min-w-[40px] items-center justify-center gap-2 rounded-lg bg-[#141923]/80 border border-white/15 px-3.5 text-xs font-medium text-slate-100 hover:bg-[#1E2534] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {gameState === 'PAUSED' ? (
                  <>
                    <Play className="h-4 w-4" />
                    <span className="hidden sm:inline">Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" />
                    <span className="hidden sm:inline">Pause</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Active Play Bottom Controls: Gadget Action Buttons (+ Mobile Steer Pads) */}
      {gameState === 'PLAYING' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 px-4 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] items-end justify-between gap-3">
            {/* Mobile Left Steer Pad */}
            <button
              type="button"
              aria-label="Steer left"
              onPointerDown={(e) => {
                e.stopPropagation();
                onTouchSteer('left');
              }}
              onPointerUp={() => onTouchSteer(null)}
              onPointerLeave={() => onTouchSteer(null)}
              onPointerCancel={() => onTouchSteer(null)}
              className="pointer-events-auto flex sm:hidden h-14 w-14 items-center justify-center rounded-xl bg-[#111621]/75 border border-white/15 text-white active:bg-white/20 transition-colors shrink-0"
            >
              <ChevronLeft className="h-7 w-7" />
            </button>

            {/* Spacer on desktop so gadget controls sit cleanly on the right off the asphalt */}
            <div className="hidden sm:block" />

            {/* Gadget Triggers: Nitro, Rocket & Oil */}
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onActivateNitro();
                }}
                disabled={hud.nitroAmmo <= 0 || hud.nitroActive}
                aria-label={`Activate nitro boost, ${hud.nitroAmmo} remaining`}
                className={`flex h-12 sm:h-13 items-center gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-4 text-left transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  hud.nitroActive
                    ? 'bg-sky-500/25 border-sky-400 text-white cursor-default'
                    : hud.nitroAmmo > 0
                      ? 'bg-[#141923]/88 border-sky-400/55 text-white hover:bg-[#1F2737] active:scale-[0.98] cursor-pointer'
                      : 'bg-[#141923]/55 border-white/10 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Zap
                  className={`h-4 w-4 shrink-0 ${
                    hud.nitroActive || hud.nitroAmmo > 0 ? 'text-sky-400' : 'text-slate-500'
                  }`}
                />
                <div className="flex flex-col leading-tight">
                  <span className="text-xs font-semibold">
                    <span className="hidden sm:inline">Nitro </span>
                    <span className="font-mono-tabular">
                      {hud.nitroActive ? `${nitroSecondsLeft}s` : `${hud.nitroAmmo}/${MAX_NITRO_AMMO}`}
                    </span>
                  </span>
                  <span className="hidden sm:inline text-[11px] text-slate-400">N</span>
                </div>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFireRocket();
                }}
                disabled={hud.rocketAmmo <= 0}
                aria-label={`Fire rocket, ${hud.rocketAmmo} remaining`}
                className={`flex h-12 sm:h-13 items-center gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-4 text-left transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  hud.rocketAmmo > 0
                    ? 'bg-[#141923]/88 border-red-500/50 text-white hover:bg-[#1F2737] active:scale-[0.98] cursor-pointer'
                    : 'bg-[#141923]/55 border-white/10 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Flame
                  className={`h-4 w-4 shrink-0 ${
                    hud.rocketAmmo > 0 ? 'text-red-400' : 'text-slate-500'
                  }`}
                />
                <div className="flex flex-col leading-tight">
                  <span className="text-xs font-semibold">
                    <span className="hidden sm:inline">Rocket </span>
                    <span className="font-mono-tabular">
                      {hud.rocketAmmo}/{MAX_ROCKET_AMMO}
                    </span>
                  </span>
                  <span className="hidden sm:inline text-[11px] text-slate-400">Space</span>
                </div>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDropOil();
                }}
                disabled={hud.oilAmmo <= 0 || hud.isAirborne}
                aria-label={`Drop oil slick, ${hud.oilAmmo} remaining`}
                className={`flex h-12 sm:h-13 items-center gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-4 text-left transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  hud.oilAmmo > 0 && !hud.isAirborne
                    ? 'bg-[#141923]/88 border-amber-400/50 text-white hover:bg-[#1F2737] active:scale-[0.98] cursor-pointer'
                    : 'bg-[#141923]/55 border-white/10 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Droplets
                  className={`h-4 w-4 shrink-0 ${
                    hud.oilAmmo > 0 && !hud.isAirborne ? 'text-amber-400' : 'text-slate-500'
                  }`}
                />
                <div className="flex flex-col leading-tight">
                  <span className="text-xs font-semibold">
                    <span className="hidden sm:inline">Oil </span>
                    <span className="font-mono-tabular">
                      {hud.oilAmmo}/{MAX_OIL_AMMO}
                    </span>
                  </span>
                  <span className="hidden sm:inline text-[11px] text-slate-400">Shift</span>
                </div>
              </button>
            </div>

            {/* Mobile Right Steer Pad */}
            <button
              type="button"
              aria-label="Steer right"
              onPointerDown={(e) => {
                e.stopPropagation();
                onTouchSteer('right');
              }}
              onPointerUp={() => onTouchSteer(null)}
              onPointerLeave={() => onTouchSteer(null)}
              onPointerCancel={() => onTouchSteer(null)}
              className="pointer-events-auto flex sm:hidden h-14 w-14 items-center justify-center rounded-xl bg-[#111621]/75 border border-white/15 text-white active:bg-white/20 transition-colors shrink-0"
            >
              <ChevronRight className="h-7 w-7" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
