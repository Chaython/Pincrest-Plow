import { SNOW_GRID_RES, WORLD_HALF, WORLD_SIZE } from './config';
import {
  DEFAULT_LAYOUT,
  isPointOnRoadList,
  type ParkingLotPlacement,
} from './townLayout';
import type { LaneStatus, RoadSegment, SnowPatternId } from './types';

export interface PlowResult {
  clearedAmount: number;
  displacedAmount: number;
  cellsTouched: number;
  worldX: number;
  worldZ: number;
  clearedJustNow: boolean;
}

interface LaneTracker {
  roadId: number;
  laneATotal: number;
  laneBTotal: number;
  laneAIndices: number[];
  laneBIndices: number[];
}

export class SnowGrid {
  readonly res: number;
  worldHalf = WORLD_HALF;
  worldSize = WORLD_SIZE;
  cellSize: number;
  readonly depths: Float32Array;
  readonly plowable: Uint8Array;
  readonly parkingMask: Uint8Array;
  readonly initialRoadDepth: Float32Array;
  roads: RoadSegment[] = DEFAULT_LAYOUT.roads;
  private parkingLots: ParkingLotPlacement[] = DEFAULT_LAYOUT.parkingLots;
  private laneTrackers: LaneTracker[] = [];
  private lotTrackers: Array<{ indices: number[]; total: number }> = [];
  totalPlowableCells = 0;
  clearedCells = 0;
  dirty = true;
  private lastMinX = 0;
  private lastMaxX = 0;
  private lastMinZ = 0;
  private lastMaxZ = 0;
  private hasDirtyRect = false;

  constructor(
    res = SNOW_GRID_RES,
    roads: RoadSegment[] = DEFAULT_LAYOUT.roads,
    worldHalf = WORLD_HALF,
    parkingLots: ParkingLotPlacement[] = DEFAULT_LAYOUT.parkingLots,
  ) {
    this.res = res;
    this.worldHalf = worldHalf;
    this.worldSize = worldHalf * 2;
    this.cellSize = this.worldSize / res;
    const count = res * res;
    this.depths = new Float32Array(count);
    this.plowable = new Uint8Array(count);
    this.parkingMask = new Uint8Array(count);
    this.initialRoadDepth = new Float32Array(count);
    this.setRoads(roads, worldHalf, parkingLots);
    this.reset(0.8, 1, 'calm', { x: 0, z: -12.5 });
  }

  setRoads(
    roads: RoadSegment[],
    worldHalf = this.worldHalf,
    parkingLots: ParkingLotPlacement[] = [],
  ): void {
    this.roads = roads;
    this.parkingLots = parkingLots;
    this.worldHalf = worldHalf;
    this.worldSize = worldHalf * 2;
    this.cellSize = this.worldSize / this.res;
    this.bakeRoadMask();
  }

