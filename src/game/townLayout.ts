import { getShiftConfig } from './config';
import type {
  CarBodyStyle,
  CircleCollider,
  MapArchetype,
  Pedestrian,
  PickupItem,
  RectCollider,
  RoadSegment,
  SnowmanItem,
  TrafficCar,
} from './types';

export type BuildingKind =
  | 'cabin'
  | 'clocktower'
  | 'garage'
  | 'business'
  | 'water_tower'
  | 'inn'
  | 'barn'
  | 'workshop';
export type TreeSpecies = 'pine' | 'frost_oak' | 'ice_birch';

export interface CabinPlacement {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  stories: number;
  rotY: number;
  wallColor: number;
  roofColor: number;
  kind: BuildingKind;
  awningColor?: number;
}

export interface ParkingLotPlacement {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  plowable?: boolean;
  attachedToId?: string;
  entrySide?: 'n' | 's' | 'e' | 'w';
  label?: string;
  parkedCars: Array<{
    dx: number;
    dz: number;
    rotY: number;
    color: number;
    style: CarBodyStyle;
  }>;
}

export interface LampPlacement {
  x: number;
  z: number;
}

export interface TreePlacement {
  x: number;
  z: number;
  scale: number;
  tint: number;
  collidable: boolean;
  species: TreeSpecies;
}

export interface RockPlacement {
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

export interface FencePlacement {
  x: number;
  z: number;
  length: number;
  rotY: number;
}

export interface TownLayout {
  shift: number;
  archetype: MapArchetype;
  archetypeName: string;
  worldHalf: number;
  worldSize: number;
  outerHalf: number;
  mapSizeLabel: string;
  densityLabel: string;
  spawn: { x: number; z: number; heading: number };
  garageZone: { x: number; z: number; radius: number };
  hasPlaza: boolean;
  plazaCenter: { x: number; z: number };
  roads: RoadSegment[];
  cabins: CabinPlacement[];
  parkingLots: ParkingLotPlacement[];
  lamps: LampPlacement[];
  fences: FencePlacement[];
  rocks: RockPlacement[];
  trees: TreePlacement[];
  collidableTrees: TreePlacement[];
  scenicTrees: TreePlacement[];
  snowmen: SnowmanItem[];
  pickups: PickupItem[];
  trafficPaths: Array<Array<{ x: number; z: number }>>;
  pedestrianPaths: Array<Array<{ x: number; z: number }>>;
}

export const ARCHETYPE_NAMES: Record<MapArchetype, string> = {
  plaza_cross: 'Town Square Cross',
  twin_avenues: 'Twin Avenues',
  boulevard_grid: 'Boulevard Grid',
  figure_eight: 'Alpine Six-Block',
  market_loop: 'Market District',
};

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Cardinal = 'n' | 's' | 'e' | 'w';

function hashUnit(n: number): number {
  let x = Math.imul(n | 0, 0x9e3779b1);
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

function clampValue(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function storiesForHeight(kind: BuildingKind, h: number): number {
  if (kind === 'business' || kind === 'workshop') {
    return clampValue(Math.round(h / 2.75), 1, kind === 'workshop' ? 2 : 3);
  }
  if (kind === 'inn') return clampValue(Math.round(h / 3.1), 1, 3);
  if (kind === 'barn') return 1;
  if (kind === 'cabin') return h >= 4.4 ? 2 : 1;
  return 1;
}

export function isPointOnRoadList(
  roads: RoadSegment[],
  x: number,
  z: number,
  margin = 0,
): boolean {
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.orientation === 'plaza') {
      const rad = Math.min(r.w, r.d) * 0.5 + margin;
      if (rad > 0 && Math.hypot(x - r.x, z - r.z) <= rad) {
        return true;
      }
      continue;
    }
    if (
      Math.abs(x - r.x) <= r.w * 0.5 + margin &&
      Math.abs(z - r.z) <= r.d * 0.5 + margin
    ) {
      return true;
    }
  }
  return false;
}

function orientedExtents(
  w: number,
  d: number,
  rotY: number,
): { hw: number; hd: number } {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  return {
    hw: (w * c + d * s) * 0.5,
    hd: (w * s + d * c) * 0.5,
  };
}

function overlapsCabin(
  cabins: CabinPlacement[],
  x: number,
  z: number,
  margin: number,
): boolean {
  for (let i = 0; i < cabins.length; i++) {
    const c = cabins[i];
    const e = orientedExtents(c.w, c.d, c.rotY);
    if (Math.abs(x - c.x) <= e.hw + margin && Math.abs(z - c.z) <= e.hd + margin) {
      return true;
    }
  }
  return false;
}

function overlapsCabinRect(
  cabins: CabinPlacement[],
  x: number,
  z: number,
  w: number,
  d: number,
  rotY: number,
  margin = 0,
): boolean {
  const e = orientedExtents(w, d, rotY);
  for (let i = 0; i < cabins.length; i++) {
    const c = cabins[i];
    const ce = orientedExtents(c.w, c.d, c.rotY);
    if (
      Math.abs(x - c.x) < e.hw + ce.hw + margin &&
      Math.abs(z - c.z) < e.hd + ce.hd + margin
    ) {
      return true;
    }
  }
  return false;
}

function overlapsCabinRectExcept(
  cabins: CabinPlacement[],
  exceptId: string,
  x: number,
  z: number,
  w: number,
  d: number,
  rotY: number,
  margin = 0,
): boolean {
  const e = orientedExtents(w, d, rotY);
  for (let i = 0; i < cabins.length; i++) {
    const c = cabins[i];
    if (c.id === exceptId) continue;
    const ce = orientedExtents(c.w, c.d, c.rotY);
    if (
      Math.abs(x - c.x) < e.hw + ce.hw + margin &&
      Math.abs(z - c.z) < e.hd + ce.hd + margin
    ) {
      return true;
    }
  }
  return false;
}

function overlapsLot(
  lots: ParkingLotPlacement[],
  x: number,
  z: number,
  margin: number,
): boolean {
  for (const l of lots) {
    if (Math.abs(x - l.x) <= l.w * 0.5 + margin && Math.abs(z - l.z) <= l.d * 0.5 + margin) {
      return true;
    }
  }
  return false;
}

function overlapsLotRect(
  lots: ParkingLotPlacement[],
  x: number,
  z: number,
  w: number,
  d: number,
  margin = 0,
): boolean {
  const hw = w * 0.5;
  const hd = d * 0.5;
  for (const l of lots) {
    if (
      Math.abs(x - l.x) < hw + l.w * 0.5 + margin &&
      Math.abs(z - l.z) < hd + l.d * 0.5 + margin
    ) {
      return true;
    }
  }
  return false;
}

/** Samples the center, corners and edge midpoints of a rotated footprint against the road mask. */
function overlapsRoadRect(
  roads: RoadSegment[],
  x: number,
  z: number,
  w: number,
  d: number,
  rotY: number,
  margin = 0,
): boolean {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const hw = w * 0.5;
  const hd = d * 0.5;
  for (let ix = -1; ix <= 1; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      const lx = ix * hw;
      const lz = iz * hd;
      const wx = x + lx * cos + lz * sin;
      const wz = z - lx * sin + lz * cos;
      if (isPointOnRoadList(roads, wx, wz, margin)) {
        return true;
      }
    }
  }
  return false;
}

/** Splits [min,max] into free intervals after subtracting road cut intervals. */
function freeIntervals(
  min: number,
  max: number,
  cuts: Array<[number, number]>,
): Array<[number, number]> {
  const clipped = cuts
    .map(([a, b]): [number, number] => [Math.max(min, Math.min(a, b)), Math.min(max, Math.max(a, b))])
    .filter(([a, b]) => b > min && a < max)
    .sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const cut of clipped) {
    if (merged.length === 0 || cut[0] > merged[merged.length - 1][1]) {
      merged.push([cut[0], cut[1]]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], cut[1]);
    }
  }
  const free: Array<[number, number]> = [];
  let cursor = min;
  for (const [a, b] of merged) {
    if (a - cursor > 0.9) free.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (max - cursor > 0.9) free.push([cursor, max]);
  return free;
}

const TRAFFIC_COLORS = [0x3b6fa8, 0xd4a437, 0x3b7a62, 0xb84a42, 0x6b5b95, 0xc76d38, 0x4f6d7a, 0x9b2226];
const CAR_STYLES: CarBodyStyle[] = ['sedan', 'sports', 'truck', 'suv', 'van'];

/**
 * Generates a fresh, uniquely sized alpine village map for every shift number.
 * Includes distinct road grids, businesses, water towers, parking lots, icy leaf trees,
 * and varied population densities.
 */
