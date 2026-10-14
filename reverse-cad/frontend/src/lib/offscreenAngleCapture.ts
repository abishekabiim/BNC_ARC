import * as THREE from "three";
import { captureModelViews, SIX_ANGLE_VIEWS } from "../components/Viewer";

export interface AngleShot {
  label: string;
  dataUrl: string;
}

/**
 * Render a detached mesh from the 6 standard angles using a throwaway,
 * offscreen WebGL context — completely independent of the live Viewer's
 * scene/camera. Used by the Image Generate tab so its "build a model just to
 * get 6 reference photos" step never touches the main viewport or chat
 * history; only clicking "Use in AI Chat" does that (via the normal
 * generation flow). The renderer/canvas are created fresh and disposed
 * immediately after — nothing here is kept around.
 */
export function captureSixAnglesOffscreen(mesh: THREE.Mesh, size = 512): AngleShot[] {
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e7);
  try {
    return captureModelViews(renderer, scene, camera, mesh, SIX_ANGLE_VIEWS);
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