  private bakeRoadMask(): void {
    let total = 0;
    const trackers: LaneTracker[] = [];
    for (const r of this.roads) {
      if (r.isLaneRequired) {
        trackers.push({
          roadId: r.id,
          laneATotal: 0,
          laneBTotal: 0,
          laneAIndices: [],
          laneBIndices: [],
        });
      }
    }

    const lotTrackers: Array<{ indices: number[]; total: number }> = [];
    for (const lot of this.parkingLots) {
      if (lot.plowable) {
        lotTrackers.push({ indices: [], total: 0 });
      }
    }

    for (let gz = 0; gz < this.res; gz++) {
      const wz = this.gridToWorld(gz);
      for (let gx = 0; gx < this.res; gx++) {
        const wx = this.gridToWorld(gx);
        const idx = gz * this.res + gx;
        const onRoad = isPointOnRoadList(this.roads, wx, wz, -0.15);
        let inDecorLot = false;
        let inPlowableLotIdx = -1;
        if (!onRoad && this.parkingLots.length > 0) {
          let plowLotCursor = 0;
          for (const lot of this.parkingLots) {
            const inside =
              Math.abs(wx - lot.x) <= lot.w * 0.5 && Math.abs(wz - lot.z) <= lot.d * 0.5;
            if (lot.plowable) {
              if (inside) inPlowableLotIdx = plowLotCursor;
              plowLotCursor++;
            } else if (inside) {
              inDecorLot = true;
            }
          }
        }
        const isPlowableCell = onRoad || inPlowableLotIdx >= 0;
        this.plowable[idx] = isPlowableCell ? 1 : 0;
        this.parkingMask[idx] = !isPlowableCell && inDecorLot ? 1 : 0;

        if (isPlowableCell) {
          total++;
          if (inPlowableLotIdx >= 0) {
            lotTrackers[inPlowableLotIdx].indices.push(idx);
            lotTrackers[inPlowableLotIdx].total++;
          }
        }
        if (onRoad) {
          let tCursor = 0;
          for (const r of this.roads) {
            if (!r.isLaneRequired) continue;
            const tracker = trackers[tCursor++];
            const hw = r.w * 0.5 - 0.15;
            const hd = r.d * 0.5 - 0.15;
            if (Math.abs(wx - r.x) <= hw && Math.abs(wz - r.z) <= hd) {
              if (r.orientation === 'h') {
                if (wz < r.z) {
                  tracker.laneAIndices.push(idx);
                  tracker.laneATotal++;
                } else {
                  tracker.laneBIndices.push(idx);
                  tracker.laneBTotal++;
                }
              } else {
                if (wx < r.x) {
                  tracker.laneAIndices.push(idx);
                  tracker.laneATotal++;
                } else {
                  tracker.laneBIndices.push(idx);
                  tracker.laneBTotal++;
                }
              }
            }
          }
        }
      }
    }

    this.laneTrackers = trackers.filter((t) => t.laneATotal > 0 && t.laneBTotal > 0);
    this.lotTrackers = lotTrackers.filter((t) => t.total > 0);
    this.totalPlowableCells = Math.max(1, total);
  }

  gridToWorld(g: number): number {
    return -this.worldHalf + (g + 0.5) * this.cellSize;
  }

  worldToGrid(w: number): number {
    return Math.floor(((w + this.worldHalf) / this.worldSize) * this.res);
  }

  reset(
    baseDepth = 0.82,
    shiftSeed = 1,
    pattern: SnowPatternId = 'calm',
    spawnClear = { x: 0, z: -12.5 },
  ): void {
    for (let gz = 0; gz < this.res; gz++) {
      const wz = this.gridToWorld(gz);
      for (let gx = 0; gx < this.res; gx++) {
        const wx = this.gridToWorld(gx);
        const idx = gz * this.res + gx;
        let drift = 0;

        if (pattern === 'drifts') {
          // Pronounced parallel crosswind snowbanks across roads
          drift = Math.sin(wx * 0.34 + shiftSeed * 1.4) * 0.24 + Math.cos(wz * 0.14) * 0.08;
        } else if (pattern === 'squall') {
          // Sharp diagonal wind-scoured ridges
          drift = Math.sin((wx * 0.42 - wz * 0.36) + shiftSeed) * 0.25;
        } else if (pattern === 'noreaster') {
          // Thick undulating heavy accumulation drifts
          drift =
            0.12 +
            Math.sin(wx * 0.28 + shiftSeed * 2.1) * 0.18 +
            Math.cos(wz * 0.31 - shiftSeed * 1.3) * 0.16;
        } else if (pattern === 'gusts') {
          // Concentric swirling vortex ripples from center
          const r = Math.hypot(wx, wz);
          const a = Math.atan2(wz, wx);
          drift = Math.sin(r * 0.45 - shiftSeed + a * 2) * 0.22;
        } else {
          // Calm gentle layered ripples
          drift =
            Math.sin(wx * 0.24 + shiftSeed * 1.7) * Math.cos(wz * 0.21 - shiftSeed * 1.1) * 0.16 +
            Math.sin((wx + wz) * 0.37 + shiftSeed * 0.9) * 0.08;
        }

        if (this.plowable[idx]) {
          // Deep opaque blanket over unplowed roads & plowable parking lots
          const val = Math.max(0.68, Math.min(1.08, baseDepth + 0.12 + drift));
          this.depths[idx] = val;
          this.initialRoadDepth[idx] = val;
        } else {
          this.depths[idx] = Math.max(0.82, Math.min(1.32, 1.02 + drift * 0.65));
          this.initialRoadDepth[idx] = this.depths[idx];
        }
      }
    }
    this.clearCircle(spawnClear.x, spawnClear.z, 1.35, 0.06, false);
    this.recountCleared();
    this.markAllDirty();
  }

