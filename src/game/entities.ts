import type {
  CircleCollider,
  DamageEvent,
  Pedestrian,
  RectCollider,
  TrafficCar,
  TruckState,
} from './types';

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

const WORLD_CAR_LIMIT = 24.4;

/**
 * Cheap world collision response for AI cars. Buildings use the same AABB
 * footprints as the plow, while trees/rocks use their circle colliders. Broken
 * and felled scenery no longer blocks traffic.
 */
function resolveTrafficWorldCollisions(
  car: TrafficCar,
  rectColliders: RectCollider[],
  circleColliders: CircleCollider[],
): void {
  // A slightly smaller radius keeps AI cars nimble on narrow road lanes.
  const radius = Math.max(0.42, car.radius * 0.72);

  for (let i = 0; i < rectColliders.length; i++) {
    const r = rectColliders[i];
    if (r.broken) continue;
    const reach = radius + 0.35;
    // Broad phase avoids square roots and closest-point work for distant buildings.
    if (
      Math.abs(car.x - r.x) > r.halfW + reach ||
      Math.abs(car.z - r.z) > r.halfD + reach
    ) {
      continue;
    }

    const closestX = Math.max(r.x - r.halfW, Math.min(car.x, r.x + r.halfW));
    const closestZ = Math.max(r.z - r.halfD, Math.min(car.z, r.z + r.halfD));
    const dx = car.x - closestX;
    const dz = car.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq >= radius * radius) continue;

    let nx = 0;
    let nz = 1;
    let overlap = radius - Math.sqrt(distSq);
    if (distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      nz = dz / dist;
    } else {
      // Center is inside the footprint: exit through the nearest expanded face.
      const penX = r.halfW + radius - Math.abs(car.x - r.x);
      const penZ = r.halfD + radius - Math.abs(car.z - r.z);
      if (penX < penZ) {
        nx = car.x >= r.x ? 1 : -1;
        nz = 0;
        overlap = penX;
      } else {
        nx = 0;
        nz = car.z >= r.z ? 1 : -1;
        overlap = penZ;
      }
    }
    car.x += nx * (overlap + 0.015);
    car.z += nz * (overlap + 0.015);
    car.speed *= 0.55;
    car.pushVx *= 0.72;
    car.pushVz *= 0.72;
  }

  for (let i = 0; i < circleColliders.length; i++) {
    const c = circleColliders[i];
    if (c.felled) continue;
    const minDist = radius + c.radius;
    const dx = car.x - c.x;
    const dz = car.z - c.z;
    const distSq = dx * dx + dz * dz;
    if (distSq >= minDist * minDist) continue;

    let nx = 1;
    let nz = 0;
    let overlap = minDist;
    if (distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      nz = dz / dist;
      overlap = minDist - dist;
    }
    car.x += nx * (overlap + 0.015);
    car.z += nz * (overlap + 0.015);
    car.speed *= 0.55;
    car.pushVx *= 0.72;
    car.pushVz *= 0.72;
  }
}

/**
 * Steps right-hand-lane traffic cars smoothly along their waypoint loop,
 * yielding briefly if the player plow or another car blocks the lane ahead.
 * Cars can be bulldozed/pushed completely out of the road by the heavy plow,
 * but pushing cars incurs escalating fines the more you push them.
 */
