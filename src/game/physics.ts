import { GARAGE_ZONE, getVehicleDef, TRUCK_RADIUS, WORLD_HALF } from './config';
import type {
  CircleCollider,
  DamageEvent,
  InputState,
  RectCollider,
  SnowmanItem,
  TruckState,
  TruckStats,
  UpgradeLevels,
  VehicleType,
} from './types';

export function computeTruckStats(
  upgrades: UpgradeLevels,
  activeBladeLevel?: number,
  vehicleType: VehicleType = 'pickup',
): TruckStats {
  const bladeLvl = Math.max(1, upgrades.blade);
  const effectiveBladeLvl = Math.max(
    1,
    Math.min(bladeLvl, activeBladeLevel ?? bladeLvl),
  );
  const engineLvl = Math.max(1, upgrades.engine);
  const tiresLvl = Math.max(1, upgrades.tires);
  const heaterLvl = Math.max(1, upgrades.heater);
  const charmLvl = Math.max(1, upgrades.charm);
  const veh = getVehicleDef(vehicleType);

  return {
    bladeHalfWidth: (1.3 + (effectiveBladeLvl - 1) * 0.36) * veh.bladeMult,
    bladeDepth: 1.15 + (effectiveBladeLvl - 1) * 0.12,
    maxSpeed: (11.4 + (engineLvl - 1) * 2.05) * veh.speedMult,
    accel: (16.5 + (engineLvl - 1) * 3.2) * (0.9 + veh.speedMult * 0.1),
    turnRate: (2.35 + (tiresLvl - 1) * 0.18) * veh.turnMult,
    driftGrip: 1.75 + (tiresLvl - 1) * 0.28,
    comboWindow: 1.7 + (tiresLvl - 1) * 0.45,
    comboBonusMult: 1 + (tiresLvl - 1) * 0.25,
    boostCapacity: 100,
    boostPower: 1.38 + (engineLvl - 1) * 0.08,
    boostRegen: 15 + (engineLvl - 1) * 4.5,
    coinPerCell: 0.16 + (heaterLvl - 1) * 0.08,
    pickupRadius: 2.1 + (charmLvl - 1) * 0.9,
    pickupCoinMult: 1 + (charmLvl - 1) * 0.25,
  };
}

export function createInitialTruck(x: number, z: number, heading = 0): TruckState {
  return {
    x,
    z,
    vx: 0,
    vz: 0,
    heading,
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    drifting: false,
    driftFactor: 0,
    boostFuel: 100,
    boosting: false,
    comboPoints: 0,
    comboMultiplier: 1,
    comboTimer: 0,
    comboActiveTime: 0,
    lastBankedBonus: 0,
    lastBankedAt: 0,
    bladeLoad: 0,
    hitFlash: 0,
    squashY: 1,
    hp: 100,
  };
}

export interface StepPhysicsOutput {
  bankedBonus: number;
  bankedScore: number;
  collidedStrength: number;
  hitX: number;
  hitZ: number;
  snowmenBonked: SnowmanItem[];
  damageEvents: DamageEvent[];
  multiplierIncreased: boolean;
}

/**
 * Arcade snow-plow truck dynamics with juicy handbrake drift, natural slip angle,
 * combo multiplier escalation & banking, and smooth circle/AABB collision response.
 */