export function generateShiftLayout(shift: number): TownLayout {
  const s = Math.max(1, Math.floor(shift));
  const rand = seededRandom(s * 7919 + 20261222);
  const cfg = getShiftConfig(s);

  const archetypes: MapArchetype[] = [
    'plaza_cross',
    'twin_avenues',
    'boulevard_grid',
    'figure_eight',
    'market_loop',
  ];
  const archetype = archetypes[(s - 1) % archetypes.length];

  // Dynamic map size per shift (Shift 1 stays classic compact 56m for consistent feel!)
  const outerHalfChoices: Record<MapArchetype, number[]> = {
    plaza_cross: [17.5, 19.0],
    twin_avenues: [18.5, 20.5],
    boulevard_grid: [18.0, 21.0],
    figure_eight: [21.5, 23.0],
    market_loop: [22.5, 24.0],
  };
  const choices = outerHalfChoices[archetype];
  const hasBigPlowLot = s === 2 || s === 4 || s === 5 || (s >= 6 && s % 2 === 0);
  const baseOuterHalf = s === 1 ? 17.5 : choices[Math.floor(rand() * choices.length)];
  const outerHalf = baseOuterHalf;
  const worldHalf = Math.max(hasBigPlowLot ? 32 : 29, Math.ceil(outerHalf + (hasBigPlowLot ? 13.5 : 11.5)));
  const worldSize = worldHalf * 2;
  const mapSizeLabel =
    worldSize <= 58 ? 'Compact' : worldSize <= 64 ? 'Standard' : worldSize <= 70 ? 'Large' : 'Sprawling';

  const roadW = 6.4;
  const roads: RoadSegment[] = [];
  let nextRoadId = 1;
  const addRoad = (
    x: number,
    z: number,
    w: number,
    d: number,
    orientation: 'h' | 'v' | 'plaza',
    isLaneRequired: boolean,
  ) => {
    roads.push({ id: nextRoadId++, x, z, w, d, orientation, isLaneRequired });
  };

  // Outer two-lane village loop present on every shift
  addRoad(0, -outerHalf, outerHalf * 2 + roadW, roadW, 'h', true);
  addRoad(0, outerHalf, outerHalf * 2 + roadW, roadW, 'h', true);
  addRoad(-outerHalf, 0, roadW, outerHalf * 2 + roadW, 'v', true);
  addRoad(outerHalf, 0, roadW, outerHalf * 2 + roadW, 'v', true);

  let hasPlaza = false;
  let plazaCenter = { x: 0, z: 0 };
  let spawn = { x: -1.4, z: -outerHalf + 5.1, heading: 0 };
  const innerSpan = outerHalf * 2 - roadW * 0.4;

  if (archetype === 'plaza_cross') {
    addRoad(0, 0, 5.8, outerHalf * 2, 'v', true);
    addRoad(0, 0, outerHalf * 2, 5.8, 'h', true);
    const plazaSize = s === 1 ? 14.4 : s <= 5 ? 14.4 : 14.0 + Math.round(rand() * 10) / 10;
    addRoad(0, 0, plazaSize, plazaSize, 'plaza', false);
    hasPlaza = true;
    plazaCenter = { x: 0, z: 0 };
    spawn = { x: -1.4, z: -12.4, heading: 0 };
  } else if (archetype === 'twin_avenues') {
    const offset = Math.round(
      outerHalf * (s <= 5 ? 0.36 : 0.33 + rand() * 0.06) * 10,
    ) / 10;
    addRoad(-offset, 0, 5.8, outerHalf * 2, 'v', true);
    addRoad(offset, 0, 5.8, outerHalf * 2, 'v', true);
    addRoad(0, 0, outerHalf * 2, 5.8, 'h', true);
    const plazaSize = s <= 5 ? 10.6 : 10.4 + Math.round(rand() * 12) / 10;
    addRoad(0, 0, plazaSize, plazaSize, 'plaza', false);
    hasPlaza = true;
    plazaCenter = { x: 0, z: 0 };
    spawn = { x: -offset + 1.2, z: -outerHalf + 5.6, heading: 0 };
  } else if (archetype === 'boulevard_grid') {
    const shiftX = s <= 5 ? (s % 2 === 0 ? -4.5 : 4.5) : (s % 2 === 0 ? -1 : 1) * (4.2 + rand() * 1.3);
    const shiftZ = s <= 5 ? (s % 2 === 0 ? 4.5 : -4.5) : (s % 2 === 0 ? 1 : -1) * (4.2 + rand() * 1.3);
    addRoad(shiftX, 0, 5.8, innerSpan + 2.6, 'v', true);
    addRoad(0, shiftZ, innerSpan + 2.6, 5.8, 'h', true);
    // True grid boulevard: narrower parallel streets frame both sides of the avenue grid
    const gridGap = Math.max(4.8, outerHalf * (s <= 5 ? 0.42 : 0.39 + rand() * 0.05));
    addRoad(-Math.sign(shiftX) * gridGap, 0, 5.0, innerSpan + 1.8, 'v', true);
    addRoad(0, -Math.sign(shiftZ) * gridGap, innerSpan + 1.8, 5.0, 'h', true);
    const plazaSize = s <= 5 ? 12.2 : 11.8 + Math.round(rand() * 12) / 10;
    addRoad(shiftX, shiftZ, plazaSize, plazaSize, 'plaza', false);
    hasPlaza = true;
    plazaCenter = { x: shiftX, z: shiftZ };
    spawn = { x: shiftX - 1.2, z: -outerHalf + 5.5, heading: 0 };
  } else if (archetype === 'figure_eight') {
    const vx = Math.round(outerHalf * (s <= 5 ? 0.35 : 0.345 + rand() * 0.035) * 10) / 10;
    const hz = Math.round(outerHalf * (s <= 5 ? 0.32 : 0.305 + rand() * 0.04) * 10) / 10;
    addRoad(-vx, 0, 5.6, outerHalf * 2, 'v', true);
    addRoad(vx, 0, 5.6, outerHalf * 2, 'v', true);
    addRoad(0, -hz, outerHalf * 2, 5.6, 'h', true);
    addRoad(0, hz, outerHalf * 2, 5.6, 'h', true);
    const plazaSize = s <= 5 ? 11.4 : 11.0 + Math.round(rand() * 10) / 10;
    addRoad(0, 0, plazaSize, plazaSize, 'plaza', false);
    hasPlaza = true;
    plazaCenter = { x: 0, z: 0 };
    spawn = { x: -vx + 1.2, z: 0, heading: 0 };
  } else {
    // Market District: twin boulevards + cross street + market lane + commercial plaza
    const dir = s % 2 === 0 ? -1 : 1;
    const offX = s <= 5 ? dir * 5.0 : dir * (4.4 + rand() * 1.6);
    const laneZ = s <= 5 ? (s % 2 === 0 ? 7.4 : -7.4) : dir * (6.2 + rand() * 2.2);
    addRoad(offX, 0, 5.8, outerHalf * 2, 'v', true);
    addRoad(0, 0, outerHalf * 2, 5.8, 'h', true);
    addRoad(-offX * 0.85, 0, 5.4, outerHalf * 2, 'v', true);
    addRoad(0, laneZ, outerHalf * 2, 5.0, 'h', true);
    const plazaSize = s <= 5 ? 12.8 : 12.0 + Math.round(rand() * 12) / 10;
    addRoad(offX, 0, plazaSize, plazaSize, 'plaza', false);
    hasPlaza = true;
    plazaCenter = { x: offX, z: 0 };
    // Stay clear of the central market plaza when picking the spawn lane offset
    const spawnX = offX - 1.2;
    spawn = { x: spawnX, z: -outerHalf + 5.5, heading: 0 };
  }

  // Rotate Garage corner per shift for freshness
  const cornerIdx = (s - 1) % 4;
  const gDist = outerHalf - 2.0;
  const cabinOffset = outerHalf - 6.1;
  const corners = [
    { x: gDist, z: -gDist, cabinX: cabinOffset, cabinZ: -cabinOffset, rotY: Math.PI * 0.25 },
    { x: -gDist, z: -gDist, cabinX: -cabinOffset, cabinZ: -cabinOffset, rotY: -Math.PI * 0.25 },
    { x: gDist, z: gDist, cabinX: cabinOffset, cabinZ: cabinOffset, rotY: Math.PI * 0.75 },
    { x: -gDist, z: gDist, cabinX: -cabinOffset, cabinZ: cabinOffset, rotY: -Math.PI * 0.75 },
  ];
  const gCorner = corners[cornerIdx];
  const garageZone = { x: gCorner.x, z: gCorner.z, radius: 5.4 };
  addRoad(garageZone.x, garageZone.z, 8.6, 8.6, 'plaza', false);

  const wallPalette = [0x8f5b3a, 0x9b6b43, 0x855336, 0x7f5539, 0xa47148, 0x976340, 0x8e5b3c];
  const bizWallPalette = [0xc9bba3, 0xb8a391, 0x8a9aa8, 0xb86f52, 0x7d8f7e, 0xd4c3a3];
  const roofPalette = [0x45566b, 0x563f38, 0x3b5249, 0x7d362c, 0x5c3a31, 0x2f4f4f];
  const awningPalette = [0xc83e2f, 0x1f7a8c, 0x2d6a4f, 0xd9821e, 0x6b4c7a];
  const pickWall = () => wallPalette[Math.floor(rand() * wallPalette.length)];
  const pickBizWall = () => bizWallPalette[Math.floor(rand() * bizWallPalette.length)];
  const pickRoof = () => roofPalette[Math.floor(rand() * roofPalette.length)];
  const pickAwning = () => awningPalette[Math.floor(rand() * awningPalette.length)];

  const cabins: CabinPlacement[] = [];
  const parkingLots: ParkingLotPlacement[] = [];

  // Always place Timberline Garage at the chosen corner
  cabins.push({
    id: 'timberline_garage',
    x: gCorner.cabinX,
    z: gCorner.cabinZ,
    w: 5.2,
    d: 4.4,
    h: 3.1,
    rotY: gCorner.rotY,
    wallColor: 0x7c4f35,
    roofColor: 0x9e3429,
    kind: 'garage',
    stories: storiesForHeight('garage', 3.1),
  });

  // Clocktower Lodge on adjacent corner
  const ctCorner = corners[(cornerIdx + 1) % 4];
  cabins.push({
    id: 'clocktower_lodge',
    x: ctCorner.cabinX,
    z: ctCorner.cabinZ,
    w: 5.2,
    d: 4.8,
    h: 5.6,
    rotY: 0,
    wallColor: pickWall(),
    roofColor: 0x45566b,
    kind: 'clocktower',
    stories: storiesForHeight('clocktower', 5.6),
  });

  // Place iconic Alpine Water Tower on the opposite corner (clear of lanes!)
  const wtCorner = corners[(cornerIdx + 2) % 4];
  const wtCandidate = { x: wtCorner.cabinX, z: wtCorner.cabinZ };
  if (
    !overlapsCabin(cabins, wtCandidate.x, wtCandidate.z, 2.8) &&
    !isPointOnRoadList(roads, wtCandidate.x, wtCandidate.z, 0.2)
  ) {
    cabins.push({
      id: 'water_tower',
      x: wtCandidate.x,
      z: wtCandidate.z,
      w: 3.4,
      d: 3.4,
      h: 7.4,
      rotY: 0,
      wallColor: 0x99a6b5,
      roofColor: 0x3b4958,
      kind: 'water_tower',
      stories: storiesForHeight('water_tower', 7.4),
    });
  }

  // Large plowable community parking lots attached flush to the outer road on rotating shifts
  const outerEdge = outerHalf + roadW * 0.5;
  if (hasBigPlowLot) {
    const bigSideIdx = (s + 1) % 4;
    const bigConfigs: Array<{
      x: number;
      z: number;
      w: number;
      d: number;
      rotY: number;
      entrySide: 'n' | 's' | 'e' | 'w';
      label: string;
    }> = [
      {
        x: -outerHalf * 0.12,
        z: -(outerEdge + 4.25),
        w: 13.2,
        d: 8.6,
        rotY: 0,
        entrySide: 's',
        label: 'North Lodge Lot',
      },
      {
        x: outerHalf * 0.12,
        z: outerEdge + 4.25,
        w: 13.2,
        d: 8.6,
        rotY: Math.PI,
        entrySide: 'n',
        label: 'South Market Lot',
      },
      {
        x: -(outerEdge + 4.25),
        z: 0,
        w: 8.6,
        d: 13.2,
        rotY: Math.PI * 0.5,
        entrySide: 'e',
        label: 'West Trailhead Lot',
      },
      {
        x: outerEdge + 4.25,
        z: 0,
        w: 8.6,
        d: 13.2,
        rotY: -Math.PI * 0.5,
        entrySide: 'w',
        label: 'East Plaza Lot',
      },
    ];
    // Pick a side that stays clear of the Garage corner
    for (let k = 0; k < 4; k++) {
      const bc = bigConfigs[(bigSideIdx + k) % 4];
      const tooCloseToGarage = Math.hypot(bc.x - garageZone.x, bc.z - garageZone.z) < 12.5;
      if (tooCloseToGarage) continue;
      if (!overlapsCabin(cabins, bc.x, bc.z, 1.4)) {
        parkingLots.push({
          ...bc,
          plowable: true,
          parkedCars: [],
        });
        break;
      }
    }
  }

  // Interior city blocks: compute the free snow islands between inner roads and
  // fill them with street-facing buildings zoned coherently per archetype.
  const blockInset = 0.95;
  const innerEdge = outerHalf - roadW * 0.5;
  const vCuts: Array<[number, number]> = [];
  const hCuts: Array<[number, number]> = [];
  for (const r of roads) {
    if (!r.isLaneRequired) continue;
    const isOuterV = r.orientation === 'v' && Math.abs(r.x) >= outerHalf - 0.05;
    const isOuterH = r.orientation === 'h' && Math.abs(r.z) >= outerHalf - 0.05;
    if (isOuterV || isOuterH) continue;
    if (r.orientation === 'v') {
      vCuts.push([r.x - r.w * 0.5 - blockInset, r.x + r.w * 0.5 + blockInset]);
    } else if (r.orientation === 'h') {
      hCuts.push([r.z - r.d * 0.5 - blockInset, r.z + r.d * 0.5 + blockInset]);
    }
  }
  const xBlocks = freeIntervals(-innerEdge + blockInset, innerEdge - blockInset, vCuts);
  const zBlocks = freeIntervals(-innerEdge + blockInset, innerEdge - blockInset, hCuts);

  const canPlaceBuilding = (
    x: number,
    z: number,
    w: number,
    d: number,
    rotY: number,
    cabinMargin: number,
    lotMargin: number,
    roadMargin = 0.55,
  ): boolean =>
    Math.hypot(x - spawn.x, z - spawn.z) >= 4.2 &&
    !overlapsCabinRect(cabins, x, z, w, d, rotY, cabinMargin) &&
    !overlapsLotRect(parkingLots, x, z, w, d, lotMargin) &&
    !overlapsRoadRect(roads, x, z, w, d, rotY, roadMargin);

  const pushBuilding = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    rotY: number,
    commercial: boolean,
  ) => {
    const kindRoll = rand();
    const kind: BuildingKind = commercial
      ? kindRoll < 0.24
        ? 'workshop'
        : 'business'
      : kindRoll < 0.14
        ? 'inn'
        : kindRoll < 0.26
          ? 'barn'
          : 'cabin';
    let h: number;
    if (commercial || kind === 'workshop') {
      h = rand() < 0.35 ? 8.1 + rand() * 0.5 : 5.4 + rand() * 0.5;
    } else if (kind === 'inn') {
      h = 4.4 + rand() * 0.8;
    } else if (kind === 'barn') {
      h = 2.8 + rand() * 0.5;
    } else {
      h = rand() < 0.40 ? 4.7 + rand() * 0.4 : 2.5 + rand() * 0.62;
    }
    cabins.push({
      id,
      x,
      z,
      w: commercial || kind === 'workshop' ? w + 0.25 : w,
      d,
      h,
      rotY,
      wallColor:
        kind === 'barn'
          ? 0x8f3f32
          : kind === 'inn'
            ? 0x9b6b43
            : commercial || kind === 'workshop'
              ? pickBizWall()
              : pickWall(),
      roofColor:
        kind === 'barn'
          ? 0x3b4958
          : commercial || kind === 'workshop'
            ? 0x3b4958
            : pickRoof(),
      kind,
      awningColor:
        kind === 'inn' || commercial || kind === 'workshop' ? pickAwning() : undefined,
      stories: storiesForHeight(kind, h),
    });
  };

  interface CityBlock {
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    bw: number;
    bd: number;
    cx: number;
    cz: number;
    blockId: number;
    park: boolean;
  }
  const cityBlocks: CityBlock[] = [];
  for (let bi = 0; bi < xBlocks.length; bi++) {
    const [x0, x1] = xBlocks[bi];
    for (let bj = 0; bj < zBlocks.length; bj++) {
      const [z0, z1] = zBlocks[bj];
      const bw = x1 - x0;
      const bd = z1 - z0;
      if (bw < 3.1 || bd < 3.1) continue;
      cityBlocks.push({
        x0,
        x1,
        z0,
        z1,
        bw,
        bd,
        cx: (x0 + x1) * 0.5,
        cz: (z0 + z1) * 0.5,
        blockId: bi * 23 + bj * 7 + 1,
        park: false,
      });
    }
  }

  // Turn one roomy block near a landmark into a neighborhood pocket park
  const parkEligible = cityBlocks.filter((b) => b.bw >= 6.4 && b.bd >= 6.4);
  if (parkEligible.length >= 2) {
    let bestPark = parkEligible[0];
    let bestParkScore = Infinity;
    const landmarkPts = [
      { x: garageZone.x, z: garageZone.z },
      { x: ctCorner.x, z: ctCorner.z },
      { x: wtCorner.x, z: wtCorner.z },
    ];
    for (const b of parkEligible) {
      let landmarkDist = Infinity;
      for (const lm of landmarkPts) {
        landmarkDist = Math.min(landmarkDist, Math.hypot(b.cx - lm.x, b.cz - lm.z));
      }
      const score = landmarkDist - hashUnit(s * 409 + b.blockId * 71) * 2.4;
      if (score < bestParkScore) {
        bestParkScore = score;
        bestPark = b;
      }
    }
    bestPark.park = true;
  }

  const zonedCommercial = (cx: number, cz: number, blockId: number): boolean => {
    const nx = cx / outerHalf;
    const nz = cz / outerHalf;
    const rad = Math.hypot(nx, nz);
    let prob = 0.36;
    if (archetype === 'plaza_cross') prob = rad < 0.74 ? 0.84 : 0.24;
    else if (archetype === 'twin_avenues') prob = Math.abs(nz) < 0.64 ? 0.84 : 0.2;
    else if (archetype === 'boulevard_grid') prob = rad < 0.88 ? 0.76 : 0.38;
    else if (archetype === 'figure_eight') prob = rad < 0.82 ? 0.72 : 0.26;
    else prob = rad < 0.86 ? 0.9 : 0.5;
    const jitter = hashUnit(s * 977 + blockId * 53 + 7);
    const roll = hashUnit(s * 613 + blockId * 131 + 19);
    return roll < clampValue(prob * (0.85 + 0.3 * jitter), 0.1, 0.95);
  };

  interface BlockSlot {
    x: number;
    z: number;
    w: number;
    d: number;
    rotY: number;
    commercial: boolean;
    blockIdx: number;
    pass: number;
    suffix: string;
  }
  const interiorCapByArchetype: Record<MapArchetype, number> = {
    plaza_cross: 12,
    twin_avenues: 14,
    boulevard_grid: 14,
    figure_eight: 14,
    market_loop: 16,
  };
  const interiorCap = interiorCapByArchetype[archetype];
  const slotsByBlock: BlockSlot[][] = [];
  let maxPass = 0;
  for (let bi = 0; bi < cityBlocks.length; bi++) {
    const blk = cityBlocks[bi];
    if (blk.park) {
      slotsByBlock.push([]);
      continue;
    }
    const commercial = zonedCommercial(blk.cx, blk.cz, blk.blockId);
    const pad = 0.42;
    const gap = 0.95;
    const usableW = blk.bw - pad * 2;
    const usableD = blk.bd - pad * 2;
    const cols = clampValue(Math.floor((usableW + gap) / 3.95), 1, 3);
    const colW = clampValue((usableW - (cols - 1) * gap) / cols, 2.85, 4.55);
    const rowGap = 1.55;
    let rowD = 0;
    const rowSpecs: Array<{ z: number; rotY: number; row: string }> = [];
    if (usableD >= 6.05) {
      rowD = clampValue((usableD - rowGap) / 2, 2.25, 3.6);
      rowSpecs.push({ z: blk.z0 + pad + rowD * 0.5, rotY: Math.PI, row: 'n' });
      rowSpecs.push({ z: blk.z1 - pad - rowD * 0.5, rotY: 0, row: 's' });
    } else if (usableD >= 2.2) {
      rowD = clampValue(usableD, 2.25, 3.6);
      const northSide = hashUnit(s * 277 + blk.blockId * 61) < 0.5;
      rowSpecs.push(
        northSide
          ? { z: blk.z0 + pad + rowD * 0.5, rotY: Math.PI, row: 'n' }
          : { z: blk.z1 - pad - rowD * 0.5, rotY: 0, row: 's' },
      );
    } else {
      slotsByBlock.push([]);
      continue;
    }
    const rowWidth = cols * colW + (cols - 1) * gap;
    const startX = blk.cx - rowWidth * 0.5 + colW * 0.5;
    const slots: BlockSlot[] = [];
    let pass = 0;
    for (const rs of rowSpecs) {
      for (let c = 0; c < cols; c++) {
        const w = Math.max(2.8, colW - (c % 2 === 0 ? 0 : 0.1));
        slots.push({
          x: startX + c * (colW + gap),
          z: rs.z,
          w,
          d: rowD,
          rotY: rs.rotY,
          commercial,
          blockIdx: bi,
          pass,
          suffix: `${rs.row}${c}`,
        });
        pass++;
      }
    }
    maxPass = Math.max(maxPass, pass);
    slotsByBlock.push(slots);
  }

  const tryPlaceBlockSlot = (blk: CityBlock, sl: BlockSlot): boolean => {
    const extraW = sl.commercial ? 0.25 : 0;
    const variants: Array<{ x: number; z: number; w: number; d: number }> = [
      { x: sl.x, z: sl.z, w: sl.w, d: sl.d },
    ];
    // Retry squeezed/oddly-shaped blocks with slightly smaller footprints nudged
    // around the free snow island so plazas & landmarks don't leave empty lots.
    for (const scale of [0.86, 0.72]) {
      const vw = Math.max(2.55, sl.w * scale);
      const vd = Math.max(2.25, sl.d * scale);
      const fw = vw + extraW;
      const minX = blk.x0 + 0.16 + fw * 0.5;
      const maxX = blk.x1 - 0.16 - fw * 0.5;
      const minZ = blk.z0 + 0.16 + vd * 0.5;
      const maxZ = blk.z1 - 0.16 - vd * 0.5;
      if (minX > maxX || minZ > maxZ) continue;
      const nudges: Array<[number, number]> = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ];
      for (const [sx, sz] of nudges) {
        const nx = clampValue(sl.x + sx * 0.6, minX, maxX);
        const nz = clampValue(sl.z + sz * 0.6, minZ, maxZ);
        if (Math.abs(nx - sl.x) < 0.08 && Math.abs(nz - sl.z) < 0.08) continue;
        variants.push({ x: nx, z: nz, w: vw, d: vd });
      }
    }
    for (const v of variants) {
      const fw = v.w + extraW;
      if (!canPlaceBuilding(v.x, v.z, fw, v.d, sl.rotY, 0.55, 0.95, 0.5)) continue;
      pushBuilding(`block_${sl.blockIdx}_${sl.pass}_${sl.suffix}`, v.x, v.z, v.w, v.d, sl.rotY, sl.commercial);
      return true;
    }
    return false;
  };

  let interiorBuilt = 0;
  for (let pass = 0; pass < maxPass && interiorBuilt < interiorCap; pass++) {
    for (let bi = 0; bi < slotsByBlock.length && interiorBuilt < interiorCap; bi++) {
      const slots = slotsByBlock[bi];
      if (pass >= slots.length) continue;
      const sl = slots[pass];
      if (
        pass > 0 &&
        !sl.commercial &&
        hashUnit(s * 733 + sl.blockIdx * 97 + pass * 31) < 0.1
      ) {
        continue;
      }
      if (tryPlaceBlockSlot(cityBlocks[sl.blockIdx], sl)) interiorBuilt++;
    }
  }

  // Additional perimeter storefronts & chalets on remaining open stretches
  // (placed before the neighborhood strips so cozy rows frame the shops instead of boxing them out)
  const perimDist = outerHalf + 6.9;
  const perimSpots = [
    { id: 'chalet_n', x: (rand() - 0.5) * 8, z: -perimDist - 0.4, w: 5.0, d: 3.9, rotY: 0 },
    { id: 'chalet_s', x: (rand() - 0.5) * 8, z: perimDist + 0.4, w: 5.0, d: 3.8, rotY: Math.PI },
    { id: 'chalet_w', x: -perimDist - 0.3, z: (rand() - 0.5) * 6 + 6.5, w: 4.6, d: 4.0, rotY: Math.PI * 0.5 },
    { id: 'biz_e', x: perimDist + 0.3, z: -5.5, w: 5.1, d: 3.9, rotY: -Math.PI * 0.5 },
    { id: 'biz_e2', x: perimDist + 0.3, z: 6.5, w: 5.0, d: 3.9, rotY: -Math.PI * 0.5 },
  ];
  for (let i = 0; i < perimSpots.length; i++) {
    const p = perimSpots[i];
    if (Math.hypot(p.x - garageZone.x, p.z - garageZone.z) < 6.0) continue;
    if (overlapsCabinRect(cabins, p.x, p.z, p.w, p.d, p.rotY, 0.9)) continue;
    if (overlapsLotRect(parkingLots, p.x, p.z, p.w, p.d, 0.95)) continue;
    if (overlapsRoadRect(roads, p.x, p.z, p.w, p.d, p.rotY, 0.75)) continue;
    const isBiz = i >= 3 || (s >= 2 && i % 2 === 1);
    const h = isBiz
      ? rand() < 0.30
        ? 8.1 + rand() * 0.5
        : 5.4 + rand() * 0.6
      : rand() < 0.35
        ? 4.7 + rand() * 0.4
        : 2.75 + rand() * 0.45;
    cabins.push({
      ...p,
      h,
      wallColor: isBiz ? pickBizWall() : pickWall(),
      roofColor: isBiz ? 0x3b4958 : pickRoof(),
      kind: isBiz ? 'business' : 'cabin',
      awningColor: isBiz ? pickAwning() : undefined,
      stories: storiesForHeight(isBiz ? 'business' : 'cabin', h),
    });
  }

  // Distinct Neighborhood Clusters: tidy rows of cozy houses tucked close together
  // along the outer lanes, filling in alternate sides when one side is crowded.
  const neighborhoodSides: Array<'n' | 's' | 'w' | 'e'> = ['w', 's', 'e', 'n'];
  const hoodSidePrimary = neighborhoodSides[(s + 2) % 4];
  const hoodSideSecondary = neighborhoodSides[(s + 3) % 4];
  const hoodSideExtraA = neighborhoodSides[(s + 4) % 4];
  const hoodSideExtraB = neighborhoodSides[(s + 5) % 4];
  const hoodTarget = 7;
  let hoodPlaced = 0;
  const buildNeighborhoodStrip = (
    side: 'n' | 's' | 'w' | 'e',
    tag: string,
    target: number,
  ) => {
    const houseRotY =
      side === 'n'
        ? 0
        : side === 's'
          ? Math.PI
          : side === 'w'
            ? Math.PI * 0.5
            : -Math.PI * 0.5;
    const step = 5.05;
    const span = Math.max(step, outerHalf - 0.35);
    const slotCount = Math.max(3, Math.floor((span * 2) / step) + 1);
    const slotPos = (idx: number) => (idx - (slotCount - 1) * 0.5) * step;
    const order = Array.from({ length: slotCount }, (_, i) => i).sort((a, b) => {
      const da = Math.abs(slotPos(a));
      const db = Math.abs(slotPos(b));
      if (Math.abs(da - db) > 0.01) return da - db;
      return a - b;
    });
    let placedInStrip = 0;
    for (const idx of order) {
      if (hoodPlaced >= hoodTarget || placedInStrip >= target) break;
      const along = slotPos(idx) + (rand() - 0.5) * 0.24;
      const setback = perimDist + (placedInStrip % 2 === 0 ? 0.12 : 0.9) + (rand() - 0.5) * 0.2;
      const x = side === 'w' ? -setback : side === 'e' ? setback : along;
      const z = side === 'n' ? -setback : side === 's' ? setback : along;
      const w = 3.5 + rand() * 0.55;
      const d = 3.0 + rand() * 0.42;
      if (Math.hypot(x - garageZone.x, z - garageZone.z) < 6.2) continue;
      if (overlapsCabinRect(cabins, x, z, w, d, houseRotY, 0.7)) continue;
      if (overlapsLotRect(parkingLots, x, z, w, d, 0.95)) continue;
      if (overlapsRoadRect(roads, x, z, w, d, houseRotY, 0.7)) continue;
      if (Math.hypot(x - spawn.x, z - spawn.z) < 4.0) continue;
      const hoodTwo = rand() < 0.35;
      const hoodH = hoodTwo ? 4.7 + rand() * 0.4 : 2.35 + rand() * 0.72;
      cabins.push({
        id: `hood_${tag}_${placedInStrip}`,
        x,
        z,
        w,
        d,
        h: hoodH,
        rotY: houseRotY,
        wallColor: pickWall(),
        roofColor: pickRoof(),
        kind: 'cabin',
        stories: storiesForHeight('cabin', hoodH),
      });
      placedInStrip++;
      hoodPlaced++;
    }
  };
  buildNeighborhoodStrip(hoodSidePrimary, 'a', 4);
  buildNeighborhoodStrip(hoodSideSecondary, 'b', 3);
  buildNeighborhoodStrip(hoodSideExtraA, 'c', 2);
  buildNeighborhoodStrip(hoodSideExtraB, 'd', 2);

  // Guarantee every map has a distinct downtown commercial strip
  const minBizByArchetype: Record<MapArchetype, number> = {
    plaza_cross: 3,
    twin_avenues: 2,
    boulevard_grid: 3,
    figure_eight: 3,
    market_loop: 4,
  };
  let businessCount = cabins.filter((c) => c.kind === 'business').length;
  if (businessCount < minBizByArchetype[archetype]) {
    const convertible = cabins
      .filter((c) => c.kind === 'cabin' && c.id.startsWith('block_'))
      .sort(
        (a, b) =>
          Math.hypot(a.x - plazaCenter.x, a.z - plazaCenter.z) -
          Math.hypot(b.x - plazaCenter.x, b.z - plazaCenter.z),
      );
    for (const c of convertible) {
      if (businessCount >= minBizByArchetype[archetype]) break;
      c.kind = 'business';
      c.wallColor = pickBizWall();
      c.roofColor = 0x3b4958;
      c.awningColor = pickAwning();
      c.h = 5.4 + rand() * 0.6;
      c.stories = storiesForHeight('business', c.h);
      businessCount++;
    }
  }

  // Attach compact parking lots right alongside businesses & landmarks!
  const attachTargets = cabins
    .filter((c) => c.kind === 'business' || c.kind === 'clocktower')
    .sort(
      (a, b) =>
        Math.hypot(a.x - plazaCenter.x, a.z - plazaCenter.z) -
        Math.hypot(b.x - plazaCenter.x, b.z - plazaCenter.z),
    );
  let attachedLotsAdded = 0;
  const attachedLotTarget = s === 1 ? 2 : 3;
  let attachSalt = 0;
  for (const tgt of attachTargets) {
    if (attachedLotsAdded >= attachedLotTarget) break;
    const te = orientedExtents(tgt.w, tgt.d, tgt.rotY);
    const candidateSpecs: Array<{ x: number; z: number; w: number; d: number; entrySide: 'e' | 'w' | 's' | 'n' }> = [
      { x: tgt.x + te.hw + 0.35 + 2.35, z: tgt.z, w: 4.7, d: 3.4, entrySide: 'e' },
      { x: tgt.x - te.hw - 0.35 - 2.35, z: tgt.z, w: 4.7, d: 3.4, entrySide: 'w' },
      { x: tgt.x, z: tgt.z + te.hd + 0.35 + 1.75, w: 5.2, d: 3.5, entrySide: 's' },
      { x: tgt.x, z: tgt.z - te.hd - 0.35 - 1.75, w: 5.2, d: 3.5, entrySide: 'n' },
    ];
    // Rotate candidate order deterministically so lots don't all sit on the same side
    const orderOffset = (s * 3 + attachSalt) % candidateSpecs.length;
    attachSalt++;
    const lotVariants: Array<typeof candidateSpecs> = [
      candidateSpecs,
      // Compact fallback footprints for tightly packed city blocks
      [
        { x: tgt.x + te.hw + 0.3 + 2.0, z: tgt.z, w: 4.0, d: 3.1, entrySide: 'e' },
        { x: tgt.x - te.hw - 0.3 - 2.0, z: tgt.z, w: 4.0, d: 3.1, entrySide: 'w' },
        { x: tgt.x, z: tgt.z + te.hd + 0.3 + 1.55, w: 4.5, d: 3.1, entrySide: 's' },
        { x: tgt.x, z: tgt.z - te.hd - 0.3 - 1.55, w: 4.5, d: 3.1, entrySide: 'n' },
      ],
    ];
    let lotPlaced = false;
    for (const specs of lotVariants) {
      for (let k = 0; k < specs.length && !lotPlaced; k++) {
        const cand = specs[(orderOffset + k) % specs.length];
        if (Math.abs(cand.x) + cand.w * 0.5 > worldHalf - 1.0) continue;
        if (Math.abs(cand.z) + cand.d * 0.5 > worldHalf - 1.0) continue;
        if (Math.hypot(cand.x - spawn.x, cand.z - spawn.z) < 3.6) continue;
        if (Math.hypot(cand.x - garageZone.x, cand.z - garageZone.z) < garageZone.radius + 0.8) continue;
        if (overlapsCabinRectExcept(cabins, tgt.id, cand.x, cand.z, cand.w, cand.d, 0, 0.3)) continue;
        if (overlapsLotRect(parkingLots, cand.x, cand.z, cand.w, cand.d, 0.65)) continue;
        if (overlapsRoadRect(roads, cand.x, cand.z, cand.w, cand.d, 0, 0.28)) continue;
        const cars: ParkingLotPlacement['parkedCars'] = [
          {
            dx: -1.2,
            dz: 0,
            rotY: 0,
            color: TRAFFIC_COLORS[Math.floor(rand() * TRAFFIC_COLORS.length)],
            style: CAR_STYLES[Math.floor(rand() * CAR_STYLES.length)],
          },
        ];
        if (rand() > 0.3) {
          cars.push({
            dx: 1.2,
            dz: 0,
            rotY: 0,
            color: TRAFFIC_COLORS[Math.floor(rand() * TRAFFIC_COLORS.length)],
            style: CAR_STYLES[Math.floor(rand() * CAR_STYLES.length)],
          });
        }
        parkingLots.push({
          x: cand.x,
          z: cand.z,
          w: cand.w,
          d: cand.d,
          rotY: 0,
          plowable: false,
          attachedToId: tgt.id,
          entrySide: cand.entrySide,
          parkedCars: cars,
        });
        attachedLotsAdded++;
        lotPlaced = true;
      }
    }
  }

  // Fallback decorative roadside lot if shift had no room for attached business lots
  if (!parkingLots.some((l) => !l.plowable)) {
    const fallbackSpots: Array<{ x: number; z: number }> = [
      { x: -outerHalf * 0.42, z: -perimDist },
      { x: outerHalf * 0.42, z: -perimDist },
      { x: -outerHalf * 0.42, z: perimDist },
      { x: outerHalf * 0.42, z: perimDist },
    ];
    for (const spot of fallbackSpots) {
      const fb = { x: spot.x, z: spot.z, w: 8.2, d: 4.6 };
      if (overlapsCabinRect(cabins, fb.x, fb.z, fb.w, fb.d, 0, 0.7)) continue;
      if (overlapsLotRect(parkingLots, fb.x, fb.z, fb.w, fb.d, 0.8)) continue;
      if (overlapsRoadRect(roads, fb.x, fb.z, fb.w, fb.d, 0, 0.5)) continue;
      parkingLots.push({
        ...fb,
        rotY: 0,
        plowable: false,
        entrySide: 's',
        parkedCars: [
          {
            dx: -2.0,
            dz: 0,
            rotY: 0,
            color: TRAFFIC_COLORS[0],
            style: CAR_STYLES[0],
          },
          {
            dx: 2.0,
            dz: 0,
            rotY: 0,
            color: TRAFFIC_COLORS[3],
            style: CAR_STYLES[2],
          },
        ],
      });
      break;
    }
  }

  // Secondary scenic water tower on large maps if the inner corner didn't have room
  if (!cabins.some((c) => c.kind === 'water_tower')) {
    const wx = outerHalf + 8.6;
    const wz = -outerHalf - 2.2;
    if (!overlapsCabin(cabins, wx, wz, 2.5) && !overlapsLot(parkingLots, wx, wz, 2.0)) {
      cabins.push({
        id: 'water_tower_ridge',
        x: wx,
        z: wz,
        w: 3.4,
        d: 3.4,
        h: 7.6,
        rotY: 0,
        wallColor: 0x99a6b5,
        roofColor: 0x3b4958,
        kind: 'water_tower',
        stories: storiesForHeight('water_tower', 7.6),
      });
    }
  }

  // Fences: wrap cozy perimeter yards + classic accent stretches along open lanes
  const fences: FencePlacement[] = [];
  const tryPushFence = (f: FencePlacement) => {
    const horizontal = Math.abs(Math.sin(f.rotY)) <= 0.5;
    const fw = horizontal ? f.length : 0.3;
    const fd = horizontal ? 0.3 : f.length;
    if (overlapsCabinRect(cabins, f.x, f.z, fw, fd, 0, 0.26)) return;
    if (overlapsLotRect(parkingLots, f.x, f.z, fw, fd, 0.42)) return;
    if (overlapsRoadRect(roads, f.x, f.z, fw, fd, 0, 0.42)) return;
    // Dense line sampling catches narrow road arms, cabins & junctions between corners
    for (let t = -0.5; t <= 0.501; t += 0.1) {
      const sx = horizontal ? f.x + t * f.length : f.x;
      const sz = horizontal ? f.z : f.z + t * f.length;
      if (isPointOnRoadList(roads, sx, sz, 0.42)) return;
      if (overlapsCabinRect(cabins, sx, sz, 0.3, 0.3, 0, 0.14)) return;
      if (overlapsLotRect(parkingLots, sx, sz, 0.3, 0.3, 0.14)) return;
      if (Math.hypot(sx - garageZone.x, sz - garageZone.z) < 4.6) return;
      if (Math.hypot(sx - spawn.x, sz - spawn.z) < 2.6) return;
    }
    fences.push(f);
  };

  // Surround perimeter houses with fenced yards (3-sided back/side + open driveway side)
  let fencedHouses = 0;
  for (const c of cabins) {
    if (c.kind !== 'cabin') continue;
    const isHood = c.id.startsWith('hood_');
    if (!isHood && !c.id.startsWith('chalet_')) continue;
    if (fencedHouses >= 8) break;
    // Leave some yards open so the neighborhoods feel organic
    if (isHood && rand() < 0.18) continue;
    const rot = Math.abs(Math.sin(c.rotY)) > 0.5;
    const hw = (rot ? c.d : c.w) * 0.5;
    const hd = (rot ? c.w : c.d) * 0.5;
    const pad = 0.85;
    const fx = hw + pad;
    const fz = hd + pad;
    // Determine which side faces the town center (keep that side open as a front yard / driveway!)
    const openNorth = c.z > outerHalf;
    const openSouth = c.z < -outerHalf;
    const openWest = c.x > outerHalf;
    const openEast = c.x < -outerHalf;

    if (!openNorth) {
      tryPushFence({ x: c.x, z: c.z - fz, length: fx * 2, rotY: 0 });
    }
    if (!openSouth) {
      tryPushFence({ x: c.x, z: c.z + fz, length: fx * 2, rotY: 0 });
    }
    if (!openWest) {
      tryPushFence({ x: c.x - fx, z: c.z, length: fz * 2, rotY: Math.PI * 0.5 });
    }
    if (!openEast) {
      tryPushFence({ x: c.x + fx, z: c.z, length: fz * 2, rotY: Math.PI * 0.5 });
    }
    fencedHouses++;
  }

  // Classic roadside accent fences along open stretches
  const fenceDist = outerHalf + 4.35;
  const rawFences: FencePlacement[] = [
    { x: -outerHalf * 0.68, z: -fenceDist, length: 5.5, rotY: 0 },
    { x: outerHalf * 0.68, z: -fenceDist, length: 5.5, rotY: 0 },
    { x: -outerHalf * 0.68, z: fenceDist, length: 5.5, rotY: 0 },
    { x: outerHalf * 0.68, z: fenceDist, length: 5.5, rotY: 0 },
  ];
  for (const rf of rawFences) {
    tryPushFence(rf);
  }

  // Street lamps systematically placed along road shoulders and plaza edges
  const lamps: LampPlacement[] = [];
  const overlapsFencePoint = (px: number, pz: number, pad: number): boolean => {
    for (const f of fences) {
      const horizontal = Math.abs(Math.sin(f.rotY)) <= 0.5;
      const fw = horizontal ? f.length : 0.22;
      const fd = horizontal ? 0.22 : f.length;
      if (
        Math.abs(px - f.x) <= fw * 0.5 + pad &&
        Math.abs(pz - f.z) <= fd * 0.5 + pad
      ) {
        return true;
      }
    }
    return false;
  };
  const tryAddLamp = (x: number, z: number) => {
    if (lamps.length >= 26) return;
    if (Math.abs(x) > worldHalf - 2.5 || Math.abs(z) > worldHalf - 2.5) return;
    if (Math.hypot(x - spawn.x, z - spawn.z) < 2.8) return;
    if (Math.hypot(x - garageZone.x, z - garageZone.z) < garageZone.radius + 0.6) return;
    if (isPointOnRoadList(roads, x, z, 0.35)) return;
    if (overlapsCabinRect(cabins, x, z, 1.1, 1.1, 0, 0.34)) return; // clears awnings/canopies
    if (overlapsLotRect(parkingLots, x, z, 0.9, 0.9, 0.22)) return;
    if (overlapsFencePoint(x, z, 0.5)) return;
    for (const l of lamps) {
      if (Math.hypot(l.x - x, l.z - z) < 3.0) return;
    }
    lamps.push({ x, z });
  };

  // Plaza lanterns first so town squares always glow
  if (hasPlaza) {
    const plazaRoad = roads.find(
      (r) =>
        r.orientation === 'plaza' &&
        Math.abs(r.x - plazaCenter.x) < 0.01 &&
        Math.abs(r.z - plazaCenter.z) < 0.01,
    );
    if (plazaRoad) {
      const plazaRad = Math.min(plazaRoad.w, plazaRoad.d) * 0.5 + 1.55;
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4 + Math.PI / 4;
        tryAddLamp(plazaCenter.x + Math.cos(ang) * plazaRad, plazaCenter.z + Math.sin(ang) * plazaRad);
      }
    }
  }

  // Road shoulder lamps: outer loop on the town-facing shoulder, inner streets on both sides
  for (const r of roads) {
    if (!r.isLaneRequired) continue;
    const isV = r.orientation === 'v';
    const outerSide = isV
      ? Math.abs(r.x) >= outerHalf - 0.05
      : Math.abs(r.z) >= outerHalf - 0.05;
    const halfT = isV ? r.w * 0.5 : r.d * 0.5;
    const halfL = isV ? r.d * 0.5 : r.w * 0.5;
    const shoulder = 0.82;
    const maxAlong = Math.max(2.6, halfL - halfT - shoulder - 1.4);
    const step = clampValue(outerHalf * 0.41, 6.4, 8.8);
    const n = Math.max(2, Math.round((maxAlong * 2) / step) + 1);
    for (let k = 0; k < n; k++) {
      const along = -maxAlong + (k * (maxAlong * 2)) / (n - 1);
      if (isV) {
        const xOff = halfT + shoulder;
        if (outerSide) {
          tryAddLamp(r.x + Math.sign(r.x) * xOff, along);
        } else {
          tryAddLamp(r.x - xOff, along);
          tryAddLamp(r.x + xOff, along);
        }
      } else {
        const zOff = halfT + shoulder;
        if (outerSide) {
          tryAddLamp(along, r.z + Math.sign(r.z) * zOff);
        } else {
          tryAddLamp(along, r.z - zOff);
          tryAddLamp(along, r.z + zOff);
        }
      }
    }
  }

  // Mixed trees: pines + normal deciduous trees with icy frost leaves!
  const trees: TreePlacement[] = [];
  const pineTints = [0x2d5a42, 0x264e3b, 0x35684d, 0x1f4736];
  const iceLeafTints = [0xcce6f4, 0xb8dcef, 0xd8eef7, 0x9fcbe3, 0xe1f2fa];
  const birchLeafTints = [0xd9edf7, 0xc3e1ee, 0xe8f5fb];
  const pickSpecies = (): TreeSpecies => {
    const r = rand();
    if (r < 0.44) return 'pine';
    if (r < 0.78) return 'frost_oak';
    return 'ice_birch';
  };
  const pickTreeTint = (sp: TreeSpecies) =>
    sp === 'pine'
      ? pineTints[Math.floor(rand() * pineTints.length)]
      : sp === 'frost_oak'
        ? iceLeafTints[Math.floor(rand() * iceLeafTints.length)]
        : birchLeafTints[Math.floor(rand() * birchLeafTints.length)];

  const addTree = (
    x: number,
    z: number,
    scale: number,
    species: TreeSpecies,
    collidable: boolean,
    opts: { gap?: number; clear?: number; roadClear?: number; allowOutside?: boolean } = {},
  ): boolean => {
    const gap = opts.gap ?? 2.1;
    const clear = opts.clear ?? 0.32;
    const roadClear = opts.roadClear ?? 0.7;
    if (!opts.allowOutside && (Math.abs(x) > worldHalf - 1.6 || Math.abs(z) > worldHalf - 1.6)) {
      return false;
    }
    if (Math.hypot(x - spawn.x, z - spawn.z) < 2.6) return false;
    if (Math.hypot(x - garageZone.x, z - garageZone.z) < 4.4) return false;
    if (isPointOnRoadList(roads, x, z, roadClear)) return false;
    if (overlapsCabinRect(cabins, x, z, 0.62, 0.62, 0, clear)) return false;
    if (overlapsLotRect(parkingLots, x, z, 0.62, 0.62, clear + 0.1)) return false;
    if (overlapsFencePoint(x, z, 0.5)) return false;
    for (const l of lamps) {
      if (Math.hypot(l.x - x, l.z - z) < 1.25) return false;
    }
    for (const t of trees) {
      if (Math.hypot(t.x - x, t.z - z) < gap) return false;
    }
    trees.push({
      x,
      z,
      scale,
      tint: pickTreeTint(species),
      collidable,
      species,
    });
    return true;
  };

  // Cohesive pocket park inside the chosen landmark block
  const parkBlock = cityBlocks.find((b) => b.park);
  if (parkBlock) {
    const parkPad = 1.2;
    const parkCols = parkBlock.bw >= 11.2 ? 3 : 2;
    const parkRows = parkBlock.bd >= 11.2 ? 3 : 2;
    const usableW = Math.max(0.5, parkBlock.bw - parkPad * 2);
    const usableD = Math.max(0.6, parkBlock.bd - parkPad * 2);
    const parkSpecies: TreeSpecies[] = [
      'pine',
      'frost_oak',
      'pine',
      'ice_birch',
      'frost_oak',
      'pine',
      'ice_birch',
      'frost_oak',
      'pine',
    ];
    let speciesIdx = 0;
    let parkTrees = 0;
    for (let rr = 0; rr < parkRows; rr++) {
      for (let cc = 0; cc < parkCols; cc++) {
        const px =
          parkBlock.x0 + parkPad + ((cc + 0.5) * usableW) / parkCols + (rand() - 0.5) * 0.5;
        const pz =
          parkBlock.z0 + parkPad + ((rr + 0.5) * usableD) / parkRows + (rand() - 0.5) * 0.5;
        const sp = parkSpecies[(speciesIdx + s) % parkSpecies.length];
        speciesIdx++;
        if (
          addTree(px, pz, 0.86 + rand() * 0.22, sp, true, {
            gap: 2.0,
            clear: 0.5,
            roadClear: 0.78,
          })
        ) {
          parkTrees++;
        }
      }
    }
    if (parkTrees >= 3) {
      addTree(
        parkBlock.cx + (rand() - 0.5) * 0.4,
        parkBlock.cz + (rand() - 0.5) * 0.4,
        1.06 + rand() * 0.12,
        'pine',
        true,
        { gap: 1.9, clear: 0.5, roadClear: 0.78 },
      );
    }
  }

  // Charming icy deciduous accents near the village square
  const pocketCoords = [
    { x: -6.2, z: -11.4, scale: 0.9 },
    { x: -12.6, z: -5.4, scale: 0.88 },
    { x: 6.4, z: -11.0, scale: 0.92 },
    { x: -6.6, z: 11.6, scale: 0.92 },
    { x: -12.6, z: 5.5, scale: 0.86 },
    { x: 6.8, z: 11.6, scale: 0.9 },
    { x: 12.6, z: 5.6, scale: 0.88 },
  ];
  for (let i = 0; i < pocketCoords.length; i++) {
    const t = pocketCoords[i];
    const species: TreeSpecies = i % 3 === 0 ? 'frost_oak' : i % 3 === 1 ? 'ice_birch' : 'pine';
    addTree(t.x, t.z, t.scale + (rand() - 0.5) * 0.1, species, true, {
      gap: 2.05,
      clear: 0.5,
      roadClear: 0.85,
    });
  }

  // Street trees line the shoulders of the outer loop & inner lanes
  let streetTrees = 0;
  const streetSpecies = (): TreeSpecies => {
    const r = rand();
    return r < 0.44 ? 'frost_oak' : r < 0.8 ? 'ice_birch' : 'pine';
  };
  const addStreetTree = (x: number, z: number) => {
    if (streetTrees >= 16) return;
    const sc = 0.82 + rand() * 0.26;
    if (addTree(x, z, sc, streetSpecies(), true, { gap: 2.05, clear: 0.3, roadClear: 0.62 })) {
      streetTrees++;
    }
  };
  for (const r of roads) {
    if (!r.isLaneRequired) continue;
    const isV = r.orientation === 'v';
    const outerSide = isV
      ? Math.abs(r.x) >= outerHalf - 0.05
      : Math.abs(r.z) >= outerHalf - 0.05;
    const halfT = isV ? r.w * 0.5 : r.d * 0.5;
    const halfL = isV ? r.d * 0.5 : r.w * 0.5;
    const off = halfT + (outerSide ? 1.45 : 1.2);
    const maxAlong = Math.max(2.4, halfL - halfT - off - 1.6);
    const step = clampValue(outerHalf * 0.5, 8.2, 11.2);
    const n = Math.max(2, Math.round((maxAlong * 2) / step) + 1);
    for (let k = 0; k < n; k++) {
      const along = -maxAlong + (k * (maxAlong * 2)) / (n - 1);
      if (isV) {
        const sides = outerSide ? [Math.sign(r.x)] : [1, -1];
        for (const sgn of sides) addStreetTree(r.x + sgn * off, along);
      } else {
        const sides = outerSide ? [Math.sign(r.z)] : [1, -1];
        for (const sgn of sides) addStreetTree(along, r.z + sgn * off);
      }
    }
  }

  // Outer alpine forest backdrop
  for (let i = 0; i < 185; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = outerHalf + 5.7 + Math.pow(rand(), 0.72) * 26.5;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    addTree(
      x,
      z,
      0.82 + rand() * 0.58,
      pickSpecies(),
      dist < outerHalf + 10.5,
      { gap: 2.65, clear: 1.35, roadClear: 2.0, allowOutside: true },
    );
  }

  // Playful snowmen at plaza corners, front yards & curbside snowbanks
  const snowmanCandidates: Array<{ x: number; z: number }> = [];
  if (hasPlaza) {
    const plazaRoad = roads.find(
      (r) =>
        r.orientation === 'plaza' &&
        Math.abs(r.x - plazaCenter.x) < 0.01 &&
        Math.abs(r.z - plazaCenter.z) < 0.01,
    );
    const plazaHalf = plazaRoad ? Math.min(plazaRoad.w, plazaRoad.d) * 0.5 : 6.0;
    const nearRoad = 2.9 + 1.2;
    const nearEdge = Math.max(nearRoad + 0.3, plazaHalf - 1.05);
    const midDiag = Math.max(nearRoad, plazaHalf * 0.62);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        snowmanCandidates.push({
          x: plazaCenter.x + sx * nearEdge,
          z: plazaCenter.z + sz * nearRoad,
        });
        snowmanCandidates.push({
          x: plazaCenter.x + sx * nearRoad,
          z: plazaCenter.z + sz * nearEdge,
        });
        if (midDiag + 0.8 < plazaHalf) {
          snowmanCandidates.push({
            x: plazaCenter.x + sx * midDiag,
            z: plazaCenter.z + sz * midDiag,
          });
        }
      }
    }
  }
  // Sidewalk corners at inner lane intersections make handy curbside perches
  const innerVLanes = roads.filter(
    (r) => r.orientation === 'v' && r.isLaneRequired && Math.abs(r.x) < outerHalf - 0.05,
  );
  const innerHLanes = roads.filter(
    (r) => r.orientation === 'h' && r.isLaneRequired && Math.abs(r.z) < outerHalf - 0.05,
  );
  for (const rv of innerVLanes) {
    for (const rh of innerHLanes) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          snowmanCandidates.push({
            x: rv.x + sx * (rv.w * 0.5 + 2.1),
            z: rh.z + sz * (rh.d * 0.5 + 2.1),
          });
        }
      }
    }
  }
  // Cozy snowmen guarding front yards along the outer lanes
  for (const c of cabins) {
    if (c.kind !== 'cabin') continue;
    const onPerimeter =
      Math.abs(c.x) > outerHalf - 1 || Math.abs(c.z) > outerHalf - 1 || c.id.startsWith('hood_');
    if (!onPerimeter) continue;
    const off = c.d * 0.5 + 1.15;
    snowmanCandidates.push({
      x: c.x + Math.sin(c.rotY) * off,
      z: c.z + Math.cos(c.rotY) * off,
    });
  }
  if (parkBlock) {
    snowmanCandidates.push({ x: parkBlock.x0 + 1.2, z: parkBlock.z0 + 1.2 });
    snowmanCandidates.push({ x: parkBlock.x1 - 1.2, z: parkBlock.z1 - 1.2 });
  }
  const snowmanShoulder = outerHalf + roadW * 0.5 + 1.12;
  const snowmanFracs = [-0.88, -0.66, -0.44, -0.22, 0.22, 0.44, 0.66, 0.88];
  for (const side of ['n', 's', 'w', 'e'] as const) {
    for (const frac of snowmanFracs) {
      const along = outerHalf * frac;
      if (side === 'n') snowmanCandidates.push({ x: along, z: -snowmanShoulder });
      else if (side === 's') snowmanCandidates.push({ x: along, z: snowmanShoulder });
      else if (side === 'w') snowmanCandidates.push({ x: -snowmanShoulder, z: along });
      else snowmanCandidates.push({ x: snowmanShoulder, z: along });
    }
  }
  snowmanCandidates.push(
    { x: -5.8, z: -5.8 },
    { x: 5.8, z: 5.8 },
    { x: -13.4, z: 4.8 },
    { x: 13.4, z: 4.8 },
    { x: -8.5, z: 13.6 },
    { x: 9.2, z: -4.2 },
    { x: 4.2, z: 13.6 },
    { x: -4.2, z: -13.6 },
  );
  const snowmen: SnowmanItem[] = [];
  const snowmanCap = 5;
  for (const c of snowmanCandidates) {
    if (snowmen.length >= snowmanCap) break;
    if (Math.abs(c.x) > worldHalf - 2 || Math.abs(c.z) > worldHalf - 2) continue;
    if (Math.hypot(c.x - spawn.x, c.z - spawn.z) < 3.2) continue;
    if (Math.hypot(c.x - garageZone.x, c.z - garageZone.z) < 5.5) continue;
    if (isPointOnRoadList(roads, c.x, c.z, 0.32)) continue;
    if (overlapsCabinRect(cabins, c.x, c.z, 0.9, 0.9, 0, 0.25)) continue;
    if (overlapsLotRect(parkingLots, c.x, c.z, 0.9, 0.9, 0.3)) continue;
    if (overlapsFencePoint(c.x, c.z, 0.5)) continue;
    if (lamps.some((l) => Math.hypot(l.x - c.x, l.z - c.z) < 1.4)) continue;
    if (trees.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < 1.3)) continue;
    if (snowmen.some((m) => Math.hypot(m.x - c.x, m.z - c.z) < 3.5)) continue;
    snowmen.push({
      id: snowmen.length + 1,
      x: c.x,
      z: c.z,
      radius: 0.65,
      knocked: false,
      knockTimer: 0,
      fallAngle: 0,
      fallDirX: 1,
      fallDirZ: 0,
      wobble: 0,
    });
  }

  // Collidable granite boulders
  const rocks: RockPlacement[] = [];
  const innerRockCandidates = [
    { x: -13.2, z: 0.5 },
    { x: 13.2, z: -0.5 },
    { x: -4.2, z: -13.2 },
    { x: 4.5, z: 13.2 },
    { x: -13.6, z: -4.8 },
    { x: 13.6, z: 4.8 },
  ];
  for (let i = 0; i < innerRockCandidates.length; i++) {
    const rc = innerRockCandidates[i];
    if (
      rand() > 0.3 &&
      !overlapsCabinRect(cabins, rc.x, rc.z, 1.1, 1.1, 0, 0.4) &&
      !overlapsLotRect(parkingLots, rc.x, rc.z, 1.1, 1.1, 0.45) &&
      !isPointOnRoadList(roads, rc.x, rc.z, 0.65) &&
      !overlapsFencePoint(rc.x, rc.z, 0.6) &&
      lamps.every((l) => Math.hypot(l.x - rc.x, l.z - rc.z) > 1.4) &&
      trees.every((t) => Math.hypot(t.x - rc.x, t.z - rc.z) > 1.7) &&
      snowmen.every((m) => Math.hypot(m.x - rc.x, m.z - rc.z) > 1.5)
    ) {
      rocks.push({
        x: rc.x,
        z: rc.z,
        scale: 0.72 + rand() * 0.35,
        rotY: rand() * Math.PI * 2,
      });
    }
  }
  for (let i = 0; i < 34; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = outerHalf + 5.2 + rand() * 12.5;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (isPointOnRoadList(roads, x, z, 1.2)) continue;
    if (overlapsCabinRect(cabins, x, z, 1.1, 1.1, 0, 0.8)) continue;
    if (overlapsLotRect(parkingLots, x, z, 1.1, 1.1, 0.8)) continue;
    if (overlapsFencePoint(x, z, 0.8)) continue;
    if (lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 1.4)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6)) continue;
    if (rocks.some((r) => Math.hypot(r.x - x, r.z - z) < 1.9)) continue;
    if (snowmen.some((m) => Math.hypot(m.x - x, m.z - z) < 1.4)) continue;
    rocks.push({
      x,
      z,
      scale: 0.65 + rand() * 0.78,
      rotY: rand() * Math.PI * 2,
    });
  }

  // Pickups along drift lines
  const pickupDefs: Array<{ x: number; z: number; kind: 'cocoa' | 'pinecone' }> = [
    { x: plazaCenter.x, z: plazaCenter.z - 5.0, kind: 'pinecone' },
    { x: plazaCenter.x + 5.0, z: plazaCenter.z, kind: 'pinecone' },
    { x: plazaCenter.x, z: plazaCenter.z + 5.0, kind: 'cocoa' },
    { x: plazaCenter.x - 5.0, z: plazaCenter.z, kind: 'pinecone' },
    { x: -outerHalf, z: -outerHalf, kind: 'cocoa' },
    { x: outerHalf, z: outerHalf, kind: 'cocoa' },
    { x: -outerHalf, z: outerHalf, kind: 'pinecone' },
    { x: 0, z: -outerHalf, kind: 'pinecone' },
    { x: 0, z: outerHalf, kind: 'pinecone' },
    { x: -outerHalf, z: 0, kind: 'pinecone' },
    { x: outerHalf, z: 0, kind: 'pinecone' },
    { x: -outerHalf * 0.6, z: -outerHalf, kind: 'pinecone' },
    { x: outerHalf * 0.6, z: outerHalf, kind: 'pinecone' },
  ];
  for (const lot of parkingLots) {
    if (lot.plowable) {
      pickupDefs.push({ x: lot.x, z: lot.z, kind: 'cocoa' });
    }
  }
  const pickups: PickupItem[] = pickupDefs.map((d, idx) => ({
    id: idx + 1,
    kind: d.kind,
    x: d.x,
    z: d.z,
    collected: false,
    respawnTimer: 0,
    bobPhase: idx * 0.7,
  }));

  // Traffic maps: one right-hand lane loop per lane-required road, plus ring maps
  const trafficPaths: Array<Array<{ x: number; z: number }>> = [];
  const laneOffset = 1.55;
  for (const r of roads) {
    if (!r.isLaneRequired || r.orientation === 'plaza') continue;
    const hw = r.w * 0.5;
    const hd = r.d * 0.5;
    // Loop around the road rect, inset to the right-hand lane
    const loop = [
      { x: r.x - hw + laneOffset, z: r.z - hd + laneOffset },
      { x: r.x + hw - laneOffset, z: r.z - hd + laneOffset },
      { x: r.x + hw - laneOffset, z: r.z + hd - laneOffset },
      { x: r.x - hw + laneOffset, z: r.z + hd - laneOffset },
    ];
    if (loop.every((p) => Math.abs(p.x) < worldHalf && Math.abs(p.z) < worldHalf)) {
      trafficPaths.push(loop);
    }
  }
  // Ring maps around the outer loop and inner block (always present)
  const laneOuter = outerHalf + 1.55;
  const laneInner = outerHalf - 1.55;
  trafficPaths.push([
    { x: -laneOuter, z: -laneOuter },
    { x: -laneOuter, z: laneOuter },
    { x: laneOuter, z: laneOuter },
    { x: laneOuter, z: -laneOuter },
  ]);
  trafficPaths.push([
    { x: -laneInner, z: -laneInner },
    { x: laneInner, z: -laneInner },
    { x: laneInner, z: laneInner },
    { x: -laneInner, z: laneInner },
  ]);
  if (hasPlaza) {
    const plazaRoad = roads.find(
      (r) => r.orientation === 'plaza' && Math.abs(r.x - plazaCenter.x) < 0.01 && Math.abs(r.z - plazaCenter.z) < 0.01,
    );
    const pr = (plazaRoad ? Math.min(plazaRoad.w, plazaRoad.d) * 0.5 : 6.0) + 1.2;
    trafficPaths.push([
      { x: plazaCenter.x - pr, z: plazaCenter.z - pr },
      { x: plazaCenter.x + pr, z: plazaCenter.z - pr },
      { x: plazaCenter.x + pr, z: plazaCenter.z + pr },
      { x: plazaCenter.x - pr, z: plazaCenter.z + pr },
    ]);
  }

  // Pedestrian sidewalk patrol loops hugging road shoulders
  const swOuter = outerHalf + 3.85;
  const swInner = outerHalf - 3.9;
  const pedestrianPaths: Array<Array<{ x: number; z: number }>> = [
    [{ x: -swOuter, z: -12 }, { x: -swOuter, z: 12 }],
    [{ x: swOuter, z: 12 }, { x: swOuter, z: -12 }],
    [{ x: -12, z: -swOuter }, { x: 12, z: -swOuter }],
    [{ x: 12, z: swOuter }, { x: -12, z: swOuter }],
    [{ x: -swInner, z: -7.5 }, { x: -swInner, z: 7.5 }],
    [{ x: swInner, z: 7.5 }, { x: swInner, z: -7.5 }],
    [{ x: -7.5, z: -swInner }, { x: 7.5, z: -swInner }],
    [{ x: 7.5, z: swInner }, { x: -7.5, z: swInner }],
  ];

  return {
    shift: s,
    archetype,
    archetypeName: ARCHETYPE_NAMES[archetype],
    worldHalf,
    worldSize,
    outerHalf,
    mapSizeLabel,
    densityLabel: cfg.densityLabel,
    spawn,
    garageZone,
    hasPlaza,
    plazaCenter,
    roads,
    cabins,
    parkingLots,
    lamps,
    fences,
    rocks,
    trees,
    collidableTrees: trees.filter((t) => t.collidable),
    scenicTrees: trees.filter((t) => !t.collidable),
    snowmen,
    pickups,
    trafficPaths,
    pedestrianPaths,
  };
}

