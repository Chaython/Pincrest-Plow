import * as THREE from 'three';
import { batchStaticMeshes } from './geometryBatching';
import type { ProceduralTextures } from './textures';
import type {
  CabinPlacement,
  FencePlacement,
  ParkingLotPlacement,
  RockPlacement,
  TreePlacement,
} from './townLayout';
import type { CarBodyStyle, PickupKind } from './types';
export { createPlowVehicle, type PlowTruckRig } from './vehicleModels';

export function createCabin(
  placement: CabinPlacement,
  textures: ProceduralTextures,
): THREE.Group {
  if (placement.kind === 'water_tower') {
    return createWaterTower(placement, textures);
  }
  if (placement.kind === 'business' || placement.kind === 'workshop') {
    return createBusinessBuilding(placement, textures);
  }
  const group = new THREE.Group();
  group.position.set(placement.x, 0, placement.z);
  group.rotation.y = placement.rotY;

  const { w, d, h } = placement;

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6672, roughness: 0.92, metalness: 0.05 });
  const wallMat = new THREE.MeshStandardMaterial({
    color: placement.wallColor,
    roughness: 0.84,
    bumpMap: textures.woodBump,
    bumpScale: 0.07,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: placement.roofColor,
    roughness: 0.74,
    side: THREE.DoubleSide,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2f9,
    roughness: 0.85,
    bumpMap: textures.snowBump,
    bumpScale: 0.025,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe4d5bc, roughness: 0.68 });
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xff981a,
    emissiveIntensity: 1.8,
    roughness: 0.18,
  });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x4b291c, roughness: 0.72 });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 2.6, d + 2.6),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // 1. Stone foundation plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.56, d + 0.34), stoneMat);
  base.position.y = 0.28;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // 2. Timber cabin walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  walls.position.y = 0.54 + h * 0.5;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // Warm front-facing cabin porch light (engine drives intensity later)
  const pointLight = new THREE.PointLight(0xffc46b, 0, 9, 2);
  pointLight.position.set(0, 0.54 + h * 0.5, d / 2 + 0.6);
  group.add(pointLight);
  group.userData.pointLight = pointLight;

  // Corner timber log pilasters for crisp silhouette depth
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4f3222, roughness: 0.86 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.32, h + 0.06, 0.32), postMat);
      pilaster.position.set(sx * (w * 0.5), 0.54 + h * 0.5, sz * (d * 0.5));
      group.add(pilaster);
    }
  }

  // 3. Pitched gable roof with solid overhang & snow cap
  const roofH = placement.kind === 'clocktower' ? 2.2 : 1.95;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w * 0.62, 0);
  roofShape.lineTo(w * 0.62, 0);
  roofShape.lineTo(0, roofH);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: d + 0.72,
    bevelEnabled: false,
  });
  roofGeo.translate(0, 0, -(d + 0.72) / 2);
  const roofGroup = new THREE.Group();
  roofGroup.position.y = 0.54 + h - 0.12;
  group.add(roofGroup);

  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  roofGroup.add(roofMesh);

  // Thick overhanging snow slabs tilted flush on each roof slope (zero winding issues!)
  const slopeLen = Math.hypot(w * 0.66, roofH + 0.12);
  const slopeAngle = Math.atan2(roofH + 0.06, w * 0.62);
  const slabGeo = new THREE.BoxGeometry(slopeLen, 0.06, d + 0.88); // thin flush cap
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(slabGeo, snowMat);
    slab.position.set(side * w * 0.31, roofH * 0.5 + 0.1, 0);
    slab.rotation.z = -side * slopeAngle;
    slab.castShadow = true;
    slab.receiveShadow = true;
    roofGroup.add(slab);
  }
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, d + 0.92), snowMat); // ridge bead
  ridgeCap.position.set(0, roofH + 0.16, 0);
  roofGroup.add(ridgeCap);

  // 4. Warm glowing multi-pane windows with dark cross-mullions on front, back, and sides
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.75 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xa47c4f, roughness: 0.88 });
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x1e1816, roughness: 0.96 });
  const windowPanes: THREE.Mesh[] = [];
  const damageLevel1Parts: THREE.Object3D[] = [];
  const damageLevel2Parts: THREE.Object3D[] = [];
  const damageLevel3Parts: THREE.Object3D[] = [];

  // Multi-story: one window set per floor on front/back, plus a side window per floor.
  const stories = placement.stories ?? 1;
  const floorH = h / stories;
  const addWindow = (x: number, y: number, z: number, rotY: number) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.04, 0.12), trimMat);
    frame.position.set(x, y, z);
    frame.rotation.y = rotY;
    group.add(frame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.82, 0.15), winGlowMat.clone());
    pane.position.set(x, y, z);
    pane.rotation.y = rotY;
    group.add(pane);
    windowPanes.push(pane);
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.18), mullionMat);
    barV.position.set(x, y, z);
    barV.rotation.y = rotY;
    group.add(barV);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.18), mullionMat);
    barH.position.set(x, y, z);
    barH.rotation.y = rotY;
    group.add(barH);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 0.1), boardMat);
    const off = rotY === 0 ? 0.1 : 0;
    board.position.set(x + (rotY === 0 ? 0 : 0.1), y, z + (rotY === 0 ? off : 0));
    board.rotation.z = x >= 0 ? 0.42 : -0.42;
    if (rotY !== 0) board.rotation.y = rotY;
    board.visible = false;
    group.add(board);
    damageLevel2Parts.push(board);
  };
  for (let floor = 0; floor < stories; floor++) {
    // First-floor windows sit clear above the door awning (no overlap on tall houses)
    const y = 0.54 + floorH * (floor + 0.5) + (floor === 0 && stories > 1 ? 0.6 : 0);
    for (const side of [-1, 1]) {
      for (const face of [-1, 1]) {
        addWindow(side * (w * 0.27), y, face * (d * 0.5 + 0.03), 0);
      }
      // Side-face window (centre of the long side)
      addWindow(side * (w * 0.5 + 0.03), y, 0, Math.PI / 2);
    }
  }
  // Thin trim bands between floors on all four faces
  for (let i = 1; i < stories; i++) {
    const y = 0.54 + floorH * i;
    for (const face of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.14, 0.1), trimMat);
      band.position.set(0, y, face * (d * 0.5 + 0.03));
      group.add(band);
    }
    for (const side of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, d + 0.08), trimMat);
      band.position.set(side * (w * 0.5 + 0.03), y, 0);
      group.add(band);
    }
  }

  // Dark wall cracks & dent scuffs shown progressively on hits
  const crackPositions = [
    { x: -w * 0.15, y: 1.4, z: d * 0.5 + 0.05, rotZ: 0.3, s: 1.1 },
    { x: w * 0.22, y: 1.1, z: d * 0.5 + 0.05, rotZ: -0.45, s: 1.3 },
    { x: w * 0.5 + 0.05, y: 1.4, z: 0.2, rotZ: 0.25, rotY: Math.PI / 2, s: 1.2 },
    { x: -w * 0.5 - 0.05, y: 1.2, z: -0.2, rotZ: -0.35, rotY: Math.PI / 2, s: 1.2 },
  ];
  crackPositions.forEach((cp, idx) => {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.45 * cp.s, 0.1), crackMat);
    crack.position.set(cp.x, cp.y, cp.z);
    crack.rotation.z = cp.rotZ;
    if (cp.rotY) crack.rotation.y = cp.rotY;
    crack.visible = false;
    group.add(crack);
    if (idx < 2) damageLevel1Parts.push(crack);
    else damageLevel3Parts.push(crack);
  });

  // Front door with little snowy awning
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.55, 0.14), doorMat);
  door.position.set(0, 1.28, d * 0.5 + 0.02);
  group.add(door);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.72), roofMat);
  awning.position.set(0, stories > 1 ? 1.85 : 2.22, d * 0.5 + 0.34);
  awning.rotation.x = 0.25;
  group.add(awning);

  // 5. Brick chimney (chimney world position exported via userData for smoke puffs!)
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 1.85, 0.78),
    new THREE.MeshStandardMaterial({ color: 0x8d453b, roughness: 0.9 }),
  );
  chimney.position.set(w * 0.28, 0.5 + h + roofH * 0.58, -d * 0.18);
  chimney.castShadow = true;
  group.add(chimney);

  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.96), snowMat);
  chimneyCap.position.set(w * 0.28, 0.5 + h + roofH * 0.58 + 0.95, -d * 0.18);
  group.add(chimneyCap);

  // Store damage hooks so engine.ts can apply progressive visual destruction
  const applyHouseDamage = (lvl: number) => {
    for (const o of damageLevel1Parts) o.visible = lvl >= 1;
    for (const o of damageLevel2Parts) o.visible = lvl >= 2;
    for (const o of damageLevel3Parts) o.visible = lvl >= 3;
    // Shatter/darken window glow progressively and restore on shift reset (lvl === 0)
    windowPanes.forEach((pane, idx) => {
      const m = pane.material as THREE.MeshStandardMaterial;
      const broken = (lvl === 1 && idx === 0) || (lvl === 2 && idx % 2 === 0) || lvl >= 3;
      if (broken) {
        m.color.setHex(0x28323d);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      } else {
        m.color.setHex(0xffd27a);
        m.emissive.setHex(0xff981a);
        m.emissiveIntensity = 1.8;
      }
    });
    // Crooked chimney, slumped awning, sagging roof+snow on heavy hits
    chimney.rotation.z = lvl >= 3 ? -0.32 : lvl >= 2 ? -0.18 : lvl >= 1 ? -0.06 : 0;
    chimneyCap.visible = lvl < 2;
    awning.rotation.z = lvl >= 2 ? 0.24 : lvl >= 1 ? 0.08 : 0;
    awning.position.y = lvl >= 3 ? 2.04 : lvl >= 2 ? 2.12 : 2.22;
    roofGroup.rotation.z = lvl >= 3 ? 0.07 : lvl >= 2 ? 0.035 : 0;
  };
  group.userData.applyDamage = applyHouseDamage;
  group.userData.windowPanes = windowPanes;
  group.userData.baseX = placement.x;
  group.userData.baseZ = placement.z;
  group.userData.baseRotY = placement.rotY;

  group.userData.chimneyLocal = new THREE.Vector3(
    w * 0.28,
    0.5 + h + roofH * 0.58 + 1.1,
    -d * 0.18,
  );

  // Tall Clocktower spire landmark crowning the lodge
  if (placement.kind === 'clocktower') {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.55, 4.4, 2.55), wallMat);
    tower.position.set(-0.6, 0.5 + h + 2.1, 0);
    tower.castShadow = true;
    group.add(tower);

    const towerCap = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 2.8, 4),
      roofMat,
    );
    towerCap.rotation.y = Math.PI / 4;
    towerCap.position.set(-0.6, 0.5 + h + 5.6, 0);
    towerCap.castShadow = true;
    group.add(towerCap);

    const spireSnow = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 1.35, 4),
      snowMat,
    );
    spireSnow.rotation.y = Math.PI / 4;
    spireSnow.position.set(-0.6, 0.5 + h + 6.5, 0);
    group.add(spireSnow);

    // Clock faces on two front-visible sides
    const clockMat = new THREE.MeshStandardMaterial({
      map: textures.clockFaceMap,
      emissive: 0xffe4a8,
      emissiveMap: textures.clockFaceMap,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const clockGeo = new THREE.CircleGeometry(0.82, 24);
    const cfFront = new THREE.Mesh(clockGeo, clockMat);
    cfFront.position.set(-0.6, 0.5 + h + 3.05, 1.3);
    group.add(cfFront);

    const cfRight = new THREE.Mesh(clockGeo, clockMat);
    cfRight.rotation.y = Math.PI / 2;
    cfRight.position.set(-0.6 + 1.3, 0.5 + h + 3.05, 0);
    group.add(cfRight);
  }

  // Timberline Garage awning, bay light & sign
  if (placement.kind === 'garage') {
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 1.15, 0.22),
      new THREE.MeshStandardMaterial({
        map: textures.garageSignMap,
        roughness: 0.4,
      }),
    );
    signBoard.position.set(0, 3.35, d * 0.5 + 0.35);
    signBoard.castShadow = true;
    group.add(signBoard);

    const warmBay = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.0, 0.2),
      new THREE.MeshStandardMaterial({
        color: 0xffd27d,
        emissive: 0xff9f29,
        emissiveIntensity: 1.1,
        roughness: 0.45,
      }),
    );
    warmBay.position.set(0, 1.35, d * 0.5 + 0.04);
    group.add(warmBay);

    // Striped red/cream awning poles
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.2, 8), trimMat);
      post.position.set(side * 2.05, 1.1, d * 0.5 + 1.25);
      post.castShadow = true;
      group.add(post);
    }
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.24, 1.65),
      new THREE.MeshStandardMaterial({ color: 0xc83e2f, roughness: 0.65 }),
    );
    canopy.position.set(0, 2.28, d * 0.5 + 0.78);
    canopy.rotation.x = 0.2;
    canopy.castShadow = true;
    group.add(canopy);
  }

  // Distinct inn and barn frontages share the cabin's existing materials so
  // the static details are included in the normal geometry batch.
  if (placement.kind === 'inn') {
    const signFrame = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.5, w * 0.62), 0.72, 0.18),
      trimMat,
    );
    signFrame.position.set(0, 2.75, d * 0.5 + 0.2);
    group.add(signFrame);
    const signPanel = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.1, w * 0.52), 0.48, 0.2),
      roofMat,
    );
    signPanel.position.set(0, 2.75, d * 0.5 + 0.31);
    group.add(signPanel);
    const signSnow = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.6, w * 0.66), 0.09, 0.28),
      snowMat,
    );
    signSnow.position.set(0, 3.14, d * 0.5 + 0.22);
    group.add(signSnow);
    // A small balcony rail makes the inn silhouette distinct from a cabin.
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), trimMat);
      rail.position.set(side * w * 0.22, 2.15, d * 0.5 + 0.42);
      group.add(rail);
    }
  }

  if (placement.kind === 'barn') {
    const barnDoor = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.5, w * 0.62), 1.85, 0.18),
      doorMat,
    );
    barnDoor.position.set(0, 1.0, d * 0.5 + 0.11);
    group.add(barnDoor);
    for (const side of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.65, 0.2), trimMat);
      brace.position.set(side * 0.55, 1.0, d * 0.5 + 0.23);
      brace.rotation.z = side * 0.55;
      group.add(brace);
    }
    // Compact side silo with a snowy cap; still static and batchable scenery.
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.54, 2.8, 10), stoneMat);
    silo.position.set(w * 0.5 + 0.62, 1.4, -d * 0.2);
    silo.castShadow = true;
    group.add(silo);
    const siloRoof = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.65, 10), roofMat);
    siloRoof.position.set(w * 0.5 + 0.62, 3.12, -d * 0.2);
    group.add(siloRoof);
    const siloSnow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.25, 10), snowMat);
    siloSnow.position.set(w * 0.5 + 0.62, 3.48, -d * 0.2);
    group.add(siloSnow);
  }

  // Roof caps can move together with roofGroup damage; batching preserves that pivot.
  batchStaticMeshes(roofGroup);
  const dynamicMeshes = new Set<THREE.Object3D>([
    ...damageLevel1Parts,
    ...damageLevel2Parts,
    ...damageLevel3Parts,
    ...windowPanes,
    chimney,
    chimneyCap,
    awning,
  ]);
  batchStaticMeshes(group, dynamicMeshes);
  return group;
}

