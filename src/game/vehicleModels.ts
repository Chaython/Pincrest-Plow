import * as THREE from 'three';
import { DEFAULT_PAINT_COLORS } from './config';
import { batchStaticMeshes } from './geometryBatching';
import type { ProceduralTextures } from './textures';
import type { UpgradeLevels, VehicleColors, VehicleType } from './types';

export interface PlowTruckRig {
  type: VehicleType;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  bladeGroup: THREE.Group;
  bladeSnowMesh: THREE.Group;
  trailerPivot?: THREE.Group;
  heaterBar: THREE.Mesh;
  blowerChute: THREE.Group;
  beaconLeft: THREE.Mesh;
  beaconRight: THREE.Mesh;
  beaconLight: THREE.PointLight;
  wheelMeshes: THREE.Group[];
  frontPivots: THREE.Group[];
  headlightMat: THREE.MeshStandardMaterial;
  applyColors: (colors: VehicleColors) => void;
  applyUpgrades: (upgrades: UpgradeLevels, activeBladeLevel?: number) => void;
}

function makeWheel(
  radius: number,
  width: number,
  rubberMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const spinGroup = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width + 0.06, 8);
  hubGeo.rotateZ(Math.PI / 2);

  const tire = new THREE.Mesh(tireGeo, rubberMat);
  tire.castShadow = true;
  const rim = new THREE.Mesh(rimGeo, rimMat);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  spinGroup.add(tire, rim, hub);
  return spinGroup;
}

function makeCurvedBlade(
  width: number,
  height: number,
  zPos: number,
  plowMat: THREE.Material,
  steelMat: THREE.Material,
  chassisMat: THREE.Material,
): {
  bladeGroup: THREE.Group;
  bladeSnowMesh: THREE.Group;
  heaterBar: THREE.Mesh;
} {
  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0, 0.05, zPos);

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.72), chassisMat);
    arm.position.set(side * Math.min(0.56, width * 0.25), 0.36, 0);
    bladeGroup.add(arm);
  }

  const s = new THREE.Shape();
  s.moveTo(0, 0.02);
  s.lineTo(0.24, 0.02);
  s.quadraticCurveTo(0.05, height * 0.4, 0.28, height);
  s.lineTo(0.1, height + 0.04);
  s.quadraticCurveTo(-0.14, height * 0.4, 0, 0.02);

  const bladeGeo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 8,
  });
  bladeGeo.center();
  bladeGeo.rotateY(Math.PI / 2);

  const bladeMesh = new THREE.Mesh(bladeGeo, plowMat);
  bladeMesh.position.set(0, height * 0.52, 0.46);
  bladeMesh.rotation.y = 0.08;
  bladeMesh.castShadow = true;
  bladeMesh.receiveShadow = true;
  bladeGroup.add(bladeMesh);

  const wearStrip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.12, 0.1), steelMat);
  wearStrip.position.set(0, 0.07, 0.57);
  wearStrip.rotation.y = 0.08;
  bladeGroup.add(wearStrip);

  const heaterMat = new THREE.MeshStandardMaterial({
    color: 0xff9b26,
    emissive: 0xff6200,
    emissiveIntensity: 1.9,
    roughness: 0.25,
  });
  const heaterBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.09, 0.12), heaterMat);
  heaterBar.position.set(0, 0.16, 0.58);
  heaterBar.rotation.y = 0.08;
  heaterBar.visible = false;
  bladeGroup.add(heaterBar);

  // Dynamic snow curl rolling right in front of the curved blade (hidden when idle/empty!)
  const bladeSnowMesh = new THREE.Group();
  bladeSnowMesh.position.set(0, 0.14, 0.66);
  bladeSnowMesh.rotation.y = 0.08;
  const snowCurlMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    roughness: 0.9,
    metalness: 0.02,
  });
  const curlGeo = new THREE.CylinderGeometry(height * 0.34, height * 0.42, width * 0.96, 8);
  curlGeo.rotateZ(Math.PI / 2);
  const mainCurl = new THREE.Mesh(curlGeo, snowCurlMat);
  mainCurl.position.set(0, height * 0.2, 0.08);
  mainCurl.castShadow = true;
  bladeSnowMesh.add(mainCurl);
  // Subtle rounded crest chunks for sculpted low-poly snow pile look
  for (const frac of [-0.32, 0, 0.32]) {
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(height * 0.28, 0), snowCurlMat);
    mound.position.set(frac * width, height * 0.26 + (frac === 0 ? 0.06 : 0), 0.14);
    mound.scale.set(1.35, 0.72, 0.85);
    bladeSnowMesh.add(mound);
  }
  bladeSnowMesh.visible = false;
  bladeSnowMesh.scale.set(1, 0.01, 0.01);
  bladeGroup.add(bladeSnowMesh);

  for (const side of [-1, 1]) {
    const markerPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, height * 0.78, 6),
      new THREE.MeshStandardMaterial({ color: 0xff6b1a, emissive: 0xff4500, emissiveIntensity: 0.35 }),
    );
    markerPole.position.set(side * (width * 0.5 - 0.02), height + 0.18, 0.5);
    bladeGroup.add(markerPole);
  }

  batchStaticMeshes(bladeSnowMesh);
  batchStaticMeshes(bladeGroup, new Set([heaterBar]));
  return { bladeGroup, bladeSnowMesh, heaterBar };
}