export function createRectCollidersFromLayout(layout: TownLayout): RectCollider[] {
  const cabinRects: RectCollider[] = layout.cabins.map((c) => {
    const rotated = Math.abs(Math.sin(c.rotY)) > 0.5 && c.kind !== 'garage';
    return {
      id: c.id,
      x: c.x,
      z: c.z,
      halfW: (rotated ? c.d : c.w) * 0.5 + 0.15,
      halfD: (rotated ? c.w : c.d) * 0.5 + 0.15,
      kind: c.kind,
      hp: c.kind === 'water_tower' ? 4 : 3,
      maxHp: c.kind === 'water_tower' ? 4 : 3,
      damageLevel: 0,
      broken: false,
      hitCooldown: 0,
      wobble: 0,
      fallAngle: 0,
      fallDirX: 0,
      fallDirZ: 1,
    };
  });

  const fenceRects: RectCollider[] = layout.fences.map((f, idx) => {
    const rotated = Math.abs(Math.sin(f.rotY)) > 0.5;
    return {
      id: `fence_${idx}`,
      x: f.x,
      z: f.z,
      halfW: rotated ? 0.35 : f.length * 0.5,
      halfD: rotated ? f.length * 0.5 : 0.35,
      kind: 'fence',
      hp: 2,
      maxHp: 2,
      damageLevel: 0,
      broken: false,
      hitCooldown: 0,
      wobble: 0,
      fallAngle: 0,
      fallDirX: 0,
      fallDirZ: 1,
    };
  });

  return [...cabinRects, ...fenceRects];
}

