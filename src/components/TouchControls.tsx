import type { InputState } from '../game/types';

interface TouchControlsProps {
  onInput: (key: keyof InputState, pressed: boolean) => void;
}

export function TouchControls({ onInput }: TouchControlsProps) {
  const bind = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onInput(key, true);
    },
    onPointerUp: () => onInput(key, false),
    onPointerLeave: () => onInput(key, false),
    onPointerCancel: () => onInput(key, false),
  });

  return (
    <div className="fixed bottom-4 inset-x-4 z-20 flex items-end justify-between pointer-events-none sm:hidden">
      {/* Steering pad */}
      <div className="flex gap-2 pointer-events-auto">
        <button
          type="button"
          aria-label="Steer Left"
          className="alpine-card w-14 h-14 rounded-xl font-bold text-xl text-[#1d2b3a] active:bg-[#e5dac6]"
          {...bind('left')}
        >
          ◀
        </button>
        <button
          type="button"
          aria-label="Steer Right"
          className="alpine-card w-14 h-14 rounded-xl font-bold text-xl text-[#1d2b3a] active:bg-[#e5dac6]"
          {...bind('right')}
        >
          ▶
        </button>
      </div>

      {/* Gas & Drift buttons */}
      <div className="flex gap-2 pointer-events-auto">
        <button
          type="button"
          aria-label="Drift"
          className="alpine-dark-panel text-[#ffca52] px-4 h-14 rounded-xl font-bold text-xs tracking-wide uppercase active:opacity-80"
          {...bind('drift')}
        >
          Drift
        </button>
        <button
          type="button"
          aria-label="Accelerate"
          className="btn-alpine-primary px-5 h-14 rounded-xl font-bold text-sm tracking-wide uppercase"
          {...bind('forward')}
        >
          Go
        </button>
      </div>
    </div>
  );
}
