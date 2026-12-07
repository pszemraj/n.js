import {
  AmbientLight,
  AxesHelper,
  BufferGeometry,
  CameraND,
  CanvasRenderer,
  DirectionalLight,
  Group,
  HypercubeGeometry,
  Hyperplane,
  HyperplaneSlicer,
  HypersphereGeometry,
  HypertorusGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  OrbitControlsND,
  OrthographicCameraND,
  OrthoplexGeometry,
  PerspectiveCameraND,
  Points,
  PointsMaterial,
  RendererND,
  Scene,
  SimplexGeometry,
  VectorN,
  WebGLRenderer,
  axisName,
  planeName,
  planePairs
} from '../src/index.js';

type ShapeKind = 'hypercube' | 'simplex' | 'orthoplex' | 'hypersphere' | 'hypertorus';
type VizMode = 'projection' | 'slice';
type RendererKind = 'webgl' | 'canvas';
type CameraKind = 'perspective' | 'orthographic';

const SHAPE_NAMES: Record<ShapeKind, (dim: number) => [string, string]> = {
  hypercube: (d) => {
    const names: Record<number, string> = {
      2: 'Square',
      3: 'Cube',
      4: 'Tesseract',
      5: 'Penteract',
      6: 'Hexeract'
    };
    return [names[d] ?? `${d}-Cube`, 'Measure Polytope'];
  },
  simplex: (d) => {
    const names: Record<number, string> = {
      2: 'Triangle',
      3: 'Tetrahedron',
      4: '5-Cell (Pentachoron)',
      5: '5-Simplex (Hexateron)',
      6: '6-Simplex'
    };
    return [names[d] ?? `${d}-Simplex`, 'Regular Simplex'];
  },
  orthoplex: (d) => {
    const names: Record<number, string> = {
      2: 'Diamond',
      3: 'Octahedron',
      4: '16-Cell (Hexadecachoron)',
      5: '32-Cell (Pentacross)',
      6: '64-Cell (Hexacross)'
    };
    return [names[d] ?? `${d}-Orthoplex`, 'Cross-Polytope'];
  },
  hypersphere: (d) => [
    d === 2 ? 'Circle (S¹)' : d === 3 ? 'Sphere (S²)' : `${d - 1}-Sphere (S^${d - 1})`,
    'Hyperspherical Manifold'
  ],
  hypertorus: (d) => [
    d === 4 ? 'Clifford Torus' : d === 3 ? '3D Torus' : d === 2 ? 'Circle' : `${d}D Hypertorus`,
    d === 4 ? 'Flat S¹ × S¹ ⊂ S³' : 'Parametric Torus'
  ]
};

interface AppState {
  dim: number;
  shape: ShapeKind;
  mode: VizMode;
  rendererKind: RendererKind;
  cameraKind: CameraKind;
  stageDistance: number;
  showFaces: boolean;
  showEdges: boolean;
  showPoints: boolean;
  showAxes: boolean;
  depthCueing: boolean;
  faceOpacity: number;
  sliceOffset: number;
  sliceSweep: boolean;
  sliceGhost: boolean;
  playing: boolean;
  planeSpeeds: Map<string, number>;
}

const state: AppState = {
  dim: 4,
  shape: 'hypercube',
  mode: 'projection',
  rendererKind: 'webgl',
  cameraKind: 'perspective',
  stageDistance: 3.3,
  showFaces: true,
  showEdges: true,
  showPoints: true,
  showAxes: true,
  depthCueing: true,
  faceOpacity: 0.24,
  sliceOffset: 0,
  sliceSweep: true,
  sliceGhost: true,
  playing: true,
  planeSpeeds: new Map()
};

