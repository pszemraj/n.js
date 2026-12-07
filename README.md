# n.js

A zero-dependency TypeScript library for building, lighting, slicing, and rendering geometric objects in arbitrary dimensions ($N = 2, 3, 4, \dots$), using a [`three.js`](https://github.com/mrdoob/three.js/)-style scene graph.

**[Interactive Playground](https://pszemraj.github.io/n.js/)** (2D–20D polytopes, live plane rotation, hyperplane slicing, WebGL2 & Canvas 2D)

![n.js 4D Tesseract rendered in the interactive playground with ana/kata depth cueing](./docs/playground-4d.png)

## Install

`n.js` is distributed via GitHub Releases (not yet published to the npm registry):

```bash
# Install from a downloaded GitHub Release tarball
npm install ./n.js-0.1.0.tgz

# Or clone and launch the interactive playground locally
git clone https://github.com/pszemraj/n.js.git
cd n.js
npm install
npm run dev
```

## Quick Start

Render a rotating 4D tesseract with diffuse lighting and higher-dimensional depth coloring (change `4` to `5` or `6` for a penteract or hexeract):

```ts
import {
  Scene,
  PerspectiveCameraND,
  WebGLRenderer,
  HypercubeGeometry,
  Mesh,
  MeshLambertMaterial,
  LineSegments,
  LineBasicMaterial,
  DirectionalLight,
  AmbientLight,
  VectorN
} from 'n.js';

const scene = new Scene(4, 0x0c1017);
const camera = new PerspectiveCameraND(4, {
  fov: 48,
  aspect: window.innerWidth / window.innerHeight
});
camera.position.set(0, 0, 0, 3.85);
camera.lookAt(VectorN.zero(4));

scene.add(new AmbientLight(4, 0xffffff, 0.35));
const light = new DirectionalLight(4, 0xffffff, 0.85);
light.position.set(1, 1.5, 1, 1);
scene.add(light);

const geometry = new HypercubeGeometry(4, 2);
const mesh = new Mesh(
  geometry,
  new MeshLambertMaterial({ opacity: 0.25, transparent: true, depthCueing: true })
);
mesh.add(new LineSegments(geometry, new LineBasicMaterial({ color: 0xe2e8f0, depthCueing: true })));
scene.add(mesh);

// Swap WebGLRenderer for CanvasRenderer with the same API
const renderer = new WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

function animate() {
  requestAnimationFrame(animate);
  mesh.rotateOnPlane(0, 3, 0.01);  // XW plane
  mesh.rotateOnPlane(1, 2, 0.006); // YZ plane
  renderer.render(scene, camera);
}
animate();
```

### Hyperplane Slicing

Slice an $N$-D geometry with a hyperplane and optionally reduce the cross-section into an $(N-1)$-D `BufferGeometry`:

```ts
import { HypercubeGeometry, Hyperplane, HyperplaneSlicer } from 'n.js';

const tesseract = new HypercubeGeometry(4, 2);
const hyperplane = Hyperplane.axisAligned(4, 3, 0.25); // w = 0.25
const crossSection3D = HyperplaneSlicer.slice(tesseract, hyperplane, {
  reduceDimension: true
});
```

## Coming from `three.js`

| `three.js` (3D) | `n.js` ($N$-D) | Role |
|---|---|---|
| `Vector3` / `Matrix4` | `VectorN` / `MatrixN` | $N$-D vectors, homogeneous transforms, `lookAt`, `exp`/`logSO` |
| `Euler` / `Quaternion` | `PlaneRotationSet` / `RotorN` | Plane rotations across all $\binom{N}{2}$ planes + geodesic `slerp` |
| `Plane` / `Box3` / `Sphere` | `Hyperplane` / `BoxN` / `SphereN` | $(N-1)$-D hyperplanes and bounding volumes |
| `Object3D` / `Scene` | `ObjectND` / `Scene` | Hierarchical $N$-D scene graph with `rotateOnPlane(i, j, angle)` |
| `PerspectiveCamera` / `OrthographicCamera` | `PerspectiveCameraND` / `OrthographicCameraND` | Recursive perspective and orthographic projection to 2D with depth cueing |
| `BufferGeometry` | `BufferGeometry` | $N$-D vertices, edges, triangulated 2-faces, and optional simplex cells |
| `MeshLambertMaterial` | `MeshLambertMaterial` | $N$-D diffuse shading + higher-dimensional depth color cueing |
| — | `HyperplaneSlicer` | Cross-sections of polytopes, triangles, and edges in $\mathbb{R}^N$ or $\mathbb{R}^{N-1}$ |
| `WebGLRenderer` | `WebGLRenderer` / `CanvasRenderer` | Interchangeable WebGL2 and Canvas 2D renderers |
| `OrbitControls` | `OrbitControlsND` | Drag for primary planes; `Shift`-drag or right-drag for higher-D planes |

Built-in geometries: `HypercubeGeometry`, `SimplexGeometry`, `OrthoplexGeometry`, `HypersphereGeometry`, `HypertorusGeometry`, `AxesHelper`, and `GridGeometry`.

## Scope & Limits

- **Focused core, not full `three.js`:** includes scene graph, $N$-D math, built-in polytopes, cameras, Lambert/Basic/Line/Point materials, hyperplane slicing, orbit controls, and WebGL2 / Canvas 2D renderers. Does not include textures, PBR materials, shadows, or model loaders.
- **High-dimensional scaling:** `HypercubeGeometry` has $2^N$ vertices — above 8D, pass `{ includeFaces: false, includeCells: false }` for wireframe rendering, or use polynomial-scaling geometries (`SimplexGeometry`, `OrthoplexGeometry`, `HypersphereGeometry`, `HypertorusGeometry`).
- **Automatic high-D backends:** `RotorN` switches from Clifford algebra ($N \le 8$) to an $O(N^2)$ $SO(N)$ matrix backend ($N > 8$), and `HypersphereGeometry` switches to a great-circle geodesic atlas ($N \ge 6$), with the same API.

See [docs/API.md](./docs/API.md) for the mathematical specification, scaling limits, and renderer interface, and [CHANGELOG.md](./CHANGELOG.md) for release history.

## Development

```bash
npm install
npm run dev         # Launch interactive playground
npm test            # Run Vitest suite
npm run typecheck   # TypeScript check
npm run build       # Build library (dist/) and playground (dist-demo/)
npm run build:lib   # Build ESM JS + .d.ts declarations to dist/
npm pack            # Pack release tarball
```

## License

[MIT](./LICENSE)
