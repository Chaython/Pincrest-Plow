interface TitleScreenProps {
  bestScore: number;
  coins: number;
  onStart: () => void;
}

export function TitleScreen({ bestScore, coins, onStart }: TitleScreenProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 pointer-events-none"
      aria-label="Pinecrest Plow Title Screen"
    >
      {/* Asymmetric upper-left lockup leaving the live sunlit town center open */}
      <div className="max-w-md pointer-events-auto">
        <div
          className="inline-block"
          role="img"
          aria-label="Pinecrest Plow"
        >
          <svg
            viewBox="0 0 420 148"
            className="w-[300px] sm:w-[390px] h-auto drop-shadow-[0_10px_22px_rgba(18,32,48,0.28)]"
          >
            {/* Alpine wooden-trimmed enamel crest */}
            <path
              d="M24 22 L396 22 L408 38 L408 112 L394 128 L26 128 L12 112 L12 38 Z"
              fill="#f8f2e4"
              stroke="#243547"
              strokeWidth="6"
            />
            <path
              d="M32 31 L388 31 L398 42 L398 108 L386 119 L34 119 L22 108 L22 42 Z"
              fill="none"
              stroke="#c83e2f"
              strokeWidth="3"
            />
            {/* Pine silhouette accent peaks */}
            <polygon points="48,66 62,40 76,66" fill="#2d6a4f" />
            <polygon points="62,40 55,53 69,53" fill="#eef5fb" />
            <polygon points="344,66 358,40 372,66" fill="#2d6a4f" />
            <polygon points="358,40 351,53 365,53" fill="#eef5fb" />
            {/* Main display title */}
            <text
              x="210"
              y="72"
              textAnchor="middle"
              fill="#1d2b3a"
              fontFamily="Fraunces, Georgia, serif"
              fontWeight="800"
              fontSize="44"
              letterSpacing="1"
            >
              Pinecrest
            </text>
            {/* Crimson plow blade ribbon */}
            <path d="M126 84 L294 84 L286 112 L134 112 Z" fill="#c83e2f" />
            <text
              x="210"
              y="104"
              textAnchor="middle"
              fill="#fff8ea"
              fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
              fontWeight="800"
              fontSize="19"
              letterSpacing="6"
            >
              PLOW
            </text>
          </svg>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="btn-alpine-primary px-9 py-3.5 rounded-xl font-bold text-lg tracking-wide cursor-pointer whitespace-nowrap"
          >
            Start Shift
          </button>

          {(bestScore > 0 || coins > 0) && (
            <div className="text-sm font-semibold text-[#1e2f40] flex items-center gap-2 bg-[#f8f2e4]/90 px-3.5 py-2 rounded-lg border border-[#d4c4aa]">
              {bestScore > 0 && (
                <span className="tabular-nums">Best {bestScore.toLocaleString()}</span>
              )}
              {bestScore > 0 && coins > 0 && <span aria-hidden="true">·</span>}
              {coins > 0 && (
                <span className="tabular-nums text-[#a66208]">{coins.toLocaleString()} coins</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Single flat borderless control-hint line */}
      <div className="flex justify-center">
        <p className="text-xs sm:text-sm font-semibold text-[#1e2f40] bg-[#f8f2e4]/85 px-4 py-1.5 rounded-lg border border-[#d4c4aa]/80 tracking-wide">
          WASD / Arrows Drive · Space Drift · Shift Boost · E Shop · Esc Pause
        </p>
      </div>
    </div>
  );
}