// DOM elements
const canvasHost = document.getElementById('canvas-host')!;
const hudDimBadge = document.getElementById('hud-dim-badge')!;
const hudTopology = document.getElementById('hud-topology')!;
const hudHint = document.getElementById('hud-hint')!;
const hudTelemetry = document.getElementById('hud-telemetry')!;
const depthLegend = document.getElementById('depth-legend')!;
const planeCountLabel = document.getElementById('plane-count-label')!;
const geomSubtitle = document.getElementById('geom-subtitle')!;
const sliceControls = document.getElementById('slice-controls')!;
const sliceAxisLabel = document.getElementById('slice-axis-label')!;
const sliceOffsetInput = document.getElementById('slice-offset') as HTMLInputElement;
const sliceOffsetVal = document.getElementById('slice-offset-val')!;
const sliceSweepInput = document.getElementById('slice-sweep') as HTMLInputElement;
const sliceGhostInput = document.getElementById('slice-ghost') as HTMLInputElement;
const stageDistanceInput = document.getElementById('stage-distance') as HTMLInputElement;
const stageDistanceVal = document.getElementById('stage-distance-val')!;
const faceOpacityInput = document.getElementById('face-opacity') as HTMLInputElement;
const faceOpacityVal = document.getElementById('face-opacity-val')!;
const toggleFaces = document.getElementById('toggle-faces') as HTMLInputElement;
const toggleEdges = document.getElementById('toggle-edges') as HTMLInputElement;
const togglePoints = document.getElementById('toggle-points') as HTMLInputElement;
const toggleAxes = document.getElementById('toggle-axes') as HTMLInputElement;
const toggleDepthCue = document.getElementById('toggle-depth-cue') as HTMLInputElement;
const planesList = document.getElementById('planes-list')!;
const btnPlayPause = document.getElementById('btn-play-pause') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const rotorAlgebraLabel = document.getElementById('rotor-algebra-label')!;
const rotorReadout = document.getElementById('rotor-readout')!;

const dimSelectorEl = document.getElementById('dim-selector')!;
const dimCustomInput = document.getElementById('dim-custom-input') as HTMLInputElement;
const dimDecBtn = document.getElementById('dim-dec') as HTMLButtonElement;
const dimIncBtn = document.getElementById('dim-inc') as HTMLButtonElement;

// Live scene objects
let renderer: RendererND | null = null;
let scene!: Scene;
let camera!: CameraND;
let controls: OrbitControlsND | null = null;
let rootGroup!: Group;
let baseGeometry!: BufferGeometry;
let solidMesh!: Mesh;
let wireLines!: LineSegments;
let vertexPoints!: Points;
let axesHelper!: AxesHelper;
let sliceMesh: Mesh | null = null;
let sliceEdges: LineSegments | null = null;
let activeBackendLabel = 'WebGL2';

function createGeometry(dim: number, shape: ShapeKind): BufferGeometry {
  switch (shape) {
    case 'hypercube': {
      // Keep circumradius consistent (~1.45) across dimensions; disable dense faces/cells at high N
      const safeDim = Math.min(dim, 11);
      const size = safeDim <= 2 ? 1.9 : 2.9 / Math.sqrt(safeDim);
      if (dim > 11) {
        // Above 11D a hypercube has > 2048 vertices / > 11k edges; fall back to regular N-simplex
        return new SimplexGeometry(dim, 1.45);
      }
      return new HypercubeGeometry(dim, {
        size,
        includeFaces: dim <= 7,
        includeCells: dim <= 6
      });
    }
    case 'simplex':
      return new SimplexGeometry(dim, 1.45);
    case 'orthoplex':
      return new OrthoplexGeometry(dim, 1.45);
    case 'hypersphere':
      return new HypersphereGeometry(dim, 1.28);
    case 'hypertorus':
      return new HypertorusGeometry(dim);
  }
}

function recommendedStageDistance(dim: number): number {
  if (dim <= 4) return 3.6;
  return Number((3.6 + (dim - 4) * 0.65).toFixed(1));
}

function recommendedFaceOpacity(dim: number): number {
  if (dim <= 3) return 0.36;
  if (dim === 4) return 0.22;
  if (dim === 5) return 0.12;
  if (dim <= 7) return 0.08;
  return 0.06;
}

