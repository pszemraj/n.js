import { ObjectND } from '../core/ObjectND.js';
import { MatrixN } from '../math/MatrixN.js';
import { VectorN } from '../math/VectorN.js';
import { DEG2RAD, assertValidDimension, clamp } from '../math/MathUtils.js';

export interface ProjectedPoint {
  /** Normalized Device Coordinate X in [-1, 1] */
  ndcX: number;
  /** Normalized Device Coordinate Y in [-1, 1] */
  ndcY: number;
  /** Normalized Device Coordinate Z in [-1, 1] (-1 = near, +1 = far) */
  ndcZ: number;
  /** Intermediate 3D coordinates prior to the final 3D -> 2D projection */
  p3x: number;
  p3y: number;
  p3z: number;
  /** Signed higher-dimensional depth scalar (for ana/kata color cueing) */
  higherDepth: number;
  /** Cumulative perspective scale factor (useful for point-size attenuation) */
  scale: number;
  /** True when behind a projection eye or outside [near, far] */
  clipped: boolean;
}

/**
 * Base class for N-dimensional cameras (generalizing THREE.Camera).
 */
export abstract class CameraND extends ObjectND {
  override type = 'CameraND';
  readonly matrixWorldInverse: MatrixN;
  readonly isCameraND = true;

  /** Reference focus distance along the camera's look axis, used for higher-D depth centering. */
  focusDistance = 4;

  constructor(dim: number) {
    assertValidDimension(dim, 2);
    super(dim);
    this.matrixWorldInverse = MatrixN.homogeneous(dim);
  }

  override updateMatrixWorld(force = false): void {
    super.updateMatrixWorld(force);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }

  /**
   * Projects an N-D point in world space into 2D NDC + depth + higher-D depth cueing data.
   */
  abstract projectWorldPoint(worldPoint: VectorN, out?: ProjectedPoint): ProjectedPoint;

  /**
   * Projects an N-D point already in camera view space.
   */
  abstract projectViewPoint(viewPoint: Float64Array, out?: ProjectedPoint): ProjectedPoint;

  /**
   * Computes a normalized signed higher-D depth scalar from view-space coordinates.
   */
  protected computeHigherDepth(viewPoint: Float64Array): number {
    const dim = this.dim;
    if (dim <= 2) return 0;
    const focus = this.focusDistance;
    if (dim === 3) {
      return viewPoint[2] + focus;
    }
    // Average of higher dimensions (k = 3 .. dim-1), centering the top axis by focusDistance
    let sum = viewPoint[dim - 1] + focus;
    for (let k = 3; k < dim - 1; k++) {
      sum += viewPoint[k];
    }
    return sum / (dim - 3);
  }
}

export interface PerspectiveCameraOptions {
  fov?: number;
  aspect?: number;
  near?: number;
  far?: number;
  /** Distance of virtual projection eye at intermediate stages (k = N .. 3). Default 3.4. */
  stageDistance?: number;
  /** Optional per-stage projection eye distances keyed by stage dimension k (3 <= k <= N). */
  stageDistances?: Record<number, number>;
  zoom?: number;
}

/**
 * N-dimensional perspective camera using chained recursive perspective projections:
 *   R^N -> R^{N-1} -> ... -> R^3 -> R^2 (NDC)
 *
 * For N = 3, matches THREE.PerspectiveCamera identically.
 * For N >= 4, each higher dimension collapses through an eye at `stageDistance` while
 * preserving unit scale at the origin (avoiding exponential shrinkage in 5D/6D+).
 */
export class PerspectiveCameraND extends CameraND {
  override type = 'PerspectiveCameraND';
  readonly isPerspectiveCameraND = true;

  fov: number;
  aspect: number;
  near: number;
  far: number;
  zoom: number;
  stageDistance: number;
  stageDistances: Record<number, number>;

  private readonly scratchWorld: VectorN;
  private readonly scratchCoords: Float64Array;