export function stepTrafficCars(
  cars: TrafficCar[],
  truck: TruckState,
  dt: number,
  damageEvents: DamageEvent[],
  pushState: { count: number } = { count: 0 },
  worldCarLimit = WORLD_CAR_LIMIT,
  rectColliders: RectCollider[] = [],
  circleColliders: CircleCollider[] = [],
): { hornCount: number; pushedCount: number } {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  let hornCount = 0;
  let pushedCount = 0;

  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car.hitCooldown > 0) car.hitCooldown = Math.max(0, car.hitCooldown - clampedDt);
    if (car.stalledTimer > 0) car.stalledTimer = Math.max(0, car.stalledTimer - clampedDt);
    if (car.hornCooldown > 0) car.hornCooldown = Math.max(0, car.hornCooldown - clampedDt);
    if (car.turnTimer > 0) {
      car.turnTimer = Math.max(0, car.turnTimer - clampedDt);
      if (car.turnTimer <= 0) car.turning = null;
    }
    if (car.yieldTimer > 0) {
      car.yieldTimer = Math.max(0, car.yieldTimer - clampedDt);
      if (car.yieldTimer <= 0) car.yieldSide = 0;
    }
    if (car.pushCostTimer > 0) car.pushCostTimer = Math.max(0, car.pushCostTimer - clampedDt);

    // Apply sliding push velocity with winter tire friction
    const pushSpeed = Math.hypot(car.pushVx, car.pushVz);
    if (pushSpeed > 0.02) {
      car.x += car.pushVx * clampedDt;
      car.z += car.pushVz * clampedDt;
      const drag = Math.exp(-3.8 * clampedDt);
      car.pushVx *= drag;
      car.pushVz *= drag;
    } else {
      car.pushVx = 0;
      car.pushVz = 0;
    }

    const wp = car.waypoints[car.wpIndex];
    const toX = wp.x - car.x;
    const toZ = wp.z - car.z;
    const distToWp = Math.hypot(toX, toZ);
    if (distToWp < 1.35) {
      car.wpIndex = (car.wpIndex + 1) % car.waypoints.length;
    }

    // Only steer/drive along the loop when not currently stalled or being shoved
    const fwdX = Math.sin(car.heading);
    const fwdZ = Math.cos(car.heading);
    let blocked = false;
    let blockedByPlayer = false;
    let cornering = false;
    let yieldingCar = false;

    if (car.stalledTimer <= 0 && pushSpeed < 0.8) {
      const nextWp = car.waypoints[car.wpIndex];
      const targetHeading = Math.atan2(nextWp.x - car.x, nextWp.z - car.z);
      const diff = wrapAngle(targetHeading - car.heading);
      if (Math.abs(diff) > 0.35) {
        car.turning = diff > 0 ? 'right' : 'left';
        car.turnTimer = 1.2;
        cornering = true;
      }
      car.heading += Math.max(-3.6 * clampedDt, Math.min(3.6 * clampedDt, diff));

      const pDx = truck.x - car.x;
      const pDz = truck.z - car.z;
      const pDist = Math.hypot(pDx, pDz);
      const pDot = pDx * fwdX + pDz * fwdZ;
      if (pDist < 5.2 && pDot > 1.0 && Math.abs(pDx * fwdZ - pDz * fwdX) < 1.95) {
        blocked = true;
        blockedByPlayer = true;
      }
      if (!blocked) {
        for (let j = 0; j < cars.length; j++) {
          if (i === j) continue;
          const o = cars[j];
          const oDx = o.x - car.x;
          const oDz = o.z - car.z;
          const oDist = Math.hypot(oDx, oDz);
          const oDot = oDx * fwdX + oDz * fwdZ;
          if (oDist < 4.6 && oDot > 1.0 && Math.abs(oDx * fwdZ - oDz * fwdX) < 1.55) {
            if (car.id > o.id) {
              yieldingCar = true;
              car.yieldTimer = Math.max(car.yieldTimer ?? 0, 0.7);
              car.yieldSide = car.id % 2 === 0 ? 1 : -1;
            }
            break;
          }
        }
      }

      if (blockedByPlayer && car.speed < 1.5 && car.hornCooldown <= 0) {
        car.hornCooldown = 2.8 + (i % 3) * 0.7;
        hornCount++;
      }
    }

    const hardStop = car.stalledTimer > 0 || pushSpeed >= 0.8 || blocked;
    const yieldSlow = !hardStop && yieldingCar;
    const cornerSlow = !hardStop && !yieldSlow && cornering;
    const targetSpeed = hardStop
      ? 0
      : yieldSlow || cornerSlow
        ? car.baseSpeed * 0.22
        : car.baseSpeed;
    if (yieldSlow || cornerSlow) {
      car.speed = Math.min(car.speed, targetSpeed);
    }
    car.speed += (targetSpeed - car.speed) * (1 - Math.exp(-5.0 * clampedDt));
    car.x += Math.sin(car.heading) * car.speed * clampedDt;
    car.z += Math.cos(car.heading) * car.speed * clampedDt;

    if (car.yieldTimer > 0 && car.yieldSide !== 0) {
      const sideX = Math.cos(car.heading) * car.yieldSide;
      const sideZ = -Math.sin(car.heading) * car.yieldSide;
      const avoidSpeed = Math.min(2.4, car.baseSpeed * 0.42);
      car.x += sideX * avoidSpeed * clampedDt;
      car.z += sideZ * avoidSpeed * clampedDt;
    }

    // Keep AI cars out of solid buildings and natural scenery before car/car response.
    if (rectColliders.length > 0 || circleColliders.length > 0) {
      resolveTrafficWorldCollisions(car, rectColliders, circleColliders);
    }

    // Solid pushable collision between heavy plow truck & lighter traffic car
    const minDist = 1.25 + car.radius;
    const dx = truck.x - car.x;
    const dz = truck.z - car.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;

      // Heavy plow pushes the car strongly aside (car absorbs 78% of separation!)
      truck.x += nx * overlap * 0.22;
      truck.z += nz * overlap * 0.22;
      car.x -= nx * overlap * 0.78;
      car.z -= nz * overlap * 0.78;

      const relVx = truck.vx - (Math.sin(car.heading) * car.speed + car.pushVx);
      const relVz = truck.vz - (Math.cos(car.heading) * car.speed + car.pushVz);
      const vn = relVx * nx + relVz * nz;

      // Always keep car stalled briefly so player can clear the road past it
      car.stalledTimer = Math.max(car.stalledTimer, 2.2);
      car.speed = 0;

      if (vn < 0) {
        const impact = -vn;
        // Impart generous push velocity straight along the push direction
        const impulse = Math.max(3.6, impact * 1.18);
        car.pushVx -= nx * impulse;
        car.pushVz -= nz * impulse;

        // Slight heavy plow momentum loss instead of harsh wall bounce
        truck.vx -= 0.42 * vn * nx;
        truck.vz -= 0.42 * vn * nz;
        truck.vx *= 0.9;
        truck.vz *= 0.9;

        const isHardHit = impact > 2.8;
        if (isHardHit && car.hitCooldown <= 0) {
          car.hitCooldown = 0.65;
          car.pushCostTimer = 0.6;
          car.hornCooldown = 1.4;
          pushState.count++;
          car.pushCount++;
          pushedCount++;
          const fine = Math.min(125, 18 + pushState.count * 10);
          const truckDmg = Math.min(22, Math.max(6, Math.round(4 + impact * 1.4)));
          truck.hp = Math.max(0, truck.hp - truckDmg);
          truck.hitFlash = 0.85;
          truck.squashY = 0.86;
          hornCount++;
          damageEvents.push({
            id: `traffic_${car.id}`,
            kind: 'traffic',
            hitX: (truck.x + car.x) * 0.5,
            hitZ: (truck.z + car.z) * 0.5,
            severity: impact,
            fine,
            truckDamage: truckDmg,
            destroyed: false,
            damageLevel: pushState.count,
          });
        } else if (car.pushCostTimer <= 0 && (impact > 0.35 || truck.speed > 0.6)) {
          // Gentle sustained shoving out of the way still escalates cost each nudge!
          car.pushCostTimer = 0.55;
          pushState.count++;
          car.pushCount++;
          pushedCount++;
          const fine = Math.min(100, 8 + pushState.count * 7);
          const truckDmg = Math.min(6, Math.max(1, Math.round(1 + pushState.count * 0.35)));
          truck.hp = Math.max(0, truck.hp - truckDmg);
          if (car.hornCooldown <= 0) {
            car.hornCooldown = 1.8;
            hornCount++;
          }
          damageEvents.push({
            id: `traffic_${car.id}`,
            kind: 'traffic',
            hitX: (truck.x + car.x) * 0.5,
            hitZ: (truck.z + car.z) * 0.5,
            severity: Math.max(1.2, impact),
            fine,
            truckDamage: truckDmg,
            destroyed: false,
            damageLevel: pushState.count,
          });
        }
      }
    }

    // Also allow pushed cars to bump gently away from each other without sticking
    for (let j = i + 1; j < cars.length; j++) {
      const o = cars[j];
      const ddx = o.x - car.x;
      const ddz = o.z - car.z;
      const md = car.radius + o.radius;
      const dsq = ddx * ddx + ddz * ddz;
      if (dsq < md * md && dsq > 0.0001) {
        const d = Math.sqrt(dsq);
        const ov = (md - d) * 0.5;
        const nnx = ddx / d;
        const nnz = ddz / d;
        car.x -= nnx * ov;
        car.z -= nnz * ov;
        o.x += nnx * ov;
        o.z += nnz * ov;
      }
    }

    // Clamp inside playable valley perimeter
    car.x = Math.max(-worldCarLimit, Math.min(worldCarLimit, car.x));
    car.z = Math.max(-worldCarLimit, Math.min(worldCarLimit, car.z));
  }

  return { hornCount, pushedCount };
}

