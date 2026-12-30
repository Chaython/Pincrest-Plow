import type {
  LiveryId,
  PaintZone,
  SaveData,
  ShiftGrade,
  SnowPatternAnimStyle,
  SnowPatternId,
  UpgradeKey,
  UpgradeLevels,
  VehicleColors,
  VehicleType,
} from './types';

export interface MusicTrackDef {
  id: string;
  title: string;
  url: string;
}

// Prefix track URLs with Vite's base URL so the soundtrack resolves both on
// the dev server ("/") and on the GitHub Pages project site
// ("/Pincrest-Plow/"). Outside Vite (e.g. node test runs) BASE_URL is
// undefined and we fall back to the site root.
const MUSIC_BASE = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

export const MUSIC_TRACKS: MusicTrackDef[] = [
  {
    id: 'porchlight',
    title: 'Porchlight in December',
    url: `${MUSIC_BASE}assets/music/Porchlight_in_December.mp3`,
  },
  {
    id: 'snowplow_am',
    title: 'Snowplow at AM',
    url: `${MUSIC_BASE}assets/music/Snowplow_at_AM.mp3`,
  },
  {
    id: 'firelight_frost',
    title: 'Firelight & Frost',
    url: `${MUSIC_BASE}assets/music/Firelight_and_Frost.mp3`,
  },
  {
    id: 'midnight_hearth',
    title: 'Midnight at the Hearth',
    url: `${MUSIC_BASE}assets/music/Midnight_At_The_Hearth.mp3`,
  },
];

export const WORLD_HALF = 28; // default Shift 1 world half (dynamic per shift in TownLayout)
export const WORLD_SIZE = WORLD_HALF * 2;
export const SNOW_GRID_RES = 76; // default 76x76 cells (~0.74m per cell)
/** Larger worlds get finer grids: ~0.83 m cells, clamped 76–160. */
export function snowResForWorldHalf(half: number): number {
  return Math.max(76, Math.min(160, Math.round(half * 2.4)));
}
export const TRUCK_RADIUS = 1.25;
export const GARAGE_ZONE = { x: 15.5, z: -15.5, radius: 5.2 };

export const SAVE_STORAGE_KEY = 'pinecrest_plow_save_v1';

export interface UpgradeDef {
  key: UpgradeKey;
  name: string;
  role: string;
  maxLevel: number;
  costs: number[];
  statLabel: (level: number) => string;
}

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    key: 'blade',
    name: 'Wide Plow Blade',
    role: 'Sweeps wider snow swaths each pass',
    maxLevel: 4,
    costs: [0, 80, 190, 340],
    statLabel: (lvl) => `${getBladeWidthMeters(lvl).toFixed(1)}m`,
  },
  {
    key: 'engine',
    name: 'Turbo Engine',
    role: 'Higher top speed and boost charge',
    maxLevel: 4,
    costs: [0, 75, 175, 320],
    statLabel: (lvl) => `+${(lvl - 1) * 18}%`,
  },
  {
    key: 'tires',
    name: 'Drift Tires',
    role: 'Longer combos and tighter slide control',
    maxLevel: 4,
    costs: [0, 65, 160, 290],
    statLabel: (lvl) => `×${(1 + (lvl - 1) * 0.25).toFixed(2)}`,
  },
  {
    key: 'heater',
    name: 'Heated Edge',
    role: 'Melts packed drifts for extra coins',
    maxLevel: 3,
    costs: [0, 120, 260],
    statLabel: (lvl) => `+${(lvl - 1) * 50}%`,
  },
  {
    key: 'charm',
    name: 'Trail Bell Charm',
    role: 'Wider pickup pull and richer bonuses',
    maxLevel: 3,
    costs: [0, 90, 220],
    statLabel: (lvl) => `${(2.1 + (lvl - 1) * 0.9).toFixed(1)}m`,
  },
];

export interface VehicleDef {
  id: VehicleType;
  name: string;
  tagline: string;
  cost: number;
  speedMult: number;
  turnMult: number;
  bladeMult: number;
  radius: number;
  bladeOffset: number;
  hpResist: number;
}