export function createCircleCollidersFromLayout(layout: TownLayout): CircleCollider[] {
  const lamps: CircleCollider[] = layout.lamps.map((l, idx) => ({
    id: `lamp_${idx}`,
    x: l.x,
    z: l.z,
    radius: 0.34,
    kind: 'lamp',
    hp: 1,
    maxHp: 1,
    damageLevel: 0,
    felled: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
  }));

  const trees: CircleCollider[] = layout.collidableTrees.map((t, idx) => ({
    id: `tree_${idx}`,
    x: t.x,
    z: t.z,
    radius: 0.58 * t.scale,
    kind: 'tree',
    hp: 2,
    maxHp: 2,
    damageLevel: 0,
    felled: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
  }));

  const rocks: CircleCollider[] = layout.rocks.map((r, idx) => ({
    id: `rock_${idx}`,
    x: r.x,
    z: r.z,
    radius: 0.72 * r.scale,
    kind: 'rock',
    hp: 99,
    maxHp: 99,
    damageLevel: 0,
    felled: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
  }));

  return [...lamps, ...trees, ...rocks];
}

export function createInitialTraffic(layout: TownLayout): TrafficCar[] {
  const cfg = getShiftConfig(layout.shift);
  const cars: TrafficCar[] = [];
  const count = Math.min(16, cfg.trafficCount + Math.floor(layout.worldHalf / 14));
  for (let i = 0; i < count; i++) {
    const path = layout.trafficPaths[i % layout.trafficPaths.length];
    const startIdx = (i * 2) % path.length;
    const nextIdx = (startIdx + 1) % path.length;
    const a = path[startIdx];
    const b = path[nextIdx];
    const frac = ((i * 0.31) % 0.7) + 0.15;
    const x = a.x + (b.x - a.x) * frac;
    const z = a.z + (b.z - a.z) * frac;
    const style = CAR_STYLES[(i + layout.shift) % CAR_STYLES.length];
    const baseSpeed =
      style === 'sports'
        ? 5.8
        : style === 'van' || style === 'truck'
          ? 3.9
          : 4.5 + (i % 3) * 0.5;
    const radius = style === 'truck' || style === 'van' ? 1.28 : style === 'sports' ? 1.05 : 1.15;
    cars.push({
      id: i + 1,
      x,
      z,
      heading: Math.atan2(b.x - a.x, b.z - a.z),
      speed: baseSpeed,
      baseSpeed,
      color: TRAFFIC_COLORS[(i * 2 + layout.shift) % TRAFFIC_COLORS.length],
      style,
      radius,
      waypoints: path,
      wpIndex: nextIdx,
      hitCooldown: 0,
      stalledTimer: 0,
      hornCooldown: 0,
      pushVx: 0,
      pushVz: 0,
      pushCostTimer: 0,
      pushCount: 0,
      turning: null,
      turnTimer: 0,
      yieldTimer: 0,
      yieldSide: 0,
    });
  }
  return cars;
}