function createWaterTower(
  placement: CabinPlacement,
  textures: ProceduralTextures,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(placement.x, 0, placement.z);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 4.8),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x566473, roughness: 0.62, metalness: 0.45 });
  const tankMat = new THREE.MeshStandardMaterial({ color: placement.wallColor, roughness: 0.48, metalness: 0.35 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xc83e2f, roughness: 0.5 });
  const roofMat = new THREE.MeshStandardMaterial({ color: placement.roofColor, roughness: 0.65, metalness: 0.28 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xedf4fa, roughness: 0.88 });

  // Four angled steel/timber support legs with cross-braces
  const legGeo = new THREE.CylinderGeometry(0.11, 0.14, 4.8, 6);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(sx * 0.92, 2.35, sz * 0.92);
      leg.rotation.z = sx * 0.09;
      leg.rotation.x = -sz * 0.09;
      leg.castShadow = true;
      group.add(leg);
    }
  }
  const ringBrace = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.06, 6, 12), steelMat);
  ringBrace.rotation.x = Math.PI / 2;
  ringBrace.position.y = 2.4;
  group.add(ringBrace);

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.5, 0.22, 12), steelMat);
  platform.position.y = 4.65;
  platform.castShadow = true;
  group.add(platform);

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 2.55, 12), tankMat);
  tank.position.y = 6.0;
  tank.castShadow = true;
  group.add(tank);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.42, 12), bandMat);
  band.position.y = 5.9;
  group.add(band);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.68, 1.25, 12), roofMat);
  roof.position.y = 7.88;
  roof.castShadow = true;
  group.add(roof);

  const snowCap = new THREE.Mesh(new THREE.ConeGeometry(1.22, 0.85, 12), snowMat);
  snowCap.position.y = 8.18;
  group.add(snowCap);

  const centerPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.7, 8), steelMat);
  centerPipe.position.y = 2.35;
  group.add(centerPipe);

  group.userData.baseX = placement.x;
  group.userData.baseZ = placement.z;
  group.userData.baseRotY = 0;
  group.userData.applyDamage = (lvl: number) => {
    tank.rotation.z = lvl >= 2 ? 0.06 : 0;
    band.rotation.z = lvl >= 2 ? 0.06 : 0;
    roof.rotation.z = lvl >= 3 ? 0.14 : lvl >= 1 ? 0.04 : 0;
    snowCap.visible = lvl < 2;
  };
  batchStaticMeshes(group, new Set([tank, band, roof, snowCap]));
  return group;
}