export const VEHICLE_DEFS: VehicleDef[] = [
  {
    id: 'pickup',
    name: 'Timberline Pickup',
    tagline: 'Balanced classic village plow truck.',
    cost: 0,
    speedMult: 1.0,
    turnMult: 1.0,
    bladeMult: 1.0,
    radius: 1.25,
    bladeOffset: 1.95,
    hpResist: 1.0,
  },
  {
    id: 'golf_cart',
    name: 'Frosty Golf Cart',
    tagline: 'Tiny, zippy & squeezes between traffic.',
    cost: 140,
    speedMult: 1.12,
    turnMult: 1.38,
    bladeMult: 0.78,
    radius: 0.92,
    bladeOffset: 1.45,
    hpResist: 1.35,
  },
  {
    id: 'bobcat',
    name: 'Alpine Bobcat',
    tagline: 'Skid-steer agility with stubby heavy blade.',
    cost: 260,
    speedMult: 0.94,
    turnMult: 1.48,
    bladeMult: 0.96,
    radius: 1.05,
    bladeOffset: 1.65,
    hpResist: 0.78,
  },
  {
    id: 'jeep',
    name: 'Summit 4×4 Jeep',
    tagline: 'Fast, grippy off-roader tuned for big drifts.',
    cost: 380,
    speedMult: 1.18,
    turnMult: 1.18,
    bladeMult: 1.05,
    radius: 1.2,
    bladeOffset: 1.92,
    hpResist: 0.88,
  },
  {
    id: 'big_rig_trailer',
    name: 'Heavy Rig + Trailer',
    tagline: 'Massive rig towing a swinging salt trailer.',
    cost: 620,
    speedMult: 0.9,
    turnMult: 0.84,
    bladeMult: 1.28,
    radius: 1.45,
    bladeOffset: 2.35,
    hpResist: 0.62,
  },
];

export function getVehicleDef(id: VehicleType): VehicleDef {
  return VEHICLE_DEFS.find((v) => v.id === id) ?? VEHICLE_DEFS[0];
}

export interface PaintSwatch {
  hex: string;
  name: string;
  cost: number;
}

export const PAINT_ZONE_LABELS: Record<PaintZone, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  trim: 'Trim',
  window: 'Windows',
  plow: 'Plow Blade',
  rim: 'Rims',
};

export const PAINT_ZONES: PaintZone[] = [
  'primary',
  'secondary',
  'trim',
  'window',
  'plow',
  'rim',
];

