# n.js API & Mathematical Reference

`n.js` generalizes the core architecture of `three.js` to Euclidean space $\mathbb{R}^N$ for arbitrary $N \ge 2$ (and $N \ge 1$ for math primitives).

---

## 1. Mathematical Model

### Vectors & Generalized Cross Product (`VectorN`)
- Backed by `Float64Array` of length `dim`.
- Named getters/setters `x`, `y`, `z`, `w` alias components `0..3`; arbitrary coordinates use `getComponent(k)` / `setComponent(k, v)`.
- `VectorN.generalizedCross(vectors)` takes $N - 1$ vectors in $\mathbb{R}^N$ and returns the unique vector orthogonal to all inputs with $\det([v_0, \dots, v_{N-2}, r]) = \|r\|^2 \ge 0$ (reducing to the standard cross product in 3D).

### Homogeneous Matrices & Lie Group Operations (`MatrixN`)
- Stored in **column-major** layout (`elements[col * size + row]`), matching `THREE.Matrix4` and WebGL.
- Affine transforms in $\mathbb{R}^N$ use size $(N+1) \times (N+1)$; pure rotations/linear maps use $N \times N$.
- `lookAt(eye, target, upVectors?)`: orthonormalizes `forward = normalize(eye - target)` as axis $b_{N-1}$, Gram-Schmidt orthonormalizes $b_1 \dots b_{N-2}$ from `upVectors` padded with canonical axes, and sets $b_0$ via `generalizedCross` so $\det([b_0, \dots, b_{N-1}]) = +1$.
- `MatrixN.exp(A)`: scaling-and-squaring matrix exponential for skew-symmetric $A \in \mathfrak{so}(N)$.
- `MatrixN.logSO(Q)`: principal skew-symmetric matrix logarithm $A = \log(Q) \in \mathfrak{so}(N)$ via cyclic Jacobi eigendecomposition of $S = \frac{1}{2}(Q + Q^T)$, handling degenerate/isoclinic double rotations and $180^\circ$ flips in any dimension.

### Rotations & Geometric Algebra Rotors (`RotorN`)
- Rotations in $\mathbb{R}^N$ occur in 2D planes rather than around 1D axes. There are $\binom{N}{2}$ canonical coordinate planes $(i, j)$ with $0 \le i < j < N$.
- **For $N \le 8$** (`MAX_GA_DIM = 8`): `RotorN` stores sparse even-grade multivector blades in the Euclidean Clifford algebra $\mathrm{Cl}^+(N, 0)$ (maximum $2^{N-1} \le 128$ blades). A simple rotation by $\theta$ in plane $(i, j)$ is:
  $$R = \cos(\theta / 2) - \sin(\theta / 2)\,e_i e_j$$
  Vectors transform via the exact sandwich product $v' = R v \tilde{R}$.
- **For $N > 8$** ($9\text{D}, 10\text{D}, 12\text{D}, 20\text{D}, \dots$): `RotorN` transparently switches to an $O(N^2)$ orthogonal matrix in $SO(N)$ while keeping the exact same public API (`fromPlaneAngle`, `fromUnitVectors`, `multiply`, `reverse`, `rotateVector`, `toMatrix`, `fromMatrix`, `slerp`).
- `slerp(target, t)`: exact geodesic interpolation $R(t) = R_0 \exp(t \log(R_0^T R_1))$ on $SO(N)$ for all $N \ge 2$.

### Additional Math Primitives
- **`PlaneRotation` / `PlaneRotationSet`**: represents rotations across all $\binom{N}{2}$ canonical coordinate planes $(i, j)$ (`XY`, `XZ`, `XW`, `ZW`, …).
- **`Hyperplane`**: $(N-1)$-D hyperplane defined by $n \cdot x + d = 0$ with an intrinsic orthonormal basis for slicing and projection.
- **`BoxN` / `SphereN`**: axis-aligned bounding hyperbox and bounding hypersphere in $\mathbb{R}^N$.

---

## 2. Scene Graph, Projection & Lighting Pipeline

### Scene Graph & Geometry (`ObjectND`, `Scene`, `BufferGeometry`)
- `ObjectND` and `Scene` provide a hierarchical $N$-D transform graph with `rotateOnPlane(i, j, angle)`.
- `BufferGeometry` stores `Float64Array`/`Float32Array` $N$-D vertex positions (`itemSize = N`), 1-skeleton edges, triangulated 2-faces, and optional $k$-simplex cells.

