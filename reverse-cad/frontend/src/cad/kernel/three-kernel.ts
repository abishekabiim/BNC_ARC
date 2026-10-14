import * as THREE from "three";
import { Evaluator, Brush, ADDITION, SUBTRACTION } from "three-bvh-csg";
import type { CadKernel, MeshResult, RotationAxis } from "./types";
import type { TopologyMap } from "../topology/types";

/**
 * Current kernel: Three.js geometry + three-bvh-csg booleans.
 * Handle type = Brush. Conventions: mm, Z up, box/cylinder base on z=0,
 * sphere centered at origin. Transforms are baked into geometry so booleans
 * always operate on world-space brushes with identity transforms.
 */
export class ThreeJsKernel implements CadKernel<Brush> {
  readonly name = "three";

  private readonly evaluator = new Evaluator();
  private readonly material = new THREE.MeshStandardMaterial({
    color: "#cdd2d8",
    metalness: 0.15,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });

  constructor() {
    this.evaluator.useGroups = false;
  }

  async init(): Promise<void> {
    // No async setup required for the Three.js CSG engine.
  }

  box(width: number, depth: number, height: number): Brush {
    const g = new THREE.BoxGeometry(width, depth, height);
    g.translate(0, 0, height / 2);
    return new Brush(g, this.material);
  }

  cylinder(height: number, rBottom: number, rTop: number): Brush {
    // three's cylinder is Y-up & centered; reorient to Z-up, base on z=0.
    const g = new THREE.CylinderGeometry(rTop, rBottom, height, 48, 1);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, height / 2);
    return new Brush(g, this.material);
  }

  sphere(radius: number): Brush {
    return new Brush(new THREE.SphereGeometry(radius, 48, 32), this.material);
  }

  union(a: Brush, b: Brush): Brush {
    return this.evaluator.evaluate(a, b, ADDITION);
  }

  subtract(a: Brush, b: Brush): Brush {
    return this.evaluator.evaluate(a, b, SUBTRACTION);
  }

  translate(solid: Brush, x: number, y: number, z: number): Brush {
    solid.geometry.applyMatrix4(new THREE.Matrix4().makeTranslation(x, y, z));
    // fresh Brush so the CSG BVH is rebuilt from the transformed geometry
    return new Brush(solid.geometry, this.material);
  }

  scale(solid: Brush, factor: number): Brush {
    solid.geometry.applyMatrix4(new THREE.Matrix4().makeScale(factor, factor, factor));
    return new Brush(solid.geometry, this.material);
  }

  rotate(solid: Brush, axis: RotationAxis, deg: number): Brush {
    const rad = THREE.MathUtils.degToRad(deg);
    const m = new THREE.Matrix4();
    if (axis === "x") m.makeRotationX(rad);
    else if (axis === "y") m.makeRotationY(rad);
    else m.makeRotationZ(rad);
    solid.geometry.applyMatrix4(m);
    return new Brush(solid.geometry, this.material);
  }

  toMesh(solid: Brush): MeshResult {
    const geom = solid.geometry;
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    const mesh = new THREE.Mesh(geom, this.material);
    const triangleCount = geom.index
      ? geom.index.count / 3
      : geom.getAttribute("position").count / 3;
    const topologyMap: TopologyMap = {
      meshId:            -1,
      faces:             [],
      edges:             [],
      vertices:          [],
      bodies:            [],
      faceIndexBuffer:   new Uint32Array(0),
      edgeSegmentBuffer: new Uint32Array(0),
    };
    return { mesh, triangleCount, topologyMap };
  }
}