export const PAINT_SWATCHES: Record<PaintZone, PaintSwatch[]> = {
  primary: [
    { hex: '#c83e2f', name: 'Cranberry', cost: 0 },
    { hex: '#1f7a8c', name: 'Alpine Teal', cost: 25 },
    { hex: '#d9821e', name: 'Sunburst', cost: 25 },
    { hex: '#2d6a4f', name: 'Spruce', cost: 25 },
    { hex: '#4a4e69', name: 'Slate Dusk', cost: 35 },
    { hex: '#f2e9dc', name: 'Snowcap', cost: 45 },
    { hex: '#9b2226', name: 'Candy Apple', cost: 45 },
  ],
  secondary: [
    { hex: '#f4b63e', name: 'Safety Gold', cost: 0 },
    { hex: '#263849', name: 'Deep Navy', cost: 20 },
    { hex: '#f59e38', name: 'Tangerine', cost: 20 },
    { hex: '#e9ecef', name: 'Frost Gray', cost: 25 },
    { hex: '#52b788', name: 'Pine Mint', cost: 30 },
    { hex: '#bc4749', name: 'Brick Red', cost: 30 },
  ],
  trim: [
    { hex: '#f6efe2', name: 'Warm Cream', cost: 0 },
    { hex: '#1f2933', name: 'Matte Black', cost: 20 },
    { hex: '#9c6b43', name: 'Cedar Wood', cost: 20 },
    { hex: '#b8c5d6', name: 'Brushed Steel', cost: 25 },
    { hex: '#d9a441', name: 'Brass Trim', cost: 40 },
    { hex: '#e07a5f', name: 'Terracotta', cost: 30 },
  ],
  window: [
    { hex: '#8fb8d6', name: 'Clear Ice', cost: 0 },
    { hex: '#253240', name: 'Limo Tint', cost: 25 },
    { hex: '#4ea8de', name: 'Glacier Blue', cost: 25 },
    { hex: '#d4a373', name: 'Amber Polar', cost: 35 },
    { hex: '#57cc99', name: 'Emerald Tint', cost: 35 },
    { hex: '#b8c0ff', name: 'Frost Violet', cost: 45 },
  ],
  plow: [
    { hex: '#f4b63e', name: 'Hazard Yellow', cost: 0 },
    { hex: '#e85d04', name: 'Beacon Orange', cost: 20 },
    { hex: '#c83e2f', name: 'Fire Red', cost: 25 },
    { hex: '#adb5bd', name: 'Bare Steel', cost: 30 },
    { hex: '#2b2d42', name: 'Iron Black', cost: 30 },
    { hex: '#52b788', name: 'Forest Mint', cost: 35 },
  ],
  rim: [
    { hex: '#aab4bf', name: 'Alloy Silver', cost: 0 },
    { hex: '#1d2228', name: 'Stealth Black', cost: 20 },
    { hex: '#e9c46a', name: 'Rally Gold', cost: 35 },
    { hex: '#f8f9fa', name: 'Snow White', cost: 25 },
    { hex: '#b56576', name: 'Copper Rose', cost: 40 },
    { hex: '#457b9d', name: 'Ice Blue', cost: 30 },
  ],
};

export const DEFAULT_PAINT_COLORS: VehicleColors = {
  primary: '#c83e2f',
  secondary: '#f4b63e',
  trim: '#f6efe2',
  window: '#8fb8d6',
  plow: '#f4b63e',
  rim: '#aab4bf',
};

export const DEFAULT_UNLOCKED_PAINTS: Record<PaintZone, string[]> = {
  primary: ['#c83e2f'],
  secondary: ['#f4b63e'],
  trim: ['#f6efe2'],
  window: ['#8fb8d6'],
  plow: ['#f4b63e'],
  rim: ['#aab4bf'],
};

export interface LiveryDef {
  id: LiveryId;
  name: string;
  bodyHex: number;
  bodyCss: string;
  accentHex: number;
  accentCss: string;
  trimHex: number;
}

export const LIVERIES: LiveryDef[] = [
  {
    id: 'cranberry',
    name: 'Cranberry Red',
    bodyHex: 0xc83e2f,
    bodyCss: '#c83e2f',
    accentHex: 0xf4b63e,
    accentCss: '#f4b63e',
    trimHex: 0xf6efe2,
  },
  {
    id: 'teal',
    name: 'Alpine Teal',
    bodyHex: 0x1f7a8c,
    bodyCss: '#1f7a8c',
    accentHex: 0xf59e38,
    accentCss: '#f59e38',
    trimHex: 0xf1f5f6,
  },
  {
    id: 'amber',
    name: 'Sunburst Amber',
    bodyHex: 0xd9821e,
    bodyCss: '#d9821e',
    accentHex: 0x263849,
    accentCss: '#263849',
    trimHex: 0xfdf7e9,
  },
  {
    id: 'spruce',
    name: 'Spruce Green',
    bodyHex: 0x2d6a4f,
    bodyCss: '#2d6a4f',
    accentHex: 0xf0a63b,
    accentCss: '#f0a63b',
    trimHex: 0xf3eee1,
  },
];

export function getLivery(id: LiveryId): LiveryDef {
  return LIVERIES.find((l) => l.id === id) ?? LIVERIES[0];
}

