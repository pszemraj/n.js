# Changelog

All notable changes to `n.js` are documented in this file.

## [0.1.0] — 2026-12-06

### Added
- **Arbitrary-Dimensional Math (`src/math/`)**:
  - `VectorN` (`Float64Array`-backed) with full `three.js`-like vector API and $(N-1)$-ary `VectorN.generalizedCross`.
  - `MatrixN` (column-major $N \times N$ and $(N+1)\times(N+1)$ homogeneous matrices) with `compose`, Gauss-Jordan `invert`, right-handed Gram-Schmidt `lookAt`, cyclic Jacobi `jacobiSymmetricEigen`, and $SO(N)$ `exp` / `logSO`.
  - `RotorN`: exact Geometric Algebra rotors in $\mathrm{Cl}^+(N, 0)$ for $N \le 8$, automatic $O(N^2)$ $SO(N)$ orthogonal matrix fallback for $N > 8$, and exact geodesic `slerp` across all dimensions $N \ge 2$.
  - `PlaneRotation`, `PlaneRotationSet`, `Hyperplane`, `BoxN`, `SphereN`, `Color`, and `MathUtils`.
- **Scene Graph, Materials & Cameras**:
  - `ObjectND`, `Scene`, `Group`, `Mesh`, `LineSegments`, `Points`, `AmbientLight`, `DirectionalLight`.
  - `BufferGeometry` & `BufferAttribute` supporting arbitrary `itemSize = N`, 1-skeleton edges, triangulated 2-faces, and optional $k$-simplex cells.
  - `PerspectiveCameraND` (chained recursive perspective projection $\mathbb{R}^N \to \dots \to \mathbb{R}^2$) and `OrthographicCameraND`.
  - `MeshBasicMaterial`, `MeshLambertMaterial` ($SO(N)$-invariant $N$-D diffuse lighting), `LineBasicMaterial`, and `PointsMaterial` with higher-dimensional ana/kata depth color cueing.
- **Built-in $N$-D Geometries**:
  - `HypercubeGeometry`, `SimplexGeometry`, `OrthoplexGeometry`, `HypersphereGeometry` (with $O(N^2)$ great-circle geodesic atlas for $N \ge 6$), `HypertorusGeometry` (including 4D Clifford torus), `AxesGeometry`, `AxesHelper`, and `GridGeometry`.
- **Hyperplane Slicing**:
  - `HyperplaneSlicer` supporting marching tetrahedra (3-simplices), Freudenthal/Kuhn staircase triangulation ($k$-simplices, $k \ge 4$), triangle contours, and edge points, with optional `reduceDimension` projection into $\mathbb{R}^{N-1}$.
- **Renderers & Controls**:
  - Pluggable `WebGLRenderer` (WebGL2) and `CanvasRenderer` (Canvas 2D) sharing `RenderPipeline`.
  - `OrbitControlsND` supporting primary-plane drag, `Shift`/right-drag higher-D plane rotation, and zoom.
- **Verification & Playground**:
  - 37 unit tests covering 2D through 20D math, geometries, slicing, projection, and rendering.
  - Interactive browser playground supporting 2D–20D polytopes, live renderer/camera switching, hyperplane slicing, and per-plane rotation controls.