const COAT_COLORS = [0xd64933, 0x2a6f97, 0xe09f3e, 0x3d8a64, 0x7b4b94, 0xc95f7c];
const HAT_COLORS = [0x263849, 0xf2e2c4, 0x8f2419, 0x2d6a4f, 0xf4b63e];

export function createInitialPedestrians(layout: TownLayout): Pedestrian[] {
  const cfg = getShiftConfig(layout.shift);
  const peds: Pedestrian[] = [];
  for (let i = 0; i < cfg.pedestrianCount; i++) {
    const path = layout.pedestrianPaths[i % layout.pedestrianPaths.length];
    const a = path[0];
    const b = path[1];
    const t = ((i * 0.37) % 0.8) + 0.1;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    peds.push({
      id: i + 1,
      x,
      z,
      heading: Math.atan2(b.x - a.x, b.z - a.z),
      speed: 1.45 + (i % 3) * 0.25,
      coatColor: COAT_COLORS[i % COAT_COLORS.length],
      hatColor: HAT_COLORS[(i * 2) % HAT_COLORS.length],
      phase: i * 1.1,
      waypoints: path,
      wpIndex: i % 2 === 0 ? 1 : 0,
      bonked: false,
      bonkTimer: 0,
      fallAngle: 0,
      fallDirX: 1,
      fallDirZ: 0,
      hitCooldown: 0,
      yellCooldown: 0,
      yellTimer: 0,
      avoidTimer: 0,
      avoidSide: 0,
    });
  }
  return peds;
}

