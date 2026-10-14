import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MODEL_UP_ROTATION } from "../cad/orientation";
import { FeatureEdgeLines } from "../components/featureEdgeLines";

/**
 * A picture of a model for its Recent Projects card: the model alone, in its own colours, seen
 * from the workbench's default corner, on a transparent ground (the card decides what is behind).
 *
 * Rendered in a throwaway offscreen context, so the viewport is not touched: the model on screen
 * (or a mesh that was never shown) is copied into a scene of its own, with its materials copied
 * too - X-ray, hidden parts, selection colours and the display style (edges drawn or not) of the
 * live view do not reach the picture.
 */
export function captureThumbOffscreen(root: THREE.Object3D, width = 640, height = 480): string | null {
  const wrap = new THREE.Group();
  wrap.rotation.set(MODEL_UP_ROTATION[0], MODEL_UP_ROTATION[1], MODEL_UP_ROTATION[2]);
  const copy = root.clone(true);
  // (a model shown in the viewport carries its place in that scene; the picture is of the model alone)
  copy.position.set(0, 0, 0); copy.rotation.set(0, 0, 0); copy.scale.set(1, 1, 1);
  wrap.add(copy);
  const own: THREE.Material[] = [];
  copy.traverse((o) => {
    if (o instanceof FeatureEdgeLines) o.visible = false;
    if (!(o instanceof THREE.Mesh)) return;
    o.visible = true;
    const fresh = (m: THREE.Material) => {
      const c = m.clone(); c.opacity = 1; c.transparent = false; c.depthWrite = true;
      // (glass is drawn as a solid: a see-through part on a transparent ground would not be there at all)
      if (c instanceof THREE.MeshPhysicalMaterial) c.transmission = 0;
      own.push(c); return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(fresh) : fresh(o.material);
  });
  wrap.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(wrap);
  if (box.isEmpty()) { own.forEach((m) => m.dispose()); return null; }

  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  let room: THREE.WebGLRenderTarget | null = null;
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    room = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    // The room gives every face some light; the key light, from above and a little to the left of
    // the view, gives the three faces a corner view shows three different tones - that is what
    // makes a light grey part read as a shape and not as a silhouette.
    scene.environment = room.texture;
    scene.environmentIntensity = 0.45;
    scene.add(wrap);
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(0.25, 1.4, 1.0); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(1.2, 0.3, -0.6); scene.add(fill);

    // The workbench's default corner (a long part is turned to show its side).
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const long = size.x / Math.max(size.y, size.z, 1e-6) > 1.6;
    const elev = long ? 0.32 : 0.55, azim = long ? 0.22 : Math.PI / 4;
    const dir = new THREE.Vector3(Math.cos(elev) * Math.sin(azim), Math.sin(elev), Math.cos(elev) * Math.cos(azim));
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 10);
    camera.position.copy(center).addScaledVector(dir, 10);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);

    // Far enough for every corner of the model's box to be inside the frame, with a margin.
    const tanV = Math.tan((camera.fov * Math.PI) / 360), tanH = tanV * camera.aspect;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    let dist = 0, reach = 0;
    for (let i = 0; i < 8; i++) {
      const corner = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
      const along = corner.dot(dir);
      dist = Math.max(dist, along + Math.abs(corner.dot(right)) / tanH, along + Math.abs(corner.dot(up)) / tanV);
      reach = Math.max(reach, corner.length());
    }
    dist = Math.max(dist * 1.05, 1e-3);
    camera.position.copy(center).addScaledVector(dir, dist);
    camera.near = Math.max(dist - reach * 1.5, dist * 0.001);
    camera.far = dist + reach * 1.5;
    camera.updateProjectionMatrix();
    camera.lookAt(center);

    renderer.render(scene, camera);
    return canvas.toDataURL("image/png");
  } finally {
    own.forEach((m) => m.dispose());
    room?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
