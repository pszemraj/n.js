import { BoxN } from '../math/BoxN.js';
import { MatrixN } from '../math/MatrixN.js';
import { SphereN } from '../math/SphereN.js';
import { VectorN } from '../math/VectorN.js';
import { assertValidDimension, generateId, generateUUID } from '../math/MathUtils.js';
import { BufferAttribute } from './BufferAttribute.js';
import { EventDispatcher } from './EventDispatcher.js';

/**
 * Higher-dimensional simplicial cell storage (e.g. tetrahedra with simplexDim = 3
 * for boundary 3-cells of 4D polytopes, or 4-simplices with simplexDim = 4 for 5D polytopes).
 * Each cell occupies (simplexDim + 1) consecutive vertex indices.
 */
export interface SimplicialCells {
  readonly simplexDim: number;
  readonly indices: Uint32Array;
}

/**
 * Arbitrary-dimensional geometry representation (generalizing THREE.BufferGeometry).
 *
 * Stores:
 * - `position` attribute with itemSize === dim
 * - optional `normal` attribute (itemSize === dim) and `color` attribute (itemSize === 3)
 * - `edges`: 1-skeleton edge index pairs [a0, b0, a1, b1, ...]
 * - `index`: 2-skeleton triangulated face index triples [a0, b0, c0, ...]
 * - `cells`: optional k-simplex cells (k >= 3) for exact watertight hyperplane slicing
 */
export class BufferGeometry extends EventDispatcher {
  readonly id: number = generateId();
  readonly uuid: string = generateUUID();
  readonly dim: number;

  name = '';
  attributes: Record<string, BufferAttribute> = {};

  /** Triangulated 2-faces: triples of vertex indices. */
  index: Uint32Array | null = null;

  /** 1-skeleton edges: pairs of vertex indices. */
  edges: Uint32Array | null = null;

  /** Optional k-simplex cells (k >= 3) for higher-dimensional hyperplane slicing. */
  cells: SimplicialCells | null = null;

  boundingBox: BoxN | null = null;
  boundingSphere: SphereN | null = null;

  constructor(dim: number) {
    super();
    assertValidDimension(dim);
    this.dim = dim;
  }

  setAttribute(name: string, attribute: BufferAttribute): this {
    if (name === 'position' && attribute.itemSize !== this.dim) {
      throw new Error(
        `Position attribute itemSize (${attribute.itemSize}) must match geometry dimension (${this.dim})`
      );
    }
    this.attributes[name] = attribute;
    return this;
  }

  getAttribute(name: string): BufferAttribute | undefined {
    return this.attributes[name];
  }

  deleteAttribute(name: string): this {
    delete this.attributes[name];
    return this;
  }

  setIndex(indices: Uint32Array | number[] | null): this {
    if (indices === null) {
      this.index = null;
    } else {
      this.index = indices instanceof Uint32Array ? indices : Uint32Array.from(indices);
    }
    return this;
  }

  setEdges(edges: Uint32Array | number[] | null): this {
    if (edges === null) {
      this.edges = null;
    } else {
      this.edges = edges instanceof Uint32Array ? edges : Uint32Array.from(edges);
    }
    return this;
  }

  setCells(simplexDim: number, indices: Uint32Array | number[]): this {
    const stride = simplexDim + 1;
    const arr = indices instanceof Uint32Array ? indices : Uint32Array.from(indices);
    if (arr.length % stride !== 0) {
      throw new Error(
        `Simplicial cells array length (${arr.length}) must be divisible by simplexDim + 1 (${stride})`
      );
    }
    this.cells = { simplexDim, indices: arr };
    return this;
  }

  get vertexCount(): number {
    return this.attributes.position?.count ?? 0;
  }

  get edgeCount(): number {
    return this.edges ? this.edges.length / 2 : 0;
  }

  get triangleCount(): number {
    return this.index ? this.index.length / 3 : 0;
  }

  get cellCount(): number {
    return this.cells ? this.cells.indices.length / (this.cells.simplexDim + 1) : 0;
  }

