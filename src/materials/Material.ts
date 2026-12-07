import { Color, ColorRepresentation } from '../math/Color.js';
import { generateId, generateUUID } from '../math/MathUtils.js';

export interface MaterialParameters {
  color?: ColorRepresentation;
  opacity?: number;
  transparent?: boolean;
  visible?: boolean;
  vertexColors?: boolean;
  depthTest?: boolean;
  depthWrite?: boolean;
  /**
   * When true, modulates color along a depth-cueing gradient driven by higher-dimensional
   * coordinates (x_3, x_4, ... for N >= 4, or z for N = 3) so ana/kata depth is visually readable.
   */
  depthCueing?: boolean;
  depthNearColor?: ColorRepresentation;
  depthFarColor?: ColorRepresentation;
  depthCueRange?: number;
  depthCueStrength?: number;
}

export class Material {
  readonly id: number = generateId();
  readonly uuid: string = generateUUID();
  type = 'Material';

  color: Color;
  opacity: number;
  transparent: boolean;
  visible: boolean;
  vertexColors: boolean;
  depthTest: boolean;
  depthWrite: boolean;

  depthCueing: boolean;
  depthNearColor: Color;
  depthFarColor: Color;
  depthCueRange: number;
  depthCueStrength: number;

  readonly isMaterial = true;

  constructor(params: MaterialParameters = {}) {
    this.color = new Color(params.color ?? 0x38bdf8);
    this.opacity = params.opacity ?? 1;
    this.transparent = params.transparent ?? this.opacity < 1;
    this.visible = params.visible ?? true;
    this.vertexColors = params.vertexColors ?? false;
    this.depthTest = params.depthTest ?? true;
    this.depthWrite = params.depthWrite ?? !this.transparent;

    this.depthCueing = params.depthCueing ?? false;
    this.depthNearColor = new Color(params.depthNearColor ?? 0xf59e0b); // warm amber (+w / ana)
    this.depthFarColor = new Color(params.depthFarColor ?? 0x06b6d4); // cool cyan (-w / kata)
    this.depthCueRange = params.depthCueRange ?? 1.5;
    this.depthCueStrength = params.depthCueStrength ?? 0.75;
  }

  clone(): this {
    const Ctor = this.constructor as new (p?: MaterialParameters) => this;
    return new Ctor({
      color: this.color.clone(),
      opacity: this.opacity,
      transparent: this.transparent,
      visible: this.visible,
      vertexColors: this.vertexColors,
      depthTest: this.depthTest,
      depthWrite: this.depthWrite,
      depthCueing: this.depthCueing,
      depthNearColor: this.depthNearColor.clone(),
      depthFarColor: this.depthFarColor.clone(),
      depthCueRange: this.depthCueRange,
      depthCueStrength: this.depthCueStrength
    });
  }
}

export interface MeshBasicMaterialParameters extends MaterialParameters {
  wireframe?: boolean;
}

export class MeshBasicMaterial extends Material {
  override type = 'MeshBasicMaterial';
  wireframe: boolean;
  readonly isMeshBasicMaterial = true;

  constructor(params: MeshBasicMaterialParameters = {}) {
    super(params);
    this.wireframe = params.wireframe ?? false;
  }
}

export type NDShadingMode = 'nd' | 'projected3d';

export interface MeshLambertMaterialParameters extends MaterialParameters {
  wireframe?: boolean;
  /**
   * 'nd' (default): true N-dimensional diffuse shading (explicit N-D normal if present,
   *                 otherwise tangent-orthogonal component ||L_perp|| in R^N).
   * 'projected3d':  3D shading computed on the 3D-projected triangle normal.
   */
  shadingMode?: NDShadingMode;
}

export class MeshLambertMaterial extends Material {
  override type = 'MeshLambertMaterial';
  wireframe: boolean;
  shadingMode: NDShadingMode;
  readonly isMeshLambertMaterial = true;

  constructor(params: MeshLambertMaterialParameters = {}) {
    super(params);
    this.wireframe = params.wireframe ?? false;
    this.shadingMode = params.shadingMode ?? 'nd';
  }
}

export interface LineBasicMaterialParameters extends MaterialParameters {
  linewidth?: number;
}

export class LineBasicMaterial extends Material {
  override type = 'LineBasicMaterial';
  linewidth: number;
  readonly isLineBasicMaterial = true;

  constructor(params: LineBasicMaterialParameters = {}) {
    super(params);
    this.linewidth = params.linewidth ?? 1.5;
  }
}

export interface PointsMaterialParameters extends MaterialParameters {
  size?: number;
  sizeAttenuation?: boolean;
}

export class PointsMaterial extends Material {
  override type = 'PointsMaterial';
  size: number;
  sizeAttenuation: boolean;
  readonly isPointsMaterial = true;

  constructor(params: PointsMaterialParameters = {}) {
    super(params);
    this.size = params.size ?? 5;
    this.sizeAttenuation = params.sizeAttenuation ?? true;
  }
}