function createBusinessBuilding(
  placement: CabinPlacement,
  textures: ProceduralTextures,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(placement.x, 0, placement.z);
  group.rotation.y = placement.rotY;
  const { w, d, h } = placement;

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 2.4, d + 2.4),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const wallMat = new THREE.MeshStandardMaterial({ color: placement.wallColor, roughness: 0.82 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.65 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xeef5fb, roughness: 0.88 });
  const awningMat = new THREE.MeshStandardMaterial({ color: placement.awningColor ?? 0xc83e2f, roughness: 0.68 });
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe09c,
    emissive: 0xffa633,
    emissiveIntensity: 1.6,
    roughness: 0.18,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Parapet cornice roof + flat snow blanket + rooftop HVAC box
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.32, d + 0.34), trimMat);
  cornice.position.y = h + 0.14;
  cornice.castShadow = true;
  group.add(cornice);

  const snowRoof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.2, d + 0.08), snowMat);
  snowRoof.position.y = h + 0.36;
  group.add(snowRoof);

  const hvac = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.52, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x7b8794, roughness: 0.55, metalness: 0.4 }),
  );
  hvac.position.set(w * 0.2, h + 0.66, -d * 0.16);
  group.add(hvac);

  // Storefront striped awning + glowing display glass windows + fascia sign
  const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.2, 0.95), awningMat);
  awning.position.set(0, 1.95, d * 0.5 + 0.42);
  awning.rotation.x = 0.28;
  awning.castShadow = true;
  group.add(awning);

  const fascia = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.55, 0.14), awningMat);
  fascia.position.set(0, 2.55, d * 0.5 + 0.08);
  group.add(fascia);

  const windowPanes: THREE.Mesh[] = [];
   // Ground-floor shopfront display glass
   for (const sx of [-1, 1]) {
     const shopWin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, 1.25, 0.12), winGlowMat.clone());
     shopWin.position.set(sx * w * 0.26, 0.95, d * 0.5 + 0.04);
     group.add(shopWin);
     windowPanes.push(shopWin);
   }
   // Upper floors: front/back pairs + one per side, with floor bands & balconies
   const stories = placement.stories ?? 1;
   const floorH = h / stories;
   const upperWin = (x: number, y: number, z: number, rotY: number) => {
     const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.12), winGlowMat.clone());
     win.position.set(x, y, z);
     win.rotation.y = rotY;
     group.add(win);
     windowPanes.push(win);
   };
   for (let floor = 1; floor < stories; floor++) {
     const y = floorH * (floor + 0.5);
     for (const sx of [-1, 1]) {
       upperWin(sx * w * 0.26, y, d * 0.5 + 0.04, 0);
       upperWin(sx * w * 0.26, y, -(d * 0.5 + 0.04), 0);
       upperWin(sx * (w * 0.5 + 0.04), y, 0, Math.PI / 2);
     }
     // Balcony slab + rail on the front face at this floor's threshold
     const bandY = floorH * floor;
     const slab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.14, 0.75), awningMat);
     slab.position.set(0, bandY, d * 0.5 + 0.35);
     slab.castShadow = true;
     group.add(slab);
     const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.1, 0.1), trimMat);
     rail.position.set(0, bandY + 0.45, d * 0.5 + 0.68);
     group.add(rail);
   }
   // Trim bands between floors on all four faces
   for (let i = 1; i < stories; i++) {
     const y = floorH * i;
     for (const face of [-1, 1]) {
       const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.14, 0.1), trimMat);
       band.position.set(0, y, face * (d * 0.5 + 0.03));
       group.add(band);
     }
     for (const side of [-1, 1]) {
       const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, d + 0.08), trimMat);
       band.position.set(side * (w * 0.5 + 0.03), y, 0);
       group.add(band);
     }
   }
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 1.6, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x2c3742, roughness: 0.65 }),
  );
  door.position.set(0, 0.8, d * 0.5 + 0.04);
  group.add(door);

  group.userData.windowPanes = windowPanes;
  group.userData.baseX = placement.x;
  group.userData.baseZ = placement.z;
  group.userData.baseRotY = placement.rotY;
  group.userData.applyDamage = (lvl: number) => {
    awning.rotation.z = lvl >= 2 ? 0.2 : lvl >= 1 ? 0.08 : 0;
    awning.position.y = lvl >= 3 ? 1.75 : 1.95;
    windowPanes.forEach((pane, idx) => {
      const m = pane.material as THREE.MeshStandardMaterial;
      const broken = (lvl === 1 && idx === 0) || (lvl === 2 && idx % 2 === 0) || lvl >= 3;
      if (broken) {
        m.color.setHex(0x28323d);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      } else {
        m.color.setHex(0xffe09c);
        m.emissive.setHex(0xffa633);
        m.emissiveIntensity = 1.6;
      }
    });
  };
  const pointLight = new THREE.PointLight(0xffc46b, 0, 10, 2);
  pointLight.position.set(0, h * 0.5, d * 0.5 + 0.6);
  group.add(pointLight);
  group.userData.pointLight = pointLight;
  if (placement.kind === 'workshop') {
    // Loading bay, roof vents and a broad workshop fascia distinguish this
    // from the ordinary storefront business model.
    const loadingDoor = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.8, w * 0.48), 1.75, 0.18),
      trimMat,
    );
    loadingDoor.position.set(0, 0.9, d * 0.5 + 0.12);
    group.add(loadingDoor);
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.7, 8), trimMat);
      vent.position.set(side * w * 0.24, h + 0.62, -d * 0.18);
      group.add(vent);
      const ventCap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 8), snowMat);
      ventCap.position.set(side * w * 0.24, h + 1.0, -d * 0.18);
      group.add(ventCap);
    }
    const workshopSign = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(3.4, w * 0.62), 0.48, 0.16),
      trimMat,
    );
    workshopSign.position.set(0, 2.75, d * 0.5 + 0.16);
    group.add(workshopSign);
  }

  batchStaticMeshes(group, new Set([awning, ...windowPanes]));
  return group;
}

