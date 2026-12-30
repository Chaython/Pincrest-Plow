export type GameMode = 'title' | 'playing' | 'paused' | 'shop' | 'settings' | 'shiftclear';

export type LiveryId = 'cranberry' | 'teal' | 'amber' | 'spruce';

export type VehicleType = 'pickup' | 'golf_cart' | 'bobcat' | 'jeep' | 'big_rig_trailer';

export type PaintZone = 'primary' | 'secondary' | 'trim' | 'window' | 'plow' | 'rim';

export interface VehicleColors {
  primary: string;
  secondary: string;
  trim: string;
  window: string;
  plow: string;
  rim: string;
}

export type CarBodyStyle = 'sedan' | 'sports' | 'truck' | 'suv' | 'van';

export type ShiftGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export interface GradeMetric {
  label: string;
  value: string;
  grade: ShiftGrade;
  note: string;
}

export type UpgradeKey = 'blade' | 'engine' | 'tires' | 'heater' | 'charm';

export type SnowPatternId = 'calm' | 'drifts' | 'squall' | 'noreaster' | 'gusts';

export type SnowPatternAnimStyle =
  | 'calm_float'
  | 'crosswind_sheet'
  | 'squall_bursts'
  | 'blizzard_heavy'
  | 'swirling_vortex';

export type MapArchetype =
  | 'plaza_cross'
  | 'twin_avenues'
  | 'boulevard_grid'
  | 'figure_eight'
  | 'market_loop';

export interface UpgradeLevels {
  blade: number;
  engine: number;
  tires: number;
  heater: number;
  charm: number;
}

export interface SaveData {
  coins: number;
  bestScore: number;
  highestShift: number;
  upgrades: UpgradeLevels;
  livery: LiveryId;
  selectedVehicle: VehicleType;
  unlockedVehicles: VehicleType[];
  paintColors: VehicleColors;
  unlockedPaints: Record<PaintZone, string[]>;
  shiftGrades: Record<number, ShiftGrade>;
  levelBestScores: Record<number, number>;
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  musicTrackIndex: number;
  sfxVolume: number;
  activeBladeLevel: number;
  truckHp: number;
  highGraphics: boolean;
  /** 0 = automatic device pixel ratio; positive values are internal render scales. */
  internalResolution: number;
  forcedTime: 'auto' | 'day' | 'evening' | 'night';
  snowMode: 'normal' | 'ultra';
}

export interface TruckState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number; // radians, 0 = +Z, +PI/2 = +X
  angularVel: number;
  steerAngle: number;
  wheelSpin: number;
  speed: number;
  forwardSpeed: number;
  lateralSpeed: number;
  drifting: boolean;
  driftFactor: number; // 0..1
  boostFuel: number; // 0..100
  boosting: boolean;
  comboPoints: number;
  comboMultiplier: number;
  comboTimer: number; // seconds left before banking
  comboActiveTime: number;
  lastBankedBonus: number;
  lastBankedAt: number;
  bladeLoad: number; // 0..1 how much snow is actively being swept
  hitFlash: number;
  squashY: number;
  hp: number; // 0..100 plow truck condition
}

export interface TruckStats {
  bladeHalfWidth: number;
  bladeDepth: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  driftGrip: number;
  comboWindow: number;
  comboBonusMult: number;
  boostCapacity: number;
  boostPower: number;
  boostRegen: number;
  coinPerCell: number;
  pickupRadius: number;
  pickupCoinMult: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  boost: boolean;
}

export type PickupKind = 'cocoa' | 'pinecone';

export interface PickupItem {
  id: number;
  kind: PickupKind;
  x: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
  bobPhase: number;
}

export interface SnowmanItem {
  id: number;
  x: number;
  z: number;
  radius: number;
  knocked: boolean;
  knockTimer: number;
  fallAngle: number;
  fallDirX: number;
  fallDirZ: number;
  wobble: number;
}

export interface TrafficCar {
  id: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  baseSpeed: number;
  color: number;
  style: CarBodyStyle;
  radius: number;
  waypoints: Array<{ x: number; z: number }>;
  wpIndex: number;
  hitCooldown: number;
  stalledTimer: number;
  hornCooldown: number;
  pushVx: number;
  pushVz: number;
  pushCostTimer: number;
  pushCount: number;
  turning: 'left' | 'right' | null;
  turnTimer: number;
  yieldTimer: number;
  yieldSide: number;
}

export interface Pedestrian {
  id: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  coatColor: number;
  hatColor: number;
  phase: number;
  waypoints: Array<{ x: number; z: number }>;
  wpIndex: number;
  bonked: boolean;
  bonkTimer: number;
  fallAngle: number;
  fallDirX: number;
  fallDirZ: number;
  hitCooldown: number;
  yellCooldown: number;
  yellTimer: number;
  avoidTimer: number;
  avoidSide: number;
}

