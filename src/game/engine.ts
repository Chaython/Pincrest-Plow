import * as THREE from 'three/webgpu';
import {
  color,
  float,
  Fn,
  hash,
  oscSine,
  positionWorld,
  smoothstep,
  time,
  pass,
  mrt,
  output as outputNode,
  emissive as emissiveNode,
  If,
  instancedArray,
  instanceIndex,
  uniform,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  getBladeWidthMeters,
  getDayPhaseLabel,
  getRepairCost,
  getShiftConfig,
  getSnowVisualState,
  getUpgradeCost,
  getVehicleDef,
  loadSaveData,
  PAINT_SWATCHES,
  persistSaveData,
  sampleWind,
  SNOW_PATTERNS,
  snowResForWorldHalf,
  type SnowVisualState,
  type WindSample,
} from './config';
import { stepPedestrians, stepTrafficCars } from './entities';
import { computeShiftGrade } from './grading';
import {
  createCabin,
  createFenceMesh,
  createLampPost,
  createPedestrianMesh,
  createParkingLot,
  createPickupMesh,
  createPineForestInstanced,
  createPlowVehicle,
  createRocksInstanced,
  createSinglePineTree,
  createSnowmanMesh,
  createTrafficCarMesh,
  type PlowTruckRig,
} from './models';
import {
  addPlowComboContribution,
  computeTruckStats,
  createInitialTruck,
  isNearGarage,
  stepTruckPhysics,
} from './physics';
import { SnowGrid } from './snowGrid';
import {
  MAX_LEVEL,
  loadSavedLevels,
  leaderboardFromLevels,
  phraseToShift,
  recordLevelResult,
  recordLevelVisit,
  seedPhraseForShift,
} from './levels';
import {
  createProceduralTextures,
  createVillageGroundTexture,
  type ProceduralTextures,
} from './textures';
import {
  createCircleCollidersFromLayout,
  createInitialPedestrians,
  createInitialTraffic,
  createRectCollidersFromLayout,
  generateShiftLayout,
  type TownLayout,
} from './townLayout';
import type {
  CircleCollider,
  GameMode,
  HudSnapshot,
  InputState,
  LiveryId,
  PaintZone,
  Pedestrian,
  PickupItem,
  RectCollider,
  SaveData,
  ShiftGrade,
  ShiftSummary,
  SnowmanItem,
  TrafficCar,
  TruckState,
  UpgradeKey,
  VehicleType,
} from './types';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  gravity: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 180;
const SNOW_ACCUM_INTERVAL = 0.25;
const SNOWFLAKE_COUNT = 760;
const WIND_STREAK_COUNT = 160;
const DAY_CYCLE_SEC = 95;

// Sky & lighting keyframes across 0..1 day/night rotation
const SKY_DAWN = new THREE.Color(0xdca895);
const SKY_MORNING = new THREE.Color(0xc4d9eb);
const SKY_NOON = new THREE.Color(0xb9d0e4);
const SKY_DUSK = new THREE.Color(0xe09872);
const SKY_NIGHT = new THREE.Color(0x02040a);

const SUN_WARM = new THREE.Color(0xffdfa8);
const SUN_NOON = new THREE.Color(0xfff1d6);
const SUN_DUSK = new THREE.Color(0xff9c63);
const MOON_COOL = new THREE.Color(0x4a6aa8);

function createSnowNodeMaterial(
  map: THREE.Texture,
  bumpMap: THREE.Texture,
): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({
    color: 0xffffff,
    map,
    vertexColors: true,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.88,
    metalness: 0.02,
    bumpMap,
    bumpScale: 0.025,
  });

  // Sparse, slow twinkles in the snow grains; the base PBR response remains
  // rough and dielectric so the effect never competes with the gameplay.
  const sparkle = Fn(() => {
    const grain = hash(positionWorld.mul(140).add(time.mul(0.05)));
    const twinkle = oscSine(time.mul(0.4)).mul(0.5).add(0.5);
    return smoothstep(0.94, 1.0, grain).mul(twinkle).mul(0.08);
  });
  material.roughnessNode = float(0.88).add(sparkle().mul(0.03));
  material.metalnessNode = float(0.02);
  material.emissiveNode = color(0xc9efff).mul(sparkle());
  return material;
}