function defaultSpeedsForDim(dim: number): Map<string, number> {
  const speeds = new Map<string, number>();
  for (const [i, j] of planePairs(dim)) {
    speeds.set(`${i},${j}`, 0);
  }
  if (dim === 2) {
    speeds.set('0,1', 0.45);
  } else if (dim === 3) {
    speeds.set('0,2', 0.45);
    speeds.set('1,2', 0.25);
  } else if (dim === 4) {
    speeds.set('0,3', 0.52);
    speeds.set('1,2', 0.28);
    speeds.set('2,3', 0.18);
  } else if (dim === 5) {
    speeds.set('0,3', 0.42);
    speeds.set('1,4', 0.36);
    speeds.set('2,3', 0.2);
  } else {
    // Activate independent higher-dimensional rotation planes scaling cleanly with N
    speeds.set(`0,${dim - 1}`, 0.38);
    speeds.set(`1,${dim - 2}`, 0.32);
    speeds.set(`2,${Math.min(dim - 1, 3)}`, 0.24);
    if (dim >= 8) {
      speeds.set(`${Math.floor(dim / 2) - 1},${dim - 3}`, 0.22);
    }
  }
  return speeds;
}

function initRenderer(): void {
  if (renderer) {
    renderer.dispose();
    renderer = null;
  }
  canvasHost.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvasHost.appendChild(canvas);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (state.rendererKind === 'webgl') {
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, pixelRatio: dpr });
      activeBackendLabel = 'WebGL2';
    } catch {
      // Graceful fallback to Canvas 2D if WebGL2 unavailable
      renderer = new CanvasRenderer({ canvas, pixelRatio: dpr });
      activeBackendLabel = 'Canvas 2D (fallback)';
    }
  } else {
    renderer = new CanvasRenderer({ canvas, pixelRatio: dpr });
    activeBackendLabel = 'Canvas 2D';
  }
  renderer.setClearColor(0x0c1017, 1);
  resizeViewport();
}

function initCamera(): void {
  const rect = canvasHost.getBoundingClientRect();
  const aspect = Math.max(rect.width, 1) / Math.max(rect.height, 1);
  const dim = state.dim;

  if (state.cameraKind === 'perspective') {
    const cam = new PerspectiveCameraND(dim, {
      fov: 48,
      aspect,
      near: 0.1,
      far: 100,
      stageDistance: state.stageDistance
    });
    if (dim >= 3) {
      const dist = dim <= 4 ? 4.35 : 4.35 + (dim - 4) * 0.45;
      cam.position.setScalar(0);
      cam.position.setComponent(dim - 1, dist);
      cam.focusDistance = dist;
      cam.lookAt(VectorN.zero(dim));
    } else {
      cam.focusDistance = 3.2;
    }
    camera = cam;
  } else {
    const halfH = 2.15;
    const cam = new OrthographicCameraND(dim, {
      left: -halfH * aspect,
      right: halfH * aspect,
      top: halfH,
      bottom: -halfH
    });
    if (dim >= 3) {
      cam.position.setScalar(0);
      cam.position.setComponent(dim - 1, 4.5);
      cam.focusDistance = 4.5;
      cam.lookAt(VectorN.zero(dim));
    }
    camera = cam;
  }

  if (controls) {
    controls.dispose();
    controls = null;
  }
  controls = new OrbitControlsND(camera, canvasHost, {
    rotateTarget: rootGroup
  });
}

function rebuildPlanesUI(): void {
  const pairs = planePairs(state.dim);
  planeCountLabel.textContent = `${pairs.length} plane${pairs.length === 1 ? '' : 's'}`;
  planesList.innerHTML = '';

  for (const [i, j] of pairs) {
    const key = `${i},${j}`;
    const speed = state.planeSpeeds.get(key) ?? 0;

    const row = document.createElement('div');
    row.className = 'plane-item';

    const tag = document.createElement('span');
    tag.className = `plane-tag${j >= 3 ? ' higher' : ''}`;
    tag.textContent = planeName(i, j);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '-1.5';
    slider.max = '1.5';
    slider.step = '0.02';
    slider.value = speed.toFixed(2);
    slider.setAttribute('aria-label', `${planeName(i, j)} rotation speed`);

    const val = document.createElement('span');
    val.className = 'plane-speed';
    val.textContent = speed.toFixed(2);

    slider.addEventListener('input', () => {
      const next = Number(slider.value);
      state.planeSpeeds.set(key, next);
      val.textContent = next.toFixed(2);
    });

    row.append(tag, slider, val);
    planesList.appendChild(row);
  }
}

