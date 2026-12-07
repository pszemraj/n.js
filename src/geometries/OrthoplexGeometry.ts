import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { assertValidDimension } from '../math/MathUtils.js';

/**
 * Regular N-dimensional cross-polytope (orthoplex, dual of the N-cube):
 *   2D: diamond (square), 3D: octahedron, 4D: 16-cell (hexadecachoron), 5D: 32-cell, ...
 *
 * Combinatorics:
 *   - 2N vertices: +/- radius * e_k
 *   - 2N(N-1) edges (all pairs from distinct axes)
 *   - 8 * C(N, 3) triangular 2-faces (for N >= 3; 2 triangles forming a diamond in 2D)
 *   - 16 * C(N, 4) tetrahedral 3-cells (for N >= 4)
 */
export class OrthoplexGeometry extends BufferGeometry {
  readonly radius: number;

  constructor(dim: number, radius = 1.45) {
    assertValidDimension(dim, 2);
    super(dim);
    this.radius = radius;

    const vertexCount = 2 * dim;
    const positions = new Float32Array(vertexCount * dim);
    for (let axis = 0; axis < dim; axis++) {
      positions[(2 * axis) * dim + axis] = radius;
      positions[(2 * axis + 1) * dim + axis] = -radius;
    }
    this.setAttribute('position', new Float32BufferAttribute(positions, dim));

    // Edges: all pairs of vertices on different axes
    const edges: number[] = [];
    for (let a = 0; a < dim; a++) {
      for (let b = a + 1; b < dim; b++) {
        const a0 = 2 * a;
        const a1 = 2 * a + 1;
        const b0 = 2 * b;
        const b1 = 2 * b + 1;
        edges.push(a0, b0, a0, b1, a1, b0, a1, b1);
      }
    }
    this.setEdges(edges);

    // 2-faces
    if (dim === 2) {
      // Diamond: (+x, +y, -x) and (-x, -y, +x)
      this.setIndex([0, 2, 1, 1, 3, 0]);
    } else if (dim <= 10) {
      const indices: number[] = [];
      for (let a = 0; a < dim; a++) {
        for (let b = a + 1; b < dim; b++) {
          for (let c = b + 1; c < dim; c++) {
            for (let sa = 0; sa < 2; sa++) {
              for (let sb = 0; sb < 2; sb++) {
                for (let sc = 0; sc < 2; sc++) {
                  indices.push(2 * a + sa, 2 * b + sb, 2 * c + sc);
                }
              }
            }
          }
        }
      }
      this.setIndex(indices);
    }

    // 3-cells (tetrahedra): for N >= 4 (exact 16 tetrahedral facets of 16-cell in 4D)
    if (dim >= 4 && dim <= 7) {
      const tets: number[] = [];
      for (let a = 0; a < dim; a++) {
        for (let b = a + 1; b < dim; b++) {
          for (let c = b + 1; c < dim; c++) {
            for (let d = c + 1; d < dim; d++) {
              for (let sa = 0; sa < 2; sa++) {
                for (let sb = 0; sb < 2; sb++) {
                  for (let sc = 0; sc < 2; sc++) {
                    for (let sd = 0; sd < 2; sd++) {
                      tets.push(2 * a + sa, 2 * b + sb, 2 * c + sc, 2 * d + sd);
                    }
                  }
                }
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
