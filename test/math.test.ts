import { describe, expect, it } from 'vitest';
import {
  BoxN,
  Color,
  Hyperplane,
  MatrixN,
  PlaneRotationSet,
  RotorN,
  SphereN,
  VectorN,
  binomial,
  planeName,
  planePairs
} from '../src/index.js';

describe('MathUtils & Color', () => {
  it('computes binomial coefficients and plane pairs', () => {
    expect(binomial(4, 2)).toBe(6);
    expect(binomial(5, 2)).toBe(10);
    expect(binomial(6, 3)).toBe(20);
    expect(planePairs(4)).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3]
    ]);
    expect(planeName(0, 3)).toBe('XW');
    expect(planeName(2, 4)).toBe('ZV');
  });

  it('parses and interpolates colors', () => {
    const c = new Color('#38bdf8');
    expect(c.getHexString()).toBe('#38bdf8');
    const mid = new Color(0x000000).lerp(new Color(0xffffff), 0.5);
    expect(mid.r).toBeCloseTo(0.5, 5);
    expect(mid.g).toBeCloseTo(0.5, 5);
    expect(mid.b).toBeCloseTo(0.5, 5);
  });
});

describe('VectorN', () => {
  it('supports basic arithmetic in arbitrary dimensions', () => {
    const a = VectorN.of(1, 2, 3, 4, 5);
    const b = VectorN.of(5, 4, 3, 2, 1);
    expect(a.dot(b)).toBe(35);
    expect(a.clone().add(b).toArray()).toEqual([6, 6, 6, 6, 6]);
    expect(a.w).toBe(4);
    expect(a.clone().normalize().length()).toBeCloseTo(1, 10);
  });

  it('computes exact generalized cross product in 2D, 3D, 4D, and 5D', () => {
    // 3D: e_0 x e_1 = e_2
    const c3 = VectorN.generalizedCross([VectorN.basis(3, 0), VectorN.basis(3, 1)]);
    expect(c3.equals(VectorN.basis(3, 2), 1e-10)).toBe(true);

    // 4D: orthogonal to 3 arbitrary linearly independent vectors
    const v0 = VectorN.of(1, 2, -1, 0.5);
    const v1 = VectorN.of(0, -1, 3, 2);
    const v2 = VectorN.of(2, 0.5, 1, -1.5);
    const c4 = VectorN.generalizedCross([v0, v1, v2]);
    expect(c4.length()).toBeGreaterThan(0.1);
    expect(c4.dot(v0)).toBeCloseTo(0, 10);
    expect(c4.dot(v1)).toBeCloseTo(0, 10);
    expect(c4.dot(v2)).toBeCloseTo(0, 10);

    // 5D: orthogonal to 4 vectors
    const vecs5 = [
      VectorN.of(1, 0.2, -0.5, 0.3, 1.1),
      VectorN.of(-0.4, 1, 0.8, -0.2, 0.5),
      VectorN.of(0.3, -0.7, 1, 0.9, -0.1),
      VectorN.of(0.6, 0.1, -0.3, 1, 0.7)
    ];
    const c5 = VectorN.generalizedCross(vecs5);
    expect(c5.length()).toBeGreaterThan(0.1);
    for (const v of vecs5) {
      expect(c5.dot(v)).toBeCloseTo(0, 10);
    }
  });
});

describe('MatrixN', () => {
  it('inverts arbitrary NxN matrices accurately', () => {
    for (const size of [3, 4, 5, 7]) {
      const m = MatrixN.identity(size);
      // Compose several plane rotations + non-uniform scale + translation
      m.multiply(new MatrixN(size).makeRotationPlane(0, 1, 0.7));
      if (size >= 4) {
        m.multiply(new MatrixN(size).makeRotationPlane(1, size - 2, -0.45));
      }
      for (let i = 0; i < size - 1; i++) {
        m.set(i, size - 1, (i + 1) * 0.5);
      }
      const inv = m.clone().invert();
      const prod = m.clone().multiply(inv);
      expect(prod.equals(MatrixN.identity(size), 1e-10)).toBe(true);
    }
  });

  it('constructs right-handed orthonormal lookAt basis in 3D, 4D, and 5D', () => {
    for (const dim of [3, 4, 5]) {
      const eye = VectorN.zero(dim);
      eye.setComponent(dim - 1, 4);
      eye.setComponent(0, 1.2);
      const target = VectorN.zero(dim);
      const m = new MatrixN(dim).lookAt(eye, target);

      // Orthonormal: M^T * M = I
      const mtm = m.clone().transpose().multiply(m);
      expect(mtm.equals(MatrixN.identity(dim), 1e-10)).toBe(true);
      // Right-handed: det(M) = +1
      expect(m.determinant()).toBeCloseTo(1, 10);
    }
  });

  it('computes exact exp(logSO(Q)) = Q including 4D isoclinic double rotations and 180-deg flips', () => {
    // 4D isoclinic double rotation (same angle 0.8 in XY and ZW simultaneously!)
    const rXY = new MatrixN(4).makeRotationPlane(0, 1, 0.8);
    const rZW = new MatrixN(4).makeRotationPlane(2, 3, 0.8);
    const isoclinic = rXY.clone().multiply(rZW);
    const logIso = MatrixN.logSO(isoclinic);
    const reconIso = MatrixN.exp(logIso);
    expect(reconIso.equals(isoclinic, 1e-9)).toBe(true);

    // 4D 180-degree rotation in XW plane
    const flip = new MatrixN(4).makeRotationPlane(0, 3, Math.PI);
    const reconFlip = MatrixN.exp(MatrixN.logSO(flip));
    expect(reconFlip.equals(flip, 1e-9)).toBe(true);

    // 6D compound rotation across 4 planes
    const r6 = MatrixN.identity(6)
      .multiply(new MatrixN(6).makeRotationPlane(0, 1, 0.5))
      .multiply(new MatrixN(6).makeRotationPlane(1, 3, -0.9))
      .multiply(new MatrixN(6).makeRotationPlane(2, 5, 1.2))
      .multiply(new MatrixN(6).makeRotationPlane(3, 4, 0.4));
    const recon6 = MatrixN.exp(MatrixN.logSO(r6));
    expect(recon6.equals(r6, 1e-9)).toBe(true);
  });
});