/**
 * Steps sidewalk pedestrians with animated walking patrols, gentle avoidance,
 * and slapstick bonk + fine when hit by the plow truck.
 */
export function stepPedestrians(
  peds: Pedestrian[],
  truck: TruckState,
  dt: number,
  damageEvents: DamageEvent[],
  cars: TrafficCar[] = [],
): { yelledCount: number } {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  let yelledCount = 0;

  for (let i = 0; i < peds.length; i++) {
    const p = peds[i];
    if (p.hitCooldown > 0) p.hitCooldown = Math.max(0, p.hitCooldown - clampedDt);
    if (p.yellCooldown > 0) p.yellCooldown = Math.max(0, p.yellCooldown - clampedDt);
    if (p.yellTimer > 0) p.yellTimer = Math.max(0, p.yellTimer - clampedDt);
    if ((p.avoidTimer ?? 0) > 0) {
      p.avoidTimer = Math.max(0, (p.avoidTimer ?? 0) - clampedDt);
      if (p.avoidTimer <= 0) p.avoidSide = 0;
    }

    if (p.bonked) {
      p.fallAngle = Math.min(Math.PI * 0.48, p.fallAngle + clampedDt * 5.8);
      p.bonkTimer -= clampedDt;
      if (p.bonkTimer <= 0) {
        p.bonked = false;
        p.fallAngle = 0;
      }
      continue;
    }

    const wp = p.waypoints[p.wpIndex];
    const toX = wp.x - p.x;
    const toZ = wp.z - p.z;
    const dist = Math.hypot(toX, toZ);
    if (dist < 0.65) {
      p.wpIndex = (p.wpIndex + 1) % p.waypoints.length;
    }

    const nextWp = p.waypoints[p.wpIndex];
    const dirX = nextWp.x - p.x;
    const dirZ = nextWp.z - p.z;
    const len = Math.hypot(dirX, dirZ) || 1;
    p.heading = Math.atan2(dirX, dirZ);

    // Pause slightly and yell if plow rushes dangerously close
    const tx = p.x - truck.x;
    const tz = p.z - truck.z;
    const tDist = Math.hypot(tx, tz);
    let avoidX = 0;
    let avoidZ = 0;
    if (tDist < 3.6 && truck.speed > 0.4) {
      avoidX = tx;
      avoidZ = tz;
    }
    for (const car of cars) {
      const carDx = p.x - car.x;
      const carDz = p.z - car.z;
      const carDist = Math.hypot(carDx, carDz);
      if (carDist < 3.2 && car.speed > 0.4) {
        avoidX = carDx;
        avoidZ = carDz;
        break;
      }
    }
    if ((avoidX !== 0 || avoidZ !== 0) && (p.avoidTimer ?? 0) <= 0) {
      p.avoidTimer = 0.8;
      const sideX = -dirZ / len;
      const sideZ = dirX / len;
      const away = sideX * avoidX + sideZ * avoidZ;
      p.avoidSide = away >= 0 ? 1 : -1;
    }
    const avoiding = (p.avoidTimer ?? 0) > 0 && p.avoidSide !== 0;
    const speedFactor = avoiding || (tDist < 3.6 && truck.speed > 1.2) ? 0.35 : 1.0;
    if (tDist < 4.5 && truck.speed > 3.2 && p.yellCooldown <= 0) {
      p.yellCooldown = 2.6 + (i % 2) * 0.9;
      p.yellTimer = 0.65;
      yelledCount++;
    }

    let moveX = (dirX / len) * p.speed * speedFactor;
    let moveZ = (dirZ / len) * p.speed * speedFactor;
    if (avoiding) {
      moveX += (-dirZ / len) * p.avoidSide * p.speed * 0.8;
      moveZ += (dirX / len) * p.avoidSide * p.speed * 0.8;
    }
    p.x += moveX * clampedDt;
    p.z += moveZ * clampedDt;
    p.phase += p.speed * speedFactor * clampedDt * 5.8;

    // Collision check with plow truck after avoidance movement
    const hitTx = p.x - truck.x;
    const hitTz = p.z - truck.z;
    const hitDist = Math.hypot(hitTx, hitTz);
    const minDist = 1.25 + 0.52;
    if (hitDist < minDist && p.hitCooldown <= 0) {
      p.bonked = true;
      p.bonkTimer = 5.0;
      p.hitCooldown = 1.2;
      p.yellCooldown = 2.0;
      p.yellTimer = 0.8;
      yelledCount++;
      const nLen = hitDist || 1;
      p.fallDirX = hitTx / nLen;
      p.fallDirZ = hitTz / nLen;
      p.x += p.fallDirX * (minDist - hitDist + 0.45);
      p.z += p.fallDirZ * (minDist - hitDist + 0.45);

      truck.vx *= 0.65;
      truck.vz *= 0.65;
      const truckDmg = 3;
      truck.hp = Math.max(0, truck.hp - truckDmg);
      damageEvents.push({
        id: `ped_${p.id}`,
        kind: 'pedestrian',
        hitX: p.x,
        hitZ: p.z,
        severity: Math.max(3, truck.speed),
        fine: 40,
        truckDamage: truckDmg,
        destroyed: false,
        damageLevel: 1,
      });
    }
  }

  return { yelledCount };
}