export function stepTruckPhysics(
  truck: TruckState,
  input: InputState,
  stats: TruckStats,
  dt: number,
  rectColliders: RectCollider[],
  circleColliders: CircleCollider[],
  snowmen: SnowmanItem[],
  snowUnderTruck: number,
  worldHalf = WORLD_HALF,
  vehicleRadius = TRUCK_RADIUS,
  hpResist = 1.0,
): StepPhysicsOutput {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const fwdX = Math.sin(truck.heading);
  const fwdZ = Math.cos(truck.heading);
  const rightX = Math.cos(truck.heading);
  const rightZ = -Math.sin(truck.heading);

  // Decompose velocity into truck-local forward and lateral components
  let vFwd = truck.vx * fwdX + truck.vz * fwdZ;
  let vRight = truck.vx * rightX + truck.vz * rightZ;

  // Throttle & brake input
  const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0); // +left => +heading (CCW in XZ)

  // Boost logic
  const wantsBoost = input.boost && throttle > 0 && truck.boostFuel > 4;
  truck.boosting = wantsBoost;
  if (wantsBoost) {
    truck.boostFuel = Math.max(0, truck.boostFuel - 34 * clampedDt);
  } else {
    const driftBonusRegen = truck.drifting ? 14 : 0;
    truck.boostFuel = Math.min(
      stats.boostCapacity,
      truck.boostFuel + (stats.boostRegen + driftBonusRegen) * clampedDt,
    );
  }

  // Plow condition multiplier: damaged truck drives slower and steers worse!
  const health = Math.max(0, Math.min(1, truck.hp / 100));
  const speedHealthMult = 0.52 + 0.48 * health;
  const steerHealthMult = 0.46 + 0.54 * health;

  // Deep unplowed snow & piled windrows add weighty tactile drag; cleared asphalt runs fast!
  const depthDrag = snowUnderTruck > 0.22 ? Math.min(0.24, (snowUnderTruck - 0.15) * 0.17) : 0;
  const loadDrag = truck.bladeLoad * 0.085;
  const snowDrag = Math.min(0.3, depthDrag + loadDrag);
  const effectiveMaxSpeed =
    stats.maxSpeed * speedHealthMult * (wantsBoost ? stats.boostPower : 1) * (1 - snowDrag);
  const effectiveAccel = stats.accel * speedHealthMult * (1 - snowDrag * 0.45);

  if (throttle > 0) {
    vFwd += effectiveAccel * (wantsBoost ? 1.45 : 1) * clampedDt;
  } else if (throttle < 0) {
    if (vFwd > 0.5) {
      // Crisp braking
      vFwd -= effectiveAccel * 1.9 * clampedDt;
    } else {
      vFwd -= effectiveAccel * 0.72 * clampedDt;
    }
  } else {
    // Natural rolling friction
    vFwd *= Math.exp(-3.1 * clampedDt);
  }

  // Clamp speed
  const maxRev = -stats.maxSpeed * speedHealthMult * 0.48;
  vFwd = Math.max(maxRev, Math.min(effectiveMaxSpeed, vFwd));

  // Steering & drift initiation (damaged steering pulls slightly off-center and turns sluggishly)
  const speedRatio = Math.min(1, Math.abs(vFwd) / 4.2);
  const driftHeld = input.drift && Math.abs(vFwd) > 3.2;
  const hardCornerDrift = Math.abs(vRight) > 2.25 && Math.abs(vFwd) > 4.2;
  const isDrifting = driftHeld || hardCornerDrift;

  const damagePull =
    health < 0.65 && Math.abs(vFwd) > 1.5
      ? (0.65 - health) * 0.42 * (Math.sin(truck.wheelSpin * 0.25) * 0.4 + 0.6)
      : 0;
  const effectiveSteer = Math.max(-1, Math.min(1, steerInput + damagePull));

  truck.steerAngle += (effectiveSteer * 0.52 - truck.steerAngle) * (1 - Math.exp(-14 * clampedDt));

  const reverseSign = vFwd >= -0.25 ? 1 : -1;
  const turnBoost = isDrifting ? 1.38 : 1.0;
  const targetAngVel =
    effectiveSteer * stats.turnRate * steerHealthMult * turnBoost * speedRatio * reverseSign;
  truck.angularVel += (targetAngVel - truck.angularVel) * (1 - Math.exp(-(isDrifting ? 7.5 : 11) * clampedDt));
  truck.heading += truck.angularVel * clampedDt;

  // Re-basis forward/right after yaw so lateral velocity persists (authentic drift slip!)
  const nFwdX = Math.sin(truck.heading);
  const nFwdZ = Math.cos(truck.heading);
  const nRightX = Math.cos(truck.heading);
  const nRightZ = -Math.sin(truck.heading);

  // Convert previous world velocity into new heading basis
  const worldVx = vFwd * fwdX + vRight * rightX;
  const worldVz = vFwd * fwdZ + vRight * rightZ;
  let newVFwd = worldVx * nFwdX + worldVz * nFwdZ;
  let newVRight = worldVx * nRightX + worldVz * nRightZ;

  // Lateral grip: low while drifting so the tail kicks out cleanly
  const lateralGrip = isDrifting ? stats.driftGrip : 8.8;
  newVRight *= Math.exp(-lateralGrip * clampedDt);

  // Gentle drift forward slowdown when holding handbrake
  if (driftHeld && Math.abs(steerInput) < 0.05) {
    newVFwd *= Math.exp(-1.1 * clampedDt);
  }

  truck.vx = newVFwd * nFwdX + newVRight * nRightX;
  truck.vz = newVFwd * nFwdZ + newVRight * nRightZ;
  truck.x += truck.vx * clampedDt;
  truck.z += truck.vz * clampedDt;

  truck.forwardSpeed = newVFwd;
  truck.lateralSpeed = newVRight;
  truck.speed = Math.hypot(truck.vx, truck.vz);
  truck.wheelSpin += newVFwd * clampedDt * 2.2;

  const slipNorm = Math.min(1, Math.abs(newVRight) / 4.2);
  truck.drifting = isDrifting && truck.speed > 3.6 && (Math.abs(newVRight) > 0.9 || Math.abs(steerInput) > 0.1);
  truck.driftFactor += ((truck.drifting ? Math.max(0.4, slipNorm) : 0) - truck.driftFactor) * (1 - Math.exp(-10 * clampedDt));

  // Drift combo accumulation & multiplier escalation
  const prevMult = truck.comboMultiplier;
  if (truck.drifting && Math.abs(newVRight) > 1.05) {
    truck.comboActiveTime += clampedDt;
    truck.comboTimer = stats.comboWindow;
    const rate = 24 + Math.abs(newVRight) * 9;
    truck.comboPoints += rate * clampedDt * stats.comboBonusMult;
    truck.comboMultiplier = Math.min(6, 1 + Math.floor(truck.comboActiveTime / 1.15) + (truck.bladeLoad > 0.2 ? 1 : 0));
  } else if (truck.comboTimer > 0) {
    truck.comboTimer = Math.max(0, truck.comboTimer - clampedDt);
  }

  let bankedBonus = 0;
  let bankedScore = 0;
  if (truck.comboTimer <= 0 && truck.comboPoints > 0) {
    if (truck.comboPoints >= 18) {
      bankedScore = Math.round(truck.comboPoints * truck.comboMultiplier);
      bankedBonus = Math.max(2, Math.round((truck.comboPoints * truck.comboMultiplier) / 36));
      truck.lastBankedBonus = bankedBonus;
    }
    truck.comboPoints = 0;
    truck.comboMultiplier = 1;
    truck.comboActiveTime = 0;
  }

  // Decay juice fields
  truck.hitFlash = Math.max(0, truck.hitFlash - clampedDt * 5);
  truck.squashY += (1 - truck.squashY) * (1 - Math.exp(-12 * clampedDt));

  // Collisions against buildings, trees, lamps, world border
  let maxHit = 0;
  let hitX = truck.x;
  let hitZ = truck.z;

  // World natural perimeter containment (forest ridge)
  const limit = worldHalf - 3.6;
  if (truck.x < -limit) {
    truck.x = -limit;
    if (truck.vx < -1.5) maxHit = Math.max(maxHit, Math.abs(truck.vx));
    truck.vx = Math.abs(truck.vx) * 0.35;
  } else if (truck.x > limit) {
    truck.x = limit;
    if (truck.vx > 1.5) maxHit = Math.max(maxHit, Math.abs(truck.vx));
    truck.vx = -Math.abs(truck.vx) * 0.35;
  }
  if (truck.z < -limit) {
    truck.z = -limit;
    if (truck.vz < -1.5) maxHit = Math.max(maxHit, Math.abs(truck.vz));
    truck.vz = Math.abs(truck.vz) * 0.35;
  } else if (truck.z > limit) {
    truck.z = limit;
    if (truck.vz > 1.5) maxHit = Math.max(maxHit, Math.abs(truck.vz));
    truck.vz = -Math.abs(truck.vz) * 0.35;
  }

  // Rect colliders (cabins, lodge, business, water_tower, garage, fences) — with damage & fines
  const damageEvents: DamageEvent[] = [];
  for (let i = 0; i < rectColliders.length; i++) {
    const r = rectColliders[i];
    if (r.hitCooldown > 0) r.hitCooldown = Math.max(0, r.hitCooldown - clampedDt);
    if (r.wobble > 0) r.wobble = Math.max(0, r.wobble - clampedDt * 3.0);
    if (r.broken) {
      r.fallAngle = Math.min(Math.PI * 0.48, r.fallAngle + clampedDt * 5.2);
      continue;
    }

    const closestX = Math.max(r.x - r.halfW, Math.min(truck.x, r.x + r.halfW));
    const closestZ = Math.max(r.z - r.halfD, Math.min(truck.z, r.z + r.halfD));
    const dx = truck.x - closestX;
    const dz = truck.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < vehicleRadius * vehicleRadius) {
      const dist = Math.sqrt(distSq);
      let nx = 0;
      let nz = 1;
      let overlap = vehicleRadius - dist;
      if (dist > 0.0001) {
        nx = dx / dist;
        nz = dz / dist;
      } else {
        const penX = r.halfW - Math.abs(truck.x - r.x);
        const penZ = r.halfD - Math.abs(truck.z - r.z);
        if (penX < penZ) {
          nx = truck.x >= r.x ? 1 : -1;
          nz = 0;
          overlap = penX + vehicleRadius;
        } else {
          nx = 0;
          nz = truck.z >= r.z ? 1 : -1;
          overlap = penZ + vehicleRadius;
        }
      }
      truck.x += nx * overlap;
      truck.z += nz * overlap;
      const vn = truck.vx * nx + truck.vz * nz;
      if (vn < 0) {
        const impact = -vn;
        const bounce = r.kind === 'fence' ? 0.22 : 0.34;
        truck.vx -= (1 + bounce) * vn * nx;
        truck.vz -= (1 + bounce) * vn * nz;
        truck.vx *= 0.8;
        truck.vz *= 0.8;
        if (impact > maxHit) {
          maxHit = impact;
          hitX = closestX;
          hitZ = closestZ;
        }

        if (impact > 1.7 && r.hitCooldown <= 0) {
          r.hitCooldown = 0.45;
          r.wobble = 1.0;
          const isFence = r.kind === 'fence';
          const dmgStep = impact > 8.5 ? 2 : 1;
          r.hp = Math.max(0, r.hp - dmgStep);
          r.damageLevel = Math.min(r.maxHp, r.damageLevel + dmgStep);

          if (isFence) {
            const destroyed = r.hp <= 0;
            if (destroyed) {
              r.broken = true;
              r.fallDirX = -nx;
              r.fallDirZ = -nz;
            }
            const fine = destroyed ? 25 : 14;
            const truckDmg = Math.max(2, Math.round(Math.min(14, Math.max(4, 3 + impact * 0.9)) * hpResist));
            truck.hp = Math.max(0, truck.hp - truckDmg);
            damageEvents.push({
              id: r.id,
              kind: 'fence',
              hitX: closestX,
              hitZ: closestZ,
              severity: impact,
              fine,
              truckDamage: truckDmg,
              destroyed,
              damageLevel: r.damageLevel,
            });
          } else {
            const fine = Math.min(65, Math.max(20, Math.round(16 + impact * 3.8)));
            const truckDmg = Math.max(4, Math.round(Math.min(28, Math.max(8, 6 + impact * 1.9)) * hpResist));
            truck.hp = Math.max(0, truck.hp - truckDmg);
            damageEvents.push({
              id: r.id,
              kind: 'house',
              hitX: closestX,
              hitZ: closestZ,
              severity: impact,
              fine,
              truckDamage: truckDmg,
              destroyed: r.damageLevel >= r.maxHp,
              damageLevel: r.damageLevel,
            });
          }
        }
      }
    }
  }

  // Circle colliders (trees, lamps, rocks) — with wobble, felling destruction, and repair fines
  for (let i = 0; i < circleColliders.length; i++) {
    const c = circleColliders[i];
    if (c.hitCooldown > 0) c.hitCooldown = Math.max(0, c.hitCooldown - clampedDt);
    if (c.wobble > 0) c.wobble = Math.max(0, c.wobble - clampedDt * 2.6);
    if (c.felled) {
      c.fallAngle = Math.min(Math.PI * 0.48, c.fallAngle + clampedDt * 4.4);
      continue;
    }

    const minDist = vehicleRadius + c.radius;
    const dx = truck.x - c.x;
    const dz = truck.z - c.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      truck.x += nx * overlap;
      truck.z += nz * overlap;
      const vn = truck.vx * nx + truck.vz * nz;
      if (vn < 0) {
        const impact = -vn;
        truck.vx -= (1 + 0.3) * vn * nx;
        truck.vz -= (1 + 0.3) * vn * nz;
        if (impact > maxHit) {
          maxHit = impact;
          hitX = c.x;
          hitZ = c.z;
        }

        if (impact > 1.7 && c.hitCooldown <= 0) {
          c.hitCooldown = 0.45;
          if (c.kind === 'rock') {
            const truckDmg = Math.max(5, Math.round(Math.min(26, Math.max(8, 6 + impact * 1.85)) * hpResist));
            truck.hp = Math.max(0, truck.hp - truckDmg);
            damageEvents.push({
              id: c.id,
              kind: 'rock',
              hitX: c.x,
              hitZ: c.z,
              severity: impact,
              fine: 0,
              truckDamage: truckDmg,
              destroyed: false,
              damageLevel: 0,
            });
          } else if (c.kind === 'tree' || c.kind === 'lamp') {
            c.wobble = 1.0;
            const dmgStep = impact > 8.2 ? 2 : 1;
            c.hp = Math.max(0, c.hp - dmgStep);
            c.damageLevel = Math.min(c.maxHp, c.damageLevel + dmgStep);
            const destroyed = c.hp <= 0;
            if (destroyed) {
              c.felled = true;
              c.fallDirX = -nx;
              c.fallDirZ = -nz;
            }
            const fine = c.kind === 'lamp' ? 22 : destroyed ? 32 : 16;
            const baseDmg =
              c.kind === 'lamp'
                ? Math.min(14, Math.max(5, 4 + impact * 0.9))
                : Math.min(22, Math.max(6, 5 + impact * 1.5));
            const truckDmg = Math.max(3, Math.round(baseDmg * hpResist));
            truck.hp = Math.max(0, truck.hp - truckDmg);
            damageEvents.push({
              id: c.id,
              kind: c.kind,
              hitX: c.x,
              hitZ: c.z,
              severity: impact,
              fine,
              truckDamage: truckDmg,
              destroyed,
              damageLevel: c.damageLevel,
            });
          }
        }
      }
    }
  }

  if (maxHit > 2.0) {
    truck.hitFlash = 0.85;
    truck.squashY = 0.86;
  }

  // Playful knockable snowmen!
  const snowmenBonked: SnowmanItem[] = [];
  for (let i = 0; i < snowmen.length; i++) {
    const s = snowmen[i];
    if (s.knocked) {
      s.fallAngle = Math.min(Math.PI * 0.48, s.fallAngle + clampedDt * 5.2);
      s.knockTimer -= clampedDt;
      if (s.knockTimer <= 0) {
        s.knocked = false;
        s.fallAngle = 0;
        s.wobble = 1.0;
      }
      continue;
    }
    if (s.wobble > 0) s.wobble = Math.max(0, s.wobble - clampedDt * 2.5);
    const dx = s.x - truck.x;
    const dz = s.z - truck.z;
    const minDist = vehicleRadius + s.radius + 0.25;
    if (dx * dx + dz * dz < minDist * minDist) {
      s.knocked = true;
      s.knockTimer = 11;
      const len = Math.hypot(dx, dz) || 1;
      s.fallDirX = dx / len;
      s.fallDirZ = dz / len;
      snowmenBonked.push(s);
    }
  }

  return {
    bankedBonus,
    bankedScore,
    collidedStrength: maxHit > 1.8 ? maxHit : 0,
    hitX,
    hitZ,
    snowmenBonked,
    damageEvents,
    multiplierIncreased: truck.comboMultiplier > prevMult,
  };
}

export function isNearGarage(
  x: number,
  z: number,
  zone: { x: number; z: number; radius: number } = GARAGE_ZONE,
): boolean {
  return Math.hypot(x - zone.x, z - zone.z) <= zone.radius;
}

export function addPlowComboContribution(
  truck: TruckState,
  clearedAmount: number,
  stats: TruckStats,
): void {
  if (clearedAmount <= 0.01) return;
  if (truck.drifting || truck.comboTimer > 0) {
    truck.comboPoints += clearedAmount * 14 * stats.comboBonusMult;
    truck.comboTimer = Math.max(truck.comboTimer, stats.comboWindow * 0.9);
  }
}
