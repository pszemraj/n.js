import { describe, expect, it } from 'vitest';
import {
  AmbientLight,
  DirectionalLight,
  HypercubeGeometry,
  Hyperplane,
  HyperplaneSlicer,
  HypersphereGeometry,
  HypertorusGeometry,
  LineBasicMaterial,
  LineSegments,
  MatrixN,
  Mesh,
  MeshLambertMaterial,
  OrthographicCameraND,
  OrthoplexGeometry,
  PerspectiveCameraND,
  Points,
  PointsMaterial,
  RotorN,
  Scene,
  SimplexGeometry,
  VectorN,
  binomial,
  buildFrameRenderData
} from '../src/index.js';

describe('High-Dimensional Math (7D, 8D, 9D, 10D, 12D, 16D, 20D)', () => {
  it('supports RotorN across the Cl(N,0) boundary (7D, 8D) and SO(N) fallback (9D, 12D, 16D, 20D)', () => {
    for (const dim of [7, 8, 9, 12, 16, 20]) {
      const r1 = RotorN.fromPlaneAngle(dim, 0, dim - 1, 0.65);
      const r2 = RotorN.fromPlaneAngle(dim, 1, dim - 2, -0.82);
      const r3 = RotorN.fromPlaneAngle(dim, 2, 4, 0.51);
      const composed = r1.clone().multiply(r2).multiply(r3);

      expect(composed.usesGeometricAlgebra).toBe(dim <= 8);

      const v = VectorN.from(Array.from({ length: dim }, (_, i) => Math.sin(i + 1)));
      const seq = r1.rotateVector(r2.rotateVector(r3.rotateVector(v)));
      const direct = composed.rotateVector(v);

      expect(direct.length()).toBeCloseTo(v.length(), 9);
      expect(direct.equals(seq, 1e-9)).toBe(true);

      // Matrix round-trip
      const m = composed.toMatrix();
      expect(m.determinant()).toBeCloseTo(1, 8);
      const back = RotorN.fromMatrix(m);
      expect(back.rotateVector(v).equals(direct, 1e-8)).toBe(true);

      // Exact geodesic slerp: half-rotation applied twice equals full rotation
      const half = RotorN.identity(dim).slerp(composed, 0.5);
      const twice = half.clone().multiply(half);
      expect(twice.equals(composed, 1e-7)).toBe(true);
    }
  });

  it('constructs orthonormal right-handed lookAt and MatrixN invert in 8D, 10D, 12D, 16D', () => {
    for (const dim of [8, 10, 12, 16]) {
      const eye = VectorN.zero(dim);
      eye.setComponent(dim - 1, 5);
      eye.setComponent(0, 1.1);
      eye.setComponent(Math.floor(dim / 2), -0.7);
      const m = new MatrixN(dim).lookAt(eye, VectorN.zero(dim));

      const mtm = m.clone().transpose().multiply(m);
      expect(mtm.equals(MatrixN.identity(dim), 1e-9)).toBe(true);
      expect(m.determinant()).toBeCloseTo(1, 8);

      const inv = m.clone().invert();
      expect(m.clone().multiply(inv).equals(MatrixN.identity(dim), 1e-9)).toBe(true);
    }
  });
});

