import { assertSameDimension, assertValidDimension } from './MathUtils.js';
import { VectorN } from './VectorN.js';

/**
 * Axis-aligned N-dimensional bounding hyperbox (generalizes THREE.Box3).
 */
export class BoxN {
  readonly dim: number;
  readonly min: VectorN;
  readonly max: VectorN;

  constructor(dim: number, min?: VectorN, max?: VectorN) {
    assertValidDimension(dim);
    this.dim = dim;
    this.min = min ? min.clone() : new VectorN(dim).setScalar(Infinity);
    this.max = max ? max.clone() : new VectorN(dim).setScalar(-Infinity);
    assertSameDimension(dim, this.min.dim, 'BoxN.min');
    assertSameDimension(dim, this.max.dim, 'BoxN.max');
  }

  makeEmpty(): this {
    this.min.setScalar(Infinity);
    this.max.setScalar(-Infinity);
    return this;
  }

  isEmpty(): boolean {
    for (let i = 0; i < this.dim; i++) {
      if (this.max.components[i] < this.min.components[i]) return true;
    }
    return false;
  }

  expandByPoint(point: VectorN): this {
    assertSameDimension(this.dim, point.dim, 'BoxN.expandByPoint');
    this.min.min(point);
    this.max.max(point);
    return this;
  }

  expandByBuffer(positions: ArrayLike<number>): this {
    const d = this.dim;
    const minC = this.min.components;
    const maxC = this.max.components;
    for (let offset = 0; offset + d <= positions.length; offset += d) {
      for (let i = 0; i < d; i++) {
        const v = positions[offset + i];
        if (v < minC[i]) minC[i] = v;
        if (v > maxC[i]) maxC[i] = v;
      }
    }
    return this;
  }

  getCenter(target?: VectorN): VectorN {
    const out = target ?? new VectorN(this.dim);
    if (this.isEmpty()) return out.setScalar(0);
    return out.addVectors(this.min, this.max).multiplyScalar(0.5);
  }

  getSize(target?: VectorN): VectorN {
    const out = target ?? new VectorN(this.dim);
    if (this.isEmpty()) return out.setScalar(0);
    return out.subVectors(this.max, this.min);
  }

  containsPoint(point: VectorN): boolean {
    assertSameDimension(this.dim, point.dim, 'BoxN.containsPoint');
    for (let i = 0; i < this.dim; i++) {
      const v = point.components[i];
      if (v < this.min.components[i] || v > this.max.components[i]) return false;
    }
    return true;
  }

  clone(): BoxN {
    return new BoxN(this.dim, this.min, this.max);
  }

  copy(box: BoxN): this {
    assertSameDimension(this.dim, box.dim, 'BoxN.copy');
    this.min.copy(box.min);
    this.max.copy(box.max);
    return this;
  }
}
