import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { assertValidDimension } from '../math/MathUtils.js';

/**
 * Regular N-dimensional simplex centered at the origin with given circumradius:
 *   2D: equilateral triangle, 3D: tetrahedron, 4D: 5-cell (pentachoron), 5D: hexateron, ...
 *
 * Combinatorics:
 *   - N + 1 vertices (all equidistant, all at exact distance `radius` from origin)
 *   - C(N + 1, 2) edges
 *   - C(N + 1, 3) triangular 2-faces
 *   - C(N + 1, 4) tetrahedral 3-cells (for N >= 3)
 */
export class SimplexGeometry extends BufferGeometry {
  readonly radius: number;

  constructor(dim: number, radius = 1.45) {
    assertValidDimension(dim, 2);
    super(dim);
    this.radius = radius;

    const vertexCount = dim + 1;
    // Exact Cholesky construction of N+1 unit vectors with pairwise dot product = -1/N
    const coords: Float64Array[] = Array.from({ length: vertexCount }, () => new Float64Array(dim));
    const targetDot = -1 / dim;

    for (let a = 0; a < dim; a++) {
      let sumSq = 0;
      for (let c = 0; c < a; c++) {
        let dot = 0;
        for (let p = 0; p < c; p++) {
          dot += coords[a][p] * coords[c][p];
        }
        const val = (targetDot - dot) / coords[c][c];
        coords[a][c] = val;
        sumSq += val * val;
      }
      coords[a][a] = Math.sqrt(Math.max(0, 1 - sumSq));
    }

    // Last vertex = -sum of the first N vertices
    for (let c = 0; c < dim; c++) {
      let sum = 0;
      for (let a = 0; a < dim; a++) sum += coords[a][c];
      coords[dim][c] = -sum;
    }

    const positions = new Float32Array(vertexCount * dim);
    for (let v = 0; v < vertexCount; v++) {
      for (let c = 0; c < dim; c++) {
        positions[v * dim + c] = coords[v][c] * radius;
      }
    }
    this.setAttribute('position', new Float32BufferAttribute(positions, dim));

    // Edges: all pairs
    const edges: number[] = [];
    for (let a = 0; a < vertexCount; a++) {
      for (let b = a + 1; b < vertexCount; b++) {
        edges.push(a, b);
      }
    }
    this.setEdges(edges);

    // 2-faces: all triples (cap default at dim <= 16 to avoid O(N^3) blowup in very high dims)
    if (vertexCount >= 3 && dim <= 16) {
      const indices: number[] = [];
      for (let a = 0; a < vertexCount; a++) {
        for (let b = a + 1; b < vertexCount; b++) {
          for (let c = b + 1; c < vertexCount; c++) {
            indices.push(a, b, c);
          }
        }
      }
      this.setIndex(indices);
    }

    // 3-cells (tetrahedra): all 4-tuples (for hyperplane slicing)
    if (dim >= 3 && dim <= 10) {
      const tets: number[] = [];
      for (let a = 0; a < vertexCount; a++) {
        for (let b = a + 1; b < vertexCount; b++) {
          for (let c = b + 1; c < vertexCount; c++) {
            for (let d = c + 1; d < vertexCount; d++) {
              tets.push(a, b, c, d);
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
