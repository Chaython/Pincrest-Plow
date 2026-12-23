import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onCycleBladeWidth: (delta: number) => void;
  onRotateCamera: (deltaRad: number) => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

export function GameHud({
  hud,
  onOpenShop,
  onOpenSettings,
  onCycleBladeWidth,
  onRotateCamera,
  onToggleMute,
  onTogglePause,
  onRestart,
}: GameHudProps) {
  const laneRatio = hud.lanesTotal > 0 ? hud.lanesCleared / hud.lanesTotal : 0;
  const hpColor =
    hud.truckHp >= 65 ? 'bg-[#2d6a4f]' : hud.truckHp >= 35 ? 'bg-[#d9821e]' : 'bg-[#c83e2f]';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top perimeter row */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-left: Shift, Dual-Lane Progress, Weather Pattern & Time of Day */}
        <div className="alpine-card rounded-xl px-2.5 py-2 sm:px-4 sm:py-3 min-w-[144px] sm:min-w-[248px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#665b4c] whitespace-nowrap">
              Shift {hud.shift}
              <span className="hidden sm:inline"> · {hud.timeOfDayLabel}</span>
            </span>
            <span
              data-testid="lanes-status"
              className="font-mono text-[10px] sm:text-xs font-bold text-[#2d6a4f] tabular-nums whitespace-nowrap"
            >
              {hud.lanesCleared}/{hud.lanesTotal}
              <span className="hidden sm:inline"> lanes</span>
              {hud.lotsTotal > 0 && (
                <span className="ml-1.5 text-[#1f7a8c]">
                  · {hud.lotsCleared}/{hud.lotsTotal}
                  <span className="sm:hidden">L</span>
                  <span className="hidden sm:inline"> lot</span>
                </span>
              )}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 sm:gap-2 mt-0.5">
            <span
              data-testid="cleared-pct"
              className="font-display text-xl sm:text-3xl font-extrabold text-[#1d2b3a] leading-none tabular-nums"
            >
              {hud.clearedPct}%
            </span>
            <span className="text-[10px] sm:text-xs font-semibold text-[#5a6672] truncate">
              {hud.snowPatternName}
            </span>
          </div>
          <div className="mt-1.5 sm:mt-2 h-2 sm:h-2.5 w-full rounded-md bg-[#ddd3c1] overflow-hidden border border-[#c5b79f]">
            <div
              className="h-full bg-[#2d6a4f] transition-transform duration-150 origin-left"
              style={{ transform: `scaleX(${Math.max(0.01, laneRatio)})` }}
            />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-semibold text-[#685d4e] tabular-nums">
            <span
              data-testid="wind-status"
              className="inline-flex items-center gap-1 whitespace-nowrap"
              title={`Wind blowing toward ${hud.windDirLabel} at ${hud.windSpeedMps.toFixed(1)} m/s`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-3 h-3 shrink-0 text-[#1f7a8c]"
                style={{ transform: `rotate(${Math.round(hud.windDirDeg)}deg)` }}
                aria-hidden="true"
              >
                <path d="M12 3 L18 19 L12 15.8 L6 19 Z" fill="currentColor" />
              </svg>
              Wind {hud.windDirLabel} {hud.windSpeedMps.toFixed(1)} m/s
            </span>
            <span className="hidden sm:inline whitespace-nowrap">
              {hud.mapSizeLabel} · Score {hud.score.toLocaleString()}
            </span>
          </div>
          <div className="mt-0.5 hidden sm:flex justify-between gap-2 text-[10px] font-semibold text-[#7a6b54] tabular-nums">
            <span>{hud.densityLabel}</span>
            <span title="Road snow accumulation rate">
              Snowfall +{(hud.snowfallRate * 100).toFixed(2)}%/s
            </span>
          </div>
        </div>

        {/* Top-right: Coins + Utility icon buttons + Damage fines */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto shrink-0">
          <div className="flex items-center gap-1 sm:gap-2">
            <div className="alpine-card rounded-xl px-2 py-1.5 sm:px-3 sm:py-2 flex items-center gap-1 sm:gap-1.5">
              <svg viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" fill="#f0b429" stroke="#8a5a06" strokeWidth="2" />
                <circle cx="12" cy="12" r="6" fill="#ffd966" stroke="#c88711" strokeWidth="1" />
                <path d="M12 7.5 L13.4 10.7 L16.8 11.1 L14.2 13.4 L14.9 16.7 L12 14.9 L9.1 16.7 L9.8 13.4 L7.2 11.1 L10.6 10.7 Z" fill="#9e6305" />
              </svg>
              <span
                data-testid="coin-count"
                className="font-mono text-sm sm:text-lg font-bold text-[#1d2b3a] tabular-nums leading-none"
              >
                {hud.coins.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenShop();
              }}
              className="btn-alpine-secondary rounded-xl px-2 py-1.5 sm:px-3 sm:py-2 font-bold text-xs sm:text-sm flex items-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap"
              aria-label="Open Garage Shop"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
              <span className="hidden sm:inline">Shop</span>
              <span className="hidden sm:inline font-mono text-[10px] opacity-70">[E]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="open-settings-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              className="btn-alpine-secondary w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center cursor-pointer"
              aria-label="Open Settings"
              title="Settings"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="btn-alpine-secondary w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center cursor-pointer"
              aria-label={hud.muted ? 'Unmute Sound' : 'Mute Sound'}
              title={hud.muted ? 'Unmute [M]' : 'Mute [M]'}
            >
              {hud.muted ? (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="btn-alpine-secondary w-9 h-9 rounded-xl hidden sm:flex items-center justify-center cursor-pointer"
              aria-label="Restart Shift"
              title="Restart Shift [R]"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              className="btn-alpine-secondary w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center cursor-pointer"
              aria-label="Pause Game"
              title="Pause [P / Esc]"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </button>
          </div>
          {hud.finesTotal > 0 && (
            <div
              data-testid="damage-fines"
              className="bg-[#8f2419]/92 text-[#fff4ea] border border-[#e07b67] rounded-lg px-2.5 py-1 text-[11px] font-bold tabular-nums"
            >
              Damage Fines -{hud.finesTotal} · {hud.itemsDamaged} hit
            </div>
          )}
        </div>
      </div>

      {/* Transient toast banner top-center (non-blocking) */}
      {hud.toastText && (
        <div className="fixed top-[5.75rem] sm:top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div
            className={`px-4 py-1.5 rounded-lg text-sm font-bold tracking-wide whitespace-nowrap border ${
              hud.toastTone === 'danger'
                ? 'bg-[#992418]/95 text-[#fff6eb] border-[#f2957e]'
                : 'alpine-dark-panel text-[#fff4da]'
            }`}
          >
            {hud.toastText}
          </div>
        </div>
      )}

      {/* Bottom perimeter row */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-left: Speed, Boost, Plow HP & Drift Combo */}
        <div className="flex flex-col gap-2 items-start">
          {(hud.comboPoints > 0 || hud.comboMultiplier > 1) && (
            <div
              data-testid="drift-combo"
              className="alpine-dark-panel rounded-xl px-3.5 py-2 border-[#f4b63e]"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-2xl font-extrabold text-[#ffca52] leading-none tabular-nums">
                  ×{hud.comboMultiplier}
                </span>
                <span className="font-mono text-sm font-bold text-[#fff8e8] tabular-nums">
                  Drift +{hud.comboPoints}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-32 rounded bg-[#364759] overflow-hidden">
                <div
                  className="h-full bg-[#ffca52] origin-left"
                  style={{ transform: `scaleX(${Math.max(0.01, hud.comboTimerPct / 100)})` }}
                />
              </div>
            </div>
          )}

          <div className="alpine-card rounded-xl px-3.5 py-2 hidden sm:flex items-center gap-3">
            <div className="leading-none">
              <div className="font-mono text-xl font-bold text-[#1d2b3a] tabular-nums">
                {hud.speedKmh}
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e614f]">
                km/h
              </div>
            </div>
            <div className="w-24">
              <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#6e614f] mb-1">
                <span>Boost</span>
                <span className="tabular-nums">{hud.boostPct}%</span>
              </div>
              <div className="h-2 w-full rounded bg-[#ddd3c1] overflow-hidden">
                <div
                  className="h-full bg-[#d96926] origin-left"
                  style={{ transform: `scaleX(${Math.max(0.01, hud.boostPct / 100)})` }}
                />
              </div>
            </div>
            <div className="w-24">
              <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#6e614f] mb-1">
                <span>Plow</span>
                <span data-testid="plow-hp" className="tabular-nums">{hud.truckHp}%</span>
              </div>
              <div className="h-2 w-full rounded bg-[#ddd3c1] overflow-hidden">
                <div
                  className={`h-full ${hpColor} origin-left`}
                  style={{ transform: `scaleX(${Math.max(0.01, hud.truckHp / 100)})` }}
                />
              </div>
            </div>
            {hud.upgrades.blade > 1 && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-blade-toggle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleBladeWidth(-1);
                }}
                className="pointer-events-auto border-l border-[#d4c4aa] pl-3 text-left cursor-pointer hover:opacity-80"
                title="Cycle blade width [Q]"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e614f]">
                  Blade [Q]
                </div>
                <div className="font-mono text-sm font-bold text-[#2d6a4f] tabular-nums leading-tight">
                  {hud.bladeWidthMeters.toFixed(1)}m
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Bottom-center contextual garage prompt */}
        {hud.nearGarage && (
          <div className="hidden sm:block pointer-events-auto">
            <button
              type="button"
              onClick={onOpenShop}
              className="alpine-dark-panel text-[#fff4da] px-4 py-2 rounded-xl font-bold text-sm cursor-pointer hover:bg-[#23364b] transition-colors"
            >
              {hud.truckHp < 100
                ? 'Timberline Garage · Press E for Repairs & Upgrades'
                : 'Timberline Garage · Press E for Upgrades'}
            </button>
          </div>
        )}

        {/* Bottom-right camera orbit buttons + compact key reminder */}
        <div className="hidden sm:flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            data-testid="cam-rotate-left"
            onClick={(e) => {
              e.currentTarget.blur();
              onRotateCamera(-Math.PI * 0.25);
            }}
            className="btn-alpine-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
            aria-label="Rotate Camera Left"
            title="Rotate Left [Z]"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="cam-rotate-right"
            onClick={(e) => {
              e.currentTarget.blur();
              onRotateCamera(Math.PI * 0.25);
            }}
            className="btn-alpine-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
            aria-label="Rotate Camera Right"
            title="Rotate Right [C]"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
          <div className="hidden lg:block text-xs font-semibold text-[#1e2f40] bg-[#f8f2e4]/85 px-3 py-1.5 rounded-lg border border-[#d4c4aa]">
            WASD Drive · Space Drift · H Horn · Z/C Cam{hud.upgrades.blade > 1 ? ' · Q Blade' : ''}
          </div>
        </div>
      </div>
    </div>
  );
}