function rebuildScene(preserveSpeeds = false): void {
  const dim = state.dim;
  if (!preserveSpeeds) {
    state.planeSpeeds = defaultSpeedsForDim(dim);
    state.stageDistance = recommendedStageDistance(dim);
    stageDistanceInput.value = state.stageDistance.toFixed(1);
    stageDistanceVal.textContent = state.stageDistance.toFixed(1);
    state.faceOpacity = recommendedFaceOpacity(dim);
    faceOpacityInput.value = state.faceOpacity.toFixed(2);
    faceOpacityVal.textContent = state.faceOpacity.toFixed(2);
    rebuildPlanesUI();
  }

  scene = new Scene(dim, 0x0c1017);

  // N-D Lighting
  scene.add(new AmbientLight(dim, 0xdbeafe, 0.34));
  const keyLight = new DirectionalLight(dim, 0xfffbeb, 0.85);
  keyLight.position.setScalar(0.8);
  keyLight.position.setComponent(0, 1.4);
  keyLight.position.setComponent(1, 1.6);
  scene.add(keyLight);

  const rimLight = new DirectionalLight(dim, 0x38bdf8, 0.45);
  rimLight.position.setScalar(-0.6);
  rimLight.position.setComponent(0, -1.2);
  scene.add(rimLight);

  rootGroup = new Group(dim);
  // Subtle initial tilt so 3D+ shapes immediately reveal depth on frame 0
  if (dim >= 3) {
    rootGroup.rotateOnPlane(0, 2, 0.48);
    rootGroup.rotateOnPlane(1, 2, 0.32);
  }
  if (dim >= 4) {
    rootGroup.rotateOnPlane(0, 3, 0.35);
    rootGroup.rotateOnPlane(2, 3, 0.25);
  }
  scene.add(rootGroup);

  baseGeometry = createGeometry(dim, state.shape);

  const faceMat = new MeshLambertMaterial({
    color: 0x38bdf8,
    opacity: state.faceOpacity,
    transparent: state.faceOpacity < 1,
    depthCueing: state.depthCueing,
    depthCueRange: 1.5,
    depthCueStrength: 0.82
  });
  solidMesh = new Mesh(baseGeometry, faceMat);
  rootGroup.add(solidMesh);

  const edgeMat = new LineBasicMaterial({
    color: 0xe2e8f0,
    linewidth: dim >= 5 ? 1.15 : 1.5,
    opacity: 0.88,
    transparent: true,
    depthCueing: state.depthCueing,
    depthCueRange: 1.5,
    depthCueStrength: 0.78
  });
  wireLines = new LineSegments(baseGeometry, edgeMat);
  rootGroup.add(wireLines);

  const ptMat = new PointsMaterial({
    color: 0xf8fafc,
    size: dim >= 5 ? 4 : 5.5,
    opacity: 0.95,
    transparent: true,
    depthCueing: state.depthCueing,
    depthCueRange: 1.5,
    depthCueStrength: 0.65
  });
  vertexPoints = new Points(baseGeometry, ptMat);
  rootGroup.add(vertexPoints);

  axesHelper = new AxesHelper(dim, 1.55);
  rootGroup.add(axesHelper);

  sliceMesh = null;
  sliceEdges = null;

  initCamera();
  applyVisibilityAndMaterials();
  updateHUD();
}

function applyVisibilityAndMaterials(): void {
  const isSlice = state.mode === 'slice';
  const showHull = !isSlice || state.sliceGhost;

  solidMesh.visible = !isSlice && state.showFaces;
  wireLines.visible = showHull && (isSlice ? true : state.showEdges);
  vertexPoints.visible = !isSlice && state.showPoints;
  axesHelper.visible = state.showAxes;

  const faceMat = solidMesh.material as MeshLambertMaterial;
  faceMat.opacity = state.faceOpacity;
  faceMat.transparent = state.faceOpacity < 1;
  faceMat.depthWrite = !faceMat.transparent;
  faceMat.depthCueing = state.depthCueing;

  const edgeMat = wireLines.material;
  edgeMat.opacity = isSlice ? 0.22 : 0.88;
  edgeMat.depthCueing = !isSlice && state.depthCueing;

  const ptMat = vertexPoints.material;
  ptMat.depthCueing = state.depthCueing;

  depthLegend.classList.toggle('hidden', !state.depthCueing || state.dim < 3);
  sliceControls.classList.toggle('hidden', !isSlice);
  sliceAxisLabel.textContent = axisName(state.dim - 1);
}