export interface SnowPatternDef {
  id: SnowPatternId;
  name: string;
  animStyle: SnowPatternAnimStyle;
  /** Compass bearing (degrees clockwise from North) the prevailing wind blows TOWARD. */
  windDirDeg: number;
  /** Prevailing wind speed in meters per second. */
  windSpeedMps: number;
  /** 0..1 how strongly this weather pattern gusts/pulses around its prevailing wind. */
  windGustiness: number;
  /** Prevailing wind velocity in world XZ (m/s), derived from windDirDeg + windSpeedMps. */
  windX: number;
  windZ: number;
  flakeSpeed: number;
  flakeOpacity: number;
  flakeSize: number;
  turbulence: number;
  streakOpacity: number;
  streakLength: number;
  density: number; // 0..1 fraction of flakes active at reference accumulation rate
  fogBoost: number; // extra FogExp2 density
  snowfallMult: number;
}

type SnowPatternSeed = Omit<SnowPatternDef, 'windX' | 'windZ'>;

/**
 * Converts a compass bearing (0 = North = -Z, 90 = East = +X) and speed into
 * world-space XZ wind velocity components.
 */
export function windVectorFromPolar(dirDeg: number, speedMps: number): { x: number; z: number } {
  const rad = (normalizeWindDeg(dirDeg) * Math.PI) / 180;
  return {
    x: Math.sin(rad) * speedMps,
    z: -Math.cos(rad) * speedMps,
  };
}

const COMPASS_16 = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

export function normalizeWindDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function getWindDirLabel(dirDeg: number): string {
  const idx = Math.round(normalizeWindDeg(dirDeg) / 22.5) % COMPASS_16.length;
  return COMPASS_16[idx];
}

function defineSnowPattern(seed: SnowPatternSeed): SnowPatternDef {
  const vec = windVectorFromPolar(seed.windDirDeg, seed.windSpeedMps);
  return { ...seed, windX: vec.x, windZ: vec.z };
}

export const SNOW_PATTERNS: SnowPatternDef[] = [
  defineSnowPattern({
    id: 'calm',
    name: 'Calm Flurries',
    animStyle: 'calm_float',
    windDirDeg: 105,
    windSpeedMps: 0.75,
    windGustiness: 0.2,
    flakeSpeed: 1.45,
    flakeOpacity: 0.78,
    flakeSize: 0.38,
    turbulence: 0.7,
    streakOpacity: 0,
    streakLength: 0,
    density: 0.65,
    fogBoost: 0,
    snowfallMult: 0.55,
  }),
  defineSnowPattern({
    id: 'drifts',
    name: 'Crosswind Drifts',
    animStyle: 'crosswind_sheet',
    windDirDeg: 106,
    windSpeedMps: 6.5,
    windGustiness: 0.38,
    flakeSpeed: 3.1,
    flakeOpacity: 0.88,
    flakeSize: 0.36,
    turbulence: 0.9,
    streakOpacity: 0.54,
    streakLength: 2.7,
    density: 0.88,
    fogBoost: 0.0014,
    snowfallMult: 1.0,
  }),
  defineSnowPattern({
    id: 'squall',
    name: 'Ridge Squall',
    animStyle: 'squall_bursts',
    windDirDeg: 233,
    windSpeedMps: 6.8,
    windGustiness: 0.95,
    flakeSpeed: 4.4,
    flakeOpacity: 0.92,
    flakeSize: 0.42,
    turbulence: 1.6,
    streakOpacity: 0.66,
    streakLength: 3.2,
    density: 0.95,
    fogBoost: 0.0022,
    snowfallMult: 1.45,
  }),
  defineSnowPattern({
    id: 'noreaster',
    name: "Heavy Nor'easter",
    animStyle: 'blizzard_heavy',
    windDirDeg: 70,
    windSpeedMps: 9.2,
    windGustiness: 0.55,
    flakeSpeed: 5.8,
    flakeOpacity: 0.98,
    flakeSize: 0.48,
    turbulence: 1.8,
    streakOpacity: 0.78,
    streakLength: 4.1,
    density: 1.0,
    fogBoost: 0.0034,
    snowfallMult: 1.9,
  }),
  defineSnowPattern({
    id: 'gusts',
    name: 'Swirling Gusts',
    animStyle: 'swirling_vortex',
    windDirDeg: 318,
    windSpeedMps: 4.8,
    windGustiness: 0.8,
    flakeSpeed: 3.4,
    flakeOpacity: 0.9,
    flakeSize: 0.42,
    turbulence: 2.4,
    streakOpacity: 0.58,
    streakLength: 2.3,
    density: 0.9,
    fogBoost: 0.0018,
    snowfallMult: 1.25,
  }),
];