export function createLampPost(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x28323d, roughness: 0.55, metalness: 0.72 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c2,
    emissive: 0xffb347,
    emissiveIntensity: 3.2,
    roughness: 0.15,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.42, 8), ironMat);
  base.position.y = 0.21;
  base.castShadow = true;
  group.add(base);

  const pivot = new THREE.Group();
  pivot.position.y = 0.32;
  group.add(pivot);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.9, 8), ironMat);
  pole.position.y = 1.52; // ends at 2.97, below bulb at 3.23
  pole.castShadow = true;
  pivot.add(pole);

  const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowMat);
  bulb.position.y = 3.23;
  pivot.add(bulb);
  const spot = new THREE.SpotLight(0xffb347, 0, 13, 0.7, 0.5, 1.2);
  spot.position.set(0, 3.23, 0);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0, 0);
  pivot.add(spotTarget);
  spot.target = spotTarget;
  pivot.add(spot);
  group.userData.pointLight = spot;

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.28, 6), ironMat);
  cap.position.y = 3.53;
  pivot.add(cap);

  group.userData.pivot = pivot;
  group.userData.bulbMat = glowMat;
  batchStaticMeshes(pivot);
  return group;
}

export function createSnowmanMesh(textures: ProceduralTextures): THREE.Group {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  root.userData.bodyPivot = bodyPivot;

  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf6fafe, roughness: 0.88 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xc83e2f, roughness: 0.78 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.7 });
  const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf27d24, roughness: 0.6 });

  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), snowMat);
  b1.position.y = 0.42;
  b1.castShadow = true;
  bodyPivot.add(b1);

  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), snowMat);
  b2.position.y = 1.04;
  b2.castShadow = true;
  bodyPivot.add(b2);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), snowMat);
  head.position.y = 1.5;
  head.castShadow = true;
  bodyPivot.add(head);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 14), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.29;
  bodyPivot.add(scarf);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 8), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.5, 0.29);
  bodyPivot.add(nose);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 12), hatMat);
  brim.position.y = 1.7;
  bodyPivot.add(brim);

  const topHat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.28, 12), hatMat);
  topHat.position.y = 1.85;
  bodyPivot.add(topHat);

  batchStaticMeshes(bodyPivot);
  return root;
}

