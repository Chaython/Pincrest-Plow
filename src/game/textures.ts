import * as THREE from 'three';
import { WORLD_HALF, WORLD_SIZE } from './config';
import { DEFAULT_LAYOUT, type TownLayout } from './townLayout';

export interface ProceduralTextures {
  groundMap: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  garageSignMap: THREE.CanvasTexture;
  clockFaceMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates all surface textures procedurally via HTML5 Canvas so there are zero external 404s.
 */
export function createProceduralTextures(
  maxAnisotropy: number,
  layout: TownLayout = DEFAULT_LAYOUT,
): ProceduralTextures {
  const groundMap = createVillageGroundTexture(maxAnisotropy, layout);
  const snowBump = createNoiseBumpTexture(256, 0.25, maxAnisotropy);
  const woodBump = createWoodBumpTexture(256, maxAnisotropy);
  const contactShadow = createContactShadowTexture();
  const garageSignMap = createGarageSignTexture(maxAnisotropy);
  const clockFaceMap = createClockFaceTexture(maxAnisotropy);

  return {
    groundMap,
    snowBump,
    woodBump,
    contactShadow,
    garageSignMap,
    clockFaceMap,
    dispose: () => {
      groundMap.dispose();
      snowBump.dispose();
      woodBump.dispose();
      contactShadow.dispose();
      garageSignMap.dispose();
      clockFaceMap.dispose();
    },
  };
}

function worldToCanvas(
  wx: number,
  wz: number,
  size: number,
  worldHalf = WORLD_HALF,
  worldSize = WORLD_SIZE,
): [number, number] {
  const u = (wx + worldHalf) / worldSize;
  const v = (wz + worldHalf) / worldSize;
  return [u * size, v * size];
}

export function createVillageGroundTexture(
  maxAnisotropy: number,
  layout: TownLayout,
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const worldHalf = layout.worldHalf ?? WORLD_HALF;
  const worldSize = layout.worldSize ?? WORLD_SIZE;
  const pxPerMeter = size / worldSize;
  const toC = (wx: number, wz: number) => worldToCanvas(wx, wz, size, worldHalf, worldSize);

  ctx.fillStyle = '#dfe9f2';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 2.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(170,196,218,0.22)';
    ctx.fillRect(x, y, r, r);
  }

  // Detect the outer loop rectangle and inner roads dynamically for any shift layout
  const requiredRoads = layout.roads.filter((r) => r.isLaneRequired);
  const outerHalf = requiredRoads.reduce(
    (acc, r) => Math.max(acc, Math.abs(r.x), Math.abs(r.z)),
    0,
  );
  const isOuterRoad = (r: (typeof layout.roads)[number]) =>
    r.isLaneRequired &&
    ((r.orientation === 'h' && Math.abs(r.z) > outerHalf - 1.0) ||
      (r.orientation === 'v' && Math.abs(r.x) > outerHalf - 1.0));

  const outerRoads = requiredRoads.filter(isOuterRoad);
  const innerRoads = requiredRoads.filter((r) => !isOuterRoad(r));
  const plazaRoads = layout.roads.filter((r) => r.orientation === 'plaza');

  const outerRoadW = outerRoads[0] ? Math.min(outerRoads[0].w, outerRoads[0].d) : 6.4;
  const outerEdgeHalf = outerHalf + outerRoadW * 0.5;
  const innerEdgeHalf = outerHalf - outerRoadW * 0.5;
  const outerCornerR = outerRoadW * 0.52;
  const innerCornerR = 0.65;

  const [originX, originZ] = toC(0, 0);
  const outerEdgePx = outerEdgeHalf * pxPerMeter;
  const curbPad = 5.5;