export interface WindSample {
  /** Live world-space wind velocity (m/s). */
  x: number;
  z: number;
  speedMps: number;
  dirDeg: number;
  dirLabel: string;
  /** Instantaneous gust envelope (~0.25 Lull .. ~1.3 roaring burst). */
  gust: number;
}

/**
 * Samples the live, animated wind for a weather pattern at time t (seconds).
 * Direction and speed both evolve per pattern: steady sheet surges, pulsing
 * squall bursts, heavy nor'easter chop, or a winding vortex.
 */
export function sampleWind(pattern: SnowPatternDef, timeSec: number): WindSample {
  const t = timeSec;
  const g = Math.max(0, pattern.windGustiness);
  let speedScale = 1;
  let dirOffset = 0;
  let gust = 1;

  if (pattern.animStyle === 'squall_bursts') {
    // Alternating brief lull -> roaring diagonal squall burst
    const burst = Math.pow(Math.max(0, Math.sin(t * 1.4)), 2);
    gust = 0.28 + 0.78 * burst;
    speedScale = 0.42 + 0.82 * burst;
    dirOffset = Math.sin(t * 0.9) * 5 * g + burst * 8;
  } else if (pattern.animStyle === 'crosswind_sheet') {
    // Coordinated sheets surging steadily across the village
    const sheet = 0.5 + 0.5 * Math.sin(t * 2.1);
    speedScale = 0.76 + 0.34 * sheet + 0.08 * Math.sin(t * 0.7);
    gust = 0.78 + 0.26 * sheet;
    dirOffset = Math.sin(t * 1.1) * 3.5 * g;
  } else if (pattern.animStyle === 'blizzard_heavy') {
    // Relentless heavy wall of wind with turbulent chop
    const chop = 0.5 + 0.5 * Math.sin(t * 2.7 + 0.7);
    speedScale = 0.82 + 0.26 * chop + 0.08 * Math.sin(t * 4.3);
    gust = 0.85 + 0.2 * chop;
    dirOffset = Math.sin(t * 1.7) * 4.5 * g;
  } else if (pattern.animStyle === 'swirling_vortex') {
    // Wind wheels around the compass like looping village eddies
    dirOffset = Math.sin(t * 0.85) * 42 + Math.sin(t * 2.1 + 0.4) * 16;
    speedScale = 0.86 + 0.24 * Math.sin(t * 1.9 + 0.5) + 0.1 * Math.sin(t * 3.4);
    gust = 0.86 + 0.18 * Math.sin(t * 2.6 + 1.1);
  } else {
    // Calm gentle meandering breeze
    speedScale = 0.92 + 0.12 * Math.sin(t * 0.55) + 0.04 * Math.sin(t * 1.3);
    gust = 0.95 + 0.06 * Math.sin(t * 0.7);
    dirOffset = Math.sin(t * 0.4) * 6 * g;
  }

  const speedMps = Math.max(0.05, pattern.windSpeedMps * speedScale);
  const dirDeg = normalizeWindDeg(pattern.windDirDeg + dirOffset);
  const vec = windVectorFromPolar(dirDeg, speedMps);
  return {
    x: vec.x,
    z: vec.z,
    speedMps,
    dirDeg,
    dirLabel: getWindDirLabel(dirDeg),
    gust,
  };
}

/** Reference road accumulation rate used to normalize visual snowfall intensity. */
export const SNOWFALL_VIS_REF_RATE = 0.011;