export function createPickupMesh(kind: PickupKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'cocoa') {
    const mugMat = new THREE.MeshStandardMaterial({
      color: 0xc83e2f,
      roughness: 0.28,
      metalness: 0.18,
      emissive: 0x54120c,
      emissiveIntensity: 0.35,
    });
    const creamMat = new THREE.MeshStandardMaterial({
      color: 0xfff7e6,
      emissive: 0xffd384,
      emissiveIntensity: 0.5,
      roughness: 0.5,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.72, 12), mugMat);
    body.castShadow = true;
    g.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 8, 14), creamMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.36;
    g.add(rim);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 12, Math.PI), mugMat);
    handle.rotation.z = -Math.PI / 2;
    handle.position.set(0.38, 0.02, 0);
    g.add(handle);
  } else {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc845,
      emissive: 0xe68a00,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.82,
    });
    const cone = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), goldMat);
    cone.scale.set(0.88, 1.25, 0.88);
    cone.castShadow = true;
    g.add(cone);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 6, 18), goldMat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  batchStaticMeshes(g);
  return g;
}

export function createFenceMesh(f: FencePlacement, textures: ProceduralTextures): THREE.Group {
  const g = new THREE.Group();
  g.position.set(f.x, 0, f.z);
  g.rotation.y = f.rotY;

  const pivot = new THREE.Group();
  g.add(pivot);

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x7c573c,
    roughness: 0.9,
    bumpMap: textures.woodBump,
    bumpScale: 0.04,
  });
  const posts = Math.max(2, Math.round(f.length / 2.2) + 1);
  for (let i = 0; i < posts; i++) {
    const px = -f.length * 0.5 + (i / (posts - 1)) * f.length;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 0.22), woodMat);
    post.position.set(px, 0.52, 0);
    post.castShadow = true;
    pivot.add(post);
  }
  const rails: THREE.Mesh[] = [];
  for (const ry of [0.42, 0.78]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(f.length, 0.13, 0.11), woodMat);
    rail.position.y = ry;
    rail.castShadow = true;
    pivot.add(rail);
    rails.push(rail);
  }

  g.userData.pivot = pivot;
  g.userData.rails = rails;
  batchStaticMeshes(pivot, new Set(rails));
  return g;
}

