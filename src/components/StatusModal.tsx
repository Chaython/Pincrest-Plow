import type { HudSnapshot, ShiftGrade } from '../game/types';
import { LevelSelector } from './LevelSelector';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onNextShift: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onTitle: () => void;
  onLoadLevel: (shift: number) => void;
  onRandomLevel: () => void;
  onGoToSeed: (phrase: string) => void;
}

function gradeBadgeClasses(grade: ShiftGrade): string {
  switch (grade) {
    case 'S':
      return 'text-[#b56b00] border-[#d99116] bg-[#fff3cf]';
    case 'A':
      return 'text-[#1d6344] border-[#2d6a4f] bg-[#e2f2e9]';
    case 'B':
      return 'text-[#1c5c75] border-[#237596] bg-[#e1f1f7]';
    case 'C':
      return 'text-[#8c5a18] border-[#c4832b] bg-[#faedd8]';
    case 'D':
      return 'text-[#9e471a] border-[#c9602a] bg-[#fae5d8]';
    case 'F':
    default:
      return 'text-[#9c1d13] border-[#c83e2f] bg-[#fae0dd]';
  }
}

export function StatusModal({
  hud,
  onResume,
  onRestart,
  onNextShift,
  onOpenShop,
  onOpenSettings,
  onTitle,
  onLoadLevel,
  onRandomLevel,
  onGoToSeed,
}: StatusModalProps) {
  if (hud.mode === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#101c28]/55"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
      >
        <div className="alpine-card w-full max-w-sm rounded-2xl p-6 text-center">
          <h2 id="pause-title" className="font-display text-3xl font-extrabold text-[#1d2b3a]">
            Paused
          </h2>
          <p className="text-sm text-[#5c5347] mt-1 tabular-nums">
            Shift {hud.shift} · {hud.clearedPct}% cleared · {hud.coins.toLocaleString()}c
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="btn-alpine-primary py-3 rounded-xl font-bold text-base cursor-pointer"
            >
              Resume Driving
            </button>
            <button
              type="button"
              onClick={onOpenShop}
              className="btn-alpine-secondary py-2.5 rounded-xl font-bold text-sm cursor-pointer"
            >
              Open Garage Shop
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="btn-alpine-secondary py-2.5 rounded-xl font-bold text-sm cursor-pointer"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="btn-alpine-secondary py-2.5 rounded-xl font-bold text-sm cursor-pointer"
            >
              Restart Shift
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="text-xs font-bold text-[#615749] hover:text-[#1d2b3a] py-2 cursor-pointer"
            >
            Back to Title
            </button>
            <div className="mt-4 text-left">
              <LevelSelector hud={hud} onLoadLevel={onLoadLevel} onRandomLevel={onRandomLevel} onGoToSeed={onGoToSeed} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hud.mode === 'shiftclear' && hud.shiftSummary) {
    const s = hud.shiftSummary;

    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-[#101c28]/60"
        role="dialog"
        aria-modal="true"
        aria-labelledby="clear-title"
      >
        {/* Cozy Pinecrest Municipal Grading Paper / Inspection Sheet */}
        <div className="relative w-full max-w-lg rounded-2xl bg-[#fbf6ea] border-2 border-[#cbb99b] shadow-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto">
          {/* Paper header bar */}
          <div className="flex items-start justify-between gap-4 border-b-2 border-[#d9c8ae] pb-3.5">
            <div>
              <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#7a6b54]">
                Pinecrest Dept. of Snow &amp; Roads
              </p>
              <h2
                id="clear-title"
                className="font-display text-2xl sm:text-3xl font-extrabold text-[#1d2b3a] leading-tight mt-0.5"
              >
                Shift {s.shift} Report Card
              </h2>
              <p className="text-xs font-semibold text-[#5e5445] mt-1">
                {s.archetypeName} · {s.snowPatternName} · {s.densityLabel}
              </p>
            </div>

            {/* Tilted letter grade stamp */}
            <div
              data-testid="shift-grade-stamp"
              className={`shrink-0 w-16 h-16 sm:w-20 sm:h-20 rounded-xl border-4 flex flex-col items-center justify-center -rotate-6 shadow-sm ${gradeBadgeClasses(s.overallGrade)}`}
            >
              <span className="font-display text-3xl sm:text-4xl font-black leading-none">
                {s.overallGrade}
              </span>
              <span className="font-mono text-[10px] font-bold tracking-wider mt-0.5">
                {s.overallScore}/100
              </span>
            </div>
          </div>

          {/* Ruled inspection sheet metrics */}
          <div className="mt-3 divide-y divide-[#e2d5bf] border border-[#ddd0b9] rounded-xl bg-[#fffcf4] overflow-hidden">
            {s.metrics.map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#1d2b3a] text-sm leading-snug">
                    {m.label}
                  </div>
                  <div className="text-[11px] text-[#6b5f4f] truncate">
                    {m.note}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-xs font-bold text-[#2b3a4a] tabular-nums">
                    {m.value}
                  </span>
                  <span
                    className={`w-7 h-7 rounded-md border-2 font-display text-sm font-black flex items-center justify-center ${gradeBadgeClasses(m.grade)}`}
                  >
                    {m.grade}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Supervisor dispatch note & payout */}
          <div className="mt-3.5 rounded-xl bg-[#f1e9d8] border border-[#d6c5aa] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs italic font-medium text-[#463d32] leading-snug">
              “{s.supervisorNote}”
            </p>
            <div className="text-right shrink-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#756752]">
                Bonus
              </div>
              <div className="font-mono text-base font-extrabold text-[#a66208] tabular-nums">
                +{s.shiftBonusCoins}c
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              data-start="true"
              onClick={onNextShift}
              className="btn-alpine-primary py-2.5 rounded-xl font-bold text-base cursor-pointer"
            >
              Start Shift {s.shift + 1}
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onOpenShop}
                className="btn-alpine-secondary py-2 rounded-xl font-bold text-sm cursor-pointer"
              >
                Garage Shop
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="btn-alpine-secondary py-2 rounded-xl font-bold text-sm cursor-pointer"
              >
                Replay Shift
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