export interface ShiftSummary {
  shift: number;
  archetypeName: string;
  densityLabel: string;
  clearedPct: number;
  lanesCleared: number;
  lanesTotal: number;
  elapsedSec: number;
  shiftScore: number;
  shiftBonusCoins: number;
  bestCombo: number;
  snowmenBonked: number;
  finesTotal: number;
  itemsDamaged: number;
  carsPushed: number;
  snowPatternName: string;
  skipped: boolean;
  overallGrade: ShiftGrade;
  overallScore: number;
  supervisorNote: string;
  metrics: GradeMetric[];
}

export interface SavedLevel {
  shift: number;
  seed: number;
  seedPhrase: string;
  archetypeName: string;
  patternName: string;
  grade?: ShiftGrade;
  bestScore?: number;
  completed: boolean;
  visits: number;
  lastPlayed: string;
}

export interface LeaderboardEntry {
  shift: number;
  seedPhrase: string;
  grade: ShiftGrade;
  bestScore: number;
  archetypeName: string;
  patternName: string;
}

export interface HudSnapshot {
  mode: GameMode;
  shift: number;
  targetPct: number;
  targetLanePct: number;
  clearedPct: number;
  lanesCleared: number;
  lanesTotal: number;
  roadsCleared: number;
  roadsTotal: number;
  lotsCleared: number;
  lotsTotal: number;
  coins: number;
  truckHp: number;
  repairCost: number;
  finesTotal: number;
  itemsDamaged: number;
  carsPushed: number;
  score: number;
  bestScore: number;
  speedKmh: number;
  boostPct: number;
  drifting: boolean;
  comboPoints: number;
  comboMultiplier: number;
  comboTimerPct: number;
  lastBankedBonus: number;
  lastBankedSeq: number;
  nearGarage: boolean;
  elapsedSec: number;
  upgrades: UpgradeLevels;
  activeBladeLevel: number;
  bladeWidthMeters: number;
  livery: LiveryId;
  selectedVehicle: VehicleType;
  unlockedVehicles: VehicleType[];
  paintColors: VehicleColors;
  unlockedPaints: Record<PaintZone, string[]>;
  shiftGrades: Record<number, ShiftGrade>;
  highestShift: number;
  highGraphics: boolean;
  /** 0 = automatic device pixel ratio; positive values are internal render scales. */
  internalResolution: number;
  forcedTime: 'auto' | 'day' | 'evening' | 'night';
  snowMode: 'normal' | 'ultra';
  seedPhrase: string;
  savedLevels: SavedLevel[];
  leaderboard: LeaderboardEntry[];
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  musicTrackIndex: number;
  musicTrackTitle: string;
  musicTrackCount: number;
  musicPlaying: boolean;
  musicCurrentTime: number;
  musicDuration: number;
  sfxVolume: number;
  timeOfDayLabel: string;
  timeOfDay: number; // 0..1
  snowPatternName: string;
  snowPatternStyle: SnowPatternAnimStyle;
  windDirDeg: number;
  windSpeedMps: number;
  windDirLabel: string;
  windX: number;
  windZ: number;
  snowfallRate: number;
  snowfallIntensity: number;
  mapSizeLabel: string;
  densityLabel: string;
  shiftSummary: ShiftSummary | null;
  toastText: string;
  toastTone: 'info' | 'danger';
  toastSeq: number;
}

export interface RectCollider {
  id: string;
  x: number; // center
  z: number;
  halfW: number;
  halfD: number;
  kind:
    | 'cabin'
    | 'clocktower'
    | 'garage'
    | 'business'
    | 'water_tower'
    | 'inn'
    | 'barn'
    | 'workshop'
    | 'fence';
  hp: number;
  maxHp: number;
  damageLevel: number; // 0..3
  broken: boolean;
  hitCooldown: number;
  wobble: number;
  fallAngle: number;
  fallDirX: number;
  fallDirZ: number;
}

export interface CircleCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  kind: 'tree' | 'lamp' | 'rock';
  hp: number;
  maxHp: number;
  damageLevel: number; // 0..2
  felled: boolean;
  hitCooldown: number;
  wobble: number;
  fallAngle: number;
  fallDirX: number;
  fallDirZ: number;
}

export interface DamageEvent {
  id: string;
  kind: 'house' | 'fence' | 'tree' | 'lamp' | 'rock' | 'traffic' | 'pedestrian';
  hitX: number;
  hitZ: number;
  severity: number;
  fine: number;
  truckDamage: number;
  destroyed: boolean;
  damageLevel: number;
}

export interface RoadSegment {
  id: number;
  x: number;
  z: number;
  w: number;
  d: number;
  orientation: 'h' | 'v' | 'plaza';
  isLaneRequired: boolean;
}

export interface LaneStatus {
  roadId: number;
  laneAPct: number;
  laneBPct: number;
  cleared: boolean;
}