export class SnowPlowEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer: THREE.WebGPURenderer;
  private rendererReady = false;
  private isWebGPU = false;
  private deviceLossRecoveryScheduled = false;
  private renderPipeline: THREE.RenderPipeline | null = null;
  private isSoftwareGl: boolean;
  private isMobile = false;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextures;
  private audio = new SoundEngine();

  private layout: TownLayout;
  private worldGroup = new THREE.Group();
  private roadGround: THREE.Mesh;
  private roadGroundMat: THREE.MeshStandardMaterial;
  private currentWorldSize = 0;
  private truckRig: PlowTruckRig;
  private truck: TruckState;
  private snowGrid: SnowGrid;
  private snowRes = 76;
  private ultraGrains: THREE.Group;
  private ultraGrainsMesh: THREE.InstancedMesh | null = null;
  private ultraCellIdx = new Uint32Array(0);
  private ultraJitter = new Float32Array(0);
  private ultraUpdateTimer = 0;
  private ultraDummy = new THREE.Object3D();
  private snowGeo: THREE.PlaneGeometry;
  private snowMesh: THREE.Mesh;
  private snowAlphaData: Uint8Array;
  private snowAlphaTex: THREE.DataTexture;

  private snowmen: SnowmanItem[] = [];
  private snowmanMeshes: THREE.Group[] = [];
  private pickups: PickupItem[] = [];
  private pickupMeshes: THREE.Group[] = [];
  private trafficCars: TrafficCar[] = [];
  private trafficMeshes: THREE.Group[] = [];
  private pedestrians: Pedestrian[] = [];
  private pedestrianMeshes: THREE.Group[] = [];
  private rectColliders: RectCollider[] = [];
  private circleColliders: CircleCollider[] = [];
  private cabinMeshes = new Map<string, THREE.Group>();
  private fenceMeshes = new Map<string, THREE.Group>();
  private lampMeshes = new Map<string, THREE.Group>();
  private treeMeshes = new Map<string, THREE.Group>();
  private chimneyWorldPositions: THREE.Vector3[] = [];
  private garageRingMesh: THREE.Mesh;

  // Pooled particles (InstancedMesh — zero GC)
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Ambient drifting snowfall + directional wind streaks + night stars
  private snowfallPoints: THREE.Points;
  private snowfallPositions: Float32Array;
  private snowfallPhases: Float32Array;
  private snowfallMat: THREE.PointsMaterial;
  // TSL node objects stay opaque; the CPU points remain the fallback path.
  private gpuSnow: any = null;
  private gpuSnowActive = false;
  private windStreaks: THREE.LineSegments;
  private windStreakPositions: Float32Array;
  private windStreakMat: THREE.LineBasicMaterial;
  private snowNormalsDirty = false;
  private snowNormalTimer = 0;
  private snowAccumTimer = 0;
  private snowAccumDt = 0;
  private wind: WindSample = sampleWind(SNOW_PATTERNS[0], 0);
  private snowVisual: SnowVisualState = getSnowVisualState(0.001375, SNOW_PATTERNS[0]);
  private starPoints: THREE.Points;
  private starMat: THREE.PointsMaterial;

  // Scratch math helpers
  private _dummy = new THREE.Object3D();
  private _colorWhite = new THREE.Color(0xf6faff);
  private _colorSpark = new THREE.Color(0xffc952);
  private _colorSmoke = new THREE.Color(0xe6ecf2);
  private _colorDarkSmoke = new THREE.Color(0x4b535c);
  private _colorBooster = new THREE.Color(0xff8e36);
  private _colorWood = new THREE.Color(0x9a6b3e);
  private _colorPine = new THREE.Color(0x2d6a4f);
  private _colorIceLeaf = new THREE.Color(0xbce8f7);
  private _colorBrick = new THREE.Color(0x9c4e43);
  private _colorRock = new THREE.Color(0x7c8691);
  private _skyTemp = new THREE.Color();
  private _sunTemp = new THREE.Color();
  private _camTarget = new THREE.Vector3();
  private _camDesired = new THREE.Vector3();
  private _camLook = new THREE.Vector3();

  // Lighting refs for dynamic day/night rotation
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private timeOfDay = 0.27; // Start in crisp bright golden morning

  // Game & progression state
  private save: SaveData;
  private mode: GameMode = 'title';
  private returnModeFromSettings: GameMode = 'playing';
  private hornCooldown = 0;
  private shift = 1;
  private score = 0;
  private shiftScore = 0;
  private finesTotal = 0;
  private itemsDamaged = 0;
  private bestComboInShift = 1;
  private snowmenBonkedInShift = 0;
  private elapsedSec = 0;
  private shiftSummary: ShiftSummary | null = null;
  private coinFrac = 0;
  private lastBankedSeq = 0;
  private toastText = '';
  private toastTone: 'info' | 'danger' = 'info';
  private toastSeq = 0;
  private toastTimer = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private tourAngle = 0.55;
  private cameraYaw = Math.PI * 0.25;
  private cameraDragging = false;
  private lastPointerX = 0;
  private pushState = { count: 0 };
  private trailerYaw = 0;
  private beaconTimer = 0;
  private dayFactorCache = 0.5;
  private smokeTimer = 0;
  private truckSmokeTimer = 0;
  private hudEmitAccum = 0;
  private lastTime = 0;
  private frameId = 0;
  private disposed = false;
  private maxAnisotropy = 4;

  private keysHeld = new Set<string>();
  private touchInput: Partial<InputState> = {};

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.save = loadSaveData();
    this.audio.setMuted(this.save.muted);
    this.audio.setMusicEnabled(this.save.musicEnabled);
    this.audio.setMusicVolume(this.save.musicVolume);
    this.audio.setSfxVolume(this.save.sfxVolume);
    this.audio.setTrackIndex(this.save.musicTrackIndex, false);
    this.audio.setOnTrackChange((nextIdx) => {
      this.save.musicTrackIndex = nextIdx;
      persistSaveData(this.save);
      if (!this.disposed) this.emitHud();
    });

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const mobileUA = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    this.isMobile = mobileUA || iPadOS;

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGPURenderer({
      antialias: !this.isSoftwareGl && !this.isMobile,
      powerPreference: 'high-performance',
      // Keep the proven WebGL2 path for software renderers; other devices
      // get WebGPU with Three.js's automatic WebGL2 fallback.
      forceWebGL: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.setPixelRatio(this.currentPixelRatio());
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    // The backend capabilities are available only after renderer.init().
    this.maxAnisotropy = 4;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY_NOON);
    this.scene.fog = new THREE.FogExp2(SKY_NOON.getHex(), 0.0105);

    // Mobile default keeps PBR environment sampling out of the hot path.
    // The desktop environment is generated after the async renderer init.
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.5, 190);
    this.camera.position.set(28, 28, 30);
    this.camera.lookAt(0, 0, -2);

    this.hemiLight = new THREE.HemisphereLight(0xc2dcf2, 0x4f6178, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdfb0, 1.55);
    this.sunLight.position.set(28, 32, 16);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 96;
    const d = 30;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x7caad9, 0.45);
    this.rimLight.position.set(-24, 16, -24);
    this.scene.add(this.rimLight);
    this.applyHighGraphics();

    // Subtle night starfield dome
    const starCount = 240;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 115;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r * 0.8 + 18;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xf4f7ff,
      size: 0.9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.starPoints);

    // Initial shift layout & textures
    this.layout = generateShiftLayout(this.shift);
    this.snowRes = snowResForWorldHalf(this.layout.worldHalf);
    this.currentWorldSize = this.layout.worldSize;
    this.textures = createProceduralTextures(this.maxAnisotropy, this.layout);
    this.snowGrid = new SnowGrid(
      this.snowRes,
      this.layout.roads,
      this.layout.worldHalf,
      this.layout.parkingLots,
    );

    // Ultra snow: instanced grains + beading bumps on the ground (ultra mode only)
    this.ultraGrains = this.buildUltraSnow();
    this.scene.add(this.ultraGrains);

    // Wide surrounding alpine snowfield
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshStandardMaterial({
        color: 0xc8d9e9,
        roughness: 0.94,
        metalness: 0,
      }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Procedural village road & plaza ground plane
    this.roadGroundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.groundMap,
      roughness: 0.85,
      metalness: 0.04,
    });
    this.roadGround = new THREE.Mesh(
      new THREE.PlaneGeometry(this.layout.worldSize, this.layout.worldSize),
      this.roadGroundMat,
    );
    this.roadGround.rotation.x = -Math.PI / 2;
    this.roadGround.position.y = 0.0;
    this.roadGround.receiveShadow = true;
    this.scene.add(this.roadGround);

    // Dynamic 3D snow blanket with crisp alpha-cutout reveal texture
    this.snowGeo = new THREE.PlaneGeometry(
      this.layout.worldSize,
      this.layout.worldSize,
      this.snowRes - 1,
      this.snowRes - 1,
    );
    this.snowGeo.rotateX(-Math.PI / 2);
    const vertCount = this.snowRes * this.snowRes;
    const colors = new Float32Array(vertCount * 3);
    this.snowGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.snowAlphaData = new Uint8Array(vertCount * 4);
    this.snowAlphaTex = new THREE.DataTexture(
      this.snowAlphaData,
      this.snowRes,
      this.snowRes,
      THREE.RGBAFormat,
    );
    this.snowAlphaTex.magFilter = THREE.LinearFilter;
    this.snowAlphaTex.minFilter = THREE.LinearFilter;
    this.snowAlphaTex.flipY = true;

    this.snowMesh = new THREE.Mesh(this.snowGeo, new THREE.MeshBasicMaterial());
    this.applySnowMaterial();
    this.snowMesh.receiveShadow = true;
    this.scene.add(this.snowMesh);

    this.garageRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.05, 32),
      new THREE.MeshBasicMaterial({
        color: 0xf5b841,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    this.garageRingMesh.rotation.x = -Math.PI / 2;
    this.scene.add(this.garageRingMesh);

    this.scene.add(this.worldGroup);
    this.buildAlpineRidges();

    // Hero Snow Plow Vehicle (supports pickup, golf cart, bobcat, jeep, big rig + trailer)
    this.truck = createInitialTruck(
      this.layout.spawn.x,
      this.layout.spawn.z,
      this.layout.spawn.heading,
    );
    this.truck.hp = this.save.truckHp;
    this.trailerYaw = this.truck.heading;
    this.truckRig = createPlowVehicle(this.save.selectedVehicle, this.textures);
    this.truckRig.applyColors(this.save.paintColors);
    this.truckRig.applyUpgrades(this.save.upgrades, this.save.activeBladeLevel);
    this.scene.add(this.truckRig.group);

    // Pooled instanced particles
    const partGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const partMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        gravity: 9.8,
        color: new THREE.Color(0xffffff),
      });
      this._dummy.position.set(0, -20, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummy.matrix);
      this.particleMesh.setColorAt(i, this._colorWhite);
    }
    this.scene.add(this.particleMesh);

    // Dynamic ambient snowfall points (per-flake phase for distinct weather animations)
    const sfGeo = new THREE.BufferGeometry();
    this.snowfallPositions = new Float32Array(SNOWFLAKE_COUNT * 3);
    this.snowfallPhases = new Float32Array(SNOWFLAKE_COUNT);
    for (let i = 0; i < SNOWFLAKE_COUNT; i++) {
      this.snowfallPositions[i * 3] = (Math.random() - 0.5) * 72;
      this.snowfallPositions[i * 3 + 1] = Math.random() * 24;
      this.snowfallPositions[i * 3 + 2] = (Math.random() - 0.5) * 72;
      this.snowfallPhases[i] = Math.random() * Math.PI * 2;
    }
    sfGeo.setAttribute('position', new THREE.BufferAttribute(this.snowfallPositions, 3));
    this.snowfallMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.3,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.snowfallPoints = new THREE.Points(sfGeo, this.snowfallMat);
    this.scene.add(this.snowfallPoints);
    this.createGpuSnowfall();

    // Directional wind-streak line layer for crosswind sheets, squalls, blizzards & vortex gusts
    const streakGeo = new THREE.BufferGeometry();
    this.windStreakPositions = new Float32Array(WIND_STREAK_COUNT * 6);
    for (let i = 0; i < WIND_STREAK_COUNT; i++) {
      const i6 = i * 6;
      const sx = (Math.random() - 0.5) * 72;
      const sy = Math.random() * 22;
      const sz = (Math.random() - 0.5) * 72;
      this.windStreakPositions[i6] = sx;
      this.windStreakPositions[i6 + 1] = sy;
      this.windStreakPositions[i6 + 2] = sz;
      this.windStreakPositions[i6 + 3] = sx;
      this.windStreakPositions[i6 + 4] = sy;
      this.windStreakPositions[i6 + 5] = sz;
    }
    streakGeo.setAttribute('position', new THREE.BufferAttribute(this.windStreakPositions, 3));
    this.windStreakMat = new THREE.LineBasicMaterial({
      color: 0xeef6ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.windStreaks = new THREE.LineSegments(streakGeo, this.windStreakMat);
    this.windStreaks.visible = false;
    this.scene.add(this.windStreaks);

    // Build initial procedural shift world
    this.rebuildShiftWorld(this.shift, false);
    this.applyDayNightLighting();

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.setMode('playing');
    } else {
      this.setMode('title');
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    void this.finishRendererInitialization();
  }

  private async finishRendererInitialization(): Promise<void> {
    try {
      await this.renderer.init();
      if (this.disposed) return;

      this.maxAnisotropy = this.renderer.getMaxAnisotropy();
      const backend = this.renderer.backend as unknown as {
        isWebGPUBackend?: boolean;
        device?: unknown;
      };
      this.isWebGPU = Boolean(backend.isWebGPUBackend);
      this.container.dataset.rendererBackend = this.isWebGPU ? 'webgpu' : 'webgl2';
      this.renderer.onDeviceLost = (info) => {
        if (info.reason !== 'unknown' || this.disposed || this.deviceLossRecoveryScheduled) return;
        this.deviceLossRecoveryScheduled = true;
        this.disposePostProcessing();
        // Save data is already in localStorage; reload rebuilds GPU resources.
        window.setTimeout(() => window.location.reload(), 100);
      };
      this.rendererReady = true;
      await this.initializeGpuSnowfall();
      if (!this.disposed) this.updatePostProcessing();

      // Mobile default keeps PBR environment sampling out of the hot path.
      if (!this.isMobile) {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      }

      if (!this.isSoftwareGl) {
        try {
          await this.renderer.compileAsync(this.scene, this.camera);
        } catch (error) {
          console.warn('SnowPlowEngine: shader precompile skipped', error);
        }
      }
      if (this.disposed) return;

      this.lastTime = performance.now();
      this.emitHud();
      this.scheduleNextFrame();
    } catch (error) {
      console.error('SnowPlowEngine: renderer initialization failed', error);
    }
  }

  private updatePostProcessing(): void {
    if (!this.rendererReady || this.isSoftwareGl || !this.isWebGPU || !this.save.highGraphics) {
      this.disposePostProcessing();
      return;
    }
    if (this.renderPipeline) return;

    const scenePass = pass(this.scene, this.camera);
    scenePass.setMRT(mrt({ output: outputNode, emissive: emissiveNode }));
    const sceneColor = scenePass.getTextureNode('output');
    const emissiveColor = scenePass.getTextureNode('emissive');
    const bloomPass = bloom(emissiveColor, 0.38, 0.12, 0.0);
    const pipeline = new THREE.RenderPipeline(this.renderer);
    pipeline.outputNode = sceneColor.add(bloomPass);
    this.renderPipeline = pipeline;
  }

  private disposePostProcessing(): void {
    if (!this.renderPipeline) return;
    this.renderPipeline.dispose();
    this.renderPipeline = null;
  }

  private createGpuSnowfall(): void {
    const positions = instancedArray(SNOWFLAKE_COUNT, 'vec3');
    const dt = uniform(0);
    const windX = uniform(0);
    const windZ = uniform(0);
    const fallSpeed = uniform(0);
    const sway = uniform(0);
    const clock = uniform(0);
    const span = uniform(36);
    span.value = this.layout.worldHalf + 9;

    const computeInit = Fn(() => {
      const position = positions.element(instanceIndex);
      position.x.assign(hash(instanceIndex).sub(0.5).mul(span.mul(2)));
      position.y.assign(hash(instanceIndex.add(1)).mul(24));
      position.z.assign(hash(instanceIndex.add(2)).sub(0.5).mul(span.mul(2)));
    })().compute(SNOWFLAKE_COUNT);

    const computeUpdate = Fn(() => {
      const position = positions.element(instanceIndex);
      const phase = hash(instanceIndex).mul(6.2831853);
      const swayNode = oscSine(clock.mul(0.85).add(phase)).mul(sway);
      position.x.addAssign(windX.add(swayNode).mul(dt));
      position.z.addAssign(windZ.sub(swayNode).mul(dt));
      position.y.subAssign(fallSpeed.mul(dt));
      If(position.y.lessThan(0), () => {
        position.y.assign(hash(instanceIndex.add(1)).mul(24).add(4));
        position.x.assign(hash(instanceIndex.add(3)).sub(0.5).mul(span.mul(2)));
        position.z.assign(hash(instanceIndex.add(4)).sub(0.5).mul(span.mul(2)));
      });
    })().compute(SNOWFLAKE_COUNT);

    const geometry = new THREE.DodecahedronGeometry(0.035, 0);
    const material = new THREE.MeshBasicNodeMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    material.positionNode = positions.element(instanceIndex);
    const mesh = new THREE.InstancedMesh(geometry, material, SNOWFLAKE_COUNT);
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.scene.add(mesh);

    this.gpuSnow = {
      positions,
      computeInit,
      computeUpdate,
      dt,
      windX,
      windZ,
      fallSpeed,
      sway,
      clock,
      span,
      mesh,
      material,
    };
    this.container.dataset.snowfall = 'cpu';
  }

  private async initializeGpuSnowfall(): Promise<void> {
    if (!this.gpuSnow || this.isSoftwareGl || !this.isWebGPU) {
      this.container.dataset.snowfall = 'cpu';
      return;
    }
    try {
      await this.renderer.computeAsync(this.gpuSnow.computeInit);
      if (this.disposed) return;
      this.gpuSnowActive = true;
      this.snowfallPoints.visible = false;
      this.gpuSnow.mesh.visible = true;
      this.container.dataset.snowfall = 'compute';
    } catch (error) {
      this.container.dataset.snowfall = 'cpu';
      console.warn('SnowPlowEngine: GPU snowfall initialization skipped', error);
    }
  }

  private updateGpuSnowfall(
    dt: number,
    flakeSpeed: number,
    speedScale: number,
    wind: WindSample,
    visual: SnowVisualState,
  ): void {
    if (!this.gpuSnowActive || !this.gpuSnow) return;
    this.gpuSnow.dt.value = Math.min(dt, 0.05);
    this.gpuSnow.windX.value = wind.x;
    this.gpuSnow.windZ.value = wind.z;
    this.gpuSnow.fallSpeed.value = flakeSpeed * speedScale;
    this.gpuSnow.sway.value =
      Math.sin(this.beaconTimer * 0.85) * 0.65 * visual.intensity;
    this.gpuSnow.clock.value = this.beaconTimer;
    this.gpuSnow.span.value = this.layout.worldHalf + 9;
    this.gpuSnow.material.opacity = this.snowfallMat.opacity;
    if (this.gpuSnow.material.color) {
      this.gpuSnow.material.color.copy(this.snowfallMat.color);
    }
    this.renderer.compute(this.gpuSnow.computeUpdate);
  }

  private buildAlpineRidges(): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c90a6, roughness: 0.94 });
    const peakSnowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.88 });
    const peakCount = 16;
    for (let i = 0; i < peakCount; i++) {
      const a = (i / peakCount) * Math.PI * 2 + 0.12;
      const dist = 76 + (i % 3) * 14;
      const height = 18 + (i % 4) * 8;
      const radius = 15 + (i % 3) * 4;
      const peak = new THREE.Group();
      peak.position.set(Math.cos(a) * dist, -0.5, Math.sin(a) * dist);
      const rock = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6), rockMat);
      rock.position.y = height * 0.5;
      rock.rotation.y = i * 0.7;
      peak.add(rock);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.52, height * 0.52, 6), peakSnowMat);
      cap.position.y = height * 0.75;
      cap.rotation.y = i * 0.7;
      peak.add(cap);
      this.scene.add(peak);
    }
  }

  private rebuildShiftWorld(shiftNumber: number, regenerateGroundTex = true): void {
    this.shift = Math.max(1, shiftNumber);
    const cfg = getShiftConfig(this.shift);
    this.wind = sampleWind(cfg.pattern, this.beaconTimer);
    this.snowVisual = getSnowVisualState(cfg.snowfallRate, cfg.pattern);
    this.layout = generateShiftLayout(this.shift);
    recordLevelVisit(this.shift, this.layout.archetypeName, cfg.pattern.name);

    // Clear previous procedural world meshes cleanly
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.cabinMeshes.clear();
    this.fenceMeshes.clear();
    this.lampMeshes.clear();
    this.treeMeshes.clear();
    this.snowmanMeshes = [];
    this.pickupMeshes = [];
    this.trafficMeshes = [];
    this.pedestrianMeshes = [];
    this.chimneyWorldPositions = [];

    // Resize ground & snow blanket planes whenever procedural map size changes
    if (this.layout.worldSize !== this.currentWorldSize || this.snowRes !== snowResForWorldHalf(this.layout.worldHalf)) {
      this.snowRes = snowResForWorldHalf(this.layout.worldHalf);
      this.currentWorldSize = this.layout.worldSize;
      const oldRoadGeo = this.roadGround.geometry;
      this.roadGround.geometry = new THREE.PlaneGeometry(
        this.layout.worldSize,
        this.layout.worldSize,
      );
      oldRoadGeo.dispose();

      const oldSnowGeo = this.snowGeo;
      this.snowGeo = new THREE.PlaneGeometry(
        this.layout.worldSize,
        this.layout.worldSize,
        this.snowRes - 1,
        this.snowRes - 1,
      );
      this.snowGeo.rotateX(-Math.PI / 2);
      const vertCount = this.snowRes * this.snowRes;
      this.snowGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
      this.snowMesh.geometry = this.snowGeo;
      oldSnowGeo.dispose();
      // Grid resolution changed — rebuild the ultra grain instances so they
      // keep covering the whole world instead of the stale old-res layout.
      this.rebuildUltraGrainInstances();
    }

    if (regenerateGroundTex) {
      const oldMap = this.roadGroundMat.map;
      const nextMap = createVillageGroundTexture(this.maxAnisotropy, this.layout);
      this.roadGroundMat.map = nextMap;
      this.roadGroundMat.needsUpdate = true;
      oldMap?.dispose();
    }

    this.garageRingMesh.position.set(this.layout.garageZone.x, 0.04, this.layout.garageZone.z);

    // Update weather snowfall visuals for the shift pattern & accumulation rate
    this.snowfallMat.opacity = this.snowVisual.opacity;
    this.snowfallMat.size = this.snowVisual.flakeSize;
    this.windStreaks.visible = this.snowVisual.streakOpacity > 0.01;
    this.windStreakMat.opacity = this.snowVisual.streakOpacity;
    this.applyDayNightLighting();

    // Reset snow grid to the new procedural road layout & weather drift pattern
    if (this.snowGrid.res !== this.snowRes) {
      this.snowGrid = new SnowGrid(this.snowRes, this.layout.roads, this.layout.worldHalf, this.layout.parkingLots);
    } else {
      this.snowGrid.setRoads(this.layout.roads, this.layout.worldHalf, this.layout.parkingLots);
    }
    this.snowGrid.reset(cfg.snowDepth, this.shift, cfg.pattern.id, this.layout.spawn);
    this.syncSnowMesh(true);
    // Re-seat ultra grains on the fresh grid/world immediately (no-op unless ultra).
    this.updateUltraGrains();

    // Build cabins, businesses, water tower, garage, clocktower
    for (const c of this.layout.cabins) {
      const cabin = createCabin(c, this.textures);
      this.worldGroup.add(cabin);
      this.cabinMeshes.set(c.id, cabin);
      const localChimney = cabin.userData.chimneyLocal as THREE.Vector3 | undefined;
      if (localChimney) {
        const worldPos = localChimney.clone();
        cabin.updateMatrixWorld(true);
        cabin.localToWorld(worldPos);
        this.chimneyWorldPositions.push(worldPos);
      }
    }

    // Parking-lot surfaces, markings, curbs, and parked cars share one transform.
    for (const lot of this.layout.parkingLots) {
      const lotGroup = createParkingLot(lot);
      this.worldGroup.add(lotGroup);
      for (const pc of lot.parkedCars) {
        const pm = createTrafficCarMesh(pc.color, pc.style);
        pm.position.set(pc.dx, 0, pc.dz);
        pm.rotation.y = pc.rotY;
        lotGroup.add(pm);
      }
    }

    // Fences, lamps, solid boulders, collidable trees (pines + frost oaks/birches), distant forest
    this.layout.fences.forEach((f, idx) => {
      const fm = createFenceMesh(f, this.textures);
      this.worldGroup.add(fm);
      this.fenceMeshes.set(`fence_${idx}`, fm);
    });
    this.layout.lamps.forEach((l, idx) => {
      const lm = createLampPost(l.x, l.z);
      this.worldGroup.add(lm);
      this.lampMeshes.set(`lamp_${idx}`, lm);
    });
    this.worldGroup.add(createRocksInstanced(this.layout.rocks));
    this.layout.collidableTrees.forEach((t, idx) => {
      const tm = createSinglePineTree(t);
      this.worldGroup.add(tm);
      this.treeMeshes.set(`tree_${idx}`, tm);
    });
    this.worldGroup.add(createPineForestInstanced(this.layout.scenicTrees));

    // Snowmen & pickups
    this.snowmen = this.layout.snowmen.map((s) => ({ ...s }));
    for (const s of this.snowmen) {
      const m = createSnowmanMesh(this.textures);
      m.position.set(s.x, 0, s.z);
      this.worldGroup.add(m);
      this.snowmanMeshes.push(m);
    }

    this.pickups = this.layout.pickups.map((p) => ({ ...p }));
    for (const p of this.pickups) {
      const m = createPickupMesh(p.kind);
      m.position.set(p.x, 0.9, p.z);
      this.worldGroup.add(m);
      this.pickupMeshes.push(m);
    }

    // Traffic cars (varied low-poly styles) & animated sidewalk pedestrians
    this.trafficCars = createInitialTraffic(this.layout);
    for (const car of this.trafficCars) {
      const cm = createTrafficCarMesh(car.color, car.style);
      cm.position.set(car.x, 0, car.z);
      cm.rotation.y = car.heading;
      this.worldGroup.add(cm);
      this.trafficMeshes.push(cm);
    }

    this.pedestrians = createInitialPedestrians(this.layout);
    for (const ped of this.pedestrians) {
      const pm = createPedestrianMesh(ped.coatColor, ped.hatColor);
      pm.position.set(ped.x, 0, ped.z);
      pm.rotation.y = ped.heading;
      this.worldGroup.add(pm);
      this.pedestrianMeshes.push(pm);
    }

    // Rebuild colliders (includes rocks, trees, lamps, fences, houses, businesses, water tower)
    this.rectColliders = createRectCollidersFromLayout(this.layout);
    this.circleColliders = createCircleCollidersFromLayout(this.layout);

    // Place plow vehicle at fresh shift spawn (keeping persisted plow HP!)
    const prevHp = this.truck ? this.truck.hp : this.save.truckHp;
    this.truck = createInitialTruck(
      this.layout.spawn.x,
      this.layout.spawn.z,
      this.layout.spawn.heading,
    );
    this.truck.hp = Math.max(0, Math.min(100, prevHp));
    this.trailerYaw = this.truck.heading;
    this.truckRig.group.position.set(this.truck.x, 0, this.truck.z);
    this.truckRig.group.rotation.y = this.truck.heading;
    if (this.truckRig.trailerPivot) {
      this.truckRig.trailerPivot.rotation.y = 0;
    }

    // Reset per-shift stats
    this.shiftScore = 0;
    this.finesTotal = 0;
    this.itemsDamaged = 0;
    this.pushState.count = 0;
    this.bestComboInShift = 1;
    this.snowmenBonkedInShift = 0;
    this.elapsedSec = 0;
    this.shiftSummary = null;
    this.coinFrac = 0;
  }

  private applyDayNightLighting(): void {
    const t = ((this.timeOfDay % 1) + 1) % 1;
    // Daylight factor: 0 at deep night, 1 at bright day
    const sunElev = Math.sin((t - 0.16) * Math.PI * 2);
    const dayFactor = THREE.MathUtils.clamp((sunElev + 0.25) / 1.1, 0, 1);
    const nightFactor = 1 - dayFactor;
    this.dayFactorCache = dayFactor;
    const high = this.save.highGraphics;

    // Interpolate sky background & horizon fog
    if (t >= 0.08 && t < 0.24) {
      this._skyTemp.lerpColors(SKY_DAWN, SKY_MORNING, (t - 0.08) / 0.16);
      this._sunTemp.lerpColors(SUN_DUSK, SUN_WARM, (t - 0.08) / 0.16);
    } else if (t >= 0.24 && t < 0.56) {
      this._skyTemp.lerpColors(SKY_MORNING, SKY_NOON, (t - 0.24) / 0.32);
      this._sunTemp.lerpColors(SUN_WARM, SUN_NOON, (t - 0.24) / 0.32);
    } else if (t >= 0.56 && t < 0.72) {
      this._skyTemp.lerpColors(SKY_NOON, SKY_DUSK, (t - 0.56) / 0.16);
      this._sunTemp.lerpColors(SUN_NOON, SUN_DUSK, (t - 0.56) / 0.16);
    } else if (t >= 0.72 && t < 0.84) {
      this._skyTemp.lerpColors(SKY_DUSK, SKY_NIGHT, (t - 0.72) / 0.12);
      this._sunTemp.lerpColors(SUN_DUSK, MOON_COOL, (t - 0.72) / 0.12);
    } else {
      const f = t >= 0.84 ? (t - 0.84) / 0.24 : (t + 0.16) / 0.24;
      this._skyTemp.lerpColors(SKY_NIGHT, SKY_DAWN, THREE.MathUtils.clamp(f, 0, 1));
      this._sunTemp.lerpColors(MOON_COOL, SUN_DUSK, THREE.MathUtils.clamp(f, 0, 1));
    }

    (this.scene.background as THREE.Color).copy(this._skyTemp);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this._skyTemp);
      this.scene.fog.density = 0.0102 + nightFactor * 0.006 + this.snowVisual.fogBoost;
    }

    this.sunLight.color.copy(this._sunTemp);
    this.sunLight.intensity = high ? 0.05 + dayFactor * 1.65 : 0.04 + dayFactor * 1.25;
    this.hemiLight.intensity = 0.03 + dayFactor * 0.55;
    this.rimLight.intensity = 0.08 + nightFactor * 0.22;
    this.renderer.toneMappingExposure = high ? 0.45 + dayFactor * 0.45 : 0.42 + dayFactor * 0.40;

    // Orbit sun across the village sky
    const angle = (t - 0.25) * Math.PI * 2;
    this.sunLight.position.set(
      Math.cos(angle) * 32,
      Math.max(12, Math.abs(Math.sin(angle)) * 34 + 10),
      18,
    );

    // Night starfield opacity
    this.starMat.opacity = Math.max(0, (nightFactor - 0.45) * 1.45);

    // Contrast-adaptive snow particle & wind-streak colors (crisp ice-blue in daylight, luminous white at night)
    const fR = 0.56 + nightFactor * 0.4;
    const fG = 0.72 + nightFactor * 0.25;
    const fB = 0.88 + nightFactor * 0.12;
    this.snowfallMat.color.setRGB(fR, fG, fB);
    this.windStreakMat.color.setRGB(
      0.44 + nightFactor * 0.48,
      0.62 + nightFactor * 0.34,
      0.84 + nightFactor * 0.16,
    );

    // Warm golden glow for headlights, street lamps & intact windows at dusk/night
    const lampGlow = 2.2 + nightFactor * 2.6;
    this.truckRig.beaconLight.visible = high;
    this.truckRig.headlightMat.emissiveIntensity = 1.2 + nightFactor * 1.9;
    this.lampMeshes.forEach((lamp, id) => {
      const col = this.circleColliders.find((c) => c.id === id);
      if (col?.felled) return;
      const bMat = lamp.userData.bulbMat as THREE.MeshStandardMaterial | undefined;
      if (bMat) bMat.emissiveIntensity = lampGlow;
      const pl = lamp.userData.pointLight as (THREE.PointLight | THREE.SpotLight) | undefined;
      if (pl) {
        const idx = this.lampMeshes.size ? [...this.lampMeshes.keys()].indexOf(id) : 0;
        pl.visible = high;
        pl.intensity = high ? (12 + nightFactor * 22) * (0.92 + 0.08 * Math.sin(this.beaconTimer * 7 + idx)) : 0;
      }
    });
    for (const cm of this.trafficMeshes) {
      const hMat = cm.userData.headMat as THREE.MeshStandardMaterial | undefined;
      if (hMat) hMat.emissiveIntensity = 1.0 + nightFactor * 2.1;
    }
    this.cabinMeshes.forEach((cabin) => {
      const pl = cabin.userData.pointLight as THREE.PointLight | undefined;
      if (pl) {
        pl.visible = high;
        pl.intensity = high ? 6 + nightFactor * 10 : 0;
      }
      const panes = cabin.userData.windowPanes as THREE.Mesh[] | undefined;
      if (!panes) return;
      for (const pane of panes) {
        const m = pane.material as THREE.MeshStandardMaterial;
        if (m.emissive.getHex() !== 0x000000) {
          m.emissiveIntensity = high ? 3.0 + nightFactor * 3.2 : 1.6 + nightFactor * 1.9;
        }
      }
    });
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private setMode(next: GameMode): void {
    this.mode = next;
    document.body.dataset.state =
      next === 'shiftclear'
        ? 'gameover'
        : next === 'shop' || next === 'settings'
          ? 'paused'
          : next;
    if (next !== 'playing') {
      this.keysHeld.clear();
      this.touchInput = {};
      this.audio.updateContinuous(false, 0, 0, 0);
    }
    this.emitHud();
  }

  startGame(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.setMode('playing');
  }

  togglePause(): void {
    this.audio.unlock();
    if (this.mode === 'playing') {
      this.audio.playUiClick();
      this.setMode('paused');
    } else if (this.mode === 'paused' || this.mode === 'shop') {
      this.audio.playUiClick();
      this.setMode('playing');
    } else if (this.mode === 'settings') {
      this.closeSettings();
    }
  }

  openShop(): void {
    this.audio.unlock();
    if (
      this.mode === 'playing' ||
      this.mode === 'shiftclear' ||
      this.mode === 'paused' ||
      this.mode === 'settings'
    ) {
      this.audio.playUiClick();
      this.setMode('shop');
    }
  }

  closeShop(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.setMode(this.shiftSummary ? 'shiftclear' : 'playing');
  }

  openSettings(): void {
    this.audio.unlock();
    if (this.mode === 'settings') return;
    this.returnModeFromSettings = this.mode;
    this.audio.playUiClick();
    this.setMode('settings');
  }

  closeSettings(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    const target =
      this.returnModeFromSettings === 'settings' ? 'playing' : this.returnModeFromSettings;
    this.setMode(target);
  }

  private currentPixelRatio(): number {
    if (this.save.internalResolution > 0) return this.save.internalResolution;
    if (this.isSoftwareGl) return 1;
    if (this.isMobile) {
      return this.save.highGraphics
        ? Math.min(window.devicePixelRatio, 1.5)
        : 1;
    }
    return Math.min(window.devicePixelRatio, 2);
  }

  private applyPixelRatio(): void {
    this.renderer.setPixelRatio(this.currentPixelRatio());
  }

  setInternalResolution(scale: number): void {
    const next =
      Number.isFinite(scale) && scale > 0
        ? Math.max(0.5, Math.min(2, scale))
        : 0;
    this.save.internalResolution = next;
    persistSaveData(this.save);
    this.applyPixelRatio();
    this.emitHud();
  }

  setHighGraphics(on: boolean): void {
    this.save.highGraphics = on;
    persistSaveData(this.save);
    this.applyHighGraphics();
    this.applyDayNightLighting();
    this.emitHud();
  }

  private applySnowMaterial(): void {
    if (!this.snowMesh) return;
    const lowPower =
      this.isMobile && !this.save.highGraphics && this.save.snowMode === 'normal';
    const oldMaterial = this.snowMesh.material as THREE.Material;
    const material = lowPower
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          map: this.snowAlphaTex,
          vertexColors: true,
          transparent: true,
          alphaTest: 0.08,
        })
      : createSnowNodeMaterial(this.snowAlphaTex, this.textures.snowBump);
    this.snowMesh.material = material;
    oldMaterial.dispose();
  }

  private applyHighGraphics(): void {
    this.applyPixelRatio();
    const shadowsEnabled = !this.isSoftwareGl && (!this.isMobile || this.save.highGraphics);
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.sunLight.castShadow = shadowsEnabled;

    const size = this.save.highGraphics ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.width !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.applySnowMaterial();
    this.updatePostProcessing();
  }

  setForcedTime(mode: 'auto' | 'day' | 'evening' | 'night'): void {
    this.audio.unlock();
    this.save.forcedTime = mode;
    if (mode === 'day') this.timeOfDay = 0.4;
    else if (mode === 'evening') this.timeOfDay = 0.62;
    else if (mode === 'night') this.timeOfDay = 0.9;
    persistSaveData(this.save);
    this.applyDayNightLighting();
    this.emitHud();
  }

  private updateBlinkers(): void {
    for (let i = 0; i < this.trafficMeshes.length; i++) {
      const car = this.trafficCars[i];
      const cm = this.trafficMeshes[i];
      const on = this.save.highGraphics && car?.turning && Math.sin(this.beaconTimer * 8) > 0;
      for (const [key, side] of [['indL', 'left'], ['indR', 'right']] as const) {
        const ind = cm.userData[key] as THREE.Mesh | undefined;
        if (ind) {
          const m = ind.material as THREE.MeshStandardMaterial;
          m.emissiveIntensity = on && car.turning === side ? 3.5 : 0.3;
        }
      }
    }
  }

  private buildUltraSnow(): THREE.Group {
    const group = new THREE.Group();
    this.ultraGrains = group;
    group.visible = this.save.snowMode === 'ultra';
    this.rebuildUltraGrainInstances();
    return group;
  }

  /**
   * (Re)creates the instanced grain mesh for the current snowRes. Called at
   * construction and again whenever a shift changes the world size or grid
   * resolution — a stale instance count/cell mapping otherwise leaves grains
   * clustered in one corner or reading undefined depths (NaN matrices), which
   * made the ultra blanket "fall back" to plain snow on resized worlds.
   */
  private rebuildUltraGrainInstances(): void {
    if (this.ultraGrainsMesh) {
      this.ultraGrains.remove(this.ultraGrainsMesh);
      this.ultraGrainsMesh.dispose();
      this.ultraGrainsMesh.geometry.dispose();
      (this.ultraGrainsMesh.material as THREE.Material).dispose();
      this.ultraGrainsMesh = null;
    }
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    // Every snow cell gets 8 real grains — the blanket IS the grains
    const PER_CELL = 8;
    const total = this.snowRes * this.snowRes * PER_CELL;
    this.ultraCellIdx = new Uint32Array(total);
    this.ultraJitter = new Float32Array(total * 2);
    const grainGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.025, 16);
    const grainMat = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.85, metalness: 0 });
    this.ultraGrainsMesh = new THREE.InstancedMesh(grainGeo, grainMat, total);
    // Instance matrices change every 50 ms but the cached bounding sphere is
    // never recomputed, so a stale sphere could frustum-cull the whole field
    // at certain camera angles — disable culling like the particle mesh does.
    this.ultraGrainsMesh.frustumCulled = false;
    for (let i = 0; i < total; i++) {
      const cell = Math.floor(i / PER_CELL);
      this.ultraCellIdx[i] = cell;
      this.ultraJitter[i * 2] = (Math.random() - 0.5) * 0.35;
      this.ultraJitter[i * 2 + 1] = (Math.random() - 0.5) * 0.35;
      dummy.position.set(0, -5, 0);
      dummy.updateMatrix();
      this.ultraGrainsMesh.setMatrixAt(i, dummy.matrix);
      this.ultraGrainsMesh.setColorAt(i, col.setHSL(0.58, 0.12, 0.88 + Math.random() * 0.1));
    }
    this.ultraGrainsMesh.instanceMatrix.needsUpdate = true;
    if (this.ultraGrainsMesh.instanceColor) this.ultraGrainsMesh.instanceColor.needsUpdate = true;
    this.ultraGrains.add(this.ultraGrainsMesh);
    this.updateUltraGrains();
  }

  /**
   * Visible snow-surface height for a cell — mirrors the vertex-Y curve in
   * syncSnowMesh so ultra grains seat ON the blanket instead of sinking under
   * it. The old depth*0.35 curve sat below the surface for most depths (and
   * always below off-road snowbanks), so grains vanished whenever snowfall or
   * plowing pushed a cell's depth across the mismatch — the reported flicker.
   */
  private snowBermHeight(idx: number, depth: number): number {
    const res = this.snowGrid.res;
    const gx = idx % res;
    const gz = Math.floor(idx / res);
    // Small wind-carved ripples break up perfectly flat off-road snow banks.
    const ripple =
      Math.sin((gx + 1) * 12.9898 + (gz + 1) * 78.233) *
      0.018 *
      Math.min(1, Math.max(0, depth));
    return 0.1 + Math.min(0.38, Math.max(0, depth) * 0.34) + ripple;
  }

  private snowSurfaceY(idx: number, depth: number): number {
    if (this.snowGrid.parkingMask[idx] === 1) return 0.015;
    if (this.snowGrid.plowable[idx] !== 1) return this.snowBermHeight(idx, depth);
    if (depth <= 0.08) return 0.018;
    if (depth < 0.56) return 0.04 + Math.min(1, (depth - 0.08) / 0.4) * 0.22;
    return 0.14 + Math.min(0.95, depth - 0.56) * 0.15;
  }

  private updateUltraGrains(): void {
    if (!this.ultraGrainsMesh || this.save.snowMode !== 'ultra') return;
    const dummy = this.ultraDummy;
    const half = this.layout.worldHalf;
    const cellSize = (half * 2) / this.snowRes;
    for (let i = 0; i < this.ultraCellIdx.length; i++) {
      const cell = this.ultraCellIdx[i];
      const depth = this.snowGrid.depths[cell];
      // Grid may have been resized under us before the rebuild ran — skip
      // invalid cells instead of writing NaN matrices.
      if (!Number.isFinite(depth)) continue;
      const gz = Math.floor(cell / this.snowRes);
      const gx = cell % this.snowRes;
      dummy.position.set(
        -half + (gx + 0.5) * cellSize + this.ultraJitter[i * 2],
        this.snowSurfaceY(cell, depth) + 0.012, // seat on the visible surface, never buried
        -half + (gz + 0.5) * cellSize + this.ultraJitter[i * 2 + 1],
      );
      dummy.scale.setScalar(0.35 + 0.65 * Math.max(0, Math.min(1, (depth - 0.03) / 0.25))); // never fully flat until cleared
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.ultraGrainsMesh.setMatrixAt(i, dummy.matrix);
    }
    this.ultraGrainsMesh.instanceMatrix.needsUpdate = true;
  }

  setSnowMode(mode: 'normal' | 'ultra'): void {
    this.audio.unlock();
    this.save.snowMode = mode;
    persistSaveData(this.save);
    this.applySnowMaterial();
    this.ultraGrains.visible = mode === 'ultra';
    if (mode === 'ultra') this.updateUltraGrains(); // seat grains the moment ultra turns on
    this.emitHud();
  }

  setMusicEnabled(enabled: boolean): void {
    this.audio.unlock();
    this.save.musicEnabled = enabled;
    this.audio.setMusicEnabled(enabled);
    persistSaveData(this.save);
    this.emitHud();
  }

  setMusicVolume(volume: number): void {
    this.audio.unlock();
    const clamped = Math.max(0, Math.min(1, volume));
    this.save.musicVolume = clamped;
    this.audio.setMusicVolume(clamped);
    persistSaveData(this.save);
    this.emitHud();
  }

  nextMusicTrack(): void {
    this.audio.unlock();
    const idx = this.audio.nextTrack();
    this.save.musicTrackIndex = idx;
    persistSaveData(this.save);
    this.audio.playUiClick();
    this.emitHud();
  }

  prevMusicTrack(): void {
    this.audio.unlock();
    const idx = this.audio.prevTrack();
    this.save.musicTrackIndex = idx;
    persistSaveData(this.save);
    this.audio.playUiClick();
    this.emitHud();
  }

  replayMusicTrack(): void {
    this.audio.unlock();
    this.save.musicEnabled = true;
    this.audio.replayTrack();
    persistSaveData(this.save);
    this.audio.playUiClick();
    this.emitHud();
  }

  selectMusicTrack(index: number): void {
    this.audio.unlock();
    this.save.musicEnabled = true;
    this.audio.setTrackIndex(index, true);
    this.save.musicTrackIndex = this.audio.getMusicState().trackIndex;
    persistSaveData(this.save);
    this.audio.playUiClick();
    this.emitHud();
  }

  seekMusic(fraction: number): void {
    this.audio.unlock();
    this.audio.seekMusic(fraction);
    this.emitHud();
  }

  setSfxVolume(volume: number): void {
    this.audio.unlock();
    const clamped = Math.max(0, Math.min(1, volume));
    this.save.sfxVolume = clamped;
    this.audio.setSfxVolume(clamped);
    persistSaveData(this.save);
    this.emitHud();
  }

  setActiveBladeLevel(level: number): void {
    this.audio.unlock();
    const clamped = Math.max(1, Math.min(this.save.upgrades.blade, Math.round(level)));
    if (clamped === this.save.activeBladeLevel) return;
    this.save.activeBladeLevel = clamped;
    persistSaveData(this.save);
    this.truckRig.applyUpgrades(this.save.upgrades, this.save.activeBladeLevel);
    this.audio.playUiClick();
    this.showToast(`Plow Blade: ${getBladeWidthMeters(clamped).toFixed(1)}m`);
    this.emitHud();
  }

  cycleBladeWidth(delta: number): void {
    if (this.save.upgrades.blade <= 1) return;
    const max = this.save.upgrades.blade;
    let next = this.save.activeBladeLevel + delta;
    if (next < 1) next = max;
    if (next > max) next = 1;
    this.setActiveBladeLevel(next);
  }

  honkHorn(): void {
    this.audio.unlock();
    if (this.mode !== 'playing' || this.hornCooldown > 0) return;
    this.hornCooldown = 0.45;
    this.audio.playHorn();
    this.truck.squashY = Math.min(this.truck.squashY, 0.94);

    let yelled = 0;
    for (const ped of this.pedestrians) {
      if (ped.bonked) continue;
      const dist = Math.hypot(ped.x - this.truck.x, ped.z - this.truck.z);
      if (dist < 8.5 && ped.yellCooldown <= 0) {
        ped.yellCooldown = 1.6;
        ped.yellTimer = 0.7;
        yelled++;
      }
    }
    let honkedBack = 0;
    for (const car of this.trafficCars) {
      const dist = Math.hypot(car.x - this.truck.x, car.z - this.truck.z);
      if (dist < 11.5 && car.hornCooldown <= 0.3) {
        car.hornCooldown = 2.0;
        honkedBack++;
      }
    }

    if (yelled > 0) {
      window.setTimeout(() => {
        if (!this.disposed) this.audio.playYell();
      }, 150);
    }
    if (honkedBack > 0) {
      window.setTimeout(() => {
        if (!this.disposed) this.audio.playTrafficHonk(1.12);
      }, 240);
    }
    this.showToast(
      yelled > 0 ? 'HONK! Pedestrians yelled!' : honkedBack > 0 ? 'HONK! Traffic honked back!' : 'HONK!',
    );
    this.emitHud();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.save.muted = !this.save.muted;
    this.audio.setMuted(this.save.muted);
    persistSaveData(this.save);
    this.emitHud();
  }

  buyUpgrade(key: UpgradeKey): boolean {
    this.audio.unlock();
    const curLvl = this.save.upgrades[key];
    const cost = getUpgradeCost(key, curLvl);
    if (cost === null || this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.upgrades[key] = curLvl + 1;
    if (key === 'blade') {
      this.save.activeBladeLevel = this.save.upgrades.blade;
    }
    persistSaveData(this.save);
    this.truckRig.applyUpgrades(this.save.upgrades, this.save.activeBladeLevel);
    this.audio.playUpgrade();
    this.showToast(
      key === 'blade'
        ? `Blade Lv ${curLvl + 1}! Press Q to shrink/widen`
        : `Upgraded ${key} to Lv ${curLvl + 1}`,
    );
    this.emitHud();
    return true;
  }

  repairTruck(): boolean {
    this.audio.unlock();
    const missing = Math.max(0, 100 - Math.round(this.truck.hp));
    if (missing <= 0) return false;
    const fullCost = getRepairCost(this.truck.hp);
    if (this.save.coins >= fullCost) {
      this.save.coins -= fullCost;
      this.truck.hp = 100;
      this.save.truckHp = 100;
      persistSaveData(this.save);
      this.audio.playRepair();
      this.showToast('Plow Repaired to 100%!');
      this.emitHud();
      return true;
    }
    if (this.save.coins >= 6) {
      // Allow partial repair with whatever coins the player has so steering never stays permanently ruined
      const spend = this.save.coins;
      const heal = Math.max(8, Math.round(spend / 0.85));
      this.save.coins = 0;
      this.truck.hp = Math.min(100, this.truck.hp + heal);
      this.save.truckHp = Math.round(this.truck.hp);
      persistSaveData(this.save);
      this.audio.playRepair();
      this.showToast(`Partial Repair +${heal}% HP`);
      this.emitHud();
      return true;
    }
    return false;
  }

  private rebuildTruckRig(): void {
    this.scene.remove(this.truckRig.group);
    this.truckRig = createPlowVehicle(this.save.selectedVehicle, this.textures);
    this.truckRig.applyColors(this.save.paintColors);
    this.truckRig.applyUpgrades(this.save.upgrades, this.save.activeBladeLevel);
    this.truckRig.group.position.set(this.truck.x, 0, this.truck.z);
    this.truckRig.group.rotation.y = this.truck.heading;
    this.trailerYaw = this.truck.heading;
    this.scene.add(this.truckRig.group);
  }

  buyOrSelectVehicle(type: VehicleType): boolean {
    this.audio.unlock();
    const def = getVehicleDef(type);
    if (!this.save.unlockedVehicles.includes(type)) {
      if (this.save.coins < def.cost) return false;
      this.save.coins -= def.cost;
      this.save.unlockedVehicles.push(type);
      this.audio.playUpgrade();
      this.showToast(`Purchased ${def.name}!`);
    } else {
      this.audio.playUiClick();
      this.showToast(`Equipped ${def.name}`);
    }
    this.save.selectedVehicle = type;
    persistSaveData(this.save);
    this.rebuildTruckRig();
    this.emitHud();
    return true;
  }

  buyOrSelectPaint(zone: PaintZone, hex: string): boolean {
    this.audio.unlock();
    const swatch = PAINT_SWATCHES[zone].find((s) => s.hex === hex);
    if (!swatch) return false;
    const owned = this.save.unlockedPaints[zone];
    if (!owned.includes(hex)) {
      if (this.save.coins < swatch.cost) return false;
      this.save.coins -= swatch.cost;
      owned.push(hex);
      this.audio.playUpgrade();
      this.showToast(`${swatch.name} unlocked!`);
    } else {
      this.audio.playUiClick();
    }
    this.save.paintColors[zone] = hex;
    persistSaveData(this.save);
    this.truckRig.applyColors(this.save.paintColors);
    this.emitHud();
    return true;
  }

  selectLivery(livery: LiveryId): void {
    this.audio.unlock();
    this.save.livery = livery;
    persistSaveData(this.save);
    this.truckRig.applyColors(this.save.paintColors);
    this.audio.playUiClick();
    this.emitHud();
  }

  private recordShiftGrade(shift: number, grade: ShiftGrade): void {
    const rank: Record<ShiftGrade, number> = { S: 6, A: 5, B: 4, C: 3, D: 2, F: 1 };
    const existing = this.save.shiftGrades[shift];
    if (!existing || rank[grade] > rank[existing]) {
      this.save.shiftGrades[shift] = grade;
    }
  }

  skipShift(): void {
    this.audio.unlock();
    const cfg = getShiftConfig(this.shift);
    const pct = this.snowGrid.getClearedFraction() * 100;
    const laneStatus = this.snowGrid.getLaneStatuses(cfg.targetLanePct);
    const summary = computeShiftGrade({
      shift: this.shift,
      archetype: this.layout.archetype,
      archetypeName: this.layout.archetypeName,
      densityLabel: this.layout.densityLabel,
      clearedPct: Math.round(pct),
      lanesCleared: laneStatus.lanesCleared,
      lanesTotal: laneStatus.lanesTotal,
      elapsedSec: Math.round(this.elapsedSec),
      shiftScore: Math.round(this.shiftScore),
      shiftBonusCoins: 0,
      bestCombo: this.bestComboInShift,
      snowmenBonked: this.snowmenBonkedInShift,
      finesTotal: this.finesTotal,
      itemsDamaged: this.itemsDamaged,
      carsPushed: this.pushState.count,
      snowPatternName: cfg.pattern.name,
      skipped: true,
      worldSize: this.layout.worldSize,
    });
    this.recordShiftGrade(this.shift, summary.overallGrade);
    this.recordLevelResultAndBest(this.shift, summary, cfg.pattern.name);
    if (this.shift >= this.save.highestShift) {
      this.save.highestShift = this.shift + 1;
    }
    persistSaveData(this.save);
    this.shiftSummary = summary;
    this.audio.playUiClick();
    this.setMode('shiftclear');
  }

  restartShift(shiftNumber = this.shift): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.rebuildShiftWorld(shiftNumber, true);
    this.setMode('playing');
  }

  private recordLevelResultAndBest(shift: number, summary: { overallGrade: ShiftGrade; shiftBonusCoins: number }, patternName: string): void {
    const score = Math.round(this.shiftScore + (summary.shiftBonusCoins || 0));
    recordLevelResult(shift, summary.overallGrade, score, this.layout.archetypeName, patternName);
    if (!this.save.levelBestScores[shift] || score > this.save.levelBestScores[shift]) {
      this.save.levelBestScores[shift] = score;
    }
  }

  loadLevel(shift: number): void {
    const target = Math.max(1, Math.min(MAX_LEVEL, Math.floor(shift)));
    this.audio.unlock();
    this.audio.playUiClick();
    if (target > this.save.highestShift) {
      this.save.highestShift = target + 1;
      persistSaveData(this.save);
    }
    this.timeOfDay = (0.24 + (target - 1) * 0.14) % 1;
    this.rebuildShiftWorld(target, true);
    this.setMode('playing');
  }

  randomLevel(): void {
    let target = 1 + Math.floor(Math.random() * MAX_LEVEL);
    if (target === this.shift) target = target % MAX_LEVEL + 1;
    this.loadLevel(target);
  }

  goToSeed(phrase: string): void {
    this.loadLevel(phraseToShift(phrase));
  }

  nextShift(): void {
    const next = this.shift + 1;
    if (next > this.save.highestShift) {
      this.save.highestShift = next;
      persistSaveData(this.save);
    }
    // Rotate morning/dusk slightly on each new shift
    this.timeOfDay = (0.24 + (next - 1) * 0.14) % 1;
    this.rebuildShiftWorld(next, true);
    this.setMode('playing');
  }

  returnToTitle(): void {
    this.audio.playUiClick();
    this.setMode('title');
  }

  setTouchInput(key: keyof InputState, pressed: boolean): void {
    this.audio.unlock();
    this.touchInput[key] = pressed;
  }

  private showToast(text: string, tone: 'info' | 'danger' = 'info'): void {
    this.toastText = text;
    this.toastTone = tone;
    this.toastSeq++;
    this.toastTimer = 2.6;
  }

  private readInput(): InputState {
    const k = this.keysHeld;
    const t = this.touchInput;
    return {
      forward: Boolean(t.forward || k.has('KeyW') || k.has('ArrowUp')),
      backward: Boolean(t.backward || k.has('KeyS') || k.has('ArrowDown')),
      left: Boolean(t.left || k.has('KeyA') || k.has('ArrowLeft')),
      right: Boolean(t.right || k.has('KeyD') || k.has('ArrowRight')),
      drift: Boolean(t.drift || k.has('Space')),
      boost: Boolean(t.boost || k.has('ShiftLeft') || k.has('ShiftRight')),
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.keysHeld.add(code);
      return;
    }

    this.audio.unlock();

    if (this.mode === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.mode === 'settings') {
        this.closeSettings();
      } else if (this.mode === 'shop') {
        this.closeShop();
      } else if (this.mode === 'playing' || this.mode === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyE') {
      if (this.mode === 'shop') {
        this.closeShop();
      } else if (this.mode === 'playing' || this.mode === 'shiftclear') {
        this.openShop();
      }
      return;
    }

    if (code === 'KeyH' && this.mode === 'playing') {
      this.honkHorn();
      return;
    }

    if (code === 'BracketLeft' && (this.mode === 'playing' || this.mode === 'shop')) {
      this.setActiveBladeLevel(this.save.activeBladeLevel - 1);
      return;
    }

    if (code === 'BracketRight' && (this.mode === 'playing' || this.mode === 'shop')) {
      this.setActiveBladeLevel(this.save.activeBladeLevel + 1);
      return;
    }

    if (code === 'KeyQ' && this.mode === 'playing') {
      this.cycleBladeWidth(-1);
      return;
    }

    if (code === 'KeyX' && this.mode === 'playing') {
      this.resetCamera();
      return;
    }

    if (code === 'KeyR' && (this.mode === 'playing' || this.mode === 'paused')) {
      this.restartShift(this.shift);
      return;
    }

    this.keysHeld.add(code);
  };

  rotateCamera(deltaRad: number): void {
    this.cameraYaw += deltaRad;
  }

  resetCamera(): void {
    this.cameraYaw = Math.PI * 0.25;
    this.showToast('Camera View Reset');
    this.emitHud();
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'playing') return;
    // Right-click or middle-click drag orbits the camera cleanly
    if (e.button === 2 || e.button === 1) {
      e.preventDefault();
      this.cameraDragging = true;
      this.lastPointerX = e.clientX;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.cameraDragging) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.cameraYaw -= dx * 0.0085;
  };

  private handlePointerUp = (): void => {
    this.cameraDragging = false;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keysHeld.clear();
    this.touchInput = {};
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.touchInput = {};
      this.audio.updateContinuous(false, 0, 0, 0);
      this.audio.setMusicActive(false);
    } else if (this.mode !== 'title') {
      this.audio.setMusicActive(true);
    }
  };

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    maxLife: number,
    gravity: number,
    color: THREE.Color,
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.life = 0;
    p.maxLife = maxLife;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.scale = scale;
    p.gravity = gravity;
    p.color.copy(color);
  }

  private syncSnowMesh(forceAll = false): void {
    const dirtyRect = forceAll
      ? { minX: 0, maxX: this.snowRes - 1, minZ: 0, maxZ: this.snowRes - 1 }
      : this.snowGrid.consumeDirtyRect();
    if (!dirtyRect) return;

    const posAttr = this.snowGeo.attributes.position as THREE.BufferAttribute;
    const colAttr = this.snowGeo.attributes.color as THREE.BufferAttribute;
    const res = this.snowGrid.res;
    const partialSnow =
      !forceAll &&
      this.isMobile &&
      !this.save.highGraphics &&
      this.save.snowMode === 'normal';

    for (let gz = dirtyRect.minZ; gz <= dirtyRect.maxZ; gz++) {
      for (let gx = dirtyRect.minX; gx <= dirtyRect.maxX; gx++) {
        const idx = gz * res + gx;
        const depth = this.snowGrid.depths[idx];
        const isRoad = this.snowGrid.plowable[idx] === 1;
        const isLot = this.snowGrid.parkingMask[idx] === 1;
        const p4 = idx * 4;

        if (isLot) {
          // Non-plowable compact decorative lot — always crisp asphalt cutout
          posAttr.setY(idx, 0.015);
          this.snowAlphaData[p4] = 56;
          this.snowAlphaData[p4 + 1] = 66;
          this.snowAlphaData[p4 + 2] = 78;
          this.snowAlphaData[p4 + 3] = 0;
          colAttr.setXYZ(idx, 0.72, 0.82, 0.92);
        } else if (isRoad) {
          if (depth <= 0.08) {
            // Freshly plowed bare asphalt & parking lot stripes revealed clearly!
            posAttr.setY(idx, 0.018);
            this.snowAlphaData[p4] = 48;
            this.snowAlphaData[p4 + 1] = 58;
            this.snowAlphaData[p4 + 2] = 72;
            this.snowAlphaData[p4 + 3] = 0;
            colAttr.setXYZ(idx, 0.72, 0.82, 0.92);
          } else if (depth < 0.56) {
            // Shallow scraped slush transitions smoothly from transparent to solid
            const t = Math.min(1, (depth - 0.08) / 0.4);
            posAttr.setY(idx, 0.04 + t * 0.22);
            this.snowAlphaData[p4] = 224;
            this.snowAlphaData[p4 + 1] = 236;
            this.snowAlphaData[p4 + 2] = 248;
            this.snowAlphaData[p4 + 3] = Math.round(65 + t * 190);
            const shade = 0.84 + t * 0.1;
            colAttr.setXYZ(idx, shade * 0.95, shade * 0.98, Math.min(1, shade * 1.03));
          } else {
            // Thick unplowed blanket (alpha 255!) completely hides road & stripes underneath!
            const extra = Math.min(0.95, depth - 0.56);
            posAttr.setY(idx, 0.14 + extra * 0.15); // cap displacement ~0.28 m, not 0.62 m slab
            this.snowAlphaData[p4] = 242;
            this.snowAlphaData[p4 + 1] = 248;
            this.snowAlphaData[p4 + 2] = 255;
            this.snowAlphaData[p4 + 3] = 255;
            // Raised pushed windrows catch crisp sunlit highlight & cool alpine blue tint
            const isWindrow = depth > 1.05;
            const s = isWindrow ? 0.96 : 0.9 + Math.min(0.06, extra * 0.08);
            colAttr.setXYZ(
              idx,
              s * (isWindrow ? 0.95 : 0.93),
              s * (isWindrow ? 0.99 : 0.97),
              Math.min(1, s * 1.04),
            );
          }
        } else {
          // Off-road snowbanks & pushed roadside berms rise prominently in 3D
          posAttr.setY(idx, this.snowBermHeight(idx, depth));
          this.snowAlphaData[p4] = 242;
          this.snowAlphaData[p4 + 1] = 248;
          this.snowAlphaData[p4 + 2] = 255;
          this.snowAlphaData[p4 + 3] = 255;
          const bermBoost = depth > 1.15 ? 0.07 : 0;
          colAttr.setXYZ(
            idx,
            Math.min(1, 0.87 + bermBoost),
            Math.min(1, 0.91 + bermBoost),
            Math.min(1, 0.98 + bermBoost * 0.4),
          );
        }
      }
    }

    if (forceAll || !partialSnow) {
      posAttr.clearUpdateRanges();
      colAttr.clearUpdateRanges();
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    } else {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      // Upload only the dirty rows; a full-grid upload on mobile is costly.
      for (let gz = dirtyRect.minZ; gz <= dirtyRect.maxZ; gz++) {
        const startVertex = gz * res + dirtyRect.minX;
        const vertexCount = dirtyRect.maxX - dirtyRect.minX + 1;
        const posStart = startVertex * posAttr.itemSize;
        const posCount = vertexCount * posAttr.itemSize;
        const colStart = startVertex * colAttr.itemSize;
        const colCount = vertexCount * colAttr.itemSize;
        posAttr.addUpdateRange(posStart, posCount);
        colAttr.addUpdateRange(colStart, colCount);
      }
    }
    if (forceAll || !partialSnow) {
      this.snowAlphaTex.clearUpdateRanges();
      this.snowAlphaTex.needsUpdate = true;
    } else {
      // DataTexture ranges are array-element offsets and must stay within one row.
      for (let gz = dirtyRect.minZ; gz <= dirtyRect.maxZ; gz++) {
        const start = (gz * res + dirtyRect.minX) * 4;
        const count = (dirtyRect.maxX - dirtyRect.minX + 1) * 4;
        this.snowAlphaTex.addUpdateRange(start, count);
      }
      this.snowAlphaTex.needsUpdate = true;
    }
    if (forceAll) {
      this.snowGeo.computeVertexNormals();
      this.snowNormalsDirty = false;
    } else {
      this.snowNormalsDirty = !partialSnow;
    }
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // Cap tab-resume jumps; gameplay below uses bounded substeps so low-fps
    // frames still advance approximately real time instead of slow motion.
    const dt = Math.min(rawDt, 0.25);

    this.beaconTimer += dt;
    const shiftCfg = getShiftConfig(this.shift);
    this.wind = sampleWind(shiftCfg.pattern, this.beaconTimer);
    this.snowVisual = getSnowVisualState(shiftCfg.snowfallRate, shiftCfg.pattern);
    this.smokeTimer += dt;
    this.truckSmokeTimer += dt;
    if (this.hornCooldown > 0) this.hornCooldown = Math.max(0, this.hornCooldown - dt);
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);

    // Smooth continuous day/night cycle rotation during active play & title showcase
    if (this.mode === 'playing' || this.mode === 'title') {
      if (this.save.forcedTime === 'auto') {
        this.timeOfDay = (this.timeOfDay + dt / DAY_CYCLE_SEC) % 1;
      }
      this.applyDayNightLighting();
      this.updateBlinkers();
      if (this.save.snowMode === 'ultra') {
        this.ultraUpdateTimer += dt;
        if (this.ultraUpdateTimer >= 0.05) { this.ultraUpdateTimer = 0; this.updateUltraGrains(); }
      }
    }

    let simDt = dt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      simDt = 0;
    }

    const beaconPhase = Math.sin(this.beaconTimer * 10);
    const lMat = this.truckRig.beaconLeft.material as THREE.MeshStandardMaterial;
    const rMat = this.truckRig.beaconRight.material as THREE.MeshStandardMaterial;
    lMat.emissiveIntensity = beaconPhase > 0 ? 2.4 : 0.3;
    rMat.emissiveIntensity = beaconPhase <= 0 ? 2.4 : 0.3;
    this.truckRig.beaconLight.visible = this.save.highGraphics;
    this.truckRig.beaconLight.intensity = this.save.highGraphics
      ? 1.0 + Math.abs(beaconPhase) * 0.9
      : 0;

    const ringPulse = 1 + Math.sin(this.beaconTimer * 2.5) * 0.03;
    this.garageRingMesh.scale.setScalar(ringPulse);

    if (this.mode === 'playing') {
      const rotInput = (this.keysHeld.has('KeyZ') ? -1 : 0) + (this.keysHeld.has('KeyC') ? 1 : 0);
      if (rotInput !== 0) {
        this.cameraYaw += rotInput * 1.75 * dt;
      }
      if (simDt > 0) {
        const maxSimStep = 0.045;
        const simSteps = Math.max(1, Math.ceil(simDt / maxSimStep));
        const simStepDt = simDt / simSteps;
        for (let step = 0; step < simSteps; step++) {
          // Snow dirty ranges accumulate across substeps; upload once per frame.
          this.updateGameplay(simStepDt, step === simSteps - 1);
        }
      }
    } else if (this.mode === 'title') {
      this.tourAngle += dt * 0.14;
      this.audio.updateContinuous(false, 0, 0, 0);
    }

    this.updateAmbientEffects(dt);
    this.updateParticles(dt);
    this.updateCamera(dt);

    if (this.mode === 'playing' && !this.isSoftwareGl) {
      this.sunLight.position.set(this.truck.x + 26, 36, this.truck.z + 18);
      this.sunLight.target.position.set(this.truck.x, 0, this.truck.z);
      this.sunLight.target.updateMatrixWorld();
    }

    if (this.renderPipeline) {
      this.renderPipeline.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updateGameplay(dt: number, syncSnow = true): void {
    this.elapsedSec += dt;
    const shiftCfg = getShiftConfig(this.shift);
    const vehDef = getVehicleDef(this.save.selectedVehicle);
    const stats = computeTruckStats(
      this.save.upgrades,
      this.save.activeBladeLevel,
      this.save.selectedVehicle,
    );
    const input = this.readInput();
    const snowUnder = this.snowGrid.getDepthAt(this.truck.x, this.truck.z);

    const out = stepTruckPhysics(
      this.truck,
      input,
      stats,
      dt,
      this.rectColliders,
      this.circleColliders,
      this.snowmen,
      snowUnder,
      this.layout.worldHalf,
      vehDef.radius,
      vehDef.hpResist,
    );

    // Step traffic cars & sidewalk pedestrians and play honks/yells on block or startle
    const trafficRes = stepTrafficCars(
      this.trafficCars,
      this.truck,
      dt,
      out.damageEvents,
      this.pushState,
      this.layout.worldHalf - 2.6,
      this.rectColliders,
      this.circleColliders,
    );
    if (trafficRes.hornCount > 0 && !out.damageEvents.some((e) => e.kind === 'traffic')) {
      this.audio.playTrafficHonk();
      this.showToast('Traffic Honking! Clear the lane!');
    }
    const pedRes = stepPedestrians(
      this.pedestrians,
      this.truck,
      dt,
      out.damageEvents,
      this.trafficCars,
    );
    if (pedRes.yelledCount > 0 && !out.damageEvents.some((e) => e.kind === 'pedestrian')) {
      this.audio.playYell();
    }

    if (out.multiplierIncreased && this.truck.comboMultiplier >= 2) {
      this.bestComboInShift = Math.max(this.bestComboInShift, this.truck.comboMultiplier);
      this.audio.playComboStep(this.truck.comboMultiplier);
    }

    if (out.bankedBonus > 0) {
      this.save.coins += out.bankedBonus;
      this.score += out.bankedScore;
      this.shiftScore += out.bankedScore;
      this.lastBankedSeq++;
      this.audio.playComboBank(out.bankedBonus);
      this.showToast(`Drift Banked! +${out.bankedBonus} coins`, 'info');
      persistSaveData(this.save);
    }

    if (out.damageEvents.length > 0) {
      for (const ev of out.damageEvents) {
        if (ev.fine > 0) {
          this.finesTotal += ev.fine;
          this.save.coins = Math.max(0, this.save.coins - ev.fine);
          this.score = Math.max(0, this.score - ev.fine * 2);
          this.shiftScore = Math.max(0, this.shiftScore - ev.fine * 2);
        }
        this.itemsDamaged++;
        this.save.truckHp = Math.round(this.truck.hp);
        this.hitstopTimer = ev.destroyed || ev.kind === 'rock' ? 0.05 : 0.032;
        this.shakeTrauma = Math.min(
          1,
          this.shakeTrauma + (ev.destroyed || ev.kind === 'rock' ? 0.65 : 0.42),
        );
        this.audio.playCrash(ev.kind, ev.destroyed);

        const label =
          ev.kind === 'rock'
            ? `Rock Hit! Plow -${ev.truckDamage}%`
            : ev.kind === 'traffic'
              ? ev.severity > 2.8
                ? `Car Rammed (#${ev.damageLevel})! -${ev.fine}c · Plow -${ev.truckDamage}%`
                : `Car Pushed (#${ev.damageLevel})! -${ev.fine}c`
              : ev.kind === 'pedestrian'
                ? `Pedestrian Hit! -${ev.fine} coins`
                : ev.kind === 'house'
                  ? `House Damage! -${ev.fine}c · Plow -${ev.truckDamage}%`
                  : ev.kind === 'fence'
                    ? `${ev.destroyed ? 'Fence Smashed!' : 'Fence Cracked!'} -${ev.fine}c`
                    : ev.kind === 'tree'
                      ? `${ev.destroyed ? 'Tree Felled!' : 'Tree Hit!'} -${ev.fine}c · Plow -${ev.truckDamage}%`
                      : `Lamp Down! -${ev.fine}c`;
        this.showToast(label, 'danger');

        if (ev.kind === 'house') {
          const cabin = this.cabinMeshes.get(ev.id);
          const fn = cabin?.userData.applyDamage as ((lvl: number) => void) | undefined;
          fn?.(ev.damageLevel);
        } else if (ev.kind === 'fence' && !ev.destroyed) {
          const fence = this.fenceMeshes.get(ev.id);
          const rails = fence?.userData.rails as THREE.Mesh[] | undefined;
          if (rails && rails[1]) {
            rails[1].rotation.z = 0.14;
            rails[1].position.y = 0.66;
          }
        } else if (ev.kind === 'tree') {
          const tree = this.treeMeshes.get(ev.id);
          const cap = tree?.userData.cap as THREE.Mesh | undefined;
          if (cap && ev.damageLevel >= 1) cap.visible = false;
        } else if (ev.kind === 'lamp') {
          const lamp = this.lampMeshes.get(ev.id);
          const bMat = lamp?.userData.bulbMat as THREE.MeshStandardMaterial | undefined;
          if (bMat) {
            bMat.emissiveIntensity = 0;
            bMat.color.setHex(0x47515c);
          }
        }

        let treeDebris = this._colorPine;
        if (ev.kind === 'tree') {
          const idx = Number(ev.id.replace('tree_', ''));
          const tr = this.layout.collidableTrees[idx];
          if (tr && tr.species !== 'pine') treeDebris = this._colorIceLeaf;
        }
        const debrisColor =
          ev.kind === 'fence'
            ? this._colorWood
            : ev.kind === 'tree'
              ? treeDebris
              : ev.kind === 'rock'
                ? this._colorRock
                : ev.kind === 'lamp' || ev.kind === 'traffic'
                  ? this._colorSpark
                  : this._colorBrick;
        const count = ev.destroyed || ev.kind === 'rock' ? 16 : 10;
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            ev.hitX,
            0.8 + Math.random() * 0.9,
            ev.hitZ,
            (Math.random() - 0.5) * 7.5,
            3.2 + Math.random() * 4.5,
            (Math.random() - 0.5) * 7.5,
            0.7 + Math.random() * 0.65,
            0.55 + Math.random() * 0.35,
            12,
            i % 3 === 0 ? this._colorWhite : debrisColor,
          );
        }
      }
      persistSaveData(this.save);
    } else if (out.collidedStrength > 0) {
      this.audio.playBump(out.collidedStrength);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + Math.min(0.45, out.collidedStrength * 0.05));
    }

    // Smoke puffs from damaged plow hood!
    if (this.truck.hp < 62 && this.truckSmokeTimer >= (this.truck.hp < 30 ? 0.16 : 0.32)) {
      this.truckSmokeTimer = 0;
      const fwdX = Math.sin(this.truck.heading);
      const fwdZ = Math.cos(this.truck.heading);
      this.spawnParticle(
        this.truck.x + fwdX * 1.25,
        1.25,
        this.truck.z + fwdZ * 1.25,
        (Math.random() - 0.5) * 0.9,
        1.7 + Math.random() * 0.8,
        (Math.random() - 0.5) * 0.9,
        this.truck.hp < 30 ? 0.95 : 0.65,
        1.1,
        -0.4,
        this.truck.hp < 30 ? this._colorDarkSmoke : this._colorSmoke,
      );
    }

    for (const sm of out.snowmenBonked) {
      this.snowmenBonkedInShift++;
      const bonus = Math.round(5 * stats.pickupCoinMult);
      this.save.coins += bonus;
      this.score += 120;
      this.shiftScore += 120;
      this.hitstopTimer = 0.04;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.25);
      this.audio.playSnowmanBonk();
      this.showToast(`Snowman Bonk! +${bonus} coins`);
      for (let i = 0; i < 12; i++) {
        this.spawnParticle(
          sm.x,
          0.9,
          sm.z,
          (Math.random() - 0.5) * 6,
          2.8 + Math.random() * 4,
          (Math.random() - 0.5) * 6,
          0.9 + Math.random() * 0.5,
          0.65,
          11,
          this._colorWhite,
        );
      }
    }

    // Plow snow right under the angled front blade (strictly gated to real movement!)
    const absSpeed = Math.abs(this.truck.speed);
    const isMoving = absSpeed >= 0.35;
    const driftSideSign = this.truck.lateralSpeed >= 0 ? 1 : -1;
    const meltFactor = (this.save.upgrades.heater - 1) * 0.14;
    const plowRes = this.snowGrid.plowBlade(
      this.truck.x,
      this.truck.z,
      this.truck.heading,
      stats.bladeHalfWidth,
      vehDef.bladeOffset,
      stats.bladeDepth,
      driftSideSign,
      this.truck.forwardSpeed,
      meltFactor,
    );

    if (isMoving && plowRes.clearedAmount > 0.008) {
      const loadGain = plowRes.clearedAmount * 0.42 * Math.min(1.5, absSpeed / 5.5);
      this.truck.bladeLoad = Math.min(1, this.truck.bladeLoad + loadGain);
      const earnedScore = Math.round(plowRes.clearedAmount * 12 * this.truck.comboMultiplier);
      this.score += earnedScore;
      this.shiftScore += earnedScore;
      this.coinFrac += plowRes.clearedAmount * stats.coinPerCell;
      if (this.coinFrac >= 1) {
        const whole = Math.floor(this.coinFrac);
        this.coinFrac -= whole;
        this.save.coins += whole;
      }
      addPlowComboContribution(this.truck, plowRes.clearedAmount, stats);

      // Spray particles scale strictly with BOTH truck speed AND actual snow cleared!
      if (absSpeed > 0.55) {
        const speedNorm = Math.min(1.6, absSpeed / 7.2);
        const snowIntensity = Math.min(1.8, plowRes.clearedAmount * 0.55 + this.truck.bladeLoad * 0.5);
        const sprayCount = Math.min(6, Math.max(1, Math.round(speedNorm * snowIntensity * 2.6)));
        const fwdX = Math.sin(this.truck.heading);
        const fwdZ = Math.cos(this.truck.heading);
        const rightX = Math.cos(this.truck.heading);
        const rightZ = -Math.sin(this.truck.heading);
        for (let i = 0; i < sprayCount; i++) {
          const side = Math.random() > 0.2 ? driftSideSign : -driftSideSign;
          const spread = (Math.random() - 0.5) * stats.bladeHalfWidth * 1.65;
          const throwSpd = (1.6 + Math.random() * 2.4) * speedNorm * Math.min(1.4, snowIntensity);
          this.spawnParticle(
            this.truck.x + fwdX * (vehDef.bladeOffset + 0.2) + rightX * spread,
            0.28 + snowIntensity * 0.08,
            this.truck.z + fwdZ * (vehDef.bladeOffset + 0.2) + rightZ * spread,
            rightX * side * throwSpd + fwdX * this.truck.forwardSpeed * 0.3,
            (1.1 + Math.random() * 2.2) * Math.min(1.4, speedNorm),
            rightZ * side * throwSpd + fwdZ * this.truck.forwardSpeed * 0.3,
            (0.48 + Math.random() * 0.5) * Math.min(1.3, 0.55 + snowIntensity * 0.5),
            0.36 + Math.random() * 0.26,
            9.5,
            this._colorWhite,
          );
        }
      }
    } else {
      // Decay blade load rapidly when idle/stationary so zero sliding snow persists!
      const decayRate = isMoving ? 5.5 : 14.0;
      this.truck.bladeLoad *= Math.exp(-decayRate * dt);
      if (this.truck.bladeLoad < 0.02) this.truck.bladeLoad = 0;
    }

    if (this.truck.drifting && Math.random() < 0.72) {
      const side = this.truck.lateralSpeed >= 0 ? -1 : 1;
      const rightX = Math.cos(this.truck.heading);
      const rightZ = -Math.sin(this.truck.heading);
      const fwdX = Math.sin(this.truck.heading);
      const fwdZ = Math.cos(this.truck.heading);
      this.spawnParticle(
        this.truck.x - fwdX * 1.1 + rightX * side * 0.85,
        0.18,
        this.truck.z - fwdZ * 1.1 + rightZ * side * 0.85,
        -fwdX * 2 + rightX * side * 2.5,
        1.2 + Math.random() * 1.8,
        -fwdZ * 2 + rightZ * side * 2.5,
        0.55,
        0.38,
        6,
        this.truck.comboMultiplier >= 2 ? this._colorSpark : this._colorWhite,
      );
    }
    if (this.truck.boosting && Math.random() < 0.65) {
      const fwdX = Math.sin(this.truck.heading);
      const fwdZ = Math.cos(this.truck.heading);
      this.spawnParticle(
        this.truck.x - fwdX * 1.65,
        0.48,
        this.truck.z - fwdZ * 1.65,
        -fwdX * 3.2 + (Math.random() - 0.5) * 1.2,
        1.0 + Math.random() * 1.2,
        -fwdZ * 3.2 + (Math.random() - 0.5) * 1.2,
        0.6,
        0.32,
        -1.5,
        this._colorBooster,
      );
    }

    const lowPowerSnow =
      this.isMobile && !this.save.highGraphics && this.save.snowMode === 'normal';
    if (!lowPowerSnow) {
      // Desktop and High Graphics retain the original per-frame accumulation.
      if (shiftCfg.snowfallRate > 0) {
        if (this.save.snowMode === 'ultra') {
          this.snowGrid.addSnowfallUltra(shiftCfg.snowfallRate, dt, this.wind);
        } else {
          this.snowGrid.addSnowfall(shiftCfg.snowfallRate, dt, this.wind);
        }
      }
    } else {
      // Mobile default accumulates in small batches instead of scanning every frame.
      this.snowAccumTimer += dt;
      this.snowAccumDt += dt;
      if (this.snowAccumTimer >= SNOW_ACCUM_INTERVAL) {
        const accumulatedDt = this.snowAccumDt;
        this.snowAccumTimer = 0;
        this.snowAccumDt = 0;
        if (shiftCfg.snowfallRate > 0) {
          if (this.save.snowMode === 'ultra') {
            this.snowGrid.addSnowfallUltra(shiftCfg.snowfallRate, accumulatedDt, this.wind);
          } else {
            this.snowGrid.addSnowfall(shiftCfg.snowfallRate, accumulatedDt, this.wind);
          }
        }
      }
    }

    if (syncSnow) this.syncSnowMesh(false);
    // Mobile default keeps the initial normals; High Graphics recomputes them throttled.
    this.snowNormalTimer += dt;
    const dynamicSnow = !lowPowerSnow;
    if (dynamicSnow && this.snowNormalsDirty && this.snowNormalTimer >= 0.14) {
      this.snowNormalTimer = 0;
      this.snowNormalsDirty = false;
      this.snowGeo.computeVertexNormals();
    }

    // Pickups collection
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.collected = false;
          this.pickupMeshes[i].visible = true;
        }
        continue;
      }
      const dx = p.x - this.truck.x;
      const dz = p.z - this.truck.z;
      if (Math.hypot(dx, dz) <= stats.pickupRadius) {
        p.collected = true;
        p.respawnTimer = 18;
        this.pickupMeshes[i].visible = false;
        const coinGain = Math.round((p.kind === 'cocoa' ? 10 : 6) * stats.pickupCoinMult);
        this.save.coins += coinGain;
        this.score += p.kind === 'cocoa' ? 180 : 110;
        this.shiftScore += p.kind === 'cocoa' ? 180 : 110;
        if (p.kind === 'cocoa') {
          this.truck.boostFuel = stats.boostCapacity;
          this.showToast(`Hot Cocoa! +${coinGain} coins & Boost Full`);
        } else {
          this.showToast(`Golden Pinecone! +${coinGain} coins`);
        }
        this.audio.playPickup(p.kind);
      }
    }

    this.audio.updateContinuous(
      true,
      this.truck.speed / stats.maxSpeed,
      this.truck.bladeLoad,
      this.truck.driftFactor,
    );

    // Sync truck 3D transform
    this.truckRig.group.position.set(this.truck.x, 0, this.truck.z);
    this.truckRig.group.rotation.y = this.truck.heading;

    const targetRoll = THREE.MathUtils.clamp(-this.truck.lateralSpeed * 0.032, -0.14, 0.14);
    this.truckRig.bodyGroup.rotation.z = THREE.MathUtils.lerp(
      this.truckRig.bodyGroup.rotation.z,
      targetRoll,
      1 - Math.exp(-10 * dt),
    );
    const invSquash = 1 / Math.sqrt(Math.max(0.7, this.truck.squashY));
    this.truckRig.bodyGroup.scale.set(invSquash, this.truck.squashY, invSquash);

    for (const fp of this.truckRig.frontPivots) {
      fp.rotation.y = this.truck.steerAngle;
    }
    for (const wm of this.truckRig.wheelMeshes) {
      wm.rotation.x = this.truck.wheelSpin;
    }
    // Scale visible rolling snow curl on the blade STRICTLY relative to active snow load & speed
    const snowCurlAmount = isMoving ? this.truck.bladeLoad : 0;
    if (snowCurlAmount > 0.04) {
      this.truckRig.bladeSnowMesh.visible = true;
      const scaleYZ = 0.22 + snowCurlAmount * 0.95;
      this.truckRig.bladeSnowMesh.scale.set(
        0.92 + snowCurlAmount * 0.1,
        scaleYZ,
        scaleYZ * 0.92,
      );
      this.truckRig.bladeSnowMesh.position.y =
        0.11 + Math.sin(this.beaconTimer * (6 + absSpeed)) * 0.03 * snowCurlAmount;
    } else {
      this.truckRig.bladeSnowMesh.visible = false;
    }
    if (this.truckRig.trailerPivot) {
      const diff = Math.atan2(
        Math.sin(this.truck.heading - this.trailerYaw),
        Math.cos(this.truck.heading - this.trailerYaw),
      );
      const speedFollow = Math.min(1, Math.abs(this.truck.speed) * 0.25) * 3.8 + 0.35;
      this.trailerYaw += diff * (1 - Math.exp(-speedFollow * dt));
      const rel = Math.max(
        -0.68,
        Math.min(
          0.68,
          Math.atan2(
            Math.sin(this.trailerYaw - this.truck.heading),
            Math.cos(this.trailerYaw - this.truck.heading),
          ),
        ),
      );
      this.truckRig.trailerPivot.rotation.y = rel;
    }

    // Sync traffic cars & pedestrians 3D meshes
    for (let i = 0; i < this.trafficCars.length; i++) {
      const car = this.trafficCars[i];
      const cm = this.trafficMeshes[i];
      cm.position.set(car.x, 0, car.z);
      cm.rotation.y = car.heading;
    }
    for (let i = 0; i < this.pedestrians.length; i++) {
      const ped = this.pedestrians[i];
      const pm = this.pedestrianMeshes[i];
      pm.position.set(ped.x, 0, ped.z);
      pm.rotation.y = ped.heading;
      const pivot = pm.userData.pivot as THREE.Group;
      const legL = pm.userData.legL as THREE.Mesh;
      const legR = pm.userData.legR as THREE.Mesh;
      if (ped.bonked) {
        pm.position.y = 0;
        pivot.rotation.z = -ped.fallDirX * ped.fallAngle;
        pivot.rotation.x = ped.fallDirZ * ped.fallAngle;
        legL.rotation.x = 0;
        legR.rotation.x = 0;
      } else {
        const hop = ped.yellTimer > 0 ? Math.abs(Math.sin(this.beaconTimer * 24)) * 0.24 : 0;
        pm.position.y = hop;
        pivot.rotation.set(0, 0, ped.yellTimer > 0 ? Math.sin(this.beaconTimer * 32) * 0.14 : 0);
        const swing = Math.sin(ped.phase) * 0.45;
        legL.rotation.x = swing;
        legR.rotation.x = -swing;
      }
    }

    // Sync snowmen tilt animations
    for (let i = 0; i < this.snowmen.length; i++) {
      const s = this.snowmen[i];
      const pivot = this.snowmanMeshes[i].userData.bodyPivot as THREE.Group;
      if (s.knocked) {
        pivot.rotation.z = -s.fallDirX * s.fallAngle;
        pivot.rotation.x = s.fallDirZ * s.fallAngle;
      } else {
        pivot.rotation.z = Math.sin(this.beaconTimer * 14) * s.wobble * 0.25;
        pivot.rotation.x = 0;
      }
    }

    // Shift clears ONLY when BOTH lanes on ALL roads meet targetLanePct!
    const pct = this.snowGrid.getClearedFraction() * 100;
    const laneStatus = this.snowGrid.getLaneStatuses(shiftCfg.targetLanePct);
    if (this.score > this.save.bestScore) {
      this.save.bestScore = this.score;
    }
    if (laneStatus.allCleared) {
      this.save.coins += shiftCfg.completionCoins;
      if (this.shift >= this.save.highestShift) {
        this.save.highestShift = this.shift + 1;
      }
      const summary = computeShiftGrade({
        shift: this.shift,
        archetype: this.layout.archetype,
        archetypeName: this.layout.archetypeName,
        densityLabel: this.layout.densityLabel,
        clearedPct: Math.round(pct),
        lanesCleared: laneStatus.lanesCleared,
        lanesTotal: laneStatus.lanesTotal,
        elapsedSec: Math.round(this.elapsedSec),
        shiftScore: Math.round(this.shiftScore),
        shiftBonusCoins: shiftCfg.completionCoins,
        bestCombo: this.bestComboInShift,
        snowmenBonked: this.snowmenBonkedInShift,
        finesTotal: this.finesTotal,
        itemsDamaged: this.itemsDamaged,
        carsPushed: this.pushState.count,
        snowPatternName: shiftCfg.pattern.name,
        skipped: false,
        worldSize: this.layout.worldSize,
      });
      this.recordShiftGrade(this.shift, summary.overallGrade);
      this.recordLevelResultAndBest(this.shift, summary, shiftCfg.pattern.name);
      persistSaveData(this.save);
      this.shiftSummary = summary;
      this.audio.playShiftClear();
      this.setMode('shiftclear');
    }
  }

  private updateAmbientEffects(dt: number): void {
    const cfg = getShiftConfig(this.shift);

    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected) continue;
      const m = this.pickupMeshes[i];
      m.position.y = 0.86 + Math.sin(this.beaconTimer * 3.1 + p.bobPhase) * 0.16;
      m.rotation.y += dt * 1.4;
    }

    // Distinct falling snow animations per weather pattern, driven by live wind
    // and scaled to the real road snow accumulation rate (snowfallRate)!
    const sfAttr = this.snowfallPoints.geometry.attributes.position as THREE.BufferAttribute;
    const arr = this.snowfallPositions;
    const style = cfg.pattern.animStyle;
    const t = this.beaconTimer;
    const visual = this.snowVisual;
    const wind = this.wind;
    const sfHalf = this.layout.worldHalf + 9;
    const sfSpan = sfHalf * 2;
    const activeFlakes = Math.round(SNOWFLAKE_COUNT * (this.save.snowMode === 'ultra' ? Math.min(1, visual.activeFlakeFraction * 1.6) : visual.activeFlakeFraction));
    if (this.save.snowMode === 'ultra') {
      this.snowfallMat.size = visual.flakeSize * 0.8;
      this.snowfallMat.opacity = 0.9;
    }
    const gust = wind.gust;

    this.snowfallMat.opacity =
      style === 'squall_bursts' ? visual.opacity * (0.58 + 0.42 * gust) : visual.opacity;
    this.snowfallMat.size = visual.flakeSize;

    if (this.gpuSnowActive) {
      this.updateGpuSnowfall(dt, cfg.pattern.flakeSpeed, visual.speedScale, wind, visual);
    } else {
    for (let i = 0; i < SNOWFLAKE_COUNT; i++) {
      const i3 = i * 3;
      if (i >= activeFlakes) {
        arr[i3 + 1] = -25; // park inactive flakes cleanly below ground
        continue;
      }
      if (arr[i3 + 1] < -10) {
        arr[i3 + 1] = Math.random() * 24;
      }
      const phase = this.snowfallPhases[i];
      let vx = wind.x;
      let vz = wind.z;
      let vy = -(cfg.pattern.flakeSpeed + (i % 4) * 0.35) * visual.speedScale;

      if (style === 'calm_float') {
        // Gentle drifting meandering snow with soft figure-8 sway
        vx += Math.sin(t * 0.85 + phase) * 0.65;
        vz += Math.cos(t * 0.65 + phase * 1.3) * 0.45;
        vy *= 0.85 + Math.sin(phase + t * 0.4) * 0.15;
      } else if (style === 'crosswind_sheet') {
        // Coordinated horizontal sheets surging crosswind across the village
        const sheetWave =
          Math.sin(t * 2.1 + arr[i3 + 1] * 0.25) * 1.4 * (0.65 + 0.35 * visual.intensity);
        vx = wind.x + sheetWave;
        vz = wind.z + Math.cos(t * 1.4 + phase) * 0.55;
      } else if (style === 'squall_bursts') {
        // Alternating brief calm lull -> roaring diagonal squall bursts
        vx = wind.x + Math.sin(t * 3.2 + phase) * 1.2 * gust;
        vz = wind.z + Math.cos(t * 2.7 + phase) * 0.55 * gust;
        vy *= 0.62 + 0.72 * gust;
      } else if (style === 'blizzard_heavy') {
        // Relentless fast diagonal nor'easter wall with turbulent chop
        vx = wind.x + Math.sin(t * 4.5 + phase) * 2.1;
        vz = wind.z + Math.cos(t * 3.8 + phase) * 1.4;
        vy *= 1.12;
      } else {
        // Swirling Gusts: real looping eddy vortices rotating across the village!
        const eddyAngle = Math.atan2(arr[i3 + 2], arr[i3]);
        const swirlSpeed = 2.8 + (i % 5) * 0.5;
        vx =
          -Math.sin(eddyAngle) * swirlSpeed +
          Math.cos(t * 1.6 + phase) * 2.0 +
          wind.x * 0.45;
        vz =
          Math.cos(eddyAngle) * swirlSpeed +
          Math.sin(t * 1.6 + phase) * 2.0 +
          wind.z * 0.45;
        vy += Math.sin(t * 2.5 + phase) * 1.1; // flakes momentarily loft upward!
      }

      arr[i3] += vx * dt;
      arr[i3 + 1] += vy * dt;
      arr[i3 + 2] += vz * dt;

      if (arr[i3 + 1] < 0) {
        arr[i3 + 1] = 22 + Math.random() * 5;
        arr[i3] = (Math.random() - 0.5) * sfSpan;
        arr[i3 + 2] = (Math.random() - 0.5) * sfSpan;
      } else {
        if (arr[i3] > sfHalf) arr[i3] -= sfSpan;
        else if (arr[i3] < -sfHalf) arr[i3] += sfSpan;
        if (arr[i3 + 2] > sfHalf) arr[i3 + 2] -= sfSpan;
        else if (arr[i3 + 2] < -sfHalf) arr[i3 + 2] += sfSpan;
      }
    }
      sfAttr.needsUpdate = true;
    }

    // Directional wind-streak layer: count, length, opacity & heading follow live wind!
    const activeStreaks = Math.round(WIND_STREAK_COUNT * visual.streakFraction);
    if (visual.streakOpacity > 0.01 && activeStreaks > 0) {
      this.windStreaks.visible = true;
      this.windStreakMat.opacity =
        style === 'squall_bursts'
          ? visual.streakOpacity * (0.55 + 0.45 * gust)
          : visual.streakOpacity;
      const stAttr = this.windStreaks.geometry.attributes.position as THREE.BufferAttribute;
      const sa = this.windStreakPositions;
      const len = visual.streakLength * (style === 'squall_bursts' ? 0.5 + gust : 1);
      for (let i = 0; i < activeStreaks; i++) {
        const i6 = i * 6;
        let hx = sa[i6];
        let hy = sa[i6 + 1];
        let hz = sa[i6 + 2];
        let dx = wind.x * 1.7;
        let dz = wind.z * 1.7;
        let dy = -cfg.pattern.flakeSpeed * visual.speedScale * 1.4;
        if (style === 'swirling_vortex') {
          const ang = Math.atan2(hz, hx);
          dx = -Math.sin(ang) * 7.5 + wind.x * 0.55;
          dz = Math.cos(ang) * 7.5 + wind.z * 0.55;
        } else if (style === 'squall_bursts') {
          dx *= 0.55 + 0.6 * gust;
          dz *= 0.55 + 0.6 * gust;
          dy *= 0.45 + gust * 0.8;
        }
        hx += dx * dt;
        hy += dy * dt;
        hz += dz * dt;
        if (hy < 0.2 || hx > sfHalf || hx < -sfHalf || hz > sfHalf || hz < -sfHalf) {
          hx = (Math.random() - 0.5) * sfSpan;
          hy = 4 + Math.random() * 19;
          hz = (Math.random() - 0.5) * sfSpan;
        }
        const norm = Math.hypot(dx, dy, dz) || 1;
        sa[i6] = hx;
        sa[i6 + 1] = hy;
        sa[i6 + 2] = hz;
        sa[i6 + 3] = hx - (dx / norm) * len;
        sa[i6 + 4] = hy - (dy / norm) * len;
        sa[i6 + 5] = hz - (dz / norm) * len;
      }
      stAttr.needsUpdate = true;
      this.windStreaks.geometry.setDrawRange(0, activeStreaks * 2);
    } else {
      this.windStreaks.visible = false;
      this.windStreaks.geometry.setDrawRange(0, 0);
    }

    if (this.smokeTimer >= 0.42 && this.chimneyWorldPositions.length > 0) {
      this.smokeTimer = 0;
      const cp =
        this.chimneyWorldPositions[Math.floor(Math.random() * this.chimneyWorldPositions.length)];
      this.spawnParticle(
        cp.x,
        cp.y,
        cp.z,
        wind.x * 0.22 + 0.4 + Math.random() * 0.3,
        1.4 + Math.random() * 0.4,
        wind.z * 0.22 - 0.3 + Math.random() * 0.3,
        1.15,
        2.4,
        -0.25,
        this._colorSmoke,
      );
    }

    for (let i = 0; i < this.rectColliders.length; i++) {
      const r = this.rectColliders[i];
      if (r.kind === 'fence') {
        const fg = this.fenceMeshes.get(r.id);
        if (!fg) continue;
        const pivot = fg.userData.pivot as THREE.Group;
        if (r.broken) {
          const dotLocalZ =
            r.fallDirX * Math.sin(fg.rotation.y) + r.fallDirZ * Math.cos(fg.rotation.y);
          pivot.rotation.x = r.fallAngle * (dotLocalZ >= 0 ? 1 : -1);
          pivot.rotation.z = -r.fallAngle * 0.14;
        } else {
          const wob = Math.sin(this.beaconTimer * 26) * r.wobble * 0.18;
          pivot.rotation.x = wob;
          pivot.rotation.z = r.damageLevel >= 1 ? 0.06 : 0;
        }
      } else {
        const cg = this.cabinMeshes.get(r.id);
        if (!cg) continue;
        const baseX = cg.userData.baseX as number;
        const baseZ = cg.userData.baseZ as number;
        if (r.wobble > 0) {
          const sh = Math.sin(this.beaconTimer * 38) * r.wobble * 0.22;
          cg.position.x = baseX + sh;
          cg.position.z = baseZ + sh * 0.6;
        } else {
          cg.position.x = baseX;
          cg.position.z = baseZ;
        }
      }
    }

    for (let i = 0; i < this.circleColliders.length; i++) {
      const c = this.circleColliders[i];
      if (c.kind === 'rock') continue;
      const obj = c.kind === 'tree' ? this.treeMeshes.get(c.id) : this.lampMeshes.get(c.id);
      if (!obj) continue;
      const pivot = obj.userData.pivot as THREE.Group;
      if (c.felled) {
        pivot.rotation.z = -c.fallDirX * c.fallAngle;
        pivot.rotation.x = c.fallDirZ * c.fallAngle;
      } else {
        const tilt = c.damageLevel >= 1 ? 0.14 : 0;
        const wob = Math.sin(this.beaconTimer * 24) * c.wobble * 0.2;
        pivot.rotation.z = tilt + wob;
        pivot.rotation.x = wob * 0.4;
      }
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this._dummy.position.set(0, -20, 0);
        this._dummy.scale.setScalar(0.001);
        this._dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08 && p.vy < 0) {
        p.y = 0.08;
        p.vy *= -0.25;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const t = p.life / p.maxLife;
      const s = p.scale * (t < 0.25 ? t * 4 : 1 - (t - 0.25) / 0.75);
      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.set(p.life * 2.2, p.life * 1.4, 0);
      this._dummy.scale.setScalar(Math.max(0.02, s));
      this._dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateCamera(dt: number): void {
    const damp = 1 - Math.exp(-5.5 * dt);
    if (this.mode === 'title') {
      const r = 41;
      this._camDesired.set(
        Math.cos(this.tourAngle) * r + 2,
        29.5,
        Math.sin(this.tourAngle) * r + 2,
      );
      this._camLook.set(0.5, 1.0, -1.5);
      this.camera.position.lerp(this._camDesired, 1 - Math.exp(-2.8 * dt));
      this._camTarget.lerp(this._camLook, 1 - Math.exp(-2.8 * dt));
      this.camera.lookAt(this._camTarget);
      return;
    }

    const lookAheadX = this.truck.vx * 0.22;
    const lookAheadZ = this.truck.vz * 0.22;
    const camRadius = 29.7;
    this._camLook.set(this.truck.x + lookAheadX, 0.8, this.truck.z + lookAheadZ);
    this._camDesired.set(
      this._camLook.x + Math.sin(this.cameraYaw) * camRadius,
      24,
      this._camLook.z + Math.cos(this.cameraYaw) * camRadius,
    );

    this.camera.position.lerp(this._camDesired, damp);
    this._camTarget.lerp(this._camLook, damp);

    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
      const s = this.shakeTrauma * this.shakeTrauma * 0.55;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }

    this.camera.lookAt(this._camTarget);
  }

  private emitHud(): void {
    const cfg = getShiftConfig(this.shift);
    const stats = computeTruckStats(
      this.save.upgrades,
      this.save.activeBladeLevel,
      this.save.selectedVehicle,
    );
    const laneStatus = this.snowGrid.getLaneStatuses(cfg.targetLanePct);
    const music = this.audio.getMusicState();
    const snapshot: HudSnapshot = {
      mode: this.mode,
      shift: this.shift,
      targetPct: cfg.targetPct,
      targetLanePct: cfg.targetLanePct,
      clearedPct: Math.round(this.snowGrid.getClearedFraction() * 100),
      lanesCleared: laneStatus.lanesCleared,
      lanesTotal: laneStatus.lanesTotal,
      roadsCleared: laneStatus.roadsCleared,
      roadsTotal: laneStatus.roadsTotal,
      lotsCleared: laneStatus.lotsCleared,
      lotsTotal: laneStatus.lotsTotal,
      coins: Math.floor(this.save.coins),
      truckHp: Math.round(this.truck.hp),
      repairCost: getRepairCost(this.truck.hp),
      finesTotal: Math.round(this.finesTotal),
      itemsDamaged: this.itemsDamaged,
      carsPushed: this.pushState.count,
      score: Math.round(this.score),
      bestScore: Math.round(this.save.bestScore),
      speedKmh: Math.round(this.truck.speed * 3.8),
      boostPct: Math.round((this.truck.boostFuel / stats.boostCapacity) * 100),
      drifting: this.truck.drifting,
      comboPoints: Math.round(this.truck.comboPoints),
      comboMultiplier: this.truck.comboMultiplier,
      comboTimerPct: Math.round(Math.min(1, this.truck.comboTimer / stats.comboWindow) * 100),
      lastBankedBonus: this.truck.lastBankedBonus,
      lastBankedSeq: this.lastBankedSeq,
      nearGarage: isNearGarage(this.truck.x, this.truck.z, this.layout.garageZone),
      elapsedSec: Math.floor(this.elapsedSec),
      upgrades: { ...this.save.upgrades },
      activeBladeLevel: this.save.activeBladeLevel,
      bladeWidthMeters: Number(getBladeWidthMeters(this.save.activeBladeLevel).toFixed(1)),
      livery: this.save.livery,
      selectedVehicle: this.save.selectedVehicle,
      unlockedVehicles: [...this.save.unlockedVehicles],
      paintColors: { ...this.save.paintColors },
      unlockedPaints: {
        primary: [...this.save.unlockedPaints.primary],
        secondary: [...this.save.unlockedPaints.secondary],
        trim: [...this.save.unlockedPaints.trim],
        window: [...this.save.unlockedPaints.window],
        plow: [...this.save.unlockedPaints.plow],
        rim: [...this.save.unlockedPaints.rim],
      },
      shiftGrades: { ...this.save.shiftGrades },
      highestShift: this.save.highestShift,
      highGraphics: this.save.highGraphics,
      internalResolution: this.save.internalResolution,
      forcedTime: this.save.forcedTime,
      snowMode: this.save.snowMode,
      seedPhrase: seedPhraseForShift(this.shift),
      savedLevels: loadSavedLevels(),
      leaderboard: leaderboardFromLevels(loadSavedLevels()),
      mapSizeLabel: this.layout.mapSizeLabel,
      densityLabel: this.layout.densityLabel,
      muted: this.save.muted,
      musicEnabled: this.save.musicEnabled,
      musicVolume: this.save.musicVolume,
      musicTrackIndex: music.trackIndex,
      musicTrackTitle: music.trackTitle,
      musicTrackCount: music.trackCount,
      musicPlaying: music.isPlaying,
      musicCurrentTime: music.currentTime,
      musicDuration: music.duration,
      sfxVolume: this.save.sfxVolume,
      timeOfDayLabel: getDayPhaseLabel(this.timeOfDay),
      timeOfDay: this.timeOfDay,
      snowPatternName: cfg.pattern.name,
      snowPatternStyle: cfg.pattern.animStyle,
      windDirDeg: Math.round(this.wind.dirDeg),
      windSpeedMps: Number(this.wind.speedMps.toFixed(1)),
      windDirLabel: this.wind.dirLabel,
      windX: Number(this.wind.x.toFixed(2)),
      windZ: Number(this.wind.z.toFixed(2)),
      snowfallRate: Number(cfg.snowfallRate.toFixed(5)),
      snowfallIntensity: Number(this.snowVisual.intensity.toFixed(2)),
      shiftSummary: this.shiftSummary,
      toastText: this.toastTimer > 0 ? this.toastText : '',
      toastTone: this.toastTone,
      toastSeq: this.toastSeq,
    };
    this.onHudUpdate(snapshot);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.audio.dispose();
    this.textures.dispose();
    this.snowAlphaTex.dispose();
    this.disposePostProcessing();
    if (this.gpuSnow) {
      this.scene.remove(this.gpuSnow.mesh);
      this.gpuSnow.mesh.geometry.dispose();
      this.gpuSnow.mesh.material.dispose();
      this.gpuSnow.positions.dispose?.();
      this.gpuSnow = null;
    }
    this.gpuSnowActive = false;
    this.rendererReady = false;
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
