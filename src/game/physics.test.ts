import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_UPGRADES, getShiftConfig, getUpgradeCost } from './config';
import {
  addPlowComboContribution,
  computeTruckStats,
  createInitialTruck,
  isNearGarage,
  stepTruckPhysics,
} from './physics';
import { SnowGrid } from './snowGrid';
import { CIRCLE_COLLIDERS, createInitialSnowmen, PLAYER_SPAWN, RECT_COLLIDERS } from './townLayout';

test('upgrade stats scale blade width, speed, and drift bonus monotonically', () => {
  const base = computeTruckStats(DEFAULT_UPGRADES);
  const maxed = computeTruckStats({ blade: 4, engine: 4, tires: 4, heater: 3, charm: 3 });

  assert.ok(maxed.bladeHalfWidth > base.bladeHalfWidth);
  assert.ok(maxed.maxSpeed > base.maxSpeed);
  assert.ok(maxed.comboBonusMult > base.comboBonusMult);
  assert.ok(maxed.coinPerCell > base.coinPerCell);
  assert.ok(maxed.pickupRadius > base.pickupRadius);
  assert.equal(getUpgradeCost('blade', 4), null);
  assert.equal(getUpgradeCost('blade', 1), 80);
});

test('snow grid clears cells under plow blade and updates coverage percentage', () => {
  const grid = new SnowGrid(48);
  const before = grid.getClearedFraction();
  assert.ok(before < 0.08, `Expected low initial cleared fraction, got ${before}`);

  const result = grid.plowBlade(0, -8, 0, 2.5, 1.5, 2.5, 1);
  assert.ok(result.cellsTouched > 0);
  assert.ok(result.clearedAmount > 0);
  assert.ok(grid.getClearedFraction() > before);
});

test('truck accelerates forward cleanly from open spawn lane', () => {
  const truck = createInitialTruck(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.heading);
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const input = { forward: true, backward: false, left: false, right: false, drift: false, boost: false };

  for (let i = 0; i < 40; i++) {
    stepTruckPhysics(truck, input, stats, 0.025, RECT_COLLIDERS, CIRCLE_COLLIDERS, [], 0.5);
  }
  assert.ok(truck.z > PLAYER_SPAWN.z + 4, `Truck should drive forward (+Z), got z=${truck.z}`);
  assert.ok(truck.speed > 5, `Truck should gain speed, got ${truck.speed}`);
});

test('drift builds multiplier combo and banks bonus coins when combo expires', () => {
  const truck = createInitialTruck(0, 0, 0);
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const driftInput = { forward: true, backward: false, left: true, right: false, drift: true, boost: false };
  const coastInput = { forward: true, backward: false, left: false, right: false, drift: false, boost: false };

  truck.vz = 10;
  for (let i = 0; i < 90; i++) {
    stepTruckPhysics(truck, driftInput, stats, 0.025, [], [], [], 0.4);
    addPlowComboContribution(truck, 0.5, stats);
  }
  assert.ok(truck.comboPoints > 25, `Expected drift combo points > 25, got ${truck.comboPoints}`);
  assert.ok(truck.comboMultiplier >= 2, `Expected multiplier >= 2, got ${truck.comboMultiplier}`);

  let totalBanked = 0;
  for (let i = 0; i < 160; i++) {
    const out = stepTruckPhysics(truck, coastInput, stats, 0.025, [], [], [], 0);
    totalBanked += out.bankedBonus;
  }
  assert.ok(totalBanked > 0, `Expected banked drift bonus coins > 0, got ${totalBanked}`);
  assert.equal(truck.comboPoints, 0);
  assert.equal(truck.comboMultiplier, 1);
});

test('colliding with a snowman knocks it down playfully', () => {
  const snowmen = createInitialSnowmen();
  const target = snowmen[0];
  const truck = createInitialTruck(target.x, target.z - 0.5, 0);
  truck.vz = 6;
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const out = stepTruckPhysics(
    truck,
    { forward: true, backward: false, left: false, right: false, drift: false, boost: false },
    stats,
    0.03,
    [],
    [],
    snowmen,
    0,
  );
  assert.equal(out.snowmenBonked.length, 1);
  assert.equal(target.knocked, true);
});