  constructor(dim: number, options: PerspectiveCameraOptions = {}) {
    super(dim);
    this.fov = options.fov ?? 50;
    this.aspect = options.aspect ?? 1;
    this.near = options.near ?? 0.1;
    this.far = options.far ?? 100;
    this.zoom = options.zoom ?? 1;
    this.stageDistance = options.stageDistance ?? 3.4;
    this.stageDistances = { ...(options.stageDistances ?? {}) };
    this.scratchWorld = new VectorN(dim);
    this.scratchCoords = new Float64Array(dim);

    // Sensible default camera placement along +e_{N-1} for N >= 3
    if (dim >= 3) {
      this.position.setComponent(dim - 1, 4);
      this.focusDistance = 4;
    } else {
      this.focusDistance = 2.5;
    }
  }

  getStageDistance(stageDim: number): number {
    return this.stageDistances[stageDim] ?? this.stageDistance;
  }

  projectWorldPoint(worldPoint: VectorN, out?: ProjectedPoint): ProjectedPoint {
    this.matrixWorldInverse.transformPoint(worldPoint, this.scratchWorld);
    return this.projectViewPoint(this.scratchWorld.components, out);
  }

  projectViewPoint(viewPoint: Float64Array, out?: ProjectedPoint): ProjectedPoint {
    const res: ProjectedPoint = out ?? {
      ndcX: 0,
      ndcY: 0,
      ndcZ: 0,
      p3x: 0,
      p3y: 0,
      p3z: 0,
      higherDepth: 0,
      scale: 1,
      clipped: false
    };

    const dim = this.dim;
    const f = (1 / Math.tan(this.fov * 0.5 * DEG2RAD)) * this.zoom;
    res.higherDepth = this.computeHigherDepth(viewPoint);
    res.clipped = false;

    // 2D camera: direct aspect-corrected viewport mapping
    if (dim === 2) {
      const halfHeight = Math.tan(this.fov * 0.5 * DEG2RAD) * this.focusDistance / this.zoom;
      const invH = 1 / Math.max(halfHeight, 1e-6);
      res.p3x = viewPoint[0];
      res.p3y = viewPoint[1];
      res.p3z = 0;
      res.ndcX = (viewPoint[0] * invH) / this.aspect;
      res.ndcY = viewPoint[1] * invH;
      res.ndcZ = 0;
      res.scale = invH;
      return res;
    }

    // 3D camera: exact standard THREE.PerspectiveCamera projection
    if (dim === 3) {
      const x = viewPoint[0];
      const y = viewPoint[1];
      const z = viewPoint[2];
      const delta = -z;
      res.p3x = x;
      res.p3y = y;
      res.p3z = z;

      if (delta <= this.near || delta >= this.far) {
        res.clipped = true;
      }
      const safeDelta = Math.max(delta, 1e-4);
      res.ndcX = (x * f) / (this.aspect * safeDelta);
      res.ndcY = (y * f) / safeDelta;
      res.ndcZ = clamp(
        ((this.far + this.near) * safeDelta - 2 * this.far * this.near) /
          ((this.far - this.near) * safeDelta),
        -1,
        1
      );
      res.scale = f / safeDelta;
      return res;
    }

    // N >= 4: recursive perspective collapse R^N -> R^{N-1} -> ... -> R^3 -> R^2
    const c = this.scratchCoords;
    for (let i = 0; i < dim; i++) c[i] = viewPoint[i];

    let cumulativeScale = 1;

    // Top stage k = dim: point is already in view space where eye is at origin looking along -e_{dim-1}
    {
      const deltaTop = -c[dim - 1];
      if (deltaTop <= this.near) {
        res.clipped = true;
      }
      const safeDelta = Math.max(deltaTop, 1e-4);
      const s = this.getStageDistance(dim) / safeDelta;
      for (let m = 0; m < dim - 1; m++) c[m] *= s;
      cumulativeScale *= s;
    }

    // Intermediate stages k = dim - 1 down to 4 (centered around origin)
    for (let k = dim - 1; k >= 4; k--) {
      const dk = this.getStageDistance(k);
      const deltaK = dk - c[k - 1];
      if (deltaK <= this.near) {
        res.clipped = true;
      }
      const safeDelta = Math.max(deltaK, 1e-4);
      const s = dk / safeDelta;
      for (let m = 0; m < k - 1; m++) c[m] *= s;
      cumulativeScale *= s;
    }

    // Final stage k = 3: 3D -> 2D perspective
    res.p3x = c[0];
    res.p3y = c[1];
    res.p3z = c[2];

    const d3 = this.getStageDistance(3);
    const delta3 = d3 - c[2];
    if (delta3 <= this.near || delta3 >= this.far) {
      res.clipped = true;
    }
    const safeDelta3 = Math.max(delta3, 1e-4);
    res.ndcX = (c[0] * f) / (this.aspect * safeDelta3);
    res.ndcY = (c[1] * f) / safeDelta3;
    res.ndcZ = clamp(
      ((this.far + this.near) * safeDelta3 - 2 * this.far * this.near) /
        ((this.far - this.near) * safeDelta3),
      -1,
      1
    );
    res.scale = cumulativeScale * (f / safeDelta3);
    return res;
  }
}