export function createSinglePineTree(t: TreePlacement): THREE.Group {
  const group = new THREE.Group();
  group.position.set(t.x, 0, t.z);
  group.scale.setScalar(t.scale);

  const isBirch = t.species === 'ice_birch';
  const isOak = t.species === 'frost_oak';
  const trunkColor = isBirch ? 0xd8dce0 : 0x5c4030;
  const trunkMat = new THREE.MeshStandardMaterial({ color: trunkColor, roughness: 0.9 });
  const stump = new THREE.Mesh(
    new THREE.CylinderGeometry(isBirch ? 0.16 : 0.22, isBirch ? 0.21 : 0.3, 0.55, 7),
    trunkMat,
  );
  stump.position.y = 0.275;
  stump.castShadow = true;
  group.add(stump);

  const cutFace = new THREE.Mesh(
    new THREE.CircleGeometry(isBirch ? 0.15 : 0.21, 7),
    new THREE.MeshStandardMaterial({ color: 0xcba679, roughness: 0.85 }),
  );
  cutFace.rotation.x = -Math.PI / 2;
  cutFace.position.y = 0.56;
  group.add(cutFace);

  const fallPivot = new THREE.Group();
  fallPivot.position.y = 0.5;
  group.add(fallPivot);

  if (isOak || isBirch) {
    // Normal low-poly deciduous tree crowned with frosty ice leaves!
    const upperTrunk = new THREE.Mesh(
      new THREE.CylinderGeometry(isBirch ? 0.11 : 0.16, isBirch ? 0.16 : 0.24, isBirch ? 2.1 : 1.7, 7),
      trunkMat,
    );
    upperTrunk.position.y = isBirch ? 1.0 : 0.8;
    upperTrunk.castShadow = true;
    fallPivot.add(upperTrunk);

    if (isBirch) {
      const bandMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.9 });
      for (const by of [0.6, 1.15, 1.58]) {
        const mark = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 6), bandMat);
        mark.position.y = by;
        fallPivot.add(mark);
      }
    }

    const iceLeafMat = new THREE.MeshStandardMaterial({
      color: t.tint,
      roughness: 0.42,
      metalness: 0.08,
    });
    const iceLeafBright = new THREE.MeshStandardMaterial({
      color: new THREE.Color(t.tint).offsetHSL(0, 0.04, 0.06),
      roughness: 0.36,
      metalness: 0.12,
    });

    const crownMain = new THREE.Mesh(
      new THREE.DodecahedronGeometry(isBirch ? 1.05 : 1.38, 0),
      iceLeafMat,
    );
    crownMain.scale.set(1.08, isBirch ? 1.18 : 0.92, 1.02);
    crownMain.position.y = isBirch ? 2.65 : 2.35;
    crownMain.castShadow = true;
    fallPivot.add(crownMain);

    const tuftA = new THREE.Mesh(
      new THREE.IcosahedronGeometry(isBirch ? 0.68 : 0.88, 0),
      iceLeafBright,
    );
    tuftA.position.set(isBirch ? 0.5 : 0.72, isBirch ? 2.2 : 1.98, 0.38);
    tuftA.castShadow = true;
    fallPivot.add(tuftA);

    const tuftB = new THREE.Mesh(
      new THREE.IcosahedronGeometry(isBirch ? 0.62 : 0.82, 0),
      iceLeafBright,
    );
    tuftB.position.set(-0.62, isBirch ? 2.35 : 2.08, -0.32);
    tuftB.castShadow = true;
    fallPivot.add(tuftB);

    const frostCap = new THREE.Mesh(
      new THREE.IcosahedronGeometry(isBirch ? 0.55 : 0.72, 0),
      new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.3 }),
    );
    frostCap.scale.set(1.15, 0.55, 1.15);
    frostCap.position.y = isBirch ? 3.5 : 3.22;
    fallPivot.add(frostCap);

    group.userData.pivot = fallPivot;
    group.userData.cap = frostCap;
    batchStaticMeshes(fallPivot);
    return group;
  }

  const upperTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.0, 7), trunkMat);
  upperTrunk.position.y = 0.45;
  upperTrunk.castShadow = true;
  fallPivot.add(upperTrunk);

  const foliageMat = new THREE.MeshStandardMaterial({ color: t.tint, roughness: 0.86 });
  const foliageLightMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(t.tint).offsetHSL(0, 0, 0.04),
    roughness: 0.86,
  });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.9 });

  const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.48, 2.25, 7), foliageMat);
  tier1.position.y = 1.55;
  tier1.castShadow = true;
  fallPivot.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.12, 1.95, 7), foliageLightMat);
  tier2.position.y = 2.75;
  tier2.castShadow = true;
  fallPivot.add(tier2);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.76, 1.45, 7), snowMat);
  cap.position.y = 3.75;
  fallPivot.add(cap);

  group.userData.pivot = fallPivot;
  group.userData.cap = cap;
  batchStaticMeshes(fallPivot);
  return group;
}

export function createPineForestInstanced(trees: TreePlacement[]): THREE.Group {
  const group = new THREE.Group();
  const pines = trees.filter((t) => t.species === 'pine');
  const leafy = trees.filter((t) => t.species !== 'pine');
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  if (pines.length > 0) {
    const count = pines.length;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.35, 7);
    trunkGeo.translate(0, 0.675, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4030, roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    trunks.castShadow = true;

    const tier1Geo = new THREE.ConeGeometry(1.48, 2.25, 7);
    tier1Geo.translate(0, 2.05, 0);
    const tier2Geo = new THREE.ConeGeometry(1.12, 1.95, 7);
    tier2Geo.translate(0, 3.25, 0);
    const capGeo = new THREE.ConeGeometry(0.76, 1.45, 7);
    capGeo.translate(0, 4.25, 0);

    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.9 });

    const tier1 = new THREE.InstancedMesh(tier1Geo, foliageMat, count);
    const tier2 = new THREE.InstancedMesh(tier2Geo, foliageMat, count);
    const caps = new THREE.InstancedMesh(capGeo, snowMat, count);
    tier1.castShadow = true;
    tier2.castShadow = true;

    for (let i = 0; i < count; i++) {
      const t = pines[i];
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.set(0, (i * 1.9) % (Math.PI * 2), 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      tier1.setMatrixAt(i, dummy.matrix);
      tier2.setMatrixAt(i, dummy.matrix);
      caps.setMatrixAt(i, dummy.matrix);
      color.setHex(t.tint);
      tier1.setColorAt(i, color);
      tier2.setColorAt(i, color.clone().offsetHSL(0, 0, 0.04));
    }
    trunks.computeBoundingSphere();
    tier1.computeBoundingSphere();
    tier2.computeBoundingSphere();
    caps.computeBoundingSphere();
    group.add(trunks, tier1, tier2, caps);
  }

  if (leafy.length > 0) {
    const count = leafy.length;
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.24, 2.0, 7);
    trunkGeo.translate(0, 1.0, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    trunks.castShadow = true;

    const crownGeo = new THREE.DodecahedronGeometry(1.32, 0);
    crownGeo.scale(1.06, 0.96, 1.02);
    crownGeo.translate(0, 2.85, 0);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.1,
    });
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
    crowns.castShadow = true;

    const capGeo = new THREE.IcosahedronGeometry(0.75, 0);
    capGeo.scale(1.2, 0.52, 1.2);
    capGeo.translate(0, 3.7, 0);
    const caps = new THREE.InstancedMesh(
      capGeo,
      new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.28 }),
      count,
    );

    for (let i = 0; i < count; i++) {
      const t = leafy[i];
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.set(0, (i * 2.3) % (Math.PI * 2), 0);
      dummy.scale.setScalar(t.scale * (t.species === 'ice_birch' ? 0.92 : 1.05));
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
      caps.setMatrixAt(i, dummy.matrix);
      trunks.setColorAt(i, color.setHex(t.species === 'ice_birch' ? 0xd8dce0 : 0x5c4030));
      crowns.setColorAt(i, color.setHex(t.tint));
    }
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    caps.computeBoundingSphere();
    group.add(trunks, crowns, caps);
  }

  return group;
}

