import { assertValidDimension, planeName, planePairs } from './MathUtils.js';

export interface PlaneRotationEntry {
  readonly i: number;
  readonly j: number;
  angle: number;
}

/**
 * Represents a single simple rotation by `angle` radians in the coordinate plane (i, j),
 * rotating basis e_i toward e_j (right-handed CCW in the (i, j) plane).
 */
export class PlaneRotation {
  readonly i: number;
  readonly j: number;
  angle: number;

  constructor(i: number, j: number, angle = 0) {
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i === j) {
      throw new RangeError(`Invalid rotation plane (${i}, ${j}): axes must be distinct non-negative integers`);
    }
    this.i = i;
    this.j = j;
    this.angle = angle;
  }

  get label(): string {
    return planeName(this.i, this.j);
  }

  clone(): PlaneRotation {
    return new PlaneRotation(this.i, this.j, this.angle);
  }
}

/**
 * Ordered collection of plane rotation angles in R^N — the N-dimensional generalization of THREE.Euler.
 * Contains all C(N, 2) canonical coordinate planes (i < j), with customizable composition order.
 */
export class PlaneRotationSet {
  readonly dim: number;
  private readonly angles: Map<string, number> = new Map();
  private readonly order: [number, number][];

  constructor(dim: number, order?: [number, number][]) {
    assertValidDimension(dim);
    this.dim = dim;
    this.order = order ? order.map(([i, j]) => [i, j]) : planePairs(dim);
    for (const [i, j] of this.order) {
      this.angles.set(this.key(i, j), 0);
    }
  }

  private key(i: number, j: number): string {
    return `${i},${j}`;
  }

  getPlaneAngle(i: number, j: number): number {
    if (i === j) return 0;
    if (i < j) return this.angles.get(this.key(i, j)) ?? 0;
    return -(this.angles.get(this.key(j, i)) ?? 0);
  }

  setPlaneAngle(i: number, j: number, angle: number): this {
    if (i < 0 || j < 0 || i >= this.dim || j >= this.dim || i === j) {
      throw new RangeError(`Invalid rotation plane (${i}, ${j}) for ${this.dim}D`);
    }
    if (i < j) {
      this.angles.set(this.key(i, j), angle);
    } else {
      this.angles.set(this.key(j, i), -angle);
    }
    return this;
  }

  addPlaneAngle(i: number, j: number, delta: number): this {
    return this.setPlaneAngle(i, j, this.getPlaneAngle(i, j) + delta);
  }

  reset(): this {
    for (const key of this.angles.keys()) {
      this.angles.set(key, 0);
    }
    return this;
  }

  entries(): PlaneRotationEntry[] {
    return this.order.map(([i, j]) => ({
      i,
      j,
      angle: this.angles.get(this.key(i, j)) ?? 0
    }));
  }

  clone(): PlaneRotationSet {
    const copy = new PlaneRotationSet(this.dim, this.order);
    for (const [k, v] of this.angles) {
      copy.angles.set(k, v);
    }
    return copy;
  }
}
