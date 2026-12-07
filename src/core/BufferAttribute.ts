import { VectorN } from '../math/VectorN.js';

export type TypedArray = Float32Array | Float64Array | Uint16Array | Uint32Array | Int32Array;

/**
 * Stores per-vertex data of arbitrary `itemSize` (e.g., itemSize = N for N-D positions or normals,
 * itemSize = 3 for RGB colors). Generalizes THREE.BufferAttribute.
 */
export class BufferAttribute {
  readonly array: TypedArray;
  readonly itemSize: number;
  readonly count: number;
  version = 0;

  constructor(array: TypedArray, itemSize: number) {
    if (!Number.isInteger(itemSize) || itemSize < 1) {
      throw new RangeError(`BufferAttribute itemSize must be >= 1, got ${itemSize}`);
    }
    if (array.length % itemSize !== 0) {
      throw new Error(
        `BufferAttribute array length (${array.length}) is not divisible by itemSize (${itemSize})`
      );
    }
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
  }

  set needsUpdate(value: boolean) {
    if (value) this.version++;
  }

  getComponent(vertexIndex: number, componentIndex: number): number {
    return this.array[vertexIndex * this.itemSize + componentIndex];
  }

  setComponent(vertexIndex: number, componentIndex: number, value: number): this {
    this.array[vertexIndex * this.itemSize + componentIndex] = value;
    return this;
  }

  getVector(vertexIndex: number, target?: VectorN): VectorN {
    const out = target ?? new VectorN(this.itemSize);
    const offset = vertexIndex * this.itemSize;
    for (let i = 0; i < this.itemSize; i++) {
      out.components[i] = this.array[offset + i];
    }
    return out;
  }

  setVector(vertexIndex: number, v: VectorN): this {
    const offset = vertexIndex * this.itemSize;
    const n = Math.min(this.itemSize, v.dim);
    for (let i = 0; i < n; i++) {
      this.array[offset + i] = v.components[i];
    }
    return this;
  }

  clone(): BufferAttribute {
    const Ctor = this.array.constructor as new (arr: TypedArray) => TypedArray;
    return new BufferAttribute(new Ctor(this.array), this.itemSize);
  }
}

export class Float32BufferAttribute extends BufferAttribute {
  constructor(array: ArrayLike<number>, itemSize: number) {
    super(Float32Array.from(array), itemSize);
  }
}

export class Float64BufferAttribute extends BufferAttribute {
  constructor(array: ArrayLike<number>, itemSize: number) {
    super(Float64Array.from(array), itemSize);
  }
}