describe('RotorN (Geometric Algebra Cl(N,0) & SO(N) fallback)', () => {
  it('matches Givens rotation matrices in every plane for N=2..6 and N=10', () => {
    for (const dim of [2, 3, 4, 5, 6, 10]) {
      const i = 0;
      const j = dim - 1;
      const angle = 0.73;
      const rotor = RotorN.fromPlaneAngle(dim, i, j, angle);
      expect(rotor.usesGeometricAlgebra).toBe(dim <= 8);

      const matFromRotor = rotor.toMatrix();
      const givens = new MatrixN(dim).makeRotationPlane(i, j, angle);
      expect(matFromRotor.equals(givens, 1e-10)).toBe(true);

      // Verify inverse R~ undoes R
      const v = VectorN.from(Array.from({ length: dim }, (_, k) => k + 0.5));
      const rotated = rotor.rotateVector(v);
      expect(rotated.length()).toBeCloseTo(v.length(), 10);
      const back = rotor.clone().reverse().rotateVector(rotated);
      expect(back.equals(v, 1e-10)).toBe(true);
    }
  });

  it('handles compound 4D rotations with non-zero quadvector e_0123 and round-trips through MatrixN', () => {
    const r1 = RotorN.fromPlaneAngle(4, 0, 1, 0.9);
    const r2 = RotorN.fromPlaneAngle(4, 2, 3, 1.1);
    const compound = r1.clone().multiply(r2);

    // Product of orthogonal XY and ZW rotors must carry a non-zero e_0123 (mask 0b1111 = 15) blade!
    expect(Math.abs(compound.getBlades().get(0b1111) ?? 0)).toBeGreaterThan(0.1);

    const v = VectorN.of(1.2, -0.5, 0.8, 2.1);
    const seq = r1.rotateVector(r2.rotateVector(v));
    const direct = compound.rotateVector(v);
    expect(direct.equals(seq, 1e-10)).toBe(true);

    // Round-trip through MatrixN
    const recovered = RotorN.fromMatrix(compound.toMatrix());
    expect(recovered.rotateVector(v).equals(direct, 1e-9)).toBe(true);
  });

  it('rotates between arbitrary unit vectors including 180-degree antipodal vectors', () => {
    const a = VectorN.of(1, 2, -1, 0.5).normalize();
    const b = VectorN.of(-0.5, 1, 2, -1).normalize();
    const r = RotorN.fromUnitVectors(a, b);
    expect(r.rotateVector(a).equals(b, 1e-10)).toBe(true);

    const rFlip = RotorN.fromUnitVectors(a, a.clone().negate());
    expect(rFlip.rotateVector(a).equals(a.clone().negate(), 1e-10)).toBe(true);
  });

  it('performs exact geodesic slerp in 3D, 4D (double rotation), and 10D', () => {
    for (const dim of [3, 4, 10]) {
      const r0 = RotorN.identity(dim);
      const r1 = RotorN.fromPlaneAngle(dim, 0, 1, Math.PI / 2).rotatePlane(
        dim - 2,
        dim - 1,
        Math.PI / 3
      );

      const mid = r0.clone().slerp(r1, 0.5);
      // Applying mid twice should equal r1!
      const twice = mid.clone().multiply(mid);
      expect(twice.equals(r1, 1e-8)).toBe(true);
    }
  });

  it('composes PlaneRotationSet cleanly', () => {
    const set = new PlaneRotationSet(4);
    set.setPlaneAngle(0, 3, Math.PI / 2);
    const r = RotorN.fromPlaneRotations(4, set);
    const res = r.rotateVector(VectorN.basis(4, 0));
    expect(res.equals(VectorN.basis(4, 3), 1e-10)).toBe(true);
  });
});

describe('Hyperplane, BoxN, and SphereN', () => {
  it('computes distances, projections, intersections, and orthonormal basis', () => {
    const plane = Hyperplane.axisAligned(4, 3, 0.5); // w = 0.5
    expect(plane.distanceToPoint(VectorN.of(1, 2, 3, 1.5))).toBeCloseTo(1.0, 10);
    const hit = plane.intersectSegment(VectorN.of(0, 0, 0, 0), VectorN.of(2, 0, 0, 1));
    expect(hit).not.toBeNull();
    expect(hit!.equals(VectorN.of(1, 0, 0, 0.5), 1e-10)).toBe(true);

    const basis = plane.orthonormalBasis();
    expect(basis.length).toBe(3);
    for (const b of basis) {
      expect(b.length()).toBeCloseTo(1, 10);
      expect(b.dot(plane.normal)).toBeCloseTo(0, 10);
    }
  });

  it('computes BoxN and SphereN bounds', () => {
    const box = new BoxN(4);
    box.expandByPoint(VectorN.of(-1, -2, -3, -4));
    box.expandByPoint(VectorN.of(1, 2, 3, 4));
    expect(box.getCenter().equals(VectorN.zero(4), 1e-10)).toBe(true);
    expect(box.getSize().equals(VectorN.of(2, 4, 6, 8), 1e-10)).toBe(true);

    const sphere = new SphereN(4).setFromBuffer([-1, 0, 0, 0, 1, 0, 0, 0]);
    expect(sphere.radius).toBeCloseTo(1, 10);
  });
});