// Default Shift 1 exports so existing tests and references continue to work smoothly
export const DEFAULT_LAYOUT = generateShiftLayout(1);
export const PLAYER_SPAWN = DEFAULT_LAYOUT.spawn;
export const ROAD_SEGMENTS = DEFAULT_LAYOUT.roads;
export const CABIN_PLACEMENTS = DEFAULT_LAYOUT.cabins;
export const LAMP_PLACEMENTS = DEFAULT_LAYOUT.lamps;
export const FENCE_PLACEMENTS = DEFAULT_LAYOUT.fences;
export const ROCK_PLACEMENTS = DEFAULT_LAYOUT.rocks;
export const TREE_PLACEMENTS = DEFAULT_LAYOUT.trees;
export const COLLIDABLE_TREES = DEFAULT_LAYOUT.collidableTrees;
export const SCENIC_TREES = DEFAULT_LAYOUT.scenicTrees;
export const RECT_COLLIDERS = createRectCollidersFromLayout(DEFAULT_LAYOUT);
export const CIRCLE_COLLIDERS = createCircleCollidersFromLayout(DEFAULT_LAYOUT);

export function isPointOnRoad(x: number, z: number, margin = 0): boolean {
  return isPointOnRoadList(ROAD_SEGMENTS, x, z, margin);
}

export function createInitialSnowmen(): SnowmanItem[] {
  return DEFAULT_LAYOUT.snowmen.map((s) => ({ ...s }));
}

export function createInitialPickups(): PickupItem[] {
  return DEFAULT_LAYOUT.pickups.map((p) => ({ ...p }));
}

export function createRectColliders(): RectCollider[] {
  return createRectCollidersFromLayout(DEFAULT_LAYOUT);
}

export function createCircleColliders(): CircleCollider[] {
  return createCircleCollidersFromLayout(DEFAULT_LAYOUT);
}