### Cameras (`PerspectiveCameraND`, `OrthographicCameraND`)
1. World coordinates $p_{\text{world}} \in \mathbb{R}^N$ transform into view space via `camera.matrixWorldInverse`.
2. **2D ($N = 2$)**: maps directly to NDC with aspect correction and `zoom`.
3. **3D ($N = 3$)**: exact standard OpenGL / `THREE.PerspectiveCamera` projection.
4. **$N \ge 4$ (`PerspectiveCameraND`)**: collapses dimensions recursively from $k = N$ down to $k = 3$. Each intermediate stage $k > 3$ projects through an eye at distance $d_k$ (`stageDistance` or `stageDistances[k]`) with scale factor $s_k = \frac{d_k}{\delta_k}$, preserving unit scale at the origin and avoiding exponential shrinkage in 5D–20D.
5. **`OrthographicCameraND`**: arbitrary-dimensional parallel projection with higher-D depth cueing.
6. Both cameras record signed higher-dimensional depth (`higherDepth`) for **ana/kata depth cueing** (blending `depthFarColor` ↔ `depthNearColor`).

### $N$-Dimensional Diffuse Shading (`MeshLambertMaterial`)
- When a geometry supplies $N$-D vertex normals (e.g. `HypersphereGeometry`, `HypertorusGeometry`), `MeshLambertMaterial` evaluates $|n \cdot \hat{L}|$ directly in $\mathbb{R}^N$.
- When a 2D face is embedded in $\mathbb{R}^N$ without a unique single normal (since the normal space has dimension $N - 2$), `shadingMode: 'nd'` (default) constructs an orthonormal basis $\{\hat{u}_1, \hat{u}_2\}$ of the triangle's 2D tangent plane and evaluates the $SO(N)$-invariant orthogonal light component:
  $$\|\hat{L}_\perp\| = \sqrt{\max\!\big(0,\; 1 - (\hat{L}\cdot \hat{u}_1)^2 - (\hat{L}\cdot \hat{u}_2)^2\big)}$$
  which equals $|\hat{N} \cdot \hat{L}|$ in 3D and generalizes cleanly to every $N \ge 3$.

---

## 3. Geometries & Dimensional Scaling

Tested end-to-end across **2D through 20D** (math, `RotorN`, `MatrixN`, geometries, cameras, slicing, and rendering):

| Geometry | Vertices | Edges | High-D Notes ($N \ge 7$) |
|---|---|---|---|
| `HypercubeGeometry(dim, size \| opts)` | $2^N$ | $N \cdot 2^{N-1}$ | Pass `{ includeFaces: false, includeCells: false }` above 8D for lightweight wireframes (safe up to 16D). |
| `SimplexGeometry(dim, radius)` | $N + 1$ | $\binom{N+1}{2}$ | Polynomial in $N$; default 2-faces cap at $N \le 16$, 3-cells at $N \le 10$. |
| `OrthoplexGeometry(dim, radius)` | $2N$ | $2N(N-1)$ | Polynomial in $N$; default 2-faces cap at $N \le 10$, 3-cells at $N \le 7$. |
| `HypersphereGeometry(dim, radius \| opts)` | Grid ($N \le 5$) / $O(N^2)$ ($N \ge 6$) | Grid / Great circles | Automatically switches from a tensor-product hyperspherical lattice ($N \le 5$) to an $O(N^2)$ great-circle geodesic atlas ($N \ge 6$), avoiding $O(k^N)$ explosion. |
| `HypertorusGeometry(dim, opts)` | $u \times v$ | $2uv$ | 2D circle, 3D torus, 4D Clifford torus $S^1 \times S^1 \subset S^3$, $N \ge 5$ harmonic torus. |

---

## 4. Hyperplane Slicing (`HyperplaneSlicer`)

```ts
const slice = HyperplaneSlicer.slice(geometry, hyperplane, {
  worldMatrix: object.matrixWorld, // optional world-space transform before slicing
  reduceDimension: true,           // true -> (N-1)-D BufferGeometry; false -> embedded in R^N
  weldTolerance: 1e-5
});
```

- **3-simplex cells (`cells.simplexDim === 3`)**: marching tetrahedra produces watertight triangulated cross-section meshes + deduplicated edges.
- **$k$-simplex cells ($k \ge 4$)**: Freudenthal/Kuhn staircase triangulation produces exact $(k-1)$-simplex cells, enabling chained $N \to N-1 \to \dots \to 3 \to 2$ slicing.
- **2-faces / edges fallback**: slices triangles into contour edges and edges into intersection points.

---

## 5. Pluggable Renderers & Controls

Both `WebGLRenderer` (WebGL2 with depth buffer, alpha passes, and round point sprites) and `CanvasRenderer` (zero-dependency Canvas 2D painter's-algorithm renderer) implement the identical `RendererND` interface:

```ts
interface RendererND {
  readonly domElement: HTMLCanvasElement;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setPixelRatio(ratio: number): void;
  setClearColor(color: ColorRepresentation, alpha?: number): void;
  render(scene: Scene, camera: CameraND): void;
  dispose(): void;
}
```

- **`OrbitControlsND`**: interactive camera orbit — primary drag rotates primary planes (`XZ`, `YZ`), `Shift`-drag or right-drag rotates higher-dimensional planes (`XW`, `YW`, …), and scroll zooms.
