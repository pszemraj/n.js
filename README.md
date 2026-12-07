# n.js

**A minimal, complete TypeScript generalization of [three.js](https://github.com/mrdoob/three.js/) to arbitrary dimensionality $N$.**

`n.js` lets you construct, transform, light, slice, and render geometric objects in $\mathbb{R}^N$ ($N = 2, 3, 4, 5, 6, \dots$) using familiar `three.js`-style scene-graph ergonomics, backed by exact $N$-dimensional linear algebra and Geometric Algebra rotors — with **zero runtime dependencies**.

---

## Core Concepts: `three.js` → `n.js`

| `three.js` (3D) | `n.js` ($N$-D) | Mathematical Generalization |
|---|---|---|
| `Vector3` | `VectorN` | Arbitrary-dimension `Float64Array` vector + $(N-1)$-ary generalized cross product |
| `Matrix4` | `MatrixN` | Column-major $(N+1)\times(N+1)$ homogeneous transforms, Gram-Schmidt `lookAt`, `exp`/`logSO` |
| `Euler` | `PlaneRotationSet` | Rotations across all $\binom{N}{2}$ coordinate planes `(i, j)` (`XY`, `XZ`, `XW`, `ZW`, …) |
| `Quaternion` | `RotorN` | Exact Geometric Algebra rotors in $\mathrm{Cl}^+(N, 0)$ for $N \le 8$ (+ $O(N^2)$ $SO(N)$ fallback for $N > 8$) with geodesic `slerp` |
| `Plane` | `Hyperplane` | $(N-1)$-D hyperplane $n \cdot x + d = 0$ with intrinsic orthonormal basis |
| `Box3` / `Sphere` | `BoxN` / `SphereN` | Axis-aligned bounding hyperbox & bounding hypersphere |
| `Object3D` / `Scene` | `ObjectND` / `Scene` | Hierarchical $N$-D scene graph with `rotateOnPlane(i, j, angle)` |
| `PerspectiveCamera` | `PerspectiveCameraND` | Chained recursive perspective projection $\mathbb{R}^N \to \mathbb{R}^{N-1} \to \dots \to \mathbb{R}^3 \to \mathbb{R}^2$ (reduces identically to OpenGL/three.js in 3D) |
| `OrthographicCamera` | `OrthographicCameraND` | Arbitrary-dimensional orthographic camera with higher-D depth cueing |
| `BufferGeometry` | `BufferGeometry` | $N$-D vertex positions, 1-skeleton edges, triangulated 2-faces, and optional $k$-simplex cells |
| `MeshLambertMaterial` | `MeshLambertMaterial` | True $N$-D diffuse shading via explicit $N$-D normals or $SO(N)$-invariant tangent-orthogonal projection $\|\hat{L}_\perp\|$ + ana/kata depth cueing |
| — | `HyperplaneSlicer` | Exact hyperplane cross-sections of tetrahedra, $k$-simplices (Kuhn triangulation), triangles, and edges — embedded in $\mathbb{R}^N$ or reduced to $\mathbb{R}^{N-1}$ |
| `WebGLRenderer` | `WebGLRenderer` & `CanvasRenderer` | Pluggable WebGL2 (depth buffer + alpha passes + round point sprites) and zero-dependency Canvas 2D painter's-algorithm renderer |
| `OrbitControls` | `OrbitControlsND` | Interactive drag for primary planes + `Shift`-drag for higher-dimensional planes (`XW`, `YW`, …) |

---

## Quick Start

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

// 1. Create a 4D scene and camera
const scene = new Scene(4, 0x0c1017);
const camera = new PerspectiveCameraND(4, { fov: 48, aspect: window.innerWidth / window.innerHeight });
camera.position.set(0, 0, 0, 3.85);
camera.lookAt(VectorN.zero(4));

// 2. Add N-D lighting
scene.add(new AmbientLight(4, 0xffffff, 0.35));
const light = new DirectionalLight(4, 0xffffff, 0.85);
light.position.set(1, 1.5, 1, 1);
scene.add(light);

// 3. Build a 4D Tesseract (change 4 -> 5 or 6 for Penteract / Hexeract!)
const geometry = new HypercubeGeometry(4, 2);
const mesh = new Mesh(
  geometry,
  new MeshLambertMaterial({ opacity: 0.25, transparent: true, depthCueing: true })
);
const edges = new LineSegments(
  geometry,
  new LineBasicMaterial({ color: 0xe2e8f0, depthCueing: true })
);
mesh.add(edges);
scene.add(mesh);

// 4. Render with WebGL2 (or swap in CanvasRenderer with the exact same API)
const renderer = new WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

function animate() {
  requestAnimationFrame(animate);
  mesh.rotateOnPlane(0, 3, 0.01); // XW plane
  mesh.rotateOnPlane(1, 2, 0.006); // YZ plane
  renderer.render(scene, camera);
}
animate();
```

### Hyperplane Slicing Example

```ts
import { HypercubeGeometry, Hyperplane, HyperplaneSlicer } from 'n.js';

const tesseract = new HypercubeGeometry(4, 2);
const hyperplane = Hyperplane.axisAligned(4, 3, 0.25); // w = 0.25

// Reduce a 4D polytope cross-section directly into a 3D BufferGeometry
const crossSection3D = HyperplaneSlicer.slice(tesseract, hyperplane, {
  reduceDimension: true
});
```

---

## Higher Dimensions ($N > 6$)

`n.js` is tested end-to-end across **2D through 20D** (math, `RotorN`, `MatrixN`, geometries, `PerspectiveCameraND`, `OrthographicCameraND`, `HyperplaneSlicer`, and rendering):

- **`RotorN`** uses exact Clifford algebra $\mathrm{Cl}^+(N, 0)$ multivectors for $N \le 8$ and automatically switches to an $O(N^2)$ $SO(N)$ matrix backend for $N > 8$ with identical API and exact geodesic `slerp`.
- **`HypersphereGeometry`** automatically switches from a tensor-product hyperspherical lattice ($N \le 5$) to an $O(N^2)$ great-circle geodesic atlas ($N \ge 6$), avoiding exponential $O(k^N)$ blowup.
- **`SimplexGeometry`**, **`OrthoplexGeometry`**, and **`HypertorusGeometry`** scale polynomially in $N$ (tested up to 20D).

See [docs/API.md](./docs/API.md) for the complete mathematical and API reference, and [CHANGELOG.md](./CHANGELOG.md) for release notes.

---

## Development & Packaging

```bash
npm install
npm run dev         # Launch interactive 2D–20D browser playground
npm test            # Run Vitest unit test suite (2D–20D)
npm run typecheck   # Strict TypeScript check
npm run build       # Build library (dist/) and playground (dist-demo/)
npm run build:lib   # Emit ESM JS + .d.ts declarations to dist/
npm pack            # Create local release tarball (n.js-0.1.0.tgz)
```

Licensed under [MIT](./LICENSE).