function updateSliceGeometry(): void {
  if (sliceMesh) {
    scene.remove(sliceMesh);
    sliceMesh = null;
  }
  if (sliceEdges) {
    scene.remove(sliceEdges);
    sliceEdges = null;
  }

  if (state.mode !== 'slice') return;

  rootGroup.updateMatrixWorld(true);
  const sliceAxis = state.dim - 1;
  const plane = Hyperplane.axisAligned(state.dim, sliceAxis, state.sliceOffset);
  const sliced = HyperplaneSlicer.slice(baseGeometry, plane, {
    worldMatrix: rootGroup.matrixWorld,
    reduceDimension: false
  });

  if (sliced.vertexCount === 0) return;

  if (sliced.triangleCount > 0 && state.showFaces) {
    const mat = new MeshLambertMaterial({
      color: 0xf59e0b,
      opacity: Math.max(0.45, Math.min(0.92, state.faceOpacity + 0.4)),
      transparent: true,
      depthCueing: false
    });
    sliceMesh = new Mesh(sliced, mat);
    scene.add(sliceMesh);
  }

  if (sliced.edgeCount > 0) {
    const mat = new LineBasicMaterial({
      color: 0xfde68a,
      linewidth: 2,
      opacity: 0.96,
      transparent: true,
      depthCueing: false
    });
    sliceEdges = new LineSegments(sliced, mat);
    scene.add(sliceEdges);
  }
}

function updateHUD(): void {
  const [title, subtitle] = SHAPE_NAMES[state.shape](state.dim);
  hudDimBadge.textContent = `${state.dim}D`;
  geomSubtitle.textContent = subtitle;
  hudTopology.textContent = `${title} · ${baseGeometry.vertexCount}V · ${baseGeometry.edgeCount}E · ${baseGeometry.triangleCount}△`;
  rotorAlgebraLabel.textContent = `Spin(${state.dim})`;

  if (state.dim === 2) {
    hudHint.textContent = 'Drag: XY · Scroll: Zoom';
  } else if (state.dim === 3) {
    hudHint.textContent = 'Drag: XZ / YZ · Scroll: Zoom';
  } else {
    hudHint.textContent = `Drag: XZ / YZ · Shift+Drag: XW / YW · Scroll: Zoom`;
  }
}

function resizeViewport(): void {
  if (!renderer) return;
  const rect = canvasHost.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  renderer.setSize(w, h, true);

  if (camera) {
    const aspect = w / h;
    if ((camera as PerspectiveCameraND).isPerspectiveCameraND) {
      (camera as PerspectiveCameraND).aspect = aspect;
    } else if ((camera as OrthographicCameraND).isOrthographicCameraND) {
      const ortho = camera as OrthographicCameraND;
      const halfH = 2.15;
      ortho.left = -halfH * aspect;
      ortho.right = halfH * aspect;
      ortho.top = halfH;
      ortho.bottom = -halfH;
    }
  }
}

// Wire UI event handlers
function bindSegmented(
  containerId: string,
  attr: string,
  onSelect: (value: string) => void
): void {
  const el = document.getElementById(containerId)!;
  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    const val = btn.getAttribute(attr);
    if (!val) return;
    for (const b of el.querySelectorAll('button')) {
      b.classList.toggle('active', b === btn);
    }
    onSelect(val);
  });
}

function setDimension(nextDim: number): void {
  const clamped = Math.max(2, Math.min(20, Math.round(nextDim)));
  state.dim = clamped;
  dimCustomInput.value = String(clamped);
  for (const b of dimSelectorEl.querySelectorAll('button')) {
    b.classList.toggle('active', Number(b.getAttribute('data-dim')) === clamped);
  }
  rebuildScene(false);
}

bindSegmented('dim-selector', 'data-dim', (val) => {
  setDimension(Number(val));
});

dimCustomInput.addEventListener('change', () => {
  setDimension(Number(dimCustomInput.value));
});
dimDecBtn.addEventListener('click', () => setDimension(state.dim - 1));
dimIncBtn.addEventListener('click', () => setDimension(state.dim + 1));

bindSegmented('shape-selector', 'data-shape', (val) => {
  state.shape = val as ShapeKind;
  rebuildScene(true);
});

bindSegmented('mode-selector', 'data-mode', (val) => {
  state.mode = val as VizMode;
  applyVisibilityAndMaterials();
});