/**
 * Builds any of the 5 playable low-poly snow plow vehicles with live 6-zone paint customization
 * (primary, secondary, trim, window, plow, rim) and articulated trailer pivot for the Big Rig.
 */
export function createPlowVehicle(
  type: VehicleType,
  textures: ProceduralTextures,
): PlowTruckRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_PAINT_COLORS.primary,
    roughness: 0.34,
    metalness: 0.22,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_PAINT_COLORS.secondary,
    roughness: 0.38,
    metalness: 0.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_PAINT_COLORS.trim,
    roughness: 0.45,
    metalness: 0.08,
  });
  const windowMat = new THREE.MeshPhysicalMaterial({
    color: DEFAULT_PAINT_COLORS.window,
    roughness: 0.08,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const plowMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_PAINT_COLORS.plow,
    roughness: 0.38,
    metalness: 0.35,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_PAINT_COLORS.rim,
    roughness: 0.26,
    metalness: 0.85,
  });
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x222b35, roughness: 0.72, metalness: 0.48 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.9, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xaab4bf, roughness: 0.28, metalness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x9c6b43,
    roughness: 0.82,
    bumpMap: textures.woodBump,
    bumpScale: 0.04,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffdd94,
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff4938,
    emissive: 0xe6291a,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const beaconMatL = new THREE.MeshStandardMaterial({
    color: 0xffb32c,
    emissive: 0xff9500,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const beaconMatR = new THREE.MeshStandardMaterial({
    color: 0xffb32c,
    emissive: 0xff9500,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });

  // Contact shadow disc scaled per vehicle
  const shadowSize =
    type === 'big_rig_trailer'
      ? [5.2, 7.6]
      : type === 'golf_cart'
        ? [3.0, 3.6]
        : type === 'bobcat'
          ? [3.3, 3.8]
          : [4.2, 5.2];
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowSize[0], shadowSize[1]),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.025;
  group.add(shadowMesh);

  const wheelMeshes: THREE.Group[] = [];
  const frontPivots: THREE.Group[] = [];
  let trailerPivot: THREE.Group | undefined;
  let bladeGroup: THREE.Group;
  let bladeSnowMesh: THREE.Group;
  let heaterBar: THREE.Mesh;
  let beaconY = 2.2;
  let beaconZ = 0.34;
  let bladeBaseWidth = 2.6;

  if (type === 'golf_cart') {
    bladeBaseWidth = 2.05;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.24, 2.0), chassisMat);
    deck.position.set(0, 0.34, -0.05);
    deck.castShadow = true;
    bodyGroup.add(deck);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 1.35), primaryMat);
    body.position.set(0, 0.72, -0.35);
    body.castShadow = true;
    bodyGroup.add(body);

    const frontNose = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.48, 0.72), secondaryMat);
    frontNose.position.set(0, 0.66, 0.68);
    frontNose.castShadow = true;
    bodyGroup.add(frontNose);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 0.65), trimMat);
    seat.position.set(0, 0.88, -0.22);
    bodyGroup.add(seat);

    const backRest = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.42, 0.14), trimMat);
    backRest.position.set(0, 1.12, -0.58);
    bodyGroup.add(backRest);

    // Tubular roof posts + canopy + clear windshield
    for (const sx of [-0.52, 0.52]) {
      for (const sz of [-0.62, 0.58]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.98, 6), chassisMat);
        post.position.set(sx, 1.32, sz);
        bodyGroup.add(post);
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.12, 1.48), trimMat);
    roof.position.set(0, 1.84, -0.02);
    roof.castShadow = true;
    bodyGroup.add(roof);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.66, 0.06), windowMat);
    ws.position.set(0, 1.34, 0.62);
    ws.rotation.x = -0.14;
    bodyGroup.add(ws);

    for (const sx of [-0.42, 0.42]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(sx, 0.68, 1.05);
      bodyGroup.add(hl);
    }

    const built = makeCurvedBlade(bladeBaseWidth, 0.72, 1.12, plowMat, steelMat, chassisMat);
    bladeGroup = built.bladeGroup;
    bladeSnowMesh = built.bladeSnowMesh;
    heaterBar = built.heaterBar;
    bodyGroup.add(bladeGroup);

    const wPos = [
      { x: 0.66, z: 0.68, front: true },
      { x: -0.66, z: 0.68, front: true },
      { x: 0.66, z: -0.72, front: false },
      { x: -0.66, z: -0.72, front: false },
    ];
    for (const wo of wPos) {
      const pivot = new THREE.Group();
      pivot.position.set(wo.x, 0.28, wo.z);
      const wm = makeWheel(0.28, 0.22, rubberMat, rimMat, secondaryMat);
      pivot.add(wm);
      group.add(pivot);
      wheelMeshes.push(wm);
      if (wo.front) frontPivots.push(pivot);
    }
    beaconY = 2.02;
    beaconZ = 0.0;
  } else if (type === 'bobcat') {
    bladeBaseWidth = 2.48;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.72, 1.95), primaryMat);
    lower.position.set(0, 0.74, -0.18);
    lower.castShadow = true;
    bodyGroup.add(lower);

    const rearCounter = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.66, 0.56), secondaryMat);
    rearCounter.position.set(0, 0.84, -1.04);
    rearCounter.castShadow = true;
    bodyGroup.add(rearCounter);

    // Tall compact skid-steer roll cage cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.96, 1.24), trimMat);
    cab.position.set(0, 1.48, -0.02);
    cab.castShadow = true;
    bodyGroup.add(cab);

    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.74, 1.28), windowMat);
    cabGlass.position.set(0, 1.48, 0.0);
    bodyGroup.add(cabGlass);

    // Loader lift arms hugging both sides down to the plow blade
    for (const sx of [-0.82, 0.82]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 1.95), secondaryMat);
      arm.position.set(sx, 0.98, 0.22);
      arm.rotation.x = 0.34;
      arm.castShadow = true;
      bodyGroup.add(arm);
    }

    for (const sx of [-0.52, 0.52]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), headlightMat);
      hl.position.set(sx, 1.96, 0.62);
      bodyGroup.add(hl);
    }

    const built = makeCurvedBlade(bladeBaseWidth, 0.92, 1.22, plowMat, steelMat, chassisMat);
    bladeGroup = built.bladeGroup;
    bladeSnowMesh = built.bladeSnowMesh;
    heaterBar = built.heaterBar;
    bodyGroup.add(bladeGroup);

    const wPos = [
      { x: 0.88, z: 0.52, front: true },
      { x: -0.88, z: 0.52, front: true },
      { x: 0.88, z: -0.68, front: false },
      { x: -0.88, z: -0.68, front: false },
    ];
    for (const wo of wPos) {
      const pivot = new THREE.Group();
      pivot.position.set(wo.x, 0.4, wo.z);
      const wm = makeWheel(0.4, 0.38, rubberMat, rimMat, secondaryMat);
      pivot.add(wm);
      group.add(pivot);
      wheelMeshes.push(wm);
      if (wo.front) frontPivots.push(pivot);
    }
    beaconY = 2.12;
    beaconZ = -0.05;
  } else if (type === 'jeep') {
    bladeBaseWidth = 2.75;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.3, 3.0), chassisMat);
    chassis.position.set(0, 0.46, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    const bodyLower = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.72, 2.86), primaryMat);
    bodyLower.position.set(0, 0.92, -0.06);
    bodyLower.castShadow = true;
    bodyGroup.add(bodyLower);

    // Flat trail hood & sporty grille
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.24, 0.86), secondaryMat);
    hood.position.set(0, 1.32, 0.96);
    hood.castShadow = true;
    bodyGroup.add(hood);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.42, 0.1), steelMat);
    grille.position.set(0, 0.96, 1.42);
    bodyGroup.add(grille);

    // Boxy tall Jeep cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.72, 1.78), primaryMat);
    cabin.position.set(0, 1.62, -0.34);
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 1.88), trimMat);
    roof.position.set(0, 2.02, -0.34);
    roof.castShadow = true;
    bodyGroup.add(roof);

    // Roof luggage rack
    for (const sx of [-0.74, 0.74]) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.45), chassisMat);
      rack.position.set(sx, 2.15, -0.36);
      bodyGroup.add(rack);
    }

    // Windshield & side windows
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.08), windowMat);
    ws.position.set(0, 1.62, 0.56);
    ws.rotation.x = -0.08;
    bodyGroup.add(ws);
    const rw = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.46, 0.08), windowMat);
    rw.position.set(0, 1.62, -1.24);
    bodyGroup.add(rw);
    for (const sx of [-0.84, 0.84]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 1.24), windowMat);
      sw.position.set(sx, 1.62, -0.34);
      bodyGroup.add(sw);
    }

    // Rear spare tire mounted on tailgate
    const spare = makeWheel(0.38, 0.28, rubberMat, rimMat, secondaryMat);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.05, -1.56);
    bodyGroup.add(spare);

    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(sx, 0.96, 1.43);
      bodyGroup.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.08), tailLightMat);
      tl.position.set(sx, 0.95, -1.51);
      bodyGroup.add(tl);
    }

    const built = makeCurvedBlade(bladeBaseWidth, 0.92, 1.65, plowMat, steelMat, chassisMat);
    bladeGroup = built.bladeGroup;
    bladeSnowMesh = built.bladeSnowMesh;
    heaterBar = built.heaterBar;
    bodyGroup.add(bladeGroup);

    const wPos = [
      { x: 0.94, z: 0.98, front: true },
      { x: -0.94, z: 0.98, front: true },
      { x: 0.94, z: -0.98, front: false },
      { x: -0.94, z: -0.98, front: false },
    ];
    for (const wo of wPos) {
      const pivot = new THREE.Group();
      pivot.position.set(wo.x, 0.45, wo.z);
      const wm = makeWheel(0.45, 0.38, rubberMat, rimMat, secondaryMat);
      pivot.add(wm);
      group.add(pivot);
      wheelMeshes.push(wm);
      if (wo.front) frontPivots.push(pivot);
    }
    beaconY = 2.26;
    beaconZ = -0.1;
  } else if (type === 'big_rig_trailer') {
    bladeBaseWidth = 3.25;
    // Heavy tractor chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.38, 4.1), chassisMat);
    chassis.position.set(0, 0.54, 0.15);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    // Tall flat-nose / semi cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.08, 1.62, 1.68), primaryMat);
    cab.position.set(0, 1.48, 0.85);
    cab.castShadow = true;
    bodyGroup.add(cab);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.92, 0.95), primaryMat);
    nose.position.set(0, 1.12, 1.92);
    nose.castShadow = true;
    bodyGroup.add(nose);

    const roofFairing = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.24, 1.78), trimMat);
    roofFairing.position.set(0, 2.38, 0.85);
    roofFairing.castShadow = true;
    bodyGroup.add(roofFairing);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.28, 1.72), secondaryMat);
    stripe.position.set(0, 1.14, 0.85);
    bodyGroup.add(stripe);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.62, 0.12), steelMat);
    grille.position.set(0, 1.1, 2.41);
    bodyGroup.add(grille);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 0.08), windowMat);
    ws.position.set(0, 1.88, 1.7);
    bodyGroup.add(ws);
    for (const sx of [-1.04, 1.04]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.98), windowMat);
      sw.position.set(sx, 1.88, 0.88);
      bodyGroup.add(sw);
      // Dual chrome exhaust stacks!
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.15, 10), steelMat);
      stack.position.set(sx * 0.96, 1.95, -0.05);
      stack.castShadow = true;
      bodyGroup.add(stack);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headlightMat);
      hl.position.set(sx * 0.72, 0.95, 2.42);
      bodyGroup.add(hl);
    }

    const built = makeCurvedBlade(bladeBaseWidth, 1.08, 2.52, plowMat, steelMat, chassisMat);
    bladeGroup = built.bladeGroup;
    bladeSnowMesh = built.bladeSnowMesh;
    heaterBar = built.heaterBar;
    bodyGroup.add(bladeGroup);

    // Tractor wheels (front + dual rear axle!)
    const tractorWheels = [
      { x: 1.06, z: 1.68, front: true },
      { x: -1.06, z: 1.68, front: true },
      { x: 1.06, z: -0.58, front: false },
      { x: -1.06, z: -0.58, front: false },
      { x: 1.06, z: -1.48, front: false },
      { x: -1.06, z: -1.48, front: false },
    ];
    for (const wo of tractorWheels) {
      const pivot = new THREE.Group();
      pivot.position.set(wo.x, 0.48, wo.z);
      const wm = makeWheel(0.48, 0.42, rubberMat, rimMat, secondaryMat);
      pivot.add(wm);
      group.add(pivot);
      wheelMeshes.push(wm);
      if (wo.front) frontPivots.push(pivot);
    }

    // Articulated salt-spreader trailer swinging from the fifth-wheel hitch!
    trailerPivot = new THREE.Group();
    trailerPivot.position.set(0, 0, -1.75);
    group.add(trailerPivot);

    const hitch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 1.05), chassisMat);
    hitch.position.set(0, 0.56, -0.45);
    trailerPivot.add(hitch);

    const tBed = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.36, 2.75), trimMat);
    tBed.position.set(0, 0.86, -2.05);
    tBed.castShadow = true;
    trailerPivot.add(tBed);

    const tWalls = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.72, 2.68), secondaryMat);
    tWalls.position.set(0, 1.38, -2.05);
    tWalls.castShadow = true;
    trailerPivot.add(tWalls);

    const tSalt = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 0.62, 6),
      new THREE.MeshStandardMaterial({ color: 0xe8dec6, roughness: 0.96 }),
    );
    tSalt.scale.set(1.0, 0.85, 1.25);
    tSalt.position.set(0, 1.88, -2.05);
    trailerPivot.add(tSalt);

    for (const sx of [-1.02, 1.02]) {
      const tw = makeWheel(0.44, 0.36, rubberMat, rimMat, primaryMat);
      tw.position.set(sx, 0.44, -2.55);
      trailerPivot.add(tw);
      wheelMeshes.push(tw);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), tailLightMat);
      tl.position.set(sx * 0.7, 0.9, -3.44);
      trailerPivot.add(tl);
    }

    beaconY = 2.6;
    beaconZ = 0.85;
  } else {
    // Classic Timberline Pickup
    bladeBaseWidth = 2.6;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.32, 3.2), chassisMat);
    chassis.position.set(0, 0.46, -0.05);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.36, 1.5), trimMat);
    bedFloor.position.set(0, 0.78, -0.88);
    bedFloor.castShadow = true;
    bodyGroup.add(bedFloor);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 1.46), woodMat);
      rail.position.set(side * 0.84, 1.12, -0.88);
      rail.castShadow = true;
      bodyGroup.add(rail);
    }
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.4, 0.12), primaryMat);
    tailgate.position.set(0, 1.12, -1.58);
    tailgate.castShadow = true;
    bodyGroup.add(tailgate);

    const saltMound = new THREE.Mesh(
      new THREE.ConeGeometry(0.86, 0.44, 6),
      new THREE.MeshStandardMaterial({ color: 0xe6dac2, roughness: 0.96 }),
    );
    saltMound.rotation.y = Math.PI / 6;
    saltMound.scale.set(1, 0.85, 0.82);
    saltMound.position.set(0, 1.16, -0.88);
    bodyGroup.add(saltMound);

    const cabLower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.72, 1.38), primaryMat);
    cabLower.position.set(0, 0.96, 0.46);
    cabLower.castShadow = true;
    bodyGroup.add(cabLower);

    const cabStripe = new THREE.Mesh(new THREE.BoxGeometry(1.83, 0.14, 1.4), secondaryMat);
    cabStripe.position.set(0, 0.94, 0.46);
    bodyGroup.add(cabStripe);

    const cabUpper = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.68, 1.08), primaryMat);
    cabUpper.position.set(0, 1.62, 0.34);
    cabUpper.castShadow = true;
    bodyGroup.add(cabUpper);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 1.18), trimMat);
    roofCap.position.set(0, 1.98, 0.34);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.5, 0.08), windowMat);
    windshield.position.set(0, 1.62, 0.88);
    windshield.rotation.x = -0.1;
    bodyGroup.add(windshield);

    const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.4, 0.08), windowMat);
    rearWindow.position.set(0, 1.62, -0.2);
    bodyGroup.add(rearWindow);

    for (const side of [-1, 1]) {
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.72), windowMat);
      sideWin.position.set(side * 0.83, 1.62, 0.34);
      bodyGroup.add(sideWin);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.12), chassisMat);
      mirror.position.set(side * 0.98, 1.56, 0.68);
      bodyGroup.add(mirror);
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(side * 0.68, 0.88, 1.6);
      bodyGroup.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), tailLightMat);
      tl.position.set(side * 0.66, 0.76, -1.64);
      bodyGroup.add(tl);
    }

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 0.72), primaryMat);
    hood.position.set(0, 0.88, 1.24);
    hood.castShadow = true;
    bodyGroup.add(hood);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.36, 0.1), steelMat);
    grille.position.set(0, 0.86, 1.6);
    bodyGroup.add(grille);

    const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 1.5, 10), steelMat);
    exhaustPipe.position.set(-0.92, 1.48, -0.18);
    exhaustPipe.castShadow = true;
    bodyGroup.add(exhaustPipe);

    const built = makeCurvedBlade(bladeBaseWidth, 0.88, 1.72, plowMat, steelMat, chassisMat);
    bladeGroup = built.bladeGroup;
    bladeSnowMesh = built.bladeSnowMesh;
    heaterBar = built.heaterBar;
    bodyGroup.add(bladeGroup);

    const wheelOffsets = [
      { x: 0.92, z: 1.08, front: true },
      { x: -0.92, z: 1.08, front: true },
      { x: 0.92, z: -1.04, front: false },
      { x: -0.92, z: -1.04, front: false },
    ];
    for (const wo of wheelOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(wo.x, 0.42, wo.z);
      const wm = makeWheel(0.42, 0.36, rubberMat, rimMat, secondaryMat);
      pivot.add(wm);
      group.add(pivot);
      wheelMeshes.push(wm);
      if (wo.front) frontPivots.push(pivot);
    }
    beaconY = 2.2;
    beaconZ = 0.34;
  }

  // Amber safety beacon lightbar on every plow vehicle!
  const lightBarBase = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.09, 0.24), chassisMat);
  lightBarBase.position.set(0, beaconY - 0.11, beaconZ);
  bodyGroup.add(lightBarBase);
  const beaconLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10), beaconMatL);
  beaconLeft.position.set(-0.34, beaconY, beaconZ);
  bodyGroup.add(beaconLeft);
  const beaconRight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10), beaconMatR);
  beaconRight.position.set(0.34, beaconY, beaconZ);
  bodyGroup.add(beaconRight);
  const beaconLight = new THREE.PointLight(0xffb44c, 1.2, 8);
  beaconLight.position.set(0, beaconY + 0.28, beaconZ);
  bodyGroup.add(beaconLight);

  // Auxiliary snow-blower rotary chute (unlocked at heater >= 3)
  const blowerChute = new THREE.Group();
  blowerChute.position.set(0.68, 1.32, -0.78);
  const chutePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.72, 10), secondaryMat);
  blowerChute.add(chutePipe);
  const chuteLip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.42), steelMat);
  chuteLip.position.set(0.08, 0.38, -0.05);
  chuteLip.rotation.z = -0.35;
  blowerChute.add(chuteLip);
  blowerChute.visible = false;
  bodyGroup.add(blowerChute);

  if (trailerPivot) batchStaticMeshes(trailerPivot);
  batchStaticMeshes(bodyGroup, new Set([beaconLeft, beaconRight]));

  return {
    type,
    group,
    bodyGroup,
    bladeGroup,
    bladeSnowMesh,
    trailerPivot,
    heaterBar,
    blowerChute,
    beaconLeft,
    beaconRight,
    beaconLight,
    wheelMeshes,
    frontPivots,
    headlightMat,
    applyColors: (colors) => {
      primaryMat.color.set(colors.primary);
      secondaryMat.color.set(colors.secondary);
      trimMat.color.set(colors.trim);
      windowMat.color.set(colors.window);
      plowMat.color.set(colors.plow);
      rimMat.color.set(colors.rim);
    },
    applyUpgrades: (upgrades, activeBladeLevel) => {
      const effectiveBlade = Math.max(
        1,
        Math.min(upgrades.blade, activeBladeLevel ?? upgrades.blade),
      );
      const widthScale = 1 + (effectiveBlade - 1) * 0.27;
      bladeGroup.scale.set(widthScale, 1 + (effectiveBlade - 1) * 0.05, 1);
      heaterBar.visible = upgrades.heater >= 2;
      blowerChute.visible = upgrades.heater >= 3;
      const hm = heaterBar.material as THREE.MeshStandardMaterial;
      hm.emissiveIntensity = upgrades.heater >= 3 ? 2.8 : 1.8;
    },
  };
}