  /**
   * Extracts deduplicated edges from triangulated faces if `edges` is not set.
   */
  computeEdgesFromFaces(): this {
    if (!this.index) return this;
    const seen = new Set<string>();
    const out: number[] = [];
    const idx = this.index;
    const addEdge = (a: number, b: number) => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = `${lo}:${hi}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(lo, hi);
      }
    };
    for (let i = 0; i + 2 < idx.length; i += 3) {
      addEdge(idx[i], idx[i + 1]);
      addEdge(idx[i + 1], idx[i + 2]);
      addEdge(idx[i + 2], idx[i]);
    }
    this.edges = Uint32Array.from(out);
    return this;
  }

  computeBoundingBox(): BoxN {
    if (!this.boundingBox) {
      this.boundingBox = new BoxN(this.dim);
    } else {
      this.boundingBox.makeEmpty();
    }
    const pos = this.attributes.position;
    if (pos) {
      this.boundingBox.expandByBuffer(pos.array);
    }
    return this.boundingBox;
  }

  computeBoundingSphere(): SphereN {
    if (!this.boundingSphere) {
      this.boundingSphere = new SphereN(this.dim);
    } else {
      this.boundingSphere.makeEmpty();
    }
    const pos = this.attributes.position;
    if (pos) {
      this.boundingSphere.setFromBuffer(pos.array);
    }
    return this.boundingSphere;
  }

  applyMatrixN(matrix: MatrixN): this {
    const pos = this.attributes.position;
    if (pos) {
      const v = new VectorN(this.dim);
      for (let i = 0; i < pos.count; i++) {
        pos.getVector(i, v);
        matrix.transformPoint(v, v);
        pos.setVector(i, v);
      }
      pos.needsUpdate = true;
    }

    const norm = this.attributes.normal;
    if (norm && norm.itemSize === this.dim) {
      const lin = matrix.size === this.dim ? matrix.clone() : matrix.extractLinear(this.dim);
      lin.invert().transpose();
      const n = new VectorN(this.dim);
      for (let i = 0; i < norm.count; i++) {
        norm.getVector(i, n);
        lin.transformDirection(n, n).normalize();
        norm.setVector(i, n);
      }
      norm.needsUpdate = true;
    }

    if (this.boundingBox) this.computeBoundingBox();
    if (this.boundingSphere) this.computeBoundingSphere();
    return this;
  }

  translate(offset: VectorN): this {
    const m = MatrixN.homogeneous(this.dim).makeTranslation(offset);
    return this.applyMatrixN(m);
  }

  scale(factors: VectorN): this {
    const m = MatrixN.homogeneous(this.dim).makeScale(factors);
    return this.applyMatrixN(m);
  }

  rotatePlane(i: number, j: number, angle: number): this {
    const m = MatrixN.homogeneous(this.dim).makeRotationPlane(i, j, angle);
    return this.applyMatrixN(m);
  }

  center(): this {
    const box = this.computeBoundingBox();
    if (!box.isEmpty()) {
      const c = box.getCenter().negate();
      this.translate(c);
    }
    return this;
  }

  clone(): BufferGeometry {
    const copy = new BufferGeometry(this.dim);
    copy.name = this.name;
    for (const [key, attr] of Object.entries(this.attributes)) {
      copy.attributes[key] = attr.clone();
    }
    if (this.index) copy.index = Uint32Array.from(this.index);
    if (this.edges) copy.edges = Uint32Array.from(this.edges);
    if (this.cells) {
      copy.cells = {
        simplexDim: this.cells.simplexDim,
        indices: Uint32Array.from(this.cells.indices)
      };
    }
    if (this.boundingBox) copy.boundingBox = this.boundingBox.clone();
    if (this.boundingSphere) copy.boundingSphere = this.boundingSphere.clone();
    return copy;
  }

  dispose(): void {
    this.dispatchEvent({ type: 'dispose' });
  }
}