test('garage proximity detection and shift progression curve work properly', () => {
  assert.equal(isNearGarage(15.5, -15.5), true);
  assert.equal(isNearGarage(0, 0), false);

  const s1 = getShiftConfig(1);
  const s3 = getShiftConfig(3);
  assert.ok(s3.targetPct > s1.targetPct);
  assert.ok(s3.completionCoins > s1.completionCoins);
  assert.ok(s1.snowfallRate > 0);
  assert.ok(s3.snowfallRate > s1.snowfallRate);
  assert.notEqual(s1.pattern.id, s3.pattern.id);
});

test('hitting a fence charges a fine, breaks it on hard hit, and lets truck pass through', () => {
  const fence = {
    id: 'fence_test',
    x: 0,
    z: 2.0,
    halfW: 4,
    halfD: 0.35,
    kind: 'fence' as const,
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
  const truck = createInitialTruck(0, 0.5, 0);
  truck.vz = 11;
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const out = stepTruckPhysics(
    truck,
    { forward: true, backward: false, left: false, right: false, drift: false, boost: false },
    stats,
    0.03,
    [fence],
    [],
    [],
    0,
  );
  assert.equal(out.damageEvents.length, 1);
  assert.equal(out.damageEvents[0].kind, 'fence');
  assert.equal(out.damageEvents[0].destroyed, true);
  assert.ok(out.damageEvents[0].fine >= 20);
  assert.equal(fence.broken, true);

  // Subsequent pass goes straight through broken fence with zero new damage events
  truck.z = 1.6;
  truck.vz = 8;
  const out2 = stepTruckPhysics(
    truck,
    { forward: true, backward: false, left: false, right: false, drift: false, boost: false },
    stats,
    0.03,
    [fence],
    [],
    [],
    0,
  );
  assert.equal(out2.damageEvents.length, 0);
});

test('hitting a pine tree wobbles then fells it with repair fines', () => {
  const tree = {
    id: 'tree_test',
    x: 0,
    z: 1.5,
    radius: 0.6,
    kind: 'tree' as const,
    hp: 2,
    maxHp: 2,
    damageLevel: 0,
    felled: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
  };
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const truck = createInitialTruck(0, -0.2, 0);
  truck.vz = 5;
  const out1 = stepTruckPhysics(
    truck,
    { forward: true, backward: false, left: false, right: false, drift: false, boost: false },
    stats,
    0.03,
    [],
    [tree],
    [],
    0,
  );
  assert.equal(out1.damageEvents.length, 1);
  assert.equal(out1.damageEvents[0].destroyed, false);
  assert.equal(tree.felled, false);
  assert.equal(tree.hp, 1);

  tree.hitCooldown = 0;
  truck.x = 0;
  truck.z = -0.1;
  truck.vz = 6;
  const out2 = stepTruckPhysics(
    truck,
    { forward: true, backward: false, left: false, right: false, drift: false, boost: false },
    stats,
    0.03,
    [],
    [tree],
    [],
    0,
  );
  assert.equal(out2.damageEvents.length, 1);
  assert.equal(out2.damageEvents[0].destroyed, true);
  assert.equal(tree.felled, true);
});

test('procedural shifts generate distinct maps, weather patterns, and rock colliders', async () => {
  const { generateShiftLayout, createCircleCollidersFromLayout } = await import('./townLayout');
  const l1 = generateShiftLayout(1);
  const l2 = generateShiftLayout(2);
  const l3 = generateShiftLayout(3);

  assert.notEqual(l1.archetype, l2.archetype);
  assert.notEqual(l2.archetype, l3.archetype);
  assert.notEqual(l1.garageZone.x, l2.garageZone.x);
  assert.ok(l1.rocks.length > 0);

  const circles = createCircleCollidersFromLayout(l1);
  const rockColliders = circles.filter((c) => c.kind === 'rock');
  assert.equal(rockColliders.length, l1.rocks.length);
});

test('hitting a rock deals heavy plow damage with zero city fine', () => {
  const rock = {
    id: 'rock_test',
    x: 0,
    z: 1.6,
    radius: 0.72,
    kind: 'rock' as const,
    hp: 99,
    maxHp: 99,
    damageLevel: 0,
    felled: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
  };
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const truck = createInitialTruck(0, 0.2, 0);
  truck.vz = 10;
  const out = stepTruckPhysics(
    truck,
    { forward: true, backward: false, left: false, right: false, drift: false, boost: false },
    stats,
    0.03,
    [],
    [rock],
    [],
    0,
  );
  assert.equal(out.damageEvents.length, 1);
  assert.equal(out.damageEvents[0].kind, 'rock');
  assert.equal(out.damageEvents[0].fine, 0);
  assert.ok(out.damageEvents[0].truckDamage >= 8);
  assert.ok(truck.hp < 95);
});

test('damaged plow truck drives slower and steers worse than healthy truck', () => {
  const stats = computeTruckStats(DEFAULT_UPGRADES);
  const healthy = createInitialTruck(0, 0, 0);
  healthy.hp = 100;
  const damaged = createInitialTruck(0, 0, 0);
  damaged.hp = 15;

  const input = { forward: true, backward: false, left: true, right: false, drift: false, boost: false };
  for (let i = 0; i < 45; i++) {
    stepTruckPhysics(healthy, input, stats, 0.03, [], [], [], 0);
    stepTruckPhysics(damaged, input, stats, 0.03, [], [], [], 0);
  }
  assert.ok(damaged.speed < healthy.speed * 0.75, `Expected damaged truck slower (${damaged.speed} vs ${healthy.speed})`);
  assert.ok(damaged.heading < healthy.heading * 0.85, `Expected damaged steering weaker (${damaged.heading} vs ${healthy.heading})`);
});

test('traffic cars and pedestrians collide, emit fines, and reduce plow HP', async () => {
  const { generateShiftLayout, createInitialTraffic, createInitialPedestrians } = await import('./townLayout');
  const { stepTrafficCars, stepPedestrians } = await import('./entities');
  const layout = generateShiftLayout(1);
  const cars = createInitialTraffic(layout);
  const peds = createInitialPedestrians(layout);
  const car = cars[0];
  car.speed = 0;
  const ped = peds[0];

  const truck = createInitialTruck(car.x, car.z - 1.2, 0);
  truck.vz = 8;
  const events: Parameters<typeof stepTrafficCars>[3] = [];
  stepTrafficCars([car], truck, 0.03, events);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'traffic');
  assert.ok(events[0].fine >= 25);
  assert.ok(truck.hp < 100);

  const hpAfterCar = truck.hp;
  truck.x = ped.x;
  truck.z = ped.z - 0.5;
  const pedEvents: Parameters<typeof stepPedestrians>[3] = [];
  stepPedestrians([ped], truck, 0.03, pedEvents);
  assert.equal(pedEvents.length, 1);
  assert.equal(pedEvents[0].kind, 'pedestrian');
  assert.equal(ped.bonked, true);
  assert.ok(truck.hp < hpAfterCar);
});

