import { EPSILON, assertSameDimension } from './MathUtils.js';
import { VectorN } from './VectorN.js';

/**
 * (N-1)-dimensional hyperplane in R^N defined by:
 *   normal · x + constant = 0
 * (Generalizes THREE.Plane to arbitrary dimension N >= 2.)
 */
export class Hyperplane {
  readonly dim: number;
  readonly normal: VectorN;
  constant: number;

  constructor(normal: VectorN, constant = 0) {
    this.dim = normal.dim;
    this.normal = normal.clone().normalize();
    this.constant = constant;
  }

  /**
   * Creates an axis-aligned hyperplane x_axis = offset (normal = +e_axis, constant = -offset).
   */
  static axisAligned(dim: number, axis: number, offset = 0): Hyperplane {
    return new Hyperplane(VectorN.basis(dim, axis), -offset);
  }

  set(normal: VectorN, constant: number): this {
    assertSameDimension(this.dim, normal.dim, 'Hyperplane.set');
    this.normal.copy(normal).normalize();
    this.constant = constant;
    return this;
  }

  setFromNormalAndCoplanarPoint(normal: VectorN, point: VectorN): this {
    assertSameDimension(this.dim, normal.dim, 'Hyperplane.setFromNormalAndCoplanarPoint');
    assertSameDimension(this.dim, point.dim, 'Hyperplane.setFromNormalAndCoplanarPoint');
    this.normal.copy(normal).normalize();
    this.constant = -point.dot(this.normal);
    return this;
  }

  /**
   * Signed Euclidean distance from `point` to this hyperplane.
   */
  distanceToPoint(point: VectorN): number {
    return this.normal.dot(point) + this.constant;
  }

  /**
   * Returns a point lying on the hyperplane (closest point to the origin).
   */
  coplanarPoint(target?: VectorN): VectorN {
    const out = target ?? new VectorN(this.dim);
    return out.copy(this.normal).multiplyScalar(-this.constant);
  }

  /**
   * Orthogonally projects `point` onto this hyperplane.
   */
  projectPoint(point: VectorN, target?: VectorN): VectorN {
    const out = target ?? new VectorN(this.dim);
    const dist = this.distanceToPoint(point);
    return out.copy(point).addScaledVector(this.normal, -dist);
  }

  /**
   * Intersects the line segment [a, b] with this hyperplane.
   * Returns null if the segment does not cross (or is parallel to) the hyperplane.
   */
  intersectSegment(a: VectorN, b: VectorN, target?: VectorN): VectorN | null {
    const da = this.distanceToPoint(a);
    const db = this.distanceToPoint(b);
    if ((da > 0 && db > 0) || (da < 0 && db < 0)) return null;
    const denom = da - db;
    if (Math.abs(denom) <= EPSILON) return null;
    const t = da / denom;
    if (t < -1e-9 || t > 1 + 1e-9) return null;
    const out = target ?? new VectorN(this.dim);
    return out.lerpVectors(a, b, Math.max(0, Math.min(1, t)));
  }

  /**
   * Constructs an orthonormal basis {u_0, ..., u_{N-2}} spanning this (N-1)-D hyperplane.
   * Useful for projecting sliced points into intrinsic (N-1)-D coordinates.
   */
  orthonormalBasis(): VectorN[] {
    const basis: VectorN[] = [];
    const chosen: VectorN[] = [this.normal.clone()];

    for (let k = 0; k < this.dim && basis.length < this.dim - 1; k++) {
      const candidate = VectorN.basis(this.dim, k);
      for (const prev of chosen) {
        candidate.addScaledVector(prev, -candidate.dot(prev));
      }
      if (candidate.lengthSq() > 1e-8) {
        candidate.normalize();
        basis.push(candidate);
        chosen.push(candidate);
      }
    }

    return basis;
  }

  clone(): Hyperplane {
    return new Hyperplane(this.normal, this.constant);
  }

  copy(plane: Hyperplane): this {
    assertSameDimension(this.dim, plane.dim, 'Hyperplane.copy');
    this.normal.copy(plane.normal);
    this.constant = plane.constant;
    return this;
  }
}
