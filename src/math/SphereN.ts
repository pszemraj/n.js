import { assertSameDimension, assertValidDimension } from './MathUtils.js';
import { BoxN } from './BoxN.js';
import { VectorN } from './VectorN.js';

/**
 * N-dimensional bounding hypersphere (generalizes THREE.Sphere).
 */
export class SphereN {
  readonly dim: number;
  readonly center: VectorN;
  radius: number;

  constructor(dim: number, center?: VectorN, radius = -1) {
    assertValidDimension(dim);
    this.dim = dim;
    this.center = center ? center.clone() : VectorN.zero(dim);
    assertSameDimension(dim, this.center.dim, 'SphereN.center');
    this.radius = radius;
  }

  isEmpty(): boolean {
    return this.radius < 0;
  }

  makeEmpty(): this {
    this.center.setScalar(0);
    this.radius = -1;
    return this;
  }

  setFromBuffer(positions: ArrayLike<number>): this {
    const box = new BoxN(this.dim).expandByBuffer(positions);
    if (box.isEmpty()) {
      return this.makeEmpty();
    }
    box.getCenter(this.center);
    const c = this.center.components;
    const d = this.dim;
    let maxRadiusSq = 0;
    for (let offset = 0; offset + d <= positions.length; offset += d) {
      let distSq = 0;
      for (let i = 0; i < d; i++) {
        const diff = positions[offset + i] - c[i];
        distSq += diff * diff;
      }
      if (distSq > maxRadiusSq) maxRadiusSq = distSq;
    }
    this.radius = Math.sqrt(maxRadiusSq);
    return this;
  }

  containsPoint(point: VectorN): boolean {
    if (this.isEmpty()) return false;
    return point.distanceToSquared(this.center) <= this.radius * this.radius;
  }

  clone(): SphereN {
    return new SphereN(this.dim, this.center, this.radius);
  }

  copy(sphere: SphereN): this {
    assertSameDimension(this.dim, sphere.dim, 'SphereN.copy');
    this.center.copy(sphere.center);
    this.radius = sphere.radius;
    return this;
  }
}
