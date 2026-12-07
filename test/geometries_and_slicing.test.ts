import { describe, expect, it } from 'vitest';
import {
  HypercubeGeometry,
  Hyperplane,
  HyperplaneSlicer,
  HypersphereGeometry,
  HypertorusGeometry,
  MatrixN,
  OrthoplexGeometry,
  RotorN,
  SimplexGeometry,
  VectorN,
  binomial
} from '../src/index.js';

describe('N-D Geometries', () => {
  it('generates exact N-cube combinatorics for N=2..6', () => {
    for (let dim = 2; dim <= 6; dim++) {
      const cube = new HypercubeGeometry(dim, 2);
      expect(cube.vertexCount).toBe(1 << dim);
      expect(cube.edgeCount).toBe(dim * (1 << (dim - 1)));
      expect(cube.triangleCount).toBe(binomial(dim, 2) * (1 << (dim - 2)) * 2);
      if (dim >= 3) {
        expect(cube.cellCount).toBe(binomial(dim, 3) * (1 << (dim - 3)) * 5);
      }
    }
  });

  it('generates exact regular N-simplex with equal edge lengths and centered origin for N=2..8', () => {
    for (const dim of [2, 3, 4, 5, 6, 8]) {
      const radius = 1.5;
      const simplex = new SimplexGeometry(dim, radius);
      expect(simplex.vertexCount).toBe(dim + 1);
      expect(simplex.edgeCount).toBe(binomial(dim + 1, 2));

      const pos = simplex.getAttribute('position')!;
      const verts: VectorN[] = [];
      const centroid = VectorN.zero(dim);
      for (let i = 0; i < simplex.vertexCount; i++) {
        const v = pos.getVector(i);
        expect(v.length()).toBeCloseTo(radius, 5);
        centroid.add(v);
        verts.push(v);
      }
      expect(centroid.length()).toBeLessThan(1e-5);

      // Every pairwise distance must equal radius * sqrt(2*(dim+1)/dim)
      const expectedEdge = radius * Math.sqrt((2 * (dim + 1)) / dim);
      for (let i = 0; i < verts.length; i++) {
        for (let j = i + 1; j < verts.length; j++) {
          expect(verts[i].distanceTo(verts[j])).toBeCloseTo(expectedEdge, 5);
        }
      }
    }
  });

  it('generates exact N-orthoplex (octahedron in 3D, 16-cell in 4D, 32-cell in 5D)', () => {
    const oct = new OrthoplexGeometry(3, 1);
    expect(oct.vertexCount).toBe(6);
    expect(oct.edgeCount).toBe(12);
    expect(oct.triangleCount).toBe(8);

    const cell16 = new OrthoplexGeometry(4, 1);
    expect(cell16.vertexCount).toBe(8);
    expect(cell16.edgeCount).toBe(24);
    expect(cell16.triangleCount).toBe(32);
    expect(cell16.cellCount).toBe(16);

    const cell32 = new OrthoplexGeometry(5, 1);
    expect(cell32.vertexCount).toBe(10);
    expect(cell32.edgeCount).toBe(40);
    expect(cell32.triangleCount).toBe(80);
    expect(cell32.cellCount).toBe(80);
  });

  it('generates parametric hypersphere S^(N-1) with exact radius and analytical unit normals', () => {
    for (const dim of [2, 3, 4, 5]) {
      const r = 1.3;
      const sphere = new HypersphereGeometry(dim, r);
      const pos = sphere.getAttribute('position')!;
      const norm = sphere.getAttribute('normal')!;
      expect(pos.count).toBeGreaterThan(0);
      for (let i = 0; i < pos.count; i++) {
        const p = pos.getVector(i);
        const n = norm.getVector(i);
        expect(p.length()).toBeCloseTo(r, 4);
        expect(n.length()).toBeCloseTo(1, 4);
        expect(p.clone().normalize().dot(n)).toBeCloseTo(1, 4);
      }
    }
  });

  it('generates exact 4D Clifford torus lying on S^1(R) x S^1(r)', () => {
    const R = 1.1;
    const r = 0.7;
    const torus = new HypertorusGeometry(4, { majorRadius: R, minorRadius: r });
    const pos = torus.getAttribute('position')!;
    for (let i = 0; i < pos.count; i++) {
      const p = pos.getVector(i);
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(R, 4);
      expect(Math.hypot(p.z, p.w)).toBeCloseTo(r, 4);
    }
  });
});

describe('HyperplaneSlicer', () => {
  it('slices a 4D 16-cell at w = 0 into the exact central 3D octahedron (6 verts, 8 tris, 12 edges)', () => {
    const cell16 = new OrthoplexGeometry(4, 1.5);
    const plane = Hyperplane.axisAligned(4, 3, 0);
    const sliced = HyperplaneSlicer.slice(cell16, plane, { reduceDimension: true });

    expect(sliced.dim).toBe(3);
    expect(sliced.vertexCount).toBe(6);
    expect(sliced.triangleCount).toBe(8);
    expect(sliced.edgeCount).toBe(12);
  });

  it('slices a 4D tesseract cleanly at w = 0 and when rotated in XW/YW/ZW', () => {
    const tesseract = new HypercubeGeometry(4, 2);
    const plane = Hyperplane.axisAligned(4, 3, 0);

    // Axis-aligned slice at w = 0 -> 3D cube boundary lying strictly on w = 0
    const slice0 = HyperplaneSlicer.slice(tesseract, plane);
    expect(slice0.dim).toBe(4);
    expect(slice0.triangleCount).toBeGreaterThanOrEqual(12);
    const pos0 = slice0.getAttribute('position')!;
    for (let i = 0; i < pos0.count; i++) {
      expect(pos0.getComponent(i, 3)).toBeCloseTo(0, 5);
    }

    // Diagonal rotation: slicing produces a valid non-empty 3D polyhedral surface
    const rot = RotorN.fromPlaneAngle(4, 0, 3, Math.PI / 4)
      .rotatePlane(1, 3, Math.PI / 5)
      .rotatePlane(2, 3, Math.PI / 6);
    const wm = MatrixN.homogeneous(4).compose(VectorN.zero(4), rot, VectorN.ones(4));
    const sliceRot = HyperplaneSlicer.slice(tesseract, plane, {
      worldMatrix: wm,
      reduceDimension: true
    });
    expect(sliceRot.dim).toBe(3);
    expect(sliceRot.vertexCount).toBeGreaterThanOrEqual(4);
    expect(sliceRot.triangleCount).toBeGreaterThanOrEqual(4);
    expect(sliceRot.edgeCount).toBeGreaterThanOrEqual(6);

    // Slice outside the polytope returns empty geometry
    const miss = HyperplaneSlicer.slice(tesseract, Hyperplane.axisAligned(4, 3, 5));
    expect(miss.vertexCount).toBe(0);
    expect(miss.triangleCount).toBe(0);
  });

  it('slices triangle-only geometry (3D sphere) into a 2D circular contour', () => {
    const sphere = new HypersphereGeometry(3, 1);
    const slice = HyperplaneSlicer.slice(sphere, Hyperplane.axisAligned(3, 2, 0), {
      reduceDimension: true
    });
    expect(slice.dim).toBe(2);
    expect(slice.vertexCount).toBeGreaterThan(8);
    expect(slice.edgeCount).toBeGreaterThan(8);
    const pos = slice.getAttribute('position')!;
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getVector(i).length()).toBeCloseTo(1, 2);
    }
  });
});