  // Helper to paint snowfield islands inside the outer loop (with rounded block corners)
  const paintSnowIslands = (insetPx: number) => {
    const xs = [-innerEdgeHalf];
    const zs = [-innerEdgeHalf];
    for (const r of innerRoads) {
      if (r.orientation === 'v') {
        xs.push(r.x - r.w * 0.5, r.x + r.w * 0.5);
      } else if (r.orientation === 'h') {
        zs.push(r.z - r.d * 0.5, r.z + r.d * 0.5);
      }
    }
    xs.push(innerEdgeHalf);
    zs.push(innerEdgeHalf);
    xs.sort((a, b) => a - b);
    zs.sort((a, b) => a - b);

    for (let xi = 0; xi + 1 < xs.length; xi += 2) {
      for (let zi = 0; zi + 1 < zs.length; zi += 2) {
        const x0 = xs[xi];
        const x1 = xs[xi + 1];
        const z0 = zs[zi];
        const z1 = zs[zi + 1];
        if (x1 - x0 < 0.8 || z1 - z0 < 0.8) continue;
        const [px0, pz0] = toC(x0, z0);
        const [px1, pz1] = toC(x1, z1);
        const rx = px0 + insetPx;
        const ry = pz0 + insetPx;
        const rw = px1 - px0 - insetPx * 2;
        const rh = pz1 - pz0 - insetPx * 2;
        if (rw <= 2 || rh <= 2) continue;
        const rad = Math.max(2, innerCornerR * pxPerMeter - insetPx * 0.5);
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, Math.min(rad, rw * 0.25, rh * 0.25));
        ctx.fill();
      }
    }
  };

  // Layer 1: Continuous curb border around the rounded outer loop & any plaza/garage aprons
  ctx.fillStyle = '#8b939c';
  ctx.beginPath();
  ctx.roundRect(
    originX - outerEdgePx - curbPad,
    originZ - outerEdgePx - curbPad,
    (outerEdgePx + curbPad) * 2,
    (outerEdgePx + curbPad) * 2,
    outerCornerR * pxPerMeter + curbPad,
  );
  ctx.fill();
  for (const r of plazaRoads) {
    // Only add an outer curb halo for the central Town Square roundabout (garage sits inside the outer loop curve)
    const isCenterPlaza = layout.hasPlaza && Math.hypot(r.x - layout.plazaCenter.x, r.z - layout.plazaCenter.z) < 0.5;
    if (isCenterPlaza) continue;
    const [cx, cz] = toC(r.x, r.z);
    const rad = Math.min(r.w, r.d) * 0.5 * pxPerMeter + curbPad;
    ctx.beginPath();
    ctx.arc(cx, cz, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Layer 2: Rich wet-winter slate asphalt filling the entire outer loop footprint seamlessly
  ctx.fillStyle = '#36414f';
  ctx.beginPath();
  ctx.roundRect(
    originX - outerEdgePx,
    originZ - outerEdgePx,
    outerEdgePx * 2,
    outerEdgePx * 2,
    outerCornerR * pxPerMeter,
  );
  ctx.fill();

  // Layer 3: Subtle snow islands cut out with curb borders & clean rounded corners
  ctx.fillStyle = '#8b939c';
  paintSnowIslands(-curbPad);
  ctx.fillStyle = '#dfe9f2';
  paintSnowIslands(0);

  // Layer 4: Smooth circular Town Square roundabout apron (curb + asphalt, strictly inside the loop)
  // For the corner Garage Bay apron, only paint asphalt (outer curb was already painted in Layer 1)
  for (const r of plazaRoads) {
    const isCenterPlaza = layout.hasPlaza && Math.hypot(r.x - layout.plazaCenter.x, r.z - layout.plazaCenter.z) < 0.5;
    if (!isCenterPlaza) continue;
    const [cx, cz] = toC(r.x, r.z);
    const rad = Math.min(r.w, r.d) * 0.5 * pxPerMeter;
    ctx.fillStyle = '#8b939c';
    ctx.beginPath();
    ctx.arc(cx, cz, rad + curbPad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#36414f';
  for (const r of plazaRoads) {
    const isCenterPlaza = layout.hasPlaza && Math.hypot(r.x - layout.plazaCenter.x, r.z - layout.plazaCenter.z) < 0.5;
    if (!isCenterPlaza) continue;
    const [cx, cz] = toC(r.x, r.z);
    const rad = Math.min(r.w, r.d) * 0.5 * pxPerMeter;
    ctx.beginPath();
    ctx.arc(cx, cz, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Re-stitch inner loop curb ring smoothly inside the rounded outer corners where roads meet
  // (Ensures zero curb lines cut across active asphalt lanes)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(
    originX - outerEdgePx,
    originZ - outerEdgePx,
    outerEdgePx * 2,
    outerEdgePx * 2,
    outerCornerR * pxPerMeter,
  );
  // Clip asphalt speckles & lane paint to the exact outer loop + inner road union
  ctx.clip();

  // Subtle asphalt grain across all roads (skip pure snow island interiors)
  ctx.save();
  ctx.fillStyle = '#36414f';
  for (const r of innerRoads) {
    const [cx, cz] = toC(r.x, r.z);
    const pw = r.w * pxPerMeter;
    const pd = r.d * pxPerMeter;
    ctx.fillRect(cx - pw / 2, cz - pd / 2, pw, pd);
  }
  for (const r of plazaRoads) {
    const isCenterPlaza = layout.hasPlaza && Math.hypot(r.x - layout.plazaCenter.x, r.z - layout.plazaCenter.z) < 0.5;
    if (!isCenterPlaza) continue;
    const [cx, cz] = toC(r.x, r.z);
    const rad = Math.min(r.w, r.d) * 0.5 * pxPerMeter;
    ctx.beginPath();
    ctx.arc(cx, cz, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Also preserve clean rounded corner fillets where outer roads wrap
  ctx.restore();

  // Build exact asphalt clip path so grain & lane lines never bleed into snow islands
  ctx.save();
  ctx.beginPath();
  // Outer rounded frame (evenodd cutout of snow islands)
  ctx.roundRect(
    originX - outerEdgePx,
    originZ - outerEdgePx,
    outerEdgePx * 2,
    outerEdgePx * 2,
    outerCornerR * pxPerMeter,
  );
  const innerCut = () => {
    const xs = [-innerEdgeHalf];
    const zs = [-innerEdgeHalf];
    for (const r of innerRoads) {
      if (r.orientation === 'v') xs.push(r.x - r.w * 0.5, r.x + r.w * 0.5);
      else if (r.orientation === 'h') zs.push(r.z - r.d * 0.5, r.z + r.d * 0.5);
    }
    xs.push(innerEdgeHalf);
    zs.push(innerEdgeHalf);
    xs.sort((a, b) => a - b);
    zs.sort((a, b) => a - b);
    for (let xi = 0; xi + 1 < xs.length; xi += 2) {
      for (let zi = 0; zi + 1 < zs.length; zi += 2) {
        const [px0, pz0] = toC(xs[xi], zs[zi]);
        const [px1, pz1] = toC(xs[xi + 1], zs[zi + 1]);
        if (px1 - px0 < 4 || pz1 - pz0 < 4) continue;
        ctx.roundRect(px0, pz0, px1 - px0, pz1 - pz0, innerCornerR * pxPerMeter);
      }
    }
  };
  innerCut();
  ctx.clip('evenodd');
  // Light noise grain over asphalt roads
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(14,20,28,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();

  // Add subtle grain on the circular aprons too
  for (const r of plazaRoads) {
    const [cx, cz] = toC(r.x, r.z);
    const rad = Math.min(r.w, r.d) * 0.5 * pxPerMeter;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cz, rad, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 600; i++) {
      const x = cx + (Math.random() - 0.5) * rad * 2;
      const y = cz + (Math.random() - 0.5) * rad * 2;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(14,20,28,0.14)';
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();
  }

  // --- CLEAN STITCHED LANE MARKINGS ---
  // 1. One continuous rounded-rectangle dashed centerline around the ENTIRE outer loop
  //    (zero + overlaps or overshoot stubs at any corner!)
  const loopHalfPx = outerHalf * pxPerMeter;
  const loopCornerR = outerRoadW * 0.5 * pxPerMeter;
  ctx.strokeStyle = 'rgba(242, 198, 92, 0.8)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.setLineDash([15, 13]);
  ctx.beginPath();
  ctx.roundRect(
    originX - loopHalfPx,
    originZ - loopHalfPx,
    loopHalfPx * 2,
    loopHalfPx * 2,
    loopCornerR,
  );
  ctx.stroke();

  // 2. Inner road dashed centerlines cleanly trimmed at:
  //    - outer loop inner edges (so they stop cleanly at T-junctions)
  //    - perpendicular inner road boxes (zero + overlaps!)
  //    - central Town Square roundabout medallion
  const plazaMedallionR = layout.hasPlaza
    ? Math.min(
        5.4,
        (plazaRoads.find((r) => Math.hypot(r.x - layout.plazaCenter.x, r.z - layout.plazaCenter.z) < 0.5)?.w ?? 10.8) * 0.5 - 1.4,
      )
    : 0;

  const drawTrimmedLine = (
    axis: 'h' | 'v',
    fixedCoord: number,
    start: number,
    end: number,
    cutouts: Array<[number, number]>,
  ) => {
    let intervals: Array<[number, number]> = [[start, end]];
    for (const [c0, c1] of cutouts) {
      const next: Array<[number, number]> = [];
      for (const [a, b] of intervals) {
        if (c1 <= a || c0 >= b) {
          next.push([a, b]);
        } else {
          if (c0 > a) next.push([a, c0]);
          if (c1 < b) next.push([c1, b]);
        }
      }
      intervals = next;
    }
    for (const [a, b] of intervals) {
      if (b - a < 1.2) continue;
      const [sx, sz] =
        axis === 'h' ? toC(a, fixedCoord) : toC(fixedCoord, a);
      const [ex, ez] =
        axis === 'h' ? toC(b, fixedCoord) : toC(fixedCoord, b);
      ctx.beginPath();
      ctx.moveTo(sx, sz);
      ctx.lineTo(ex, ez);
      ctx.stroke();
    }
  };

  for (const r of innerRoads) {
    const cutouts: Array<[number, number]> = [];
    if (r.orientation === 'h') {
      // Avoid crossing perpendicular inner vertical roads
      for (const other of innerRoads) {
        if (other.orientation === 'v') {
          cutouts.push([other.x - other.w * 0.5 - 0.35, other.x + other.w * 0.5 + 0.35]);
        }
      }
      // Avoid crossing the central plaza medallion
      if (layout.hasPlaza && Math.abs(r.z - layout.plazaCenter.z) < plazaMedallionR + 0.6) {
        const half = Math.sqrt(
          Math.max(0, (plazaMedallionR + 0.8) ** 2 - (r.z - layout.plazaCenter.z) ** 2),
        );
        cutouts.push([layout.plazaCenter.x - half, layout.plazaCenter.x + half]);
      }
      drawTrimmedLine('h', r.z, -innerEdgeHalf + 0.9, innerEdgeHalf - 0.9, cutouts);
    } else if (r.orientation === 'v') {
      for (const other of innerRoads) {
        if (other.orientation === 'h') {
          cutouts.push([other.z - other.d * 0.5 - 0.35, other.z + other.d * 0.5 + 0.35]);
        }
      }
      if (layout.hasPlaza && Math.abs(r.x - layout.plazaCenter.x) < plazaMedallionR + 0.6) {
        const half = Math.sqrt(
          Math.max(0, (plazaMedallionR + 0.8) ** 2 - (r.x - layout.plazaCenter.x) ** 2),
        );
        cutouts.push([layout.plazaCenter.z - half, layout.plazaCenter.z + half]);
      }
      drawTrimmedLine('v', r.x, -innerEdgeHalf + 0.9, innerEdgeHalf - 0.9, cutouts);
    }
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';

  // Crisp subtle crosswalk stripes where inner roads meet the outer loop
  ctx.fillStyle = 'rgba(235, 240, 245, 0.42)';
  for (const r of innerRoads) {
    if (r.orientation === 'h') {
      for (const side of [-1, 1]) {
        const [bx, bz] = toC(side * (innerEdgeHalf - 0.45), r.z);
        for (let k = -2; k <= 2; k++) {
          ctx.fillRect(bx - 5, bz + k * 14 - 3, 10, 6);
        }
      }
    } else if (r.orientation === 'v') {
      for (const side of [-1, 1]) {
        const [bx, bz] = toC(r.x, side * (innerEdgeHalf - 0.45));
        for (let k = -2; k <= 2; k++) {
          ctx.fillRect(bx + k * 14 - 3, bz - 5, 6, 10);
        }
      }
    }
  }

  // Warm stone medallion in the center of Town Square plaza
  if (layout.hasPlaza) {
    const [sqX, sqZ] = toC(layout.plazaCenter.x, layout.plazaCenter.z);
    const radOuter = (Math.max(3.8, plazaMedallionR) / worldSize) * size;
    const radInner = radOuter * 0.62;
    ctx.fillStyle = '#4c5968';
    ctx.beginPath();
    ctx.arc(sqX, sqZ, radOuter, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4aa62';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(sqX, sqZ, radOuter - 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#606d7d';
    ctx.beginPath();
    ctx.arc(sqX, sqZ, radInner, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c83e2f';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? radInner * 0.65 : radInner * 0.25;
      const px = sqX + Math.cos(a) * rad;
      const py = sqZ + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f2d9a0';
    ctx.beginPath();
    ctx.arc(sqX, sqZ, radInner * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Painted parking bay inside the Timberline Garage apron (slate underlay masks outer loop dashes cleanly)
  const [gx, gz] = toC(layout.garageZone.x, layout.garageZone.z);
  const signX = layout.garageZone.x >= 0 ? 1 : -1;
  const signZ = layout.garageZone.z >= 0 ? 1 : -1;
  ctx.save();
  ctx.translate(gx - signX * 22, gz - signZ * 22);
  ctx.rotate(Math.atan2(signZ, signX));
  ctx.fillStyle = '#36414f';
  ctx.beginPath();
  ctx.roundRect(-29, -33, 58, 66, 11);
  ctx.fill();
  ctx.fillStyle = 'rgba(244, 182, 62, 0.12)';
  ctx.beginPath();
  ctx.roundRect(-24, -28, 48, 56, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 182, 62, 0.9)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-24, -28, 48, 56, 8);
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  // Paint paved parking lots: both compact building-attached lots & large plowable lots
  for (const lot of layout.parkingLots) {
    const [lx, lz] = toC(lot.x, lot.z);
    const pw = lot.w * pxPerMeter;
    const pd = lot.d * pxPerMeter;

    // Curb halo
    ctx.fillStyle = '#8b939c';
    ctx.beginPath();
    ctx.roundRect(lx - pw / 2 - 5, lz - pd / 2 - 5, pw + 10, pd + 10, lot.plowable ? 10 : 8);
    ctx.fill();

    // Rich asphalt slab
    ctx.fillStyle = lot.plowable ? '#343f4d' : '#3b4754';
    ctx.beginPath();
    ctx.roundRect(lx - pw / 2, lz - pd / 2, pw, pd, lot.plowable ? 7 : 5);
    ctx.fill();

    // If plowable lot meets an outer road, paint a wide seamless driveway apron bridging the curb!
    if (lot.plowable && lot.entrySide) {
      ctx.fillStyle = '#343f4d';
      if (lot.entrySide === 's') {
        ctx.fillRect(lx - pw * 0.28, lz + pd / 2 - 4, pw * 0.56, 22);
      } else if (lot.entrySide === 'n') {
        ctx.fillRect(lx - pw * 0.28, lz - pd / 2 - 18, pw * 0.56, 22);
      } else if (lot.entrySide === 'e') {
        ctx.fillRect(lx + pw / 2 - 4, lz - pd * 0.28, 22, pd * 0.56);
      } else {
        ctx.fillRect(lx - pw / 2 - 18, lz - pd * 0.28, 22, pd * 0.56);
      }
    }

    // Subtle grain on lot asphalt
    for (let i = 0; i < (lot.plowable ? 900 : 180); i++) {
      const gx = lx + (Math.random() - 0.5) * pw;
      const gy = lz + (Math.random() - 0.5) * pd;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(14,20,28,0.16)';
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Crisp parking stall stripes
    if (lot.plowable) {
      ctx.strokeStyle = 'rgba(244, 248, 252, 0.85)';
      ctx.lineWidth = 3;
      const horiz = lot.w >= lot.d;
      if (horiz) {
        const stalls = 5;
        const step = (pw * 0.88) / stalls;
        const startX = lx - pw * 0.44;
        for (let i = 0; i <= stalls; i++) {
          const sx = startX + i * step;
          // Top stall row
          ctx.beginPath();
          ctx.moveTo(sx, lz - pd * 0.44);
          ctx.lineTo(sx, lz - pd * 0.14);
          ctx.stroke();
          // Bottom stall row (skip center aisle entrance opening!)
          if (i <= 1 || i >= stalls - 1 || (lot.entrySide !== 's' && i === 2) || (lot.entrySide !== 's' && i === 3)) {
            ctx.beginPath();
            ctx.moveTo(sx, lz + pd * 0.14);
            ctx.lineTo(sx, lz + pd * 0.44);
            ctx.stroke();
          }
        }
        // Row backlines
        ctx.beginPath();
        ctx.moveTo(startX, lz - pd * 0.44);
        ctx.lineTo(startX + pw * 0.88, lz - pd * 0.44);
        ctx.stroke();
        // Subtle painted yellow entry chevron arrow pointing into lot
        ctx.strokeStyle = 'rgba(242, 198, 92, 0.85)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(lx - pw * 0.4, lz);
        ctx.lineTo(lx + pw * 0.4, lz);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const stalls = 5;
        const step = (pd * 0.88) / stalls;
        const startZ = lz - pd * 0.44;
        for (let i = 0; i <= stalls; i++) {
          const sz = startZ + i * step;
          ctx.beginPath();
          ctx.moveTo(lx - pw * 0.44, sz);
          ctx.lineTo(lx - pw * 0.14, sz);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(lx + pw * 0.14, sz);
          ctx.lineTo(lx + pw * 0.44, sz);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(242, 198, 92, 0.85)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(lx, lz - pd * 0.4);
        ctx.lineTo(lx, lz + pd * 0.4);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      ctx.strokeStyle = 'rgba(240, 244, 248, 0.72)';
      ctx.lineWidth = 2.5;
      if (lot.w >= lot.d) {
        for (const frac of [-0.18, 0.18]) {
          const sx = lx + frac * pw;
          ctx.beginPath();
          ctx.moveTo(sx, lz - pd * 0.38);
          ctx.lineTo(sx, lz + pd * 0.38);
          ctx.stroke();
        }
        ctx.strokeRect(lx - pw * 0.44, lz - pd * 0.4, pw * 0.88, pd * 0.8);
      } else {
        for (const frac of [-0.18, 0.18]) {
          const sz = lz + frac * pd;
          ctx.beginPath();
          ctx.moveTo(lx - pw * 0.38, sz);
          ctx.lineTo(lx + pw * 0.38, sz);
          ctx.stroke();
        }
        ctx.strokeRect(lx - pw * 0.4, lz - pd * 0.44, pw * 0.8, pd * 0.88);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createNoiseBumpTexture(size: number, contrast: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = 128 + (Math.random() - 0.5) * 255 * contrast;
    const v = Math.max(0, Math.min(255, Math.round(n)));
    const p = i * 4;
    img.data[p] = v;
    img.data[p + 1] = v;
    img.data[p + 2] = v;
    img.data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createWoodBumpTexture(size: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = '#3c3c3c';
    ctx.fillRect(0, y, size, 3);
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(0, y + 3, size, 4);
  }
  for (let i = 0; i < 600; i++) {
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, size, 1.5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(18, 30, 46, 0.52)');
  grad.addColorStop(0.55, 'rgba(22, 36, 54, 0.24)');
  grad.addColorStop(1, 'rgba(22, 36, 54, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function createGarageSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#213548';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f0be5b';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = '#fff4da';
  ctx.font = 'bold 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GARAGE SHOP', 256, 70);
  ctx.fillStyle = '#f0be5b';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('REPAIRS & UPGRADES  [E]', 256, 118);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createClockFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fdf4db';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2b3947';
  ctx.lineWidth = 14;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.strokeStyle = '#2b3947';
    ctx.lineWidth = i % 3 === 0 ? 8 : 4;
    ctx.beginPath();
    ctx.moveTo(size / 2 + Math.cos(a) * 82, size / 2 + Math.sin(a) * 82);
    ctx.lineTo(size / 2 + Math.cos(a) * 102, size / 2 + Math.sin(a) * 102);
    ctx.stroke();
  }
  ctx.strokeStyle = '#1b2631';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size / 2, size / 2);
  ctx.lineTo(size / 2 + 46, size / 2 + 28);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(size / 2, size / 2);
  ctx.lineTo(size / 2 + 64, size / 2 - 44);
  ctx.stroke();
  ctx.fillStyle = '#c83e2f';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 10, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}
