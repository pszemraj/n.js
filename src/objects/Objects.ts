import { BufferGeometry } from '../core/BufferGeometry.js';
import { ObjectND } from '../core/ObjectND.js';
import {
  LineBasicMaterial,
  Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PointsMaterial
} from '../materials/Material.js';

export class Group extends ObjectND {
  override type = 'Group';
  readonly isGroup = true;
}

export class Mesh extends ObjectND {
  override type = 'Mesh';
  geometry: BufferGeometry;
  material: MeshBasicMaterial | MeshLambertMaterial | Material;
  readonly isMesh = true;

  constructor(
    geometry: BufferGeometry,
    material: MeshBasicMaterial | MeshLambertMaterial | Material = new MeshLambertMaterial()
  ) {
    super(geometry.dim);
    this.geometry = geometry;
    this.material = material;
  }
}

export class LineSegments extends ObjectND {
  override type = 'LineSegments';
  geometry: BufferGeometry;
  material: LineBasicMaterial;
  readonly isLineSegments = true;

  constructor(geometry: BufferGeometry, material: LineBasicMaterial = new LineBasicMaterial()) {
    super(geometry.dim);
    this.geometry = geometry;
    this.material = material;
  }
}

export class Points extends ObjectND {
  override type = 'Points';
  geometry: BufferGeometry;
  material: PointsMaterial;
  readonly isPoints = true;

  constructor(geometry: BufferGeometry, material: PointsMaterial = new PointsMaterial()) {
    super(geometry.dim);
    this.geometry = geometry;
    this.material = material;
  }
}
