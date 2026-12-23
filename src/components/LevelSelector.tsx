import { useState } from 'react';
import type { HudSnapshot } from '../game/types';

interface LevelSelectorProps {
  hud: HudSnapshot;
  onLoadLevel: (shift: number) => void;
  onRandomLevel: () => void;
  onGoToSeed: (phrase: string) => void;
}

const gradeColor: Record<string, string> = {
  S: 'text-[#b56b00] border-[#d99116] bg-[#fff3cf]',
  A: 'text-[#1d6344] border-[#2d6a4f] bg-[#e2f2e9]',
  B: 'text-[#1c5c75] border-[#237596] bg-[#e1f1f7]',
  C: 'text-[#8c5a18] border-[#c4832b] bg-[#faedd8]',
  D: 'text-[#9e471a] border-[#c9602a] bg-[#fae5d8]',
  F: 'text-[#9c1d13] border-[#c83e2f] bg-[#fae0dd]',
};

export function LevelSelector({ hud, onLoadLevel, onRandomLevel, onGoToSeed }: LevelSelectorProps) {
  const [seedInput, setSeedInput] = useState('');
  const [copied, setCopied] = useState(false);
  const maxUnlocked = Math.max(1, Math.min(99, hud.highestShift || 1));
  const saved = new Map(hud.savedLevels.map((l) => [l.shift, l]));

  const copySeed = async () => {
    try {
      await navigator.clipboard.writeText(hud.seedPhrase);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable */ }
  };

  return (
    <div className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3.5">
      <h3 className="font-display text-base font-extrabold text-[#1d2b3a]">Levels &amp; Seed</h3>
      <p className="text-xs text-[#5c5347] mt-1">
        Every level is generated from its seed phrase — replay any saved level to get the same town.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <span className="font-mono text-xs font-bold text-[#1d2b3a] bg-[#fbf6ea] border border-[#d5c5ab] rounded-lg px-2.5 py-1.5 flex-1 truncate">
          {hud.seedPhrase}
        </span>
        <button type="button" onClick={copySeed} className="btn-alpine-secondary px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer shrink-0">
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <div className="mt-3 grid grid-cols-6 gap-1.5">
        {Array.from({ length: maxUnlocked }, (_, i) => i + 1).map((n) => {
          const grade = hud.shiftGrades[n];
          const isSaved = saved.has(n);
          return (
            <button
              key={n}
              type="button"
              onClick={() => onLoadLevel(n)}
              title={isSaved ? hud.seedPhrase : undefined}
              className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                n === hud.shift
                  ? 'bg-[#2d6a4f] text-white border-[#1f4d39]'
                  : 'bg-[#fbf6ea] text-[#1d2b3a] border-[#d5c5ab] hover:bg-[#e8dcc4]'
              }`}
            >
              L{n}
              {grade && <span className={`ml-1 px-1 rounded border text-[10px] ${gradeColor[grade] ?? ''}`}>{grade}</span>}
            </button>
          );
        })}
        <button type="button" onClick={onRandomLevel} className="col-span-2 py-1.5 rounded-lg text-xs font-bold bg-[#e8a13a] text-[#1d2b3a] border border-[#c4832b] cursor-pointer hover:bg-[#d99116]">
          🎲 Random
        </button>
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => { e.preventDefault(); if (seedInput.trim()) onGoToSeed(seedInput.trim()); }}
      >
        <input
          value={seedInput}
          onChange={(e) => setSeedInput(e.target.value)}
          placeholder="Seed phrase or level…"
          className="flex-1 min-w-0 rounded-lg border border-[#d5c5ab] bg-[#fbf6ea] px-2.5 py-1.5 text-xs text-[#1d2b3a] placeholder:text-[#8a7d68] outline-none focus:border-[#2d6a4f]"
        />
        <button type="submit" className="btn-alpine-primary px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer shrink-0">Go</button>
      </form>
      <h4 className="font-display text-sm font-extrabold text-[#1d2b3a] mt-4">Leaderboard</h4>
      {hud.leaderboard.length === 0 ? (
        <p className="text-xs text-[#5c5347] mt-1">No levels cleared yet — finish a shift to rank it.</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {hud.leaderboard.map((e, idx) => (
            <li key={e.shift} className="flex items-center gap-2 text-xs">
              <span className="font-bold text-[#5c5347] w-5">{idx + 1}.</span>
              <span className={`px-1.5 py-0.5 rounded border font-bold ${gradeColor[e.grade] ?? ''}`}>{e.grade}</span>
              <button type="button" onClick={() => onLoadLevel(e.shift)} className="font-mono font-semibold text-[#1d2b3a] hover:underline cursor-pointer truncate flex-1 text-left">
                {e.seedPhrase}
              </button>
              <span className="tabular-nums text-[#5c5347] shrink-0">{e.bestScore.toLocaleString()} pts</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