describe('High-Dimensional Geometries (7D through 20D)', () => {
  it('generates exact HypercubeGeometry in 7D, 8D, and 10D', () => {
    for (const dim of [7, 8, 10]) {
      const cube = new HypercubeGeometry(dim, { size: 2, includeFaces: dim <= 8, includeCells: dim <= 7 });
      expect(cube.vertexCount).toBe(1 << dim);
      expect(cube.edgeCount).toBe(dim * (1 << (dim - 1)));
      if (dim <= 8) {
        expect(cube.triangleCount).toBe(binomial(dim, 2) * (1 << (dim - 2)) * 2);
      }
    }
  });

  it('generates exact regular SimplexGeometry in 7D, 8D, 10D, 12D, 16D, and 20D', () => {
    for (const dim of [7, 8, 10, 12, 16, 20]) {
      const r = 1.5;
      const simplex = new SimplexGeometry(dim, r);
      expect(simplex.vertexCount).toBe(dim + 1);
      expect(simplex.edgeCount).toBe(binomial(dim + 1, 2));

      const pos = simplex.getAttribute('position')!;
      const expectedEdge = r * Math.sqrt((2 * (dim + 1)) / dim);
      const v0 = pos.getVector(0);
      const vLast = pos.getVector(dim);
      expect(v0.length()).toBeCloseTo(r, 4);
      expect(vLast.length()).toBeCloseTo(r, 4);
      expect(v0.distanceTo(vLast)).toBeCloseTo(expectedEdge, 4);
    }
  });

  it('generates exact OrthoplexGeometry in 7D, 8D, 10D, 12D, 16D, and 20D', () => {
    for (const dim of [7, 8, 10, 12, 16, 20]) {
      const ortho = new OrthoplexGeometry(dim, 1.4);
      expect(ortho.vertexCount).toBe(2 * dim);
      expect(ortho.edgeCount).toBe(2 * dim * (dim - 1));
    }
  });

  it('generates polynomial-size exact HypersphereGeometry in 6D, 7D, 8D, 10D, 12D, 16D, and 20D', () => {
    for (const dim of [6, 7, 8, 10, 12, 16, 20]) {
      const r = 1.3;
      const sphere = new HypersphereGeometry(dim, r);
      const pos = sphere.getAttribute('position')!;
      const norm = sphere.getAttribute('normal')!;

      expect(pos.count).toBeGreaterThan(0);
      expect(pos.count).toBeLessThan(10000); // Polynomial O(N^2), never exponential!
      expect(sphere.edgeCount).toBeGreaterThan(0);

      for (let i = 0; i < Math.min(pos.count, 100); i++) {
        const p = pos.getVector(i);
        const n = norm.getVector(i);
        expect(p.length()).toBeCloseTo(r, 4);
        expect(n.length()).toBeCloseTo(1, 4);
        expect(p.clone().normalize().dot(n)).toBeCloseTo(1, 4);
      }
    }
  });

  it('generates HypertorusGeometry cleanly in 7D, 8D, 10D, 12D, and 20D', () => {
    for (const dim of [7, 8, 10, 12, 20]) {
      const torus = new HypertorusGeometry(dim);
      expect(torus.vertexCount).toBeGreaterThan(100);
      expect(torus.edgeCount).toBeGreaterThan(200);
      expect(torus.triangleCount).toBeGreaterThan(200);
    }
  });
});

describe('High-Dimensional Projection, Slicing & Render Pipeline (7D–20D)', () => {
  it('projects and renders full scenes end-to-end in 7D, 8D, 10D, 12D, 16D, and 20D', () => {
    for (const dim of [7, 8, 10, 12, 16, 20]) {
      const scene = new Scene(dim, 0x0c1017);
      scene.add(new AmbientLight(dim, 0xffffff, 0.35));
      const light = new DirectionalLight(dim, 0xffffff, 0.8);
      light.position.setScalar(1);
      scene.add(light);

      const simplex = new SimplexGeometry(dim, 1.4);
      const mesh = new Mesh(
        simplex,
        new MeshLambertMaterial({ opacity: 0.2, transparent: true, depthCueing: true })
      );
      mesh.rotateOnPlane(0, dim - 1, 0.4);
      mesh.rotateOnPlane(1, dim - 2, 0.3);
      scene.add(mesh);
      scene.add(new LineSegments(simplex, new LineBasicMaterial({ depthCueing: true })));
      scene.add(new Points(simplex, new PointsMaterial({ size: 4 })));

      const stageDist = 3.6 + (dim - 3) * 0.55;
      const persp = new PerspectiveCameraND(dim, { fov: 50, aspect: 16 / 9, stageDistance: stageDist });
      persp.position.setComponent(dim - 1, stageDist + 1.2);
      persp.focusDistance = stageDist + 1.2;
      persp.lookAt(VectorN.zero(dim));

      const frame = buildFrameRenderData(scene, persp);
      expect(frame.points.length).toBe(simplex.vertexCount);
      expect(frame.lines.length).toBe(simplex.edgeCount);
      for (const p of frame.points) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
      }

      const ortho = new OrthographicCameraND(dim);
      ortho.position.setComponent(dim - 1, 5);
      ortho.lookAt(VectorN.zero(dim));
      const orthoFrame = buildFrameRenderData(scene, ortho);
      expect(orthoFrame.points.length).toBe(simplex.vertexCount);
    }
  });

  it('slices 7D and 8D polytopes down one dimension with HyperplaneSlicer', () => {
    const simplex8 = new SimplexGeometry(8, 1.5);
    const slice7 = HyperplaneSlicer.slice(simplex8, Hyperplane.axisAligned(8, 7, 0), {
      reduceDimension: true
    });
    expect(slice7.dim).toBe(7);
    expect(slice7.vertexCount).toBeGreaterThan(0);
    expect(slice7.triangleCount).toBeGreaterThan(0);

    const ortho7 = new OrthoplexGeometry(7, 1.4);
    const slice6 = HyperplaneSlicer.slice(ortho7, Hyperplane.axisAligned(7, 6, 0), {
      reduceDimension: true
    });
    expect(slice6.dim).toBe(6);
    expect(slice6.vertexCount).toBe(12); // Central 6-orthoplex has 2*6 = 12 vertices!
    expect(slice6.edgeCount).toBeGreaterThan(0);
  });
});