export interface SnowVisualState {
  /** 0..1.55 normalized intensity derived directly from the road snowfallRate. */
  intensity: number;
  /** Fraction of the flake pool active (pattern density × accumulation rate). */
  activeFlakeFraction: number;
  speedScale: number;
  opacity: number;
  flakeSize: number;
  streakOpacity: number;
  streakLength: number;
  streakFraction: number;
  fogBoost: number;
}

export function getSnowfallIntensity(snowfallRate: number): number {
  if (snowfallRate <= 0) return 0;
  return Math.min(1.55, Math.pow(snowfallRate / SNOWFALL_VIS_REF_RATE, 0.6));
}

/**
 * Derives every snowfall animation parameter from the actual plowable-road
 * accumulation rate (addSnowfall) plus the active pattern's character, so the
 * flakes/streaks/speed/opacity always match how fast roads really fill in.
 */
export function getSnowVisualState(
  snowfallRate: number,
  pattern: SnowPatternDef,
): SnowVisualState {
  const intensity = getSnowfallIntensity(snowfallRate);
  const activeFlakeFraction = Math.min(
    1,
    Math.max(0.04, pattern.density * intensity * 0.75),
  );
  const speedScale = 0.82 + 0.32 * Math.min(1.5, intensity);
  const opacity = Math.min(1, pattern.flakeOpacity * (0.78 + 0.18 * Math.min(1.2, intensity)));
  const flakeSize = pattern.flakeSize * (0.88 + 0.16 * Math.min(1.4, intensity));
  const streakOpacity = Math.min(
    1,
    pattern.streakOpacity * (0.72 + 0.26 * Math.min(1.3, intensity)),
  );
  const streakLength = pattern.streakLength * (0.85 + 0.18 * Math.min(1.4, intensity));
  const streakFraction =
    pattern.streakOpacity > 0.01
      ? Math.min(1, pattern.streakOpacity * (0.7 + 0.5 * Math.min(1.2, intensity)))
      : 0;
  const fogBoost = pattern.fogBoost * (0.7 + 0.3 * Math.min(1.4, intensity));
  return {
    intensity,
    activeFlakeFraction,
    speedScale,
    opacity,
    flakeSize,
    streakOpacity,
    streakLength,
    streakFraction,
    fogBoost,
  };
}

const DENSITY_LABELS = [
  'Quiet Hamlet',
  'Steady Morning',
  'Busy Downtown',
  'Market Rush',
  'Peak Commute',
];

export function getShiftConfig(shift: number): {
  targetPct: number;
  targetLanePct: number;
  snowDepth: number;
  driftBonus: number;
  snowfallRate: number;
  completionCoins: number;
  pattern: SnowPatternDef;
  trafficCount: number;
  pedestrianCount: number;
  densityLabel: string;
} {
  const clamped = Math.max(1, shift);
  const pattern = SNOW_PATTERNS[(clamped - 1) % SNOW_PATTERNS.length];
  const targetLanePct = Math.min(84, 70 + (clamped - 1) * 3);
  const targetPct = Math.min(88, 72 + (clamped - 1) * 3);
  const snowDepth = Math.min(1.0, 0.78 + (clamped - 1) * 0.05);
  const driftBonus = Math.min(1.0, (clamped - 1) * 0.25);
  const baseSnowRate = clamped === 1 ? 0.0025 : Math.min(0.011, 0.0035 + (clamped - 2) * 0.0018);
  const snowfallRate = baseSnowRate * pattern.snowfallMult;
  const completionCoins = 45 + (clamped - 1) * 22;

  // Deterministic varied population density per shift
  const hash = (clamped * 37 + 13) % 5;
  const trafficCount = Math.min(10, 3 + hash + Math.floor((clamped - 1) / 3));
  const pedestrianCount = Math.min(16, 6 + ((clamped * 3 + 2) % 5) + Math.floor(clamped * 0.8));
  const densityLabel = DENSITY_LABELS[Math.min(DENSITY_LABELS.length - 1, Math.floor((trafficCount - 3) / 1.5))];

  return {
    targetPct,
    targetLanePct,
    snowDepth,
    driftBonus,
    snowfallRate,
    completionCoins,
    pattern,
    trafficCount,
    pedestrianCount,
    densityLabel,
  };
}

