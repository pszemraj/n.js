import { describe, expect, it, vi } from 'vitest';
import {
  AmbientLight,
  CanvasRenderer,
  DirectionalLight,
  Group,
  HypercubeGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  OrthographicCameraND,
  PerspectiveCameraND,
  Points,
  PointsMaterial,
  Scene,
  VectorN,
  buildFrameRenderData
} from '../src/index.js';

describe('Scene Graph & Cameras', () => {
  it('propagates world transforms through nested ObjectND hierarchy in 4D', () => {
    const scene = new Scene(4);
    const group = new Group(4);
    group.position.set(1, 0, 0, 2);
    group.rotateOnPlane(0, 3, Math.PI / 2); // e_0 -> e_3, e_3 -> -e_0

    const child = new Group(4);
    child.position.set(1, 0, 0, 0);
    group.add(child);
    scene.add(group);

    scene.updateMatrixWorld();
    const wp = child.getWorldPosition();
    // group.position + R(child.position) = (1,0,0,2) + (0,0,0,1) = (1,0,0,3)
    expect(wp.equals(VectorN.of(1, 0, 0, 3), 1e-10)).toBe(true);
  });

  it('projects 4D tesseract with closer +w cell larger than farther -w cell (Schlegel perspective)', () => {
    const cam = new PerspectiveCameraND(4, { fov: 50, aspect: 1, stageDistance: 3.4 });
    cam.position.set(0, 0, 0, 4);
    cam.lookAt(VectorN.zero(4));
    cam.updateMatrixWorld();

    const nearCorner = cam.projectWorldPoint(VectorN.of(1, 1, 0, 1));
    const farCorner = cam.projectWorldPoint(VectorN.of(1, 1, 0, -1));

    expect(nearCorner.clipped).toBe(false);
    expect(farCorner.clipped).toBe(false);
    expect(nearCorner.ndcX).toBeGreaterThan(farCorner.ndcX);
    expect(nearCorner.ndcY).toBeGreaterThan(farCorner.ndcY);
    expect(nearCorner.higherDepth).toBeGreaterThan(0);
    expect(farCorner.higherDepth).toBeLessThan(0);
  });

  it('preserves framing scale across 2D, 3D, 4D, 5D, and 6D cameras without exponential collapse', () => {
    for (const dim of [2, 3, 4, 5, 6]) {
      const cam = new PerspectiveCameraND(dim, { fov: 50, aspect: 1 });
      if (dim >= 3) {
        cam.position.setComponent(dim - 1, 4);
        cam.lookAt(VectorN.zero(dim));
      }
      cam.updateMatrixWorld();
      const corner = VectorN.zero(dim);
      corner.setComponent(0, 1);
      const proj = cam.projectWorldPoint(corner);
      expect(proj.clipped).toBe(false);
      // Unit x=1 point stays cleanly visible and well-framed in [0.25, 1.0] NDC
      expect(proj.ndcX).toBeGreaterThan(0.25);
      expect(proj.ndcX).toBeLessThan(1.0);
    }
  });

  it('supports OrthographicCameraND across arbitrary dimensions', () => {
    const cam = new OrthographicCameraND(5, { left: -2, right: 2, top: 2, bottom: -2 });
    cam.updateMatrixWorld();
    const p = cam.projectWorldPoint(VectorN.of(1, -1, 0.5, 0.25, -0.5));
    expect(p.ndcX).toBeCloseTo(0.5, 6);
    expect(p.ndcY).toBeCloseTo(-0.5, 6);
    expect(p.clipped).toBe(false);
  });
});

describe('Render Pipeline & CanvasRenderer', () => {
  it('extracts shaded triangles, depth-cued lines, and points for a 5D scene', () => {
    const scene = new Scene(5, 0x0b0f17);
    scene.add(new AmbientLight(5, 0xffffff, 0.3));
    const dl = new DirectionalLight(5, 0xffffff, 0.8);
    dl.position.set(1, 1, 1, 1, 1);
    scene.add(dl);

    const geom = new HypercubeGeometry(5, 2);
    scene.add(
      new Mesh(
        geom,
        new MeshLambertMaterial({
          color: 0x38bdf8,
          opacity: 0.3,
          transparent: true,
          depthCueing: true
        })
      )
    );
    scene.add(new LineSegments(geom, new LineBasicMaterial({ color: 0xffffff, depthCueing: true })));
    scene.add(new Points(geom, new PointsMaterial({ color: 0xf59e0b, size: 5 })));

    const camera = new PerspectiveCameraND(5, { fov: 50, aspect: 16 / 9 });
    camera.lookAt(VectorN.zero(5));

    const frame = buildFrameRenderData(scene, camera);
    expect(frame.triangles.length).toBe(geom.triangleCount);
    expect(frame.lines.length).toBe(geom.edgeCount);
    expect(frame.points.length).toBe(geom.vertexCount);
  });

  it('renders cleanly through CanvasRenderer with a 2D context', () => {
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round'
    };

    const mockCanvas = {
      width: 400,
      height: 300,
      style: { width: '', height: '' },
      getContext: vi.fn(() => mockCtx)
    } as unknown as HTMLCanvasElement;

    const renderer = new CanvasRenderer({ canvas: mockCanvas, pixelRatio: 1 });
    renderer.setSize(400, 300);

    const scene = new Scene(4, 0x0b0f17);
    const cube = new HypercubeGeometry(4, 2);
    scene.add(new Mesh(cube, new MeshLambertMaterial({ opacity: 0.25, transparent: true })));
    scene.add(new LineSegments(cube, new LineBasicMaterial({ depthCueing: true })));
    scene.add(new Points(cube, new PointsMaterial({ size: 4 })));

    const camera = new PerspectiveCameraND(4, { aspect: 400 / 300 });
    camera.lookAt(VectorN.zero(4));

    renderer.render(scene, camera);

    expect(mockCtx.fillRect).toHaveBeenCalledTimes(1);
    expect(mockCtx.fill).toHaveBeenCalled();
    expect(mockCtx.stroke).toHaveBeenCalled();
    expect(mockCtx.arc).toHaveBeenCalledTimes(16); // 16 vertices of tesseract
  });
});