export function createRocksInstanced(rocks: RockPlacement[]): THREE.InstancedMesh {
  const geo = new THREE.DodecahedronGeometry(0.85, 0);
  geo.scale(1.15, 0.72, 0.95);
  geo.translate(0, 0.3, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x7e8896, roughness: 0.92, metalness: 0.05 });
  const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i];
    dummy.position.set(r.x, 0, r.z);
    dummy.rotation.set(0, r.rotY, 0);
    dummy.scale.setScalar(r.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export function createParkingLot(lot: ParkingLotPlacement): THREE.Group {
  const group = new THREE.Group();
  group.position.set(lot.x, 0, lot.z);
  group.rotation.y = lot.rotY;
  group.userData.parkingLot = true;

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x46515a,
    roughness: 0.96,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xe7d8a6, roughness: 0.72 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, roughness: 0.9 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.9 });

  // The snow grid still controls accumulation; this pad simply gives cleared
  // bays a readable asphalt surface and crisp painted markings underneath.
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(lot.w, lot.d), asphaltMat);
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = 0.006;
  surface.receiveShadow = true;
  group.add(surface);

  const bayCount = Math.max(2, Math.min(6, Math.floor(lot.w / 2.2)));
  for (let i = 1; i < bayCount; i++) {
    const x = -lot.w * 0.5 + (lot.w * i) / bayCount;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.018, lot.d * 0.72),
      paintMat,
    );
    stripe.position.set(x, 0.022, 0);
    group.add(stripe);
  }
  // Wheel stops and a entry marker make the lot readable from the road.
  for (const side of [-1, 1]) {
    const stop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.16), paintMat);
    stop.position.set(side * lot.w * 0.22, 0.04, lot.d * 0.34);
    group.add(stop);
  }

  // Low curbs frame the lot without adding physics colliders. Repeated meshes
  // share materials and are merged by batchStaticMeshes below.
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(lot.w + 0.3, 0.16, 0.18), curbMat);
    curb.position.set(0, 0.08, side * (lot.d * 0.5 + 0.12));
    group.add(curb);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(lot.w + 0.34, 0.07, 0.24), snowMat);
    cap.position.set(0, 0.18, side * (lot.d * 0.5 + 0.12));
    group.add(cap);

    const sideCurb = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.16, lot.d + 0.3),
      curbMat,
    );
    sideCurb.position.set(side * (lot.w * 0.5 + 0.12), 0.08, 0);
    group.add(sideCurb);
    const sideCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.07, lot.d + 0.34),
      snowMat,
    );
    sideCap.position.set(side * (lot.w * 0.5 + 0.12), 0.18, 0);
    group.add(sideCap);
  }

  batchStaticMeshes(group);
  return group;
}