test('AI traffic is pushed out of solid building and scenery colliders', async () => {
  const { createInitialTraffic, generateShiftLayout } = await import('./townLayout');
  const { stepTrafficCars } = await import('./entities');
  const layout = generateShiftLayout(1);
  const car = createInitialTraffic(layout)[0];
  car.x = 0;
  car.z = 0;
  car.speed = 0;
  car.baseSpeed = 0;
  car.stalledTimer = 10;
  car.pushVx = 0;
  car.pushVz = 0;
  car.waypoints = [{ x: 100, z: 100 }];
  car.wpIndex = 0;

  const rect = {
    id: 'test_house',
    x: 0,
    z: 0,
    halfW: 2,
    halfD: 1,
    kind: 'cabin' as const,
    hp: 3,
    maxHp: 3,
    damageLevel: 0,
    broken: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 0,
    fallDirZ: 1,
  };
  const circle = {
    id: 'test_tree',
    x: 8,
    z: 0,
    radius: 0.58,
    kind: 'tree' as const,
    hp: 2,
    maxHp: 2,
    damageLevel: 0,
    felled: false,
    hitCooldown: 0,
    wobble: 0,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
  };
  const truck = createInitialTruck(100, 100, 0);
  stepTrafficCars([car], truck, 0.03, [], { count: 0 }, 100, [rect], [circle]);

  assert.ok(Math.abs(car.z) > 1, 'Expected building collision to push the AI car out');
  car.x = 8;
  car.z = 0;
  car.stalledTimer = 10;
  stepTrafficCars([car], truck, 0.03, [], { count: 0 }, 100, [], [circle]);
  assert.ok(Math.hypot(car.x - 8, car.z) >= 0.42 + 0.58, 'Expected tree collision to separate the AI car');
});

