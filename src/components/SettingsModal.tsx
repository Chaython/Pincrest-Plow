import { getBladeWidthMeters, MUSIC_TRACKS } from '../game/config';
import type { HudSnapshot } from '../game/types';
import { LevelSelector } from './LevelSelector';

interface SettingsModalProps {
  hud: HudSnapshot;
  onToggleMusic: (enabled: boolean) => void;
  onMusicVolume: (volume: number) => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onReplayTrack: () => void;
  onSelectTrack: (index: number) => void;
  onSeekMusic: (fraction: number) => void;
  onToggleMute: () => void;
  onSfxVolume: (volume: number) => void;
  onSetBladeLevel: (level: number) => void;
  onSkipShift: () => void;
  onSetHighGraphics: (on: boolean) => void;
  onSetInternalResolution: (scale: number) => void;
  onSetForcedTime: (mode: 'auto' | 'day' | 'evening' | 'night') => void;
  onSetSnowMode: (mode: 'normal' | 'ultra') => void;
  onLoadLevel: (shift: number) => void;
  onRandomLevel: () => void;
  onGoToSeed: (phrase: string) => void;
  onClose: () => void;
}

const INTERNAL_RESOLUTION_OPTIONS = [
  { value: 0, label: 'Auto' },
  { value: 0.5, label: '50%' },
  { value: 0.75, label: '75%' },
  { value: 1, label: '100%' },
  { value: 1.5, label: '150%' },
  { value: 2, label: '200%' },
] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function SettingsModal({
  hud,
  onToggleMusic,
  onMusicVolume,
  onPrevTrack,
  onNextTrack,
  onReplayTrack,
  onSelectTrack,
  onSeekMusic,
  onToggleMute,
  onSfxVolume,
  onSetBladeLevel,
  onSkipShift,
  onSetHighGraphics,
  onSetInternalResolution,
  onSetForcedTime,
  onSetSnowMode,
  onLoadLevel,
  onRandomLevel,
  onGoToSeed,
  onClose,
}: SettingsModalProps) {
  const maxBlade = hud.upgrades.blade;
  const activeBlade = hud.activeBladeLevel;
  const progressPct =
    hud.musicDuration > 0
      ? Math.max(0, Math.min(100, (hud.musicCurrentTime / hud.musicDuration) * 100))
      : 0;
  const isPlaying = hud.musicEnabled && !hud.muted;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#101c28]/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="alpine-card w-full max-w-md rounded-2xl p-4 sm:p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-[#dfd2bc] pb-3">
          <div>
            <h2
              id="settings-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-[#1d2b3a] leading-tight"
            >
              Settings
            </h2>
            <p className="text-xs sm:text-sm text-[#5c5347] mt-0.5">
              Music player, audio mix &amp; plow controls.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-alpine-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer font-bold shrink-0"
            aria-label="Close Settings"
          >
            ✕
          </button>
        </div>

        <div className="mt-3.5 flex flex-col gap-3">
          {/* Background Music Player */}
          <div className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base leading-tight">
                    Background Music
                  </h3>
                  <span
                    data-testid="music-track-counter"
                    className="font-mono text-[11px] font-bold text-[#2d6a4f] tabular-nums shrink-0"
                  >
                    {hud.musicTrackIndex + 1} / {hud.musicTrackCount}
                  </span>
                </div>
                <p
                  data-testid="music-track-title"
                  className="text-xs font-semibold text-[#4f4639] truncate mt-0.5"
                >
                  {hud.musicTrackTitle}
                </p>
              </div>
              {hud.muted && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#992418] bg-[#f7e3df] px-2 py-0.5 rounded border border-[#e0a396] shrink-0">
                  Muted
                </span>
              )}
            </div>

            {/* Seekable Progress Bar */}
            <div className="mt-2.5 flex items-center gap-2">
              <span className="font-mono text-[10px] font-semibold text-[#685d4e] tabular-nums w-8 shrink-0">
                {formatTime(hud.musicCurrentTime)}
              </span>
              <input
                type="range"
                aria-label="Track progress"
                data-testid="music-seek-slider"
                min={0}
                max={1000}
                value={Math.round(progressPct * 10)}
                disabled={hud.musicDuration <= 0}
                onChange={(e) => onSeekMusic(Number(e.target.value) / 1000)}
                className="w-full accent-[#2d6a4f] cursor-pointer disabled:opacity-45"
              />
              <span className="font-mono text-[10px] font-semibold text-[#685d4e] tabular-nums w-8 text-right shrink-0">
                {formatTime(hud.musicDuration)}
              </span>
            </div>

            {/* Transport Controls: Prev · Play/Pause · Skip · Replay */}
            <div className="mt-2.5 flex items-center justify-center gap-2">
              <button
                type="button"
                data-testid="music-prev-btn"
                onClick={onPrevTrack}
                className="btn-alpine-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
                aria-label="Previous track"
                title="Previous track"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
                  <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                </svg>
              </button>

              <button
                type="button"
                data-testid="toggle-music-btn"
                onClick={() => onToggleMusic(!hud.musicEnabled)}
                aria-pressed={hud.musicEnabled}
                aria-label={isPlaying ? 'Pause music' : 'Play music'}
                title={isPlaying ? 'Pause' : 'Play'}
                className={`h-9 px-4 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 border transition-colors ${
                  isPlaying
                    ? 'bg-[#2d6a4f] text-[#fff8eb] border-[#1f4d39]'
                    : 'bg-[#dfd5c3] text-[#1d2b3a] border-[#c4b499] hover:bg-[#d5c8b2]'
                }`}
              >
                {isPlaying ? (
                  <>
                    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
                      <rect x="6" y="5" width="4" height="14" rx="1" />
                      <rect x="14" y="5" width="4" height="14" rx="1" />
                    </svg>
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="music-next-btn"
                onClick={onNextTrack}
                className="btn-alpine-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
                aria-label="Skip to next track"
                title="Skip track"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
                  <path d="M16 6h2v12h-2zm-10 12 8.5-6L6 6z" />
                </svg>
              </button>

              <button
                type="button"
                data-testid="music-replay-btn"
                onClick={onReplayTrack}
                className="btn-alpine-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
                aria-label="Replay current track"
                title="Replay track"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            </div>

            {/* Track Selector Grid */}
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {MUSIC_TRACKS.map((track, idx) => {
                const selected = idx === hud.musicTrackIndex;
                return (
                  <button
                    key={track.id}
                    type="button"
                    data-testid={`music-track-${idx}`}
                    onClick={() => onSelectTrack(idx)}
                    className={`text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer truncate ${
                      selected
                        ? 'bg-[#1d2b3a] text-[#fff4da] border-[#1d2b3a]'
                        : 'bg-[#fcf8ef] text-[#4d4438] border-[#d5c5ab] hover:bg-[#ebe1d0]'
                    }`}
                  >
                    <span className="font-mono opacity-70 mr-1">{idx + 1}.</span>
                    {track.title}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center gap-3">
              <label
                htmlFor="music-volume-slider"
                className="text-[11px] font-bold uppercase tracking-wider text-[#685d4e] w-14 shrink-0"
              >
                Volume
              </label>
              <input
                id="music-volume-slider"
                data-testid="music-volume-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(hud.musicVolume * 100)}
                disabled={!hud.musicEnabled || hud.muted}
                onChange={(e) => onMusicVolume(Number(e.target.value) / 100)}
                className="w-full accent-[#2d6a4f] disabled:opacity-45 cursor-pointer"
              />
              <span className="font-mono text-xs font-bold text-[#1d2b3a] tabular-nums w-9 text-right shrink-0">
                {Math.round(hud.musicVolume * 100)}%
              </span>
            </div>
          </div>

          {/* Sound Effects */}
          <div className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">
                  Master Audio &amp; SFX
                </h3>
                <p className="text-xs text-[#615749]">Engine, horns, yells, snow scrape</p>
              </div>
              <button
                type="button"
                data-testid="toggle-mute-btn"
                onClick={onToggleMute}
                aria-pressed={!hud.muted}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors border ${
                  !hud.muted
                    ? 'bg-[#2d6a4f] text-[#fff8eb] border-[#1f4d39]'
                    : 'bg-[#992418] text-[#fff6eb] border-[#6e180f]'
                }`}
              >
                {hud.muted ? 'Muted' : 'Active'}
              </button>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <label
                htmlFor="sfx-volume-slider"
                className="text-[11px] font-bold uppercase tracking-wider text-[#685d4e] w-14 shrink-0"
              >
                SFX
              </label>
              <input
                id="sfx-volume-slider"
                data-testid="sfx-volume-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(hud.sfxVolume * 100)}
                disabled={hud.muted}
                onChange={(e) => onSfxVolume(Number(e.target.value) / 100)}
                className="w-full accent-[#d96926] disabled:opacity-45 cursor-pointer"
              />
              <span className="font-mono text-xs font-bold text-[#1d2b3a] tabular-nums w-9 text-right shrink-0">
                {Math.round(hud.sfxVolume * 100)}%
              </span>
            </div>
          </div>

          {/* Adjustable Plow Width */}
          <div className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">
                  Plow Blade Width
                </h3>
                <p className="text-xs text-[#615749]">
                  {maxBlade > 1
                    ? 'Shrink to squeeze past traffic on tight lanes.'
                    : 'Upgrade Wide Plow Blade in Garage to unlock shrinking.'}
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#2d6a4f] tabular-nums whitespace-nowrap">
                {getBladeWidthMeters(activeBlade).toFixed(1)}m
              </span>
            </div>
            {maxBlade > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="settings-blade-shrink"
                  disabled={activeBlade <= 1}
                  onClick={() => onSetBladeLevel(activeBlade - 1)}
                  className="btn-alpine-secondary px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  − Narrower
                </button>
                <span className="font-mono text-xs font-bold text-[#1d2b3a] tabular-nums">
                  Lv {activeBlade} / {maxBlade}
                </span>
                <button
                  type="button"
                  data-testid="settings-blade-widen"
                  disabled={activeBlade >= maxBlade}
                  onClick={() => onSetBladeLevel(activeBlade + 1)}
                  className="btn-alpine-secondary px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  + Wider
                </button>
              </div>
            )}
          </div>
          {/* Shift Controls / Skip Level */}
          <div className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3.5 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">
                Shift Controls
              </h3>
              <p className="text-xs text-[#615749]">
                End Shift {hud.shift} early (graded as F, no bonus).
              </p>
            </div>
            <button
              type="button"
              data-testid="skip-level-btn"
              onClick={onSkipShift}
              className="btn-alpine-secondary px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap border-[#c83e2f]/45 text-[#8f2419] hover:bg-[#f7e3df]"
            >
              Skip to Shift {hud.shift + 1}
            </button>
          </div>
          <div
            data-testid="advanced-graphics-panel"
            className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">
                  Advanced Graphics
                </h3>
                <p className="text-xs text-[#615749] mt-1">
                  Resolution, lighting, shadows, time of day &amp; snow quality in one place.
                </p>
              </div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#2d6a4f] bg-[#e2f2e9] px-2 py-1 rounded border border-[#a9cdb7] shrink-0">
                {hud.highGraphics ? 'High' : 'Low-power'}
              </span>
            </div>

            <div className="mt-3 rounded-lg border border-[#d5c5ab] bg-[#fcf8ef] p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-[#1d2b3a] text-xs">High Graphics</h4>
                  <p className="text-xs text-[#615749] mt-1">
                    Emissive windows &amp; lamps, dynamic point lighting, 2048px shadows.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="high-graphics-toggle"
                  aria-pressed={hud.highGraphics}
                  onClick={() => onSetHighGraphics(!hud.highGraphics)}
                  className={hud.highGraphics ? 'px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer border bg-[#2d6a4f] text-white border-[#1f4d39]' : 'px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer border btn-alpine-secondary'}
                >
                  {hud.highGraphics ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-[#d5c5ab] bg-[#fcf8ef] p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-[#1d2b3a] text-xs">Internal Resolution</h4>
                  <p className="text-xs text-[#615749] mt-1">
                    Render scale for the 3D canvas. Auto keeps device defaults.
                  </p>
                </div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#2d6a4f] bg-[#e2f2e9] px-2 py-1 rounded border border-[#a9cdb7] shrink-0">
                  {hud.internalResolution > 0
                    ? `${Math.round(hud.internalResolution * 100)}%`
                    : 'Auto'}
                </span>
              </div>
              <div
                data-testid="internal-resolution-selector"
                className="mt-2 grid grid-cols-3 gap-1.5"
              >
                {INTERNAL_RESOLUTION_OPTIONS.map((option) => {
                  const selected = hud.internalResolution === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`Internal resolution ${option.label}`}
                      onClick={() => onSetInternalResolution(option.value)}
                      className={selected ? 'py-1.5 rounded-lg text-xs font-bold cursor-pointer border bg-[#2d6a4f] text-white border-[#1f4d39]' : 'py-1.5 rounded-lg text-xs font-bold cursor-pointer border btn-alpine-secondary'}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] font-semibold text-[#685d4e]">
                Auto preserves DPR 1 on mobile's low-power default.
              </p>
            </div>

            <div className="mt-3 rounded-lg border border-[#d5c5ab] bg-[#fcf8ef] p-3">
              <h4 className="font-bold text-[#1d2b3a] text-xs">Time of Day</h4>
              <p className="text-xs text-[#615749] mt-1">
                Force daytime, evening, or night — auto cycles naturally.
              </p>
              <div className="mt-2 flex gap-1.5">
                {(['auto', 'day', 'evening', 'night'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={hud.forcedTime === m}
                    onClick={() => onSetForcedTime(m)}
                    className={hud.forcedTime === m ? 'flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer border bg-[#2d6a4f] text-white border-[#1f4d39]' : 'flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer border btn-alpine-secondary'}
                  >
                    {m === 'auto' ? 'Auto' : m === 'evening' ? 'Evening' : m === 'day' ? 'Day' : 'Night'}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-[#d5c5ab] bg-[#fcf8ef] p-3">
              <h4 className="font-bold text-[#1d2b3a] text-xs">Snow Mode</h4>
              <p className="text-xs text-[#615749] mt-1">
                Ultra: individual grains, beading &amp; real deposition physics. Normal: basic gameplay.
              </p>
              <div className="mt-2 flex gap-1.5">
                {(['normal', 'ultra'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={hud.snowMode === m}
                    onClick={() => onSetSnowMode(m)}
                    className={hud.snowMode === m ? 'flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer border bg-[#2d6a4f] text-white border-[#1f4d39]' : 'flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer border btn-alpine-secondary'}
                  >
                    {m === 'normal' ? 'Normal' : 'Ultra Realistic'}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-3 text-[11px] font-semibold text-[#685d4e] text-center">
              Low-power default: High Graphics off + Normal snow + Auto resolution.
            </p>
          </div>
          <LevelSelector hud={hud} onLoadLevel={onLoadLevel} onRandomLevel={onRandomLevel} onGoToSeed={onGoToSeed} />
        </div>

        <p className="mt-4 text-center text-[11px] font-semibold text-[#685d4e]">
          H Horn · Q / [ ] Blade Width · M Mute · E Garage
        </p>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-alpine-primary px-6 py-2.5 rounded-xl font-bold text-sm cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