export function getRepairCost(hp: number): number {
  const missing = Math.max(0, 100 - Math.round(hp));
  if (missing <= 0) return 0;
  return Math.max(6, Math.round(missing * 0.85));
}

export function getDayPhaseLabel(timeOfDay: number): string {
  const t = ((timeOfDay % 1) + 1) % 1;
  if (t >= 0.16 && t < 0.34) return 'Morning';
  if (t >= 0.34 && t < 0.62) return 'Day';
  if (t >= 0.62 && t < 0.78) return 'Dusk';
  if (t >= 0.78 || t < 0.08) return 'Night';
  return 'Dawn';
}

export function getBladeWidthMeters(level: number): number {
  return 2.6 + (Math.max(1, level) - 1) * 0.72;
}

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number | null {
  const def = UPGRADE_DEFS.find((u) => u.key === key);
  if (!def || currentLevel >= def.maxLevel) return null;
  return def.costs[currentLevel] ?? null;
}

export const DEFAULT_UPGRADES: UpgradeLevels = {
  blade: 1,
  engine: 1,
  tires: 1,
  heater: 1,
  charm: 1,
};

export const DEFAULT_SAVE: SaveData = {
  coins: 0,
  bestScore: 0,
  highestShift: 1,
  upgrades: { ...DEFAULT_UPGRADES },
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
  levelBestScores: {},
  muted: false,
  musicEnabled: true,
  musicVolume: 0.38,
  musicTrackIndex: 0,
  sfxVolume: 0.85,
  activeBladeLevel: 1,
  truckHp: 100,
  highGraphics: false,
  internalResolution: 0, // Auto: preserve the device-specific default render scale
  forcedTime: 'auto',
  snowMode: 'normal',
};

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        upgrades: { ...DEFAULT_UPGRADES },
        paintColors: { ...DEFAULT_PAINT_COLORS },
        unlockedVehicles: ['pickup'],
        unlockedPaints: {
          primary: [...DEFAULT_UNLOCKED_PAINTS.primary],
          secondary: [...DEFAULT_UNLOCKED_PAINTS.secondary],
          trim: [...DEFAULT_UNLOCKED_PAINTS.trim],
          window: [...DEFAULT_UNLOCKED_PAINTS.window],
          plow: [...DEFAULT_UNLOCKED_PAINTS.plow],
          rim: [...DEFAULT_UNLOCKED_PAINTS.rim],
        },
        shiftGrades: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const upgrades: UpgradeLevels = {
      blade: clampLevel(parsed.upgrades?.blade, 4),
      engine: clampLevel(parsed.upgrades?.engine, 4),
      tires: clampLevel(parsed.upgrades?.tires, 4),
      heater: clampLevel(parsed.upgrades?.heater, 3),
      charm: clampLevel(parsed.upgrades?.charm, 3),
    };
    const validLivery = LIVERIES.some((l) => l.id === parsed.livery)
      ? (parsed.livery as LiveryId)
      : 'cranberry';

    const unlockedVehiclesRaw: VehicleType[] = Array.isArray(parsed.unlockedVehicles)
      ? parsed.unlockedVehicles.filter((v): v is VehicleType =>
          VEHICLE_DEFS.some((d) => d.id === v),
        )
      : ['pickup'];
    if (!unlockedVehiclesRaw.includes('pickup')) unlockedVehiclesRaw.unshift('pickup');
    const selectedVehicle: VehicleType =
      parsed.selectedVehicle && unlockedVehiclesRaw.includes(parsed.selectedVehicle)
        ? parsed.selectedVehicle
        : 'pickup';

    const unlockedPaints: Record<PaintZone, string[]> = {
      primary: [...DEFAULT_UNLOCKED_PAINTS.primary],
      secondary: [...DEFAULT_UNLOCKED_PAINTS.secondary],
      trim: [...DEFAULT_UNLOCKED_PAINTS.trim],
      window: [...DEFAULT_UNLOCKED_PAINTS.window],
      plow: [...DEFAULT_UNLOCKED_PAINTS.plow],
      rim: [...DEFAULT_UNLOCKED_PAINTS.rim],
    };
    for (const z of PAINT_ZONES) {
      const saved = parsed.unlockedPaints?.[z];
      if (Array.isArray(saved)) {
        const merged = new Set(unlockedPaints[z]);
        for (const hex of saved) {
          if (typeof hex === 'string') merged.add(hex);
        }
        unlockedPaints[z] = Array.from(merged);
      }
    }

    const paintColors: VehicleColors = { ...DEFAULT_PAINT_COLORS };
    for (const z of PAINT_ZONES) {
      const val = parsed.paintColors?.[z];
      if (typeof val === 'string' && unlockedPaints[z].includes(val)) {
        paintColors[z] = val;
      }
    }

    const validGrades = new Set<ShiftGrade>(['S', 'A', 'B', 'C', 'D', 'F']);
    const shiftGrades: Record<number, ShiftGrade> = {};
    if (parsed.shiftGrades && typeof parsed.shiftGrades === 'object') {
      for (const [k, v] of Object.entries(parsed.shiftGrades)) {
        const n = Number(k);
        if (Number.isInteger(n) && n >= 1 && validGrades.has(v as ShiftGrade)) {
          shiftGrades[n] = v as ShiftGrade;
        }
      }
    }

    const rawActiveBlade =
      typeof parsed.activeBladeLevel === 'number' && Number.isFinite(parsed.activeBladeLevel)
        ? Math.floor(parsed.activeBladeLevel)
        : upgrades.blade;

    const levelBestScores: Record<number, number> = {};
    if (parsed.levelBestScores && typeof parsed.levelBestScores === 'object') {
      for (const [k, v] of Object.entries(parsed.levelBestScores)) {
        const n = Number(k);
        if (Number.isInteger(n) && n >= 1 && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          levelBestScores[n] = Math.floor(v);
        }
      }
    }

   return {
     coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,

      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? Math.max(0, Math.floor(parsed.bestScore)) : 0,
      highestShift: typeof parsed.highestShift === 'number' && Number.isFinite(parsed.highestShift) ? Math.max(1, Math.floor(parsed.highestShift)) : 1,
      upgrades,
      livery: validLivery,
      selectedVehicle,
      unlockedVehicles: unlockedVehiclesRaw,
      paintColors,
      unlockedPaints,
      shiftGrades,
      levelBestScores,
      muted: Boolean(parsed.muted),
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
      musicVolume:
        typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : 0.38,
      musicTrackIndex:
        typeof parsed.musicTrackIndex === 'number' && Number.isFinite(parsed.musicTrackIndex)
          ? ((Math.floor(parsed.musicTrackIndex) % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) %
            MUSIC_TRACKS.length
          : 0,
      sfxVolume:
        typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : 0.85,
      activeBladeLevel: Math.max(1, Math.min(upgrades.blade, rawActiveBlade)),
      truckHp:
        typeof parsed.truckHp === 'number' && Number.isFinite(parsed.truckHp)
          ? Math.max(0, Math.min(100, Math.round(parsed.truckHp)))
          : 100,
      highGraphics: parsed.highGraphics === true,
      internalResolution:
        typeof parsed.internalResolution === 'number' &&
        Number.isFinite(parsed.internalResolution) &&
        parsed.internalResolution >= 0.5 &&
        parsed.internalResolution <= 2
          ? parsed.internalResolution
          : 0,
      forcedTime: ['auto', 'day', 'evening', 'night'].includes(parsed.forcedTime as string) ? (parsed.forcedTime as SaveData['forcedTime']) : 'auto',
      snowMode: parsed.snowMode === 'ultra' ? 'ultra' : 'normal',
    };
  } catch {
    return { ...DEFAULT_SAVE, upgrades: { ...DEFAULT_UPGRADES } };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

function clampLevel(val: unknown, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(max, Math.floor(val)));
}