test('snow grid requires both lanes on every road cleared', () => {
  const grid = new SnowGrid(48);
  const initial = grid.getLaneStatuses(70);
  assert.equal(initial.allCleared, false);
  assert.ok(initial.lanesTotal >= 8);
  assert.equal(initial.lanesCleared, 0);

  // Clear ALL cells across the whole map and verify allCleared flips true
  for (let i = 0; i < grid.depths.length; i++) {
    if (grid.plowable[i]) grid.depths[i] = 0.02;
  }
  const done = grid.getLaneStatuses(70);
  assert.equal(done.allCleared, true);
  assert.equal(done.lanesCleared, done.lanesTotal);
});

test('upgraded plow blade can be shrunk back down to fit narrow lanes', () => {
  const upgrades = { ...DEFAULT_UPGRADES, blade: 4 };
  const fullStats = computeTruckStats(upgrades, 4);
  const shrunkStats = computeTruckStats(upgrades, 1);
  const midStats = computeTruckStats(upgrades, 2);

  assert.ok(shrunkStats.bladeHalfWidth < midStats.bladeHalfWidth);
  assert.ok(midStats.bladeHalfWidth < fullStats.bladeHalfWidth);
  assert.equal(shrunkStats.bladeHalfWidth, computeTruckStats(DEFAULT_UPGRADES).bladeHalfWidth);

  // Clamps safely above max or below min
  assert.equal(computeTruckStats(upgrades, 99).bladeHalfWidth, fullStats.bladeHalfWidth);
  assert.equal(computeTruckStats(upgrades, 0).bladeHalfWidth, shrunkStats.bladeHalfWidth);
});

test('tightened economy gives noticeably lower coin rewards', () => {
  const base = computeTruckStats(DEFAULT_UPGRADES);
  const s1 = getShiftConfig(1);
  assert.ok(base.coinPerCell <= 0.2, `Expected reduced coinPerCell, got ${base.coinPerCell}`);
  assert.ok(s1.completionCoins <= 50, `Expected reduced completionCoins, got ${s1.completionCoins}`);
});

test('blocked traffic honks and startled pedestrians yell with cooldowns', async () => {
  const { generateShiftLayout, createInitialTraffic, createInitialPedestrians } = await import('./townLayout');
  const { stepTrafficCars, stepPedestrians } = await import('./entities');
  const layout = generateShiftLayout(1);
  const car = createInitialTraffic(layout)[0];
  const ped = createInitialPedestrians(layout)[0];

  // Place player directly in front of the traffic car so it stops and honks
  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  car.speed = 0.2;
  const truckBlock = createInitialTruck(car.x + fwdX * 3.2, car.z + fwdZ * 3.2, car.heading);
  const honkRes = stepTrafficCars([car], truckBlock, 0.03, []);
  assert.ok(honkRes.hornCount >= 1, 'Expected blocked traffic car to honk');
  assert.ok(car.hornCooldown > 1, 'Expected horn cooldown set to avoid spam');

  // Rush past a pedestrian to trigger yell startle reaction
  const truckRush = createInitialTruck(ped.x + 2.5, ped.z, 0);
  truckRush.vx = 0;
  truckRush.vz = 6;
  truckRush.speed = 6;
  const yellRes = stepPedestrians([ped], truckRush, 0.03, []);
  assert.ok(yellRes.yelledCount >= 1, 'Expected startled pedestrian to yell');
  assert.ok(ped.yellTimer > 0, 'Expected yell hop timer set');
  assert.ok(ped.yellCooldown > 1, 'Expected yell cooldown set');
});

