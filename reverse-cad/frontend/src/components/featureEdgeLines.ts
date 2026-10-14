import * as THREE from "three";
import { featureEdges } from "../cad/feature-edges";

/**
 * "Shaded with edges": the edges of a displayed mesh, drawn as lines over its shaded faces.
 *
 * The lines are a CHILD of the mesh they belong to, so they follow whatever is done to it - a part
 * moved, turned, exploded, hidden, a model resized - and a copy of the mesh brings its edges
 * along. They are never something to pick.
 */
export class FeatureEdgeLines extends THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
  raycast(): void { /* not pickable */ }

  /**
   * A line lies exactly on the faces it borders, so those faces have to be drawn a little further
   * away (pushFacesBack). Seen to here, each time the lines are drawn: a part's material can be
   * replaced without anything else noticing (a recolour).
   */
  onBeforeRender(): void {
    const host = this.parent;
    if (host instanceof THREE.Mesh) eachMaterial(host.material, pushFacesBack);
  }
}

export function eachMaterial(material: THREE.Material | THREE.Material[], run: (m: THREE.Material) => void): void {
  if (Array.isArray(material)) material.forEach(run); else if (material) run(material);
}

// ── The lines of a mesh ───────────────────────────────────────────────────────

const linesOf = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();

/**
 * The edge lines of a mesh's geometry - read once, and let go with the geometry they were read
 * from. Null when it has none (a sphere) or is too large to be read.
 */
export function edgeGeometryOf(source: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const known = linesOf.get(source);
  if (known !== undefined) return known;
  let made: THREE.BufferGeometry | null = null;
  const position = source.getAttribute("position") as THREE.BufferAttribute | undefined;
  if (position && position.count > 0) {
    const found = featureEdges(position.array, source.index ? source.index.array : null);
    if (found && found.length > 0) {
      const lines = new THREE.BufferGeometry();
      lines.setAttribute("position", new THREE.BufferAttribute(found, 3));
      const release = () => {
        lines.dispose();
        linesOf.delete(source);
        source.removeEventListener("dispose", release);
      };
      source.addEventListener("dispose", release);
      made = lines;
    }
  }
  linesOf.set(source, made);
  return made;
}

// ── Their ink ─────────────────────────────────────────────────────────────────

const DARK_INK = "#05090a";
const LIGHT_INK = "#aab3b0";

/** Dark lines, as a CAD program draws them - light ones on a face too dark for dark lines to show. */
export function edgeInkFor(face: THREE.Color | undefined): string {
  if (!face) return DARK_INK;
  const luminance = 0.2126 * face.r + 0.7152 * face.g + 0.0722 * face.b;   // (of the linear colour)
  return luminance < 0.06 ? LIGHT_INK : DARK_INK;
}

const inks = new Map<string, THREE.LineBasicMaterial>();

/** One material per ink and strength, shared by every part that is drawn with it. */
export function edgeInk(color: string, opacity = 1): THREE.LineBasicMaterial {
  const strength = Math.round(Math.min(1, Math.max(0, opacity)) * 100) / 100;
  const key = `${color}|${strength}`;
  let ink = inks.get(key);
  if (!ink) {
    ink = new THREE.LineBasicMaterial({ color, transparent: strength < 1, opacity: strength, depthWrite: strength >= 1 });
    inks.set(key, ink);
  }
  return ink;
}

// ── The faces behind them ─────────────────────────────────────────────────────

/** How far faces are pushed back, in pixels of their own slope: 0 while no edges are drawn. */
const PUSH = { value: 0 };
const pushed = new WeakSet<THREE.Material>();

/** Edges are being drawn (faces step back for them) or not (faces are drawn exactly where they are). */
export function setEdgeDepthPush(on: boolean): void {
  PUSH.value = on ? 1 : 0;
}

/**
 * Lets a face material be drawn a little behind where it is, so that a line lying on it is not
 * hidden by it in places. This is what polygonOffset does - which has no effect here: the viewport
 * uses a logarithmic depth buffer, the depth is written by the shader, and an offset applied
 * before that is lost. So the shader does it: one pixel of the face's own depth slope (a line is
 * drawn at the depth of its middle, a face at the depth of each pixel) and a hair for rounding.
 * The slope is capped: on a face seen almost edge-on it would otherwise let edges far behind show
 * through. With PUSH at 0 the depth is exactly what it was.
 */
export function pushFacesBack(material: THREE.Material): void {
  if (pushed.has(material)) return;
  pushed.add(material);
  const before = material.onBeforeCompile;
  const keyBefore = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.arcEdgePush = PUSH;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <logdepthbuf_pars_fragment>", "#include <logdepthbuf_pars_fragment>\nuniform float arcEdgePush;")
      .replace("#include <logdepthbuf_fragment>", `#include <logdepthbuf_fragment>
#if defined( USE_LOGDEPTHBUF )
	{
		float arcDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
		float arcSlope = max( abs( dFdx( arcDepth ) ), abs( dFdy( arcDepth ) ) );
		gl_FragDepth = arcDepth + arcEdgePush * ( min( arcSlope, 1.0e-3 ) + 6.0e-7 );
	}
#endif`);
  };
  material.customProgramCacheKey = () => `arc-edge-push|${keyBefore}`;
  material.needsUpdate = true;
}