  private markAllDirty(): void {
    this.dirty = true;
    this.lastMinX = 0;
    this.lastMaxX = this.res - 1;
    this.lastMinZ = 0;
    this.lastMaxZ = this.res - 1;
    this.hasDirtyRect = true;
  }

  private expandDirty(gx: number, gz: number): void {
    if (!this.hasDirtyRect) {
      this.lastMinX = gx;
      this.lastMaxX = gx;
      this.lastMinZ = gz;
      this.lastMaxZ = gz;
      this.hasDirtyRect = true;
    } else {
      if (gx < this.lastMinX) this.lastMinX = gx;
      if (gx > this.lastMaxX) this.lastMaxX = gx;
      if (gz < this.lastMinZ) this.lastMinZ = gz;
      if (gz > this.lastMaxZ) this.lastMaxZ = gz;
    }
    this.dirty = true;
  }

  consumeDirtyRect(): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
    if (!this.dirty || !this.hasDirtyRect) return null;
    const rect = {
      minX: Math.max(0, this.lastMinX),
      maxX: Math.min(this.res - 1, this.lastMaxX),
      minZ: Math.max(0, this.lastMinZ),
      maxZ: Math.min(this.res - 1, this.lastMaxZ),
    };
    this.dirty = false;
    this.hasDirtyRect = false;
    return rect;
  }

  private recountCleared(): void {
    let cleared = 0;
    for (let i = 0; i < this.depths.length; i++) {
      if (this.plowable[i] && this.depths[i] <= 0.16) {
        cleared++;
      }
    }
    this.clearedCells = cleared;
  }

  private clearCircle(cx: number, cz: number, radius: number, residual = 0.04, trackBerm = true): PlowResult {
    const minGX = Math.max(0, this.worldToGrid(cx - radius - 1));
    const maxGX = Math.min(this.res - 1, this.worldToGrid(cx + radius + 1));
    const minGZ = Math.max(0, this.worldToGrid(cz - radius - 1));
    const maxGZ = Math.min(this.res - 1, this.worldToGrid(cz + radius + 1));

    let clearedAmount = 0;
    let cellsTouched = 0;
    let sumX = 0;
    let sumZ = 0;
    let clearedJustNow = false;

    for (let gz = minGZ; gz <= maxGZ; gz++) {
      const wz = this.gridToWorld(gz);
      for (let gx = minGX; gx <= maxGX; gx++) {
        const wx = this.gridToWorld(gx);
        const dist = Math.hypot(wx - cx, wz - cz);
        if (dist > radius) continue;
        const idx = gz * this.res + gx;
        const prev = this.depths[idx];
        if (!this.plowable[idx]) {
          if (trackBerm && prev < 1.35) {
            this.depths[idx] = Math.min(1.35, prev + 0.03);
            this.expandDirty(gx, gz);
          }
          continue;
        }
        if (prev > residual) {
          const edge = dist / radius;
          const target = residual + (edge > 0.78 ? (edge - 0.78) * 0.18 : 0);
          if (prev > target) {
            const removed = prev - target;
            this.depths[idx] = target;
            this.expandDirty(gx, gz);
            clearedAmount += removed;
            cellsTouched++;
            sumX += wx;
            sumZ += wz;
            if (prev > 0.16 && target <= 0.16) {
              this.clearedCells++;
              clearedJustNow = true;
            }
          }
        }
      }
    }

    return {
      clearedAmount,
      displacedAmount: 0,
      cellsTouched,
      worldX: cellsTouched > 0 ? sumX / cellsTouched : cx,
      worldZ: cellsTouched > 0 ? sumZ / cellsTouched : cz,
      clearedJustNow,
    };
  }

  /**
   * Physically plows snow off swept cells and redistributes the removed volume:
   * - Side windrow berms pile up along the trailing blade edges (on road OR shoulders)
   * - Rolling bow-wave snow builds slightly ahead of the blade
   * - Heated edge / flying spray accounts for a modest melt/loss fraction
   */
  plowBlade(
    truckX: number,
    truckZ: number,
    heading: number,
    bladeHalfWidth: number,
    bladeOffsetForward: number,
    bladeDepth: number,
    driftSideSign: number,
    moveSpeed = 6.0,
    meltFactor = 0.0,
  ): PlowResult {
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    const bladeX = truckX + fwdX * bladeOffsetForward;
    const bladeZ = truckZ + fwdZ * bladeOffsetForward;

    // Stationary/idle plow moves zero snow and throws zero spray
    if (Math.abs(moveSpeed) < 0.35) {
      return {
        clearedAmount: 0,
        displacedAmount: 0,
        cellsTouched: 0,
        worldX: bladeX,
        worldZ: bladeZ,
        clearedJustNow: false,
      };
    }

    const boundR = Math.hypot(bladeHalfWidth + 1.4, bladeDepth + 1.4);
    const minGX = Math.max(0, this.worldToGrid(bladeX - boundR));
    const maxGX = Math.min(this.res - 1, this.worldToGrid(bladeX + boundR));
    const minGZ = Math.max(0, this.worldToGrid(bladeZ - boundR));
    const maxGZ = Math.min(this.res - 1, this.worldToGrid(bladeZ + boundR));

    let clearedAmount = 0;
    let cellsTouched = 0;
    let sumX = 0;
    let sumZ = 0;
    let clearedJustNow = false;

    const sidePrimaryTargets: number[] = [];
    const sideSecondaryTargets: number[] = [];
    const frontTargets: number[] = [];

    for (let gz = minGZ; gz <= maxGZ; gz++) {
      const wz = this.gridToWorld(gz);
      for (let gx = minGX; gx <= maxGX; gx++) {
        const wx = this.gridToWorld(gx);
        const dx = wx - bladeX;
        const dz = wz - bladeZ;
        const localFwd = dx * fwdX + dz * fwdZ;
        const localRight = dx * rightX + dz * rightZ;

        const insideSwath =
          Math.abs(localRight) <= bladeHalfWidth && Math.abs(localFwd) <= bladeDepth * 0.52;

        const idx = gz * this.res + gx;
        const prev = this.depths[idx];

        if (insideSwath) {
          if (!this.plowable[idx]) {
            continue;
          }
          const residual = 0.03;
          if (prev > residual) {
            const removed = prev - residual;
            this.depths[idx] = residual;
            this.expandDirty(gx, gz);
            clearedAmount += removed;
            cellsTouched++;
            sumX += wx;
            sumZ += wz;
            if (prev > 0.16 && residual <= 0.16) {
              this.clearedCells++;
              clearedJustNow = true;
            }
          }
        } else if (this.parkingMask[idx] === 0) {
          const absR = Math.abs(localRight);
          const inSideBand =
            absR > bladeHalfWidth &&
            absR <= bladeHalfWidth + 1.25 &&
            Math.abs(localFwd) <= bladeDepth * 0.85;
          const inFrontBand =
            absR <= bladeHalfWidth * 0.92 &&
            localFwd > bladeDepth * 0.52 &&
            localFwd <= bladeDepth * 0.52 + 1.05;

          if (inSideBand) {
            if (localRight * driftSideSign >= 0) {
              sidePrimaryTargets.push(idx);
            } else {
              sideSecondaryTargets.push(idx);
            }
          } else if (inFrontBand && moveSpeed > 0.4) {
            frontTargets.push(idx);
          }
        }
      }
    }

    // Physically redistribute displaced snow volume into raised berms & forward bow-wave!
    let displacedAmount = 0;
    const depositCell = (idx: number, amount: number) => {
      if (amount <= 0.0005) return;
      const prev = this.depths[idx];
      const maxCap = this.plowable[idx] ? 1.48 : 1.88;
      if (prev >= maxCap) return;
      const next = Math.min(maxCap, prev + amount);
      const added = next - prev;
      if (added <= 0) return;
      this.depths[idx] = next;
      if (this.plowable[idx] && prev <= 0.16 && next > 0.16) {
        this.clearedCells = Math.max(0, this.clearedCells - 1);
      }
      const gx = idx % this.res;
      const gz = Math.floor(idx / this.res);
      this.expandDirty(gx, gz);
      displacedAmount += added;
    };

    if (clearedAmount > 0.01) {
      const keepFrac = Math.max(0.25, Math.min(0.86, 0.82 - meltFactor));
      const totalToMove = clearedAmount * keepFrac;
      const primaryBudget = totalToMove * 0.52;
      const secondaryBudget = totalToMove * 0.2;
      const frontBudget = totalToMove * 0.28;

      if (sidePrimaryTargets.length > 0) {
        const per = primaryBudget / sidePrimaryTargets.length;
        for (const idx of sidePrimaryTargets) depositCell(idx, per);
      }
      if (sideSecondaryTargets.length > 0) {
        const per = secondaryBudget / sideSecondaryTargets.length;
        for (const idx of sideSecondaryTargets) depositCell(idx, per);
      }
      if (frontTargets.length > 0) {
        const per = frontBudget / frontTargets.length;
        for (const idx of frontTargets) depositCell(idx, per);
      }
    }

    return {
      clearedAmount,
      displacedAmount,
      cellsTouched,
      worldX: cellsTouched > 0 ? sumX / cellsTouched : bladeX,
      worldZ: cellsTouched > 0 ? sumZ / cellsTouched : bladeZ,
      clearedJustNow,
    };
  }

  /** Ultra mode: stochastic per-grain deposition + bead roll-off into neighbors. */
  addSnowfallUltra(rate: number, dt: number, wind?: { x: number; z: number }): void {
    if (rate <= 0 || dt <= 0) return;
    const delta = rate * dt;
    for (let gz = 0; gz < this.res; gz++) {
      const rowBase = gz * this.res;
      for (let gx = 0; gx < this.res; gx++) {
        const idx = rowBase + gx;
        if (!this.plowable[idx]) continue;
        const prev = this.depths[idx];
        if (prev >= 0.92) continue;
        // Individual grains: each cell gets a random fraction of the fall
        const grain = 0.55 + Math.random() * 0.9;
        let next = Math.min(0.92, prev + delta * grain);
        // Beading: saturated cells shed grains downhill to a random neighbor
        if (next > 0.55 && Math.random() < 0.18) {
          const nx = gx + (Math.random() < 0.5 ? 1 : -1);
          const nz = gz + (Math.random() < 0.5 ? 1 : -1);
          if (nx >= 0 && nx < this.res && nz >= 0 && nz < this.res) {
            const nIdx = nz * this.res + nx;
            if (this.plowable[nIdx]) {
              this.depths[nIdx] = Math.min(0.92, this.depths[nIdx] + delta * 0.4);
              next -= delta * 0.3;
            }
          }
        }
        this.depths[idx] = next;
        if (prev <= 0.16 && next > 0.16) {
          this.clearedCells = Math.max(0, this.clearedCells - 1);
        }
      }
    }
  }

  addSnowfall(rate: number, dt: number, wind?: { x: number; z: number }): void {
    if (rate <= 0 || dt <= 0) return;
    const delta = rate * dt;
    const windSpeed = wind ? Math.hypot(wind.x, wind.z) : 0;
    const useWind = Boolean(wind) && windSpeed > 0.05;
    const dirX = useWind ? wind!.x / windSpeed : 0;
    const dirZ = useWind ? wind!.z / windSpeed : 0;
    // Modest downwind deposition bias that averages ~1 across the symmetric map,
    // so wind steers WHERE snow builds without changing overall shift pacing.
    const bias = useWind ? Math.min(0.28, 0.035 * windSpeed) : 0;
    const invHalf = 1 / Math.max(1, this.worldHalf);
    let changedMinX = this.res;
    let changedMaxX = -1;
    let changedMinZ = this.res;
    let changedMaxZ = -1;

    for (let gz = 0; gz < this.res; gz++) {
      const wz = this.gridToWorld(gz);
      const rowBase = gz * this.res;
      for (let gx = 0; gx < this.res; gx++) {
        const idx = rowBase + gx;
        if (!this.plowable[idx]) continue;
        const prev = this.depths[idx];
        if (prev >= 0.92) continue;
        let localDelta = delta;
        if (useWind) {
          const wx = this.gridToWorld(gx);
          const along = Math.max(-1, Math.min(1, (wx * dirX + wz * dirZ) * invHalf));
          localDelta = delta * (1 + bias * along);
        }
        const next = Math.min(0.92, prev + localDelta);
        if (next !== prev) {
          this.depths[idx] = next;
          changedMinX = Math.min(changedMinX, gx);
          changedMaxX = Math.max(changedMaxX, gx);
          changedMinZ = Math.min(changedMinZ, gz);
          changedMaxZ = Math.max(changedMaxZ, gz);
          if (prev <= 0.16 && next > 0.16) {
            this.clearedCells = Math.max(0, this.clearedCells - 1);
          }
        }
      }
    }
    if (changedMaxX >= 0) {
      // Keep the existing plow dirty rectangle, but don't upload the whole grid
      // for a small snowfall update.
      this.expandDirty(changedMinX, changedMinZ);
      this.expandDirty(changedMaxX, changedMaxZ);
    }
  }

  getDepthAt(wx: number, wz: number): number {
    const gx = Math.max(0, Math.min(this.res - 1, this.worldToGrid(wx)));
    const gz = Math.max(0, Math.min(this.res - 1, this.worldToGrid(wz)));
    return this.depths[gz * this.res + gx];
  }

  getClearedFraction(): number {
    return Math.max(0, Math.min(1, this.clearedCells / this.totalPlowableCells));
  }

  /**
   * Computes dual-lane clearance percentage for every required road segment.
   * Shift only clears when BOTH lanes on ALL roads meet targetLanePct.
   */
  getLaneStatuses(targetLanePct: number): {
    lanes: LaneStatus[];
    lanesCleared: number;
    lanesTotal: number;
    roadsCleared: number;
    roadsTotal: number;
    lotsCleared: number;
    lotsTotal: number;
    allCleared: boolean;
  } {
    let lanesCleared = 0;
    let roadsCleared = 0;
    const lanes: LaneStatus[] = [];

    for (const tr of this.laneTrackers) {
      let aClr = 0;
      for (let i = 0; i < tr.laneAIndices.length; i++) {
        if (this.depths[tr.laneAIndices[i]] <= 0.16) aClr++;
      }
      let bClr = 0;
      for (let i = 0; i < tr.laneBIndices.length; i++) {
        if (this.depths[tr.laneBIndices[i]] <= 0.16) bClr++;
      }
      const laneAPct = (aClr / tr.laneATotal) * 100;
      const laneBPct = (bClr / tr.laneBTotal) * 100;
      const aDone = laneAPct >= targetLanePct;
      const bDone = laneBPct >= targetLanePct;
      if (aDone) lanesCleared++;
      if (bDone) lanesCleared++;
      if (aDone && bDone) roadsCleared++;
      lanes.push({
        roadId: tr.roadId,
        laneAPct,
        laneBPct,
        cleared: aDone && bDone,
      });
    }

    let lotsCleared = 0;
    const lotTargetPct = Math.max(58, targetLanePct - 6);
    for (const lt of this.lotTrackers) {
      let clr = 0;
      for (let i = 0; i < lt.indices.length; i++) {
        if (this.depths[lt.indices[i]] <= 0.16) clr++;
      }
      if ((clr / lt.total) * 100 >= lotTargetPct) {
        lotsCleared++;
      }
    }

    const roadsTotal = this.laneTrackers.length;
    const lanesTotal = roadsTotal * 2;
    const lotsTotal = this.lotTrackers.length;
    return {
      lanes,
      lanesCleared,
      lanesTotal,
      roadsCleared,
      roadsTotal,
      lotsCleared,
      lotsTotal,
      allCleared: roadsTotal > 0 && roadsCleared === roadsTotal && lotsCleared === lotsTotal,
    };
  }
}