test('plaza road segments use circular collision/snow masks instead of blocky squares', async () => {
  const { isPointOnRoadList } = await import('./townLayout');
  const plaza = [{ id: 999, x: 0, z: 0, w: 10, d: 10, orientation: 'plaza' as const, isLaneRequired: false }];

  // Inside circle (r = 5)
  assert.equal(isPointOnRoadList(plaza, 0, 0, 0), true);
  assert.equal(isPointOnRoadList(plaza, 3.4, 3.4, 0), true); // hypot = 4.81 <= 5

  // Inside square bounding box (4.5, 4.5) but outside circle (hypot = 6.36 > 5)
  assert.equal(isPointOnRoadList(plaza, 4.5, 4.5, 0), false);
});

test('pushing traffic cars shoves them clear of the lane with escalating fines', async () => {
  const { generateShiftLayout, createInitialTraffic } = await import('./townLayout');
  const { stepTrafficCars } = await import('./entities');
  const layout = generateShiftLayout(1);
  const car = createInitialTraffic(layout)[0];
  const startX = car.x;
  const startZ = car.z;

  const pushState = { count: 0 };
  const events1: Parameters<typeof stepTrafficCars>[3] = [];
  const truck = createInitialTruck(car.x, car.z - 1.4, 0);
  truck.vz = 7;
  truck.speed = 7;

  const res1 = stepTrafficCars([car], truck, 0.03, events1, pushState);
  assert.equal(res1.pushedCount, 1);
  assert.equal(pushState.count, 1);
  assert.equal(events1.length, 1);
  assert.ok(Math.hypot(car.pushVx, car.pushVz) > 3, 'Expected strong push velocity imparted to car');

  // Integrate several frames so the pushed car visibly slides out of the way
  for (let i = 0; i < 20; i++) {
    stepTrafficCars([car], truck, 0.03, [], pushState);
  }
  const displaced = Math.hypot(car.x - startX, car.z - startZ);
  assert.ok(displaced > 1.2, `Expected car pushed far out of lane, got ${displaced.toFixed(2)}m`);

  // Second push should escalate fine above the first push
  car.hitCooldown = 0;
  car.pushCostTimer = 0;
  truck.x = car.x;
  truck.z = car.z - 1.4;
  truck.vz = 7;
  truck.speed = 7;
  const events2: Parameters<typeof stepTrafficCars>[3] = [];
  stepTrafficCars([car], truck, 0.03, events2, pushState);
  assert.equal(pushState.count, 2);
  assert.equal(events2.length, 1);
  assert.ok(
    events2[0].fine > events1[0].fine,
    `Expected escalating fine (${events2[0].fine} > ${events1[0].fine})`,
  );
});

test('computeShiftGrade awards S/A for clean fast shift and F for skipped shift', async () => {
  const { computeShiftGrade } = await import('./grading');

  const perfect = computeShiftGrade({
    shift: 1,
    archetype: 'plaza_cross',
    archetypeName: 'Village Crossroads',
    densityLabel: 'Quiet Hamlet',
    clearedPct: 94,
    lanesCleared: 12,
    lanesTotal: 12,
    elapsedSec: 65,
    shiftScore: 2400,
    shiftBonusCoins: 45,
    bestCombo: 4,
    snowmenBonked: 3,
    finesTotal: 0,
    itemsDamaged: 0,
    carsPushed: 0,
    snowPatternName: 'Calm Flurries',
    skipped: false,
    worldSize: 56,
  });
  assert.equal(perfect.overallGrade, 'S');
  assert.equal(perfect.metrics.length, 5);
  assert.equal(perfect.shiftBonusCoins, 45);

  const rough = computeShiftGrade({
    shift: 2,
    archetype: 'twin_avenues',
    archetypeName: 'Twin Avenues',
    densityLabel: 'Busy Downtown',
    clearedPct: 74,
    lanesCleared: 10,
    lanesTotal: 10,
    elapsedSec: 210,
    shiftScore: 1100,
    shiftBonusCoins: 67,
    bestCombo: 1,
    snowmenBonked: 0,
    finesTotal: 220,
    itemsDamaged: 7,
    carsPushed: 5,
    snowPatternName: 'Crosswind Drifts',
    skipped: false,
    worldSize: 60,
  });
  assert.ok(rough.overallScore < perfect.overallScore);
  const dmgRow = rough.metrics.find((m) => m.label === 'Damage Done');
  assert.ok(dmgRow && (dmgRow.grade === 'D' || dmgRow.grade === 'F'));

  const skipped = computeShiftGrade({
    shift: 1,
    archetype: 'plaza_cross',
    archetypeName: 'Village Crossroads',
    densityLabel: 'Quiet Hamlet',
    clearedPct: 12,
    lanesCleared: 0,
    lanesTotal: 12,
    elapsedSec: 15,
    shiftScore: 40,
    shiftBonusCoins: 45,
    bestCombo: 1,
    snowmenBonked: 0,
    finesTotal: 0,
    itemsDamaged: 0,
    carsPushed: 0,
    snowPatternName: 'Calm Flurries',
    skipped: true,
    worldSize: 56,
  });
  assert.equal(skipped.overallGrade, 'F');
  assert.equal(skipped.shiftBonusCoins, 0);
  assert.equal(skipped.skipped, true);
});