bindSegmented('renderer-selector', 'data-renderer', (val) => {
  state.rendererKind = val as RendererKind;
  initRenderer();
});

bindSegmented('camera-selector', 'data-camera', (val) => {
  state.cameraKind = val as CameraKind;
  initCamera();
});

stageDistanceInput.addEventListener('input', () => {
  state.stageDistance = Number(stageDistanceInput.value);
  stageDistanceVal.textContent = state.stageDistance.toFixed(1);
  if ((camera as PerspectiveCameraND).isPerspectiveCameraND) {
    (camera as PerspectiveCameraND).stageDistance = state.stageDistance;
  }
});

faceOpacityInput.addEventListener('input', () => {
  state.faceOpacity = Number(faceOpacityInput.value);
  faceOpacityVal.textContent = state.faceOpacity.toFixed(2);
  applyVisibilityAndMaterials();
});

sliceOffsetInput.addEventListener('input', () => {
  state.sliceOffset = Number(sliceOffsetInput.value);
  state.sliceSweep = false;
  sliceSweepInput.checked = false;
  sliceOffsetVal.textContent = state.sliceOffset.toFixed(2);
});

sliceSweepInput.addEventListener('change', () => {
  state.sliceSweep = sliceSweepInput.checked;
});

sliceGhostInput.addEventListener('change', () => {
  state.sliceGhost = sliceGhostInput.checked;
  applyVisibilityAndMaterials();
});

for (const [el, key] of [
  [toggleFaces, 'showFaces'],
  [toggleEdges, 'showEdges'],
  [togglePoints, 'showPoints'],
  [toggleAxes, 'showAxes'],
  [toggleDepthCue, 'depthCueing']
] as const) {
  el.addEventListener('change', () => {
    state[key] = el.checked;
    applyVisibilityAndMaterials();
  });
}

btnPlayPause.addEventListener('click', () => {
  state.playing = !state.playing;
  btnPlayPause.textContent = state.playing ? 'Pause' : 'Play';
});

btnReset.addEventListener('click', () => {
  rootGroup.rotation.identity();
  if (state.dim >= 3) {
    rootGroup.rotateOnPlane(0, 2, 0.48);
    rootGroup.rotateOnPlane(1, 2, 0.32);
  }
  if (state.dim >= 4) {
    rootGroup.rotateOnPlane(0, 3, 0.35);
    rootGroup.rotateOnPlane(2, 3, 0.25);
  }
  initCamera();
});

window.addEventListener('resize', resizeViewport);

// Boot
initRenderer();
rebuildScene(false);

// Animation loop
let lastTime = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let sweepPhase = 0;

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) * 0.001, 0.05);
  lastTime = now;

  if (state.playing) {
    for (const [key, speed] of state.planeSpeeds) {
      if (Math.abs(speed) > 1e-4) {
        const [iStr, jStr] = key.split(',');
        rootGroup.rotateOnWorldPlane(Number(iStr), Number(jStr), speed * dt);
      }
    }

    if (state.mode === 'slice' && state.sliceSweep) {
      sweepPhase += dt * 0.85;
      state.sliceOffset = Math.sin(sweepPhase) * 1.15;
      sliceOffsetInput.value = state.sliceOffset.toFixed(2);
      sliceOffsetVal.textContent = state.sliceOffset.toFixed(2);
    }
  }

  if (state.mode === 'slice') {
    updateSliceGeometry();
  }

  if (renderer) {
    renderer.render(scene, camera);
  }

  // Telemetry & rotor readout throttled at ~4 Hz
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.25) {
    const fps = Math.round(fpsFrames / fpsAccum);
    hudTelemetry.textContent = `${activeBackendLabel} · ${fps} fps`;

    const rotor = rootGroup.rotation;
    if (rotor.usesGeometricAlgebra) {
      const blades = rotor.getBlades();
      const scalar = rotor.scalar;
      rotorReadout.textContent = `s = ${scalar.toFixed(3)} · active blades = ${blades.size}`;
    } else {
      rotorReadout.textContent = `SO(${state.dim}) orthogonal matrix`;
    }

    fpsAccum = 0;
    fpsFrames = 0;
  }
}

requestAnimationFrame(animate);
