// Math
export {
  DEG2RAD,
  RAD2DEG,
  EPSILON,
  clamp,
  lerp,
  inverseLerp,
  smoothstep,
  degToRad,
  radToDeg,
  binomial,
  planePairs,
  axisName,
  planeName,
  assertValidDimension,
  assertSameDimension,
  generateId,
  generateUUID
} from './math/MathUtils.js';
export { Color } from './math/Color.js';
export type { ColorRepresentation } from './math/Color.js';
export { VectorN } from './math/VectorN.js';
export { MatrixN } from './math/MatrixN.js';
export type { SymmetricEigenResult } from './math/MatrixN.js';
export { PlaneRotation, PlaneRotationSet } from './math/PlaneRotation.js';
export type { PlaneRotationEntry } from './math/PlaneRotation.js';
export { RotorN, MAX_GA_DIM } from './math/RotorN.js';
export { Hyperplane } from './math/Hyperplane.js';
export { BoxN } from './math/BoxN.js';
export { SphereN } from './math/SphereN.js';

// Core & Scene Graph
export { EventDispatcher } from './core/EventDispatcher.js';
export type { BaseEvent, EventListener } from './core/EventDispatcher.js';
export {
  BufferAttribute,
  Float32BufferAttribute,
  Float64BufferAttribute
} from './core/BufferAttribute.js';
export type { TypedArray } from './core/BufferAttribute.js';
export { BufferGeometry } from './core/BufferGeometry.js';
export type { SimplicialCells } from './core/BufferGeometry.js';
export { ObjectND } from './core/ObjectND.js';

// Scenes, Lights, Materials, Objects
export { Scene } from './scenes/Scene.js';
export { Light, AmbientLight, DirectionalLight } from './lights/Light.js';
export {
  Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  LineBasicMaterial,
  PointsMaterial
} from './materials/Material.js';
export type {
  MaterialParameters,
  MeshBasicMaterialParameters,
  MeshLambertMaterialParameters,
  NDShadingMode,
  LineBasicMaterialParameters,
  PointsMaterialParameters
} from './materials/Material.js';
export { Group, Mesh, LineSegments, Points } from './objects/Objects.js';

// Cameras
export {
  CameraND,
  PerspectiveCameraND,
  OrthographicCameraND
} from './cameras/CameraND.js';
export type {
  ProjectedPoint,
  PerspectiveCameraOptions,
  OrthographicCameraOptions
} from './cameras/CameraND.js';

// Geometries & Helpers
export { HypercubeGeometry } from './geometries/HypercubeGeometry.js';
export type { HypercubeOptions } from './geometries/HypercubeGeometry.js';
export { SimplexGeometry } from './geometries/SimplexGeometry.js';
export { OrthoplexGeometry } from './geometries/OrthoplexGeometry.js';
export { HypersphereGeometry } from './geometries/HypersphereGeometry.js';
export type { HypersphereOptions } from './geometries/HypersphereGeometry.js';
export { HypertorusGeometry } from './geometries/HypertorusGeometry.js';
export type { HypertorusOptions } from './geometries/HypertorusGeometry.js';
export {
  AxesGeometry,
  AxesHelper,
  GridGeometry,
  getAxisColor
} from './geometries/AxesAndGrid.js';

// Hyperplane Slicing
export { HyperplaneSlicer } from './slicing/HyperplaneSlicer.js';
export type { SliceOptions } from './slicing/HyperplaneSlicer.js';

// Renderers & Controls
export {
  buildFrameRenderData,
  resolveClearColor
} from './renderers/RenderPipeline.js';
export type {
  RendererND,
  RendererParameters,
  FrameRenderData,
  RenderTriangle,
  RenderLine,
  RenderPoint
} from './renderers/RenderPipeline.js';
export { CanvasRenderer } from './renderers/CanvasRenderer.js';
export { WebGLRenderer } from './renderers/WebGLRenderer.js';
export { OrbitControlsND } from './controls/OrbitControlsND.js';
export type { OrbitControlsNDOptions } from './controls/OrbitControlsND.js';