export function createTrafficCarMesh(
  colorHex: number,
  style: CarBodyStyle = 'sedan',
): THREE.Group {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: style === 'sports' ? 0.24 : 0.36,
    metalness: style === 'sports' ? 0.42 : 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8fb8d6,
    roughness: 0.14,
    metalness: 0.35,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: 0.9 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffd578,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff4938,
    emissive: 0xe6291a,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });

  const tireGeo = new THREE.CylinderGeometry(style === 'truck' || style === 'suv' ? 0.36 : 0.31, style === 'truck' || style === 'suv' ? 0.36 : 0.31, 0.25, 10);
  tireGeo.rotateZ(Math.PI / 2);

  if (style === 'sports') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.44, 2.95), bodyMat);
    body.position.y = 0.42;
    body.castShadow = true;
    g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.38, 1.32), bodyMat);
    cabin.position.set(0, 0.8, -0.18);
    cabin.castShadow = true;
    g.add(cabin);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 0.28), tireMat);
    spoiler.position.set(0, 0.88, -1.32);
    g.add(spoiler);
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.28, 0.08), glassMat);
    wf.position.set(0, 0.8, 0.48);
    wf.rotation.x = -0.22;
    g.add(wf);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 1.15), snowMat);
    snow.position.set(0, 1.02, -0.18);
    g.add(snow);
    for (const sx of [-0.75, 0.75]) {
      for (const sz of [-0.88, 0.92]) {
        const w = new THREE.Mesh(tireGeo, tireMat);
        w.position.set(sx, 0.31, sz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), headMat);
      hl.position.set(sx * 0.65, 0.46, 1.48);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), tailMat);
      tl.position.set(sx * 0.62, 0.48, -1.48);
      g.add(tl);
    }
  } else if (style === 'truck') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.56, 3.15), bodyMat);
    base.position.y = 0.58;
    base.castShadow = true;
    g.add(base);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.6, 1.24), bodyMat);
    cab.position.set(0, 1.14, 0.34);
    cab.castShadow = true;
    g.add(cab);
    const cargoSnow = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.22, 1.28), snowMat);
    cargoSnow.position.set(0, 0.92, -0.84);
    g.add(cargoSnow);
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.42, 0.08), glassMat);
    wf.position.set(0, 1.14, 0.97);
    g.add(wf);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.1), snowMat);
    snow.position.set(0, 1.48, 0.34);
    g.add(snow);
    for (const sx of [-0.79, 0.79]) {
      for (const sz of [-0.95, 0.95]) {
        const w = new THREE.Mesh(tireGeo, tireMat);
        w.position.set(sx, 0.36, sz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), headMat);
      hl.position.set(sx * 0.66, 0.6, 1.58);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.08), tailMat);
      tl.position.set(sx * 0.68, 0.6, -1.58);
      g.add(tl);
    }
  } else if (style === 'suv') {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.62, 2.95), bodyMat);
    lower.position.y = 0.6;
    lower.castShadow = true;
    g.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.62, 2.08), bodyMat);
    cabin.position.set(0, 1.2, -0.22);
    cabin.castShadow = true;
    g.add(cabin);
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.42, 0.08), glassMat);
    wf.position.set(0, 1.2, 0.83);
    g.add(wf);
    const wr = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.4, 0.08), glassMat);
    wr.position.set(0, 1.2, -1.27);
    g.add(wr);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.9), snowMat);
    snow.position.set(0, 1.55, -0.22);
    g.add(snow);
    for (const sx of [-0.62, 0.62]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 1.5), tireMat);
      rail.position.set(sx, 1.62, -0.22);
      g.add(rail);
    }
    for (const sx of [-0.79, 0.79]) {
      for (const sz of [-0.88, 0.88]) {
        const w = new THREE.Mesh(tireGeo, tireMat);
        w.position.set(sx, 0.36, sz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), headMat);
      hl.position.set(sx * 0.66, 0.64, 1.48);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.08), tailMat);
      tl.position.set(sx * 0.66, 0.64, -1.48);
      g.add(tl);
    }
  } else if (style === 'van') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.68, 1.38, 3.15), bodyMat);
    body.position.y = 0.98;
    body.castShadow = true;
    g.add(body);
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.5, 0.08), glassMat);
    wf.position.set(0, 1.24, 1.58);
    g.add(wf);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.09, 2.95), snowMat);
    snow.position.y = 1.71;
    g.add(snow);
    for (const sx of [-0.8, 0.8]) {
      for (const sz of [-0.92, 0.94]) {
        const w = new THREE.Mesh(tireGeo, tireMat);
        w.position.set(sx, 0.32, sz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), headMat);
      hl.position.set(sx * 0.68, 0.6, 1.59);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.08), tailMat);
      tl.position.set(sx * 0.72, 0.64, -1.59);
      g.add(tl);
    }
  } else {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.56, 2.75), bodyMat);
    lower.position.y = 0.52;
    lower.castShadow = true;
    lower.receiveShadow = true;
    g.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.52, 1.48), bodyMat);
    cabin.position.set(0, 1.02, -0.14);
    cabin.castShadow = true;
    g.add(cabin);
    const windFront = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.36, 0.08), glassMat);
    windFront.position.set(0, 1.02, 0.61);
    g.add(windFront);
    const windRear = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.34, 0.08), glassMat);
    windRear.position.set(0, 1.02, -0.89);
    g.add(windRear);
    for (const sx of [-0.74, 0.74]) {
      for (const sz of [-0.82, 0.82]) {
        const wheel = new THREE.Mesh(tireGeo, tireMat);
        wheel.position.set(sx, 0.31, sz);
        g.add(wheel);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMat);
      hl.position.set(sx * 0.65, 0.54, 1.38);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.13, 0.08), tailMat);
      tl.position.set(sx * 0.65, 0.54, -1.38);
      g.add(tl);
    }
    const snowTop = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.34), snowMat);
    snowTop.position.set(0, 1.31, -0.14);
    g.add(snowTop);
  }

  const indMat = new THREE.MeshStandardMaterial({ color: 0xffc46b, emissive: 0xffa800, emissiveIntensity: 0.3, roughness: 0.2 });
  for (const sx of [-1, 1]) {
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.06), indMat.clone());
    ind.position.set(sx * 0.8, 0.62, 1.42);
    g.add(ind);
    g.userData[sx < 0 ? 'indL' : 'indR'] = ind;
  }
  g.userData.headMat = headMat;
  const dynamicMeshes = new Set<THREE.Object3D>();
  if (g.userData.indL) dynamicMeshes.add(g.userData.indL as THREE.Object3D);
  if (g.userData.indR) dynamicMeshes.add(g.userData.indR as THREE.Object3D);
  batchStaticMeshes(g, dynamicMeshes);
  return g;
}

export function createPedestrianMesh(coatHex: number, hatHex: number): THREE.Group {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.82 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2ccb0, roughness: 0.75 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.9 });

  const legGeo = new THREE.BoxGeometry(0.16, 0.44, 0.16);
  const legL = new THREE.Mesh(legGeo, bootMat);
  legL.position.set(-0.11, 0.22, 0);
  pivot.add(legL);
  const legR = new THREE.Mesh(legGeo, bootMat);
  legR.position.set(0.11, 0.22, 0);
  pivot.add(legR);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.28), coatMat);
  body.position.y = 0.72;
  body.castShadow = true;
  pivot.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), skinMat);
  head.position.y = 1.18;
  head.castShadow = true;
  pivot.add(head);

  const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), hatMat);
  beanie.position.y = 1.22;
  pivot.add(beanie);

  const pom = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.9 }),
  );
  pom.position.y = 1.42;
  pivot.add(pom);

  root.userData.pivot = pivot;
  root.userData.legL = legL;
  root.userData.legR = legR;
  return root;
}