test('shifts 1-5 generate unique archetypes, dynamic sizes, varied buildings, parking lots, icy trees, and car styles', async () => {
  const { generateShiftLayout, createInitialTraffic } = await import('./townLayout');
  const archetypes = new Set<string>();
  const buildingKinds = new Set<string>();
  const sizes = new Set<number>();
  const treeSpecies = new Set<string>();
  const carStyles = new Set<string>();
  let sawWaterTower = false;
  let sawBusiness = false;
  let sawParkingLot = false;

  for (let s = 1; s <= 5; s++) {
    const l = generateShiftLayout(s);
    archetypes.add(l.archetype);
    sizes.add(l.worldSize);
    for (const c of l.cabins) buildingKinds.add(c.kind);
    if (l.cabins.some((c) => c.kind === 'water_tower')) sawWaterTower = true;
    if (l.cabins.some((c) => c.kind === 'business')) sawBusiness = true;
    if (l.parkingLots.length > 0) sawParkingLot = true;
    for (const t of [...l.collidableTrees, ...l.scenicTrees]) {
      treeSpecies.add(t.species);
    }
    for (const car of createInitialTraffic(l)) {
      carStyles.add(car.style);
    }
  }

  assert.equal(archetypes.size, 5, 'Expected 5 distinct map archetypes across shifts 1-5');
  assert.ok(sizes.size >= 3, 'Expected varied dynamic world sizes');
  assert.equal(sawWaterTower, true, 'Expected water tower building generated');
  assert.equal(sawBusiness, true, 'Expected business buildings generated');
  assert.equal(sawParkingLot, true, 'Expected parking lots generated');
  assert.ok(
    buildingKinds.has('inn') && buildingKinds.has('barn') && buildingKinds.has('workshop'),
    `Expected inn, barn, and workshop building variety, got ${Array.from(buildingKinds).join(', ')}`,
  );
  assert.ok(treeSpecies.has('pine') && treeSpecies.has('frost_oak') && treeSpecies.has('ice_birch'));
  assert.ok(carStyles.size >= 3, `Expected varied car styles, got ${Array.from(carStyles).join(', ')}`);
});

test('parking lot meshes include marked bays and preserve lot rotation', async () => {
  const { createParkingLot } = await import('./models');
  const group = createParkingLot({
    x: 3,
    z: -4,
    w: 7.2,
    d: 4.8,
    rotY: Math.PI * 0.5,
    plowable: false,
    entrySide: 's',
    label: 'Test Lot',
    parkedCars: [],
  });
  assert.equal(group.userData.parkingLot, true);
  assert.equal(group.position.x, 3);
  assert.equal(group.position.z, -4);
  assert.equal(group.rotation.y, Math.PI * 0.5);
  assert.ok(group.children.length > 0, 'Expected parking-lot surface and markings to be created');
});

test('plow fleet vehicle types modify speed, turning, and blade width distinctly', () => {
  const pickup = computeTruckStats(DEFAULT_UPGRADES, 1, 'pickup');
  const cart = computeTruckStats(DEFAULT_UPGRADES, 1, 'golf_cart');
  const bobcat = computeTruckStats(DEFAULT_UPGRADES, 1, 'bobcat');
  const jeep = computeTruckStats(DEFAULT_UPGRADES, 1, 'jeep');
  const rig = computeTruckStats(DEFAULT_UPGRADES, 1, 'big_rig_trailer');

  assert.ok(rig.bladeHalfWidth > pickup.bladeHalfWidth);
  assert.ok(cart.bladeHalfWidth < pickup.bladeHalfWidth);
  assert.ok(jeep.maxSpeed > pickup.maxSpeed);
  assert.ok(bobcat.turnRate > pickup.turnRate);
  assert.ok(rig.maxSpeed < jeep.maxSpeed);
});