export interface OrthographicCameraOptions {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  near?: number;
  far?: number;
  zoom?: number;
}

/**
 * N-dimensional orthographic camera (generalizing THREE.OrthographicCamera).
 * Orthogonally discards coordinates x_2 .. x_{N-1} after view-space transform while
 * preserving z-depth and higher-dimensional depth cueing.
 */
export class OrthographicCameraND extends CameraND {
  override type = 'OrthographicCameraND';
  readonly isOrthographicCameraND = true;

  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
  zoom: number;

  private readonly scratchWorld: VectorN;

  constructor(dim: number, options: OrthographicCameraOptions = {}) {
    super(dim);
    this.left = options.left ?? -2;
    this.right = options.right ?? 2;
    this.top = options.top ?? 2;
    this.bottom = options.bottom ?? -2;
    this.near = options.near ?? 0.1;
    this.far = options.far ?? 100;
    this.zoom = options.zoom ?? 1;
    this.scratchWorld = new VectorN(dim);

    if (dim >= 3) {
      this.position.setComponent(dim - 1, 4);
      this.focusDistance = 4;
    }
  }

  projectWorldPoint(worldPoint: VectorN, out?: ProjectedPoint): ProjectedPoint {
    this.matrixWorldInverse.transformPoint(worldPoint, this.scratchWorld);
    return this.projectViewPoint(this.scratchWorld.components, out);
  }

  projectViewPoint(viewPoint: Float64Array, out?: ProjectedPoint): ProjectedPoint {
    const res: ProjectedPoint = out ?? {
      ndcX: 0,
      ndcY: 0,
      ndcZ: 0,
      p3x: 0,
      p3y: 0,
      p3z: 0,
      higherDepth: 0,
      scale: 1,
      clipped: false
    };

    const dx = (this.right - this.left) / (2 * this.zoom);
    const dy = (this.top - this.bottom) / (2 * this.zoom);
    const cx = (this.right + this.left) * 0.5;
    const cy = (this.top + this.bottom) * 0.5;

    const x = viewPoint[0];
    const y = viewPoint[1];
    const z = this.dim >= 3 ? viewPoint[2] : 0;

    res.p3x = x;
    res.p3y = y;
    res.p3z = z;
    res.higherDepth = this.computeHigherDepth(viewPoint);
    res.ndcX = (x - cx) / Math.max(dx, 1e-6);
    res.ndcY = (y - cy) / Math.max(dy, 1e-6);

    // Map depth along -z (for N=3) or -z centered at 0 (for N>=4) into [-1, 1]
    const depth = this.dim === 3 ? -z : this.focusDistance - z;
    res.clipped = this.dim >= 3 && (depth < this.near || depth > this.far);
    res.ndcZ =
      this.dim >= 3
        ? clamp(((depth - this.near) / Math.max(this.far - this.near, 1e-6)) * 2 - 1, -1, 1)
        : 0;
    res.scale = this.zoom / Math.max(dy, 1e-6);
    return res;
  }
}
