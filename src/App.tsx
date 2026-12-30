import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { SettingsModal } from './components/SettingsModal';
import { ShopModal } from './components/ShopModal';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import {
  DEFAULT_PAINT_COLORS,
  DEFAULT_UNLOCKED_PAINTS,
  DEFAULT_UPGRADES,
  getShiftConfig,
  getSnowVisualState,
  sampleWind,
} from './game/config';
import { SnowPlowEngine } from './game/engine';
import type {
  HudSnapshot,
  InputState,
  PaintZone,
  UpgradeKey,
  VehicleType,
} from './game/types';

const INITIAL_SHIFT_CFG = getShiftConfig(1);
const INITIAL_WIND = sampleWind(INITIAL_SHIFT_CFG.pattern, 0);
const INITIAL_SNOW_VISUAL = getSnowVisualState(
  INITIAL_SHIFT_CFG.snowfallRate,
  INITIAL_SHIFT_CFG.pattern,
);

const INITIAL_HUD: HudSnapshot = {
  mode: 'title',
  shift: 1,
  targetPct: 72,
  targetLanePct: 70,
  clearedPct: 0,
  lanesCleared: 0,
  lanesTotal: 12,
  roadsCleared: 0,
  roadsTotal: 6,
  lotsCleared: 0,
  lotsTotal: 0,
  coins: 0,
  truckHp: 100,
  repairCost: 0,
  finesTotal: 0,
  itemsDamaged: 0,
  carsPushed: 0,
  score: 0,
  bestScore: 0,
  speedKmh: 0,
  boostPct: 100,
  drifting: false,
  comboPoints: 0,
  comboMultiplier: 1,
  comboTimerPct: 0,
  lastBankedBonus: 0,
  lastBankedSeq: 0,
  nearGarage: false,
  elapsedSec: 0,
  upgrades: { ...DEFAULT_UPGRADES },
  activeBladeLevel: 1,
  bladeWidthMeters: 2.6,
  livery: 'cranberry',
  selectedVehicle: 'pickup',
  unlockedVehicles: ['pickup'],
  paintColors: { ...DEFAULT_PAINT_COLORS },
  unlockedPaints: {
    primary: [...DEFAULT_UNLOCKED_PAINTS.primary],
    secondary: [...DEFAULT_UNLOCKED_PAINTS.secondary],
    trim: [...DEFAULT_UNLOCKED_PAINTS.trim],
    window: [...DEFAULT_UNLOCKED_PAINTS.window],
    plow: [...DEFAULT_UNLOCKED_PAINTS.plow],
    rim: [...DEFAULT_UNLOCKED_PAINTS.rim],
  },
  shiftGrades: {},
  highestShift: 1,
  highGraphics: false,
  internalResolution: 0,
  forcedTime: 'auto',
  snowMode: 'normal',
  seedPhrase: 'Frostbite Harbor · Level 1',
  savedLevels: [],
  leaderboard: [],
  mapSizeLabel: 'Standard',
  densityLabel: 'Steady Morning',
  muted: false,
  musicEnabled: true,
  musicVolume: 0.38,
  musicTrackIndex: 0,
  musicTrackTitle: 'Porchlight in December',
  musicTrackCount: 4,
  musicPlaying: false,
  musicCurrentTime: 0,
  musicDuration: 0,
  sfxVolume: 0.85,
  timeOfDayLabel: 'Morning',
  timeOfDay: 0.27,
  snowPatternName: INITIAL_SHIFT_CFG.pattern.name,
  snowPatternStyle: INITIAL_SHIFT_CFG.pattern.animStyle,
  windDirDeg: Math.round(INITIAL_WIND.dirDeg),
  windSpeedMps: Number(INITIAL_WIND.speedMps.toFixed(1)),
  windDirLabel: INITIAL_WIND.dirLabel,
  windX: Number(INITIAL_WIND.x.toFixed(2)),
  windZ: Number(INITIAL_WIND.z.toFixed(2)),
  snowfallRate: Number(INITIAL_SHIFT_CFG.snowfallRate.toFixed(5)),
  snowfallIntensity: Number(INITIAL_SNOW_VISUAL.intensity.toFixed(2)),
  shiftSummary: null,
  toastText: '',
  toastTone: 'info',
  toastSeq: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnowPlowEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new SnowPlowEngine(el, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleBuy = (key: UpgradeKey) => {
    engineRef.current?.buyUpgrade(key);
  };

  const handleVehicle = (type: VehicleType) => {
    engineRef.current?.buyOrSelectVehicle(type);
  };

  const handlePaint = (zone: PaintZone, hex: string) => {
    engineRef.current?.buyOrSelectPaint(zone, hex);
  };

  const handleTouch = (key: keyof InputState, pressed: boolean) => {
    engineRef.current?.setTouchInput(key, pressed);
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#cfe1f0]">
      {/* Isolated Three.js WebGL mount container */}
      <div
        ref={mountRef}
        data-testid="game-canvas"
        className="w-full h-full"
      />

      {hud.mode === 'title' && (
        <TitleScreen
          bestScore={hud.bestScore}
          coins={hud.coins}
          onStart={() => engineRef.current?.startGame()}
        />
      )}

      {(hud.mode === 'playing' || hud.mode === 'paused' || hud.mode === 'shop' || hud.mode === 'settings' || hud.mode === 'shiftclear') && (
        <GameHud
          hud={hud}
          onOpenShop={() => engineRef.current?.openShop()}
          onOpenSettings={() => engineRef.current?.openSettings()}
          onCycleBladeWidth={(delta) => engineRef.current?.cycleBladeWidth(delta)}
          onRotateCamera={(deltaRad) => engineRef.current?.rotateCamera(deltaRad)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.restartShift(hud.shift)}
        />
      )}

      {hud.mode === 'playing' && <TouchControls onInput={handleTouch} />}

      {hud.mode === 'shop' && (
        <ShopModal
          coins={hud.coins}
          truckHp={hud.truckHp}
          repairCost={hud.repairCost}
          upgrades={hud.upgrades}
          activeBladeLevel={hud.activeBladeLevel}
          selectedVehicle={hud.selectedVehicle}
          unlockedVehicles={hud.unlockedVehicles}
          paintColors={hud.paintColors}
          unlockedPaints={hud.unlockedPaints}
          onBuyUpgrade={handleBuy}
          onSetBladeLevel={(lvl) => engineRef.current?.setActiveBladeLevel(lvl)}
          onRepairTruck={() => engineRef.current?.repairTruck()}
          onSelectVehicle={handleVehicle}
          onSelectPaint={handlePaint}
          onClose={() => engineRef.current?.closeShop()}
        />
      )}

      {hud.mode === 'settings' && (
        <SettingsModal
          hud={hud}
          onToggleMusic={(enabled) => engineRef.current?.setMusicEnabled(enabled)}
          onMusicVolume={(vol) => engineRef.current?.setMusicVolume(vol)}
          onPrevTrack={() => engineRef.current?.prevMusicTrack()}
          onNextTrack={() => engineRef.current?.nextMusicTrack()}
          onReplayTrack={() => engineRef.current?.replayMusicTrack()}
          onSelectTrack={(idx) => engineRef.current?.selectMusicTrack(idx)}
          onSeekMusic={(frac) => engineRef.current?.seekMusic(frac)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSfxVolume={(vol) => engineRef.current?.setSfxVolume(vol)}
          onSetBladeLevel={(lvl) => engineRef.current?.setActiveBladeLevel(lvl)}
          onSkipShift={() => engineRef.current?.skipShift()}
          onSetHighGraphics={(on) => engineRef.current?.setHighGraphics(on)}
          onSetInternalResolution={(scale) => engineRef.current?.setInternalResolution(scale)}
          onSetForcedTime={(m) => engineRef.current?.setForcedTime(m)}
          onSetSnowMode={(m) => engineRef.current?.setSnowMode(m)}
          onLoadLevel={(n) => engineRef.current?.loadLevel(n)}
          onRandomLevel={() => engineRef.current?.randomLevel()}
          onGoToSeed={(p) => engineRef.current?.goToSeed(p)}
          onClose={() => engineRef.current?.closeSettings()}
        />
      )}

      {(hud.mode === 'paused' || hud.mode === 'shiftclear') && (
        <StatusModal
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.restartShift(hud.shift)}
          onNextShift={() => engineRef.current?.nextShift()}
          onOpenShop={() => engineRef.current?.openShop()}
          onOpenSettings={() => engineRef.current?.openSettings()}
          onTitle={() => engineRef.current?.returnToTitle()}
          onLoadLevel={(n) => engineRef.current?.loadLevel(n)}
          onRandomLevel={() => engineRef.current?.randomLevel()}
          onGoToSeed={(p) => engineRef.current?.goToSeed(p)}
        />
      )}
    </main>
  );
}