test('music playlist contains 4 unique uploaded tracks and weather patterns have unique animStyles', async () => {
  const { existsSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { MUSIC_TRACKS, SNOW_PATTERNS } = await import('./config');
  assert.equal(MUSIC_TRACKS.length, 4);
  const urls = new Set(MUSIC_TRACKS.map((t) => t.url));
  assert.equal(urls.size, 4);
  for (const t of MUSIC_TRACKS) {
    assert.ok(t.url.startsWith('/assets/music/') && t.url.endsWith('.mp3'));
    const assetPath = join(process.cwd(), 'public', t.url);
    assert.ok(existsSync(assetPath), `Expected music asset to exist for "${t.title}": ${t.url}`);
  }

  const styles = new Set(SNOW_PATTERNS.map((p) => p.animStyle));
  assert.equal(styles.size, SNOW_PATTERNS.length, 'Expected each snow pattern to have its own animStyle');
});

test('snow displacement physics piles snow sideways/forward and stays idle when stationary', () => {
  const grid = new SnowGrid(64);
  const beforeDepths = new Float32Array(grid.depths);

  // Idle blade must NOT clear or displace snow!
  const idleRes = grid.plowBlade(0, -8, 0, 2.0, 1.5, 1.2, 1, 0, 0);
  assert.equal(idleRes.clearedAmount, 0);
  assert.equal(idleRes.displacedAmount, 0);

  // Moving blade must clear snow AND physically increase neighboring berm cells!
  const moveRes = grid.plowBlade(0, -8, 0, 2.0, 1.5, 1.4, 1, 8.0, 0);
  assert.ok(moveRes.clearedAmount > 0);
  assert.ok(moveRes.displacedAmount > 0, 'Expected removed snow to physically displace into berms/bow-wave');

  let increasedNeighbors = 0;
  for (let i = 0; i < grid.depths.length; i++) {
    if (grid.depths[i] > beforeDepths[i] + 0.01) {
      increasedNeighbors++;
    }
  }
  assert.ok(increasedNeighbors > 0, 'Expected neighboring cells to grow taller from pushed snow');
});

test('procedural layouts include neighborhoods, fenced house yards, attached lots, and plowable big parking lots', async () => {
  const { generateShiftLayout } = await import('./townLayout');
  let sawNeighborhood = false;
  let sawAttachedLot = false;
  let sawBigPlowableLot = false;
  let maxFences = 0;

  for (let s = 1; s <= 5; s++) {
    const l = generateShiftLayout(s);
    if (l.cabins.filter((c) => c.id.startsWith('hood_')).length >= 3) {
      sawNeighborhood = true;
    }
    if (l.parkingLots.some((p) => Boolean(p.attachedToId))) {
      sawAttachedLot = true;
    }
    if (l.parkingLots.some((p) => Boolean(p.plowable))) {
      sawBigPlowableLot = true;
    }
    maxFences = Math.max(maxFences, l.fences.length);
  }

  assert.equal(sawNeighborhood, true, 'Expected neighborhood clusters of houses');
  assert.equal(sawAttachedLot, true, 'Expected building-attached parking lots');
  assert.equal(sawBigPlowableLot, true, 'Expected large plowable parking lots on some shifts');
  assert.ok(maxFences >= 8, `Expected yard perimeter fences surrounding houses, got max=${maxFences}`);

  // Verify Shift 2 big plowable lot is actually covered in snow and tracked in getLaneStatuses!
  const l2 = generateShiftLayout(2);
  const grid = new SnowGrid(64, l2.roads, l2.worldHalf, l2.parkingLots);
  const status = grid.getLaneStatuses(70);
  assert.ok(status.lotsTotal >= 1, 'Expected Shift 2 big plowable lot tracked in lane status');
  assert.equal(status.lotsCleared, 0);
  assert.equal(status.allCleared, false);
});

test('drivers slow for cornering instead of carrying speed into the turn', async () => {
  const { generateShiftLayout, createInitialTraffic } = await import('./townLayout');
  const { stepTrafficCars } = await import('./entities');
  const layout = generateShiftLayout(1);
  const car = createInitialTraffic(layout)[0];
  car.x = 0;
  car.z = 0;
  car.heading = 0;
  car.speed = car.baseSpeed;
  car.stalledTimer = 0;
  car.pushVx = 0;
  car.pushVz = 0;
  car.waypoints = [{ x: 5, z: 5 }];
  car.wpIndex = 0;
  const truck = createInitialTruck(100, 100, 0);

  stepTrafficCars([car], truck, 0.03, []);
  assert.ok(
    car.speed < car.baseSpeed * 0.5,
    `Expected cornering driver to slow, got speed=${car.speed} base=${car.baseSpeed}`,
  );
});

test('traffic cars yield to each other instead of deadlocking', async () => {
  const { generateShiftLayout, createInitialTraffic } = await import('./townLayout');
  const { stepTrafficCars } = await import('./entities');
  const layout = generateShiftLayout(1);
  const car = createInitialTraffic(layout)[0];
  const other = {
    ...car,
    id: 1,
    x: 0,
    z: 3,
    heading: Math.PI,
    speed: 0,
    baseSpeed: 0,
    stalledTimer: 10,
    waypoints: [{ x: 0, z: -10 }],
    wpIndex: 0,
  };
  car.id = 2;
  car.x = 0;
  car.z = 0;
  car.heading = 0;
  car.speed = car.baseSpeed;
  car.stalledTimer = 0;
  car.pushVx = 0;
  car.pushVz = 0;
  car.waypoints = [{ x: 0, z: 10 }];
  car.wpIndex = 0;
  const truck = createInitialTruck(100, 100, 0);

  stepTrafficCars([car, other], truck, 0.03, []);
  assert.ok((car as any).yieldTimer > 0, 'Expected the yielding driver to have a yield timer');
  assert.notEqual((car as any).yieldSide, 0, 'Expected a deterministic passing side');
  assert.ok(car.speed < car.baseSpeed * 0.5, 'Expected the yielding driver to slow');
});

test('pedestrians sidestep an approaching plow', async () => {
  const { generateShiftLayout, createInitialPedestrians } = await import('./townLayout');
  const { stepPedestrians } = await import('./entities');
  const layout = generateShiftLayout(1);
  const ped = createInitialPedestrians(layout)[0];
  ped.x = 0;
  ped.z = 0;
  ped.heading = 0;
  ped.speed = 1.45;
  ped.waypoints = [{ x: 0, z: 10 }];
  ped.wpIndex = 0;
  ped.bonked = false;
  ped.hitCooldown = 0;
  ped.yellCooldown = 0;
  const truck = createInitialTruck(0, 2.4, 0);
  truck.speed = 2;
  truck.vx = 0;
  truck.vz = 2;

  stepPedestrians([ped], truck, 0.03, []);
  assert.ok((ped as any).avoidTimer > 0, 'Expected pedestrian avoidance timer');
  assert.notEqual((ped as any).avoidSide, 0, 'Expected a sidestep direction');
});

test('pedestrians sidestep nearby traffic', async () => {
  const { generateShiftLayout, createInitialPedestrians, createInitialTraffic } = await import('./townLayout');
  const { stepPedestrians } = await import('./entities');
  const layout = generateShiftLayout(1);
  const ped = createInitialPedestrians(layout)[0];
  ped.x = 0;
  ped.z = 0;
  ped.heading = 0;
  ped.speed = 1.45;
  ped.waypoints = [{ x: 0, z: 10 }];
  ped.wpIndex = 0;
  ped.bonked = false;
  ped.hitCooldown = 0;
  ped.yellCooldown = 0;
  const truck = createInitialTruck(100, 100, 0);
  const car = createInitialTraffic(layout)[0];
  car.x = 0;
  car.z = 2.4;
  car.heading = Math.PI;
  car.speed = 2;
  car.baseSpeed = 2;

  stepPedestrians([ped], truck, 0.03, [], [car]);
  assert.ok((ped as any).avoidTimer > 0, 'Expected pedestrian traffic avoidance timer');
  assert.notEqual((ped as any).avoidSide, 0, 'Expected a traffic sidestep direction');
});

