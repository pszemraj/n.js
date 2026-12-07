import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { assertValidDimension } from '../math/MathUtils.js';

export interface HypercubeOptions {
  /** Edge length of the hypercube (default 2, spanning [-1, 1]^N). */
  size?: number;
  /** Generate triangulated 2-faces (default true for dim <= 10). */
  includeFaces?: boolean;
  /** Generate 3-simplex (tetrahedral) decompositions of 3-cells for slicing (default true for 3 <= dim <= 7). */
  includeCells?: boolean;
}

/**
 * 5-tetrahedra decomposition of a 3-cube whose 8 corners are indexed 0..7 by bits (b0, b1, b2).
 * Exact, non-overlapping partition: 4 corner tetrahedra + 1 central regular tetrahedron.
 */
const CUBE_5_TETRAHEDRA: readonly [number, number, number, number][] = [
  [1, 0, 3, 5],
  [2, 0, 3, 6],
  [4, 0, 5, 6],
  [7, 3, 5, 6],
  [0, 3, 5, 6]
];

/**
 * N-dimensional hypercube (measure polytope):
 *   2D: square, 3D: cube, 4D: tesseract, 5D: penteract, 6D: hexeract, ...
 *
 * Combinatorics:
 *   - 2^N vertices
 *   - N * 2^(N-1) edges
 *   - C(N, 2) * 2^(N-2) square 2-faces (triangulated into 2 triangles each)
 *   - C(N, 3) * 2^(N-3) cubic 3-cells (each decomposed into 5 tetrahedra for exact hyperplane slicing)
 */
export class HypercubeGeometry extends BufferGeometry {
  readonly size: number;

  constructor(dim: number, sizeOrOptions: number | HypercubeOptions = 2) {
    assertValidDimension(dim, 2);
    super(dim);

    const opts: HypercubeOptions =
      typeof sizeOrOptions === 'number' ? { size: sizeOrOptions } : sizeOrOptions;
    this.size = opts.size ?? 2;
    const includeFaces = opts.includeFaces ?? dim <= 10;
    const includeCells = opts.includeCells ?? (dim >= 3 && dim <= 7);

    if (dim > 16) {
      throw new RangeError(`HypercubeGeometry has 2^N vertices; dim=${dim} exceeds safe limit 16`);
    }

    const half = this.size * 0.5;
    const vertexCount = 1 << dim;
    const positions = new Float32Array(vertexCount * dim);

    for (let v = 0; v < vertexCount; v++) {
      const offset = v * dim;
      for (let axis = 0; axis < dim; axis++) {
        positions[offset + axis] = (v & (1 << axis)) !== 0 ? half : -half;
      }
    }
    this.setAttribute('position', new Float32BufferAttribute(positions, dim));

    // Edges: connect v to v ^ (1 << axis) when bit `axis` is 0
    const edges: number[] = [];
    for (let v = 0; v < vertexCount; v++) {
      for (let axis = 0; axis < dim; axis++) {
        if ((v & (1 << axis)) === 0) {
          edges.push(v, v | (1 << axis));
        }
      }
    }
    this.setEdges(edges);

    // 2-faces (squares -> 2 triangles each)
    if (includeFaces) {
      const indices: number[] = [];
      for (let i = 0; i < dim; i++) {
        const bitI = 1 << i;
        for (let j = i + 1; j < dim; j++) {
          const bitJ = 1 << j;
          for (let base = 0; base < vertexCount; base++) {
            if ((base & bitI) !== 0 || (base & bitJ) !== 0) continue;
            const v00 = base;
            const v10 = base | bitI;
            const v11 = base | bitI | bitJ;
            const v01 = base | bitJ;
            indices.push(v00, v10, v11, v00, v11, v01);
          }
        }
      }
      this.setIndex(indices);
    }

    // 3-cells (cubes -> 5 tetrahedra each) for watertight 4D+ hyperplane slicing
    if (includeCells && dim >= 3) {
      const tets: number[] = [];
      for (let i = 0; i < dim; i++) {
        const bitI = 1 << i;
        for (let j = i + 1; j < dim; j++) {
          const bitJ = 1 << j;
          for (let k = j + 1; k < dim; k++) {
            const bitK = 1 << k;
            for (let base = 0; base < vertexCount; base++) {
              if ((base & bitI) !== 0 || (base & bitJ) !== 0 || (base & bitK) !== 0) continue;
              const corners = [
                base,
                base | bitI,
                base | bitJ,
                base | bitI | bitJ,
                base | bitK,
                base | bitI | bitK,
                base | bitJ | bitK,
                base | bitI | bitJ | bitK
              ];
              for (const [a, b, c, d] of CUBE_5_TETRAHEDRA) {
                tets.push(corners[a], corners[b], corners[c], corners[d]);
              }
            }
          }
        }
      }
      this.setCells(3, tets);
    }

    this.computeBoundingBox();
    this.computeBoundingSphere();
  }
}
