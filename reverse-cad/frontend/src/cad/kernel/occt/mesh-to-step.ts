/**
 * Pure-JS STL → CAD-openable faceted STEP writer. No WASM, no OCCT.
 *
 * Produces a real B-Rep (ADVANCED_FACE on a PLANE per triangle) that opens AND
 * shades in CAD viewers (imagetostl, BNC CAD). Two things make this practical at
 * high quality, both established empirically against the real BNC CAD kernel:
 *
 *  1. Decimation via **meshoptimizer** (watertight quadric simplify, ~0.2s for
 *     420k→10k) — clean, well-shaped, hole-free triangles (grid clustering tore
 *     holes → "scaffolding"; three's SimplifyModifier took ~250s).
 *  2. **Chunked shells** — the faces are split across many small OPEN_SHELLs
 *     instead of one giant shell. OCCT's reader is super-linear (and crashes)
 *     building one huge shell's connectivity, but reads many small shells in
 *     ~linear time: 30k→14s, 60k→25s, 100k→45s, 150k→68s. This lifts the quality
 *     budget ~10× (≈100k faces) over a single-shell writer.
 *
 * Still lossy for very dense meshes (reduced to MAX_RENDER_FACES). Full quality
 * is available separately: the in-app "View in workspace" renders the raw mesh,
 * and the source STL holds every triangle. Mechanical/prismatic parts never
 * reach this path (analytic B-Rep route, full quality).
 */

import type { WeldedMesh } from "./mesh-to-brep";
import { decimateMesh } from "./mesh-decimate";

export interface StepProgress {
  phase: string;
  /** 0..1 fraction of this writer's work completed. */
  frac: number;
}

/**
 * Max ADVANCED_FACE count. With chunked shells OCCT opens these ~linearly, so
 * the budget can be generous — ~100k clean faces open in ~45s and shade as a
 * detailed watertight model.
 */
export const MAX_RENDER_FACES = 100_000;

/** Faces per OPEN_SHELL — small shells keep OCCT's connectivity build cheap. */
const FACES_PER_SHELL = 2_000;

function fmtReal(n: number): string {
  if (!Number.isFinite(n)) return "0.";
  n = parseFloat(n.toPrecision(7));
  if (Number.isInteger(n)) return (n === 0 ? "0" : String(n)) + ".";
  const s = String(n);
  const e = s.indexOf("e");
  if (e === -1) return s;
  let mant = s.slice(0, e);
  const exp = s.slice(e + 1);
  if (!mant.includes(".")) mant += ".";
  return mant + "E" + exp;
}

const HEADER =
  "ISO-10303-21;\n" +
  "HEADER;\n" +
  "FILE_DESCRIPTION(('ANVIL DRAW 3D faceted mesh'),'2;1');\n" +
  "FILE_NAME('mesh.step','',('ANVIL DRAW 3D'),(''),'ANVIL DRAW 3D STL Converter','ANVIL DRAW 3D','');\n" +
  "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\n" +
  "ENDSEC;\n" +
  "DATA;\n";

const FOOTER = "ENDSEC;\nEND-ISO-10303-21;\n";

/**
 * Serialises a welded mesh to a CAD-openable faceted AP214 STEP, decimating
 * dense meshes to a clean budget and chunking the faces across small shells.
 */
export function meshToFacetedStep(
  mesh: WeldedMesh,
  onProgress?: (p: StepProgress) => void,
): Uint8Array {
  if (onProgress) onProgress({ phase: "Simplifying mesh", frac: 0.1 });
  const { mesh: work } = decimateMesh(mesh, MAX_RENDER_FACES);
  if (onProgress) onProgress({ phase: "Simplifying mesh", frac: 0.25 });

  const { positions, triangles } = work;
  const P = positions.length / 3;
  const F = triangles.length / 3;
  if (F === 0) throw new Error("Mesh has no triangles to convert.");

  // ── Deterministic id layout ──────────────────────────────────────────────
  const ID_MSSR = 10;
  const ID_AXIS = 11, ID_AP = 12, ID_DZ = 13, ID_DX = 14, ID_SSM = 15;
  const ID_VERT0 = 17;
  const ID_TRI0 = ID_VERT0 + P;          // 6 ids per triangle
  const ID_CTX = ID_TRI0 + F * 6;        // context block: ctx + 4 units
  const ID_U1 = ID_CTX + 1, ID_U2 = ID_CTX + 2, ID_U3 = ID_CTX + 3, ID_UNC = ID_CTX + 4;
  const ID_SHELL0 = ID_CTX + 5;          // one OPEN_SHELL per face chunk
  const nShells = Math.ceil(F / FACES_PER_SHELL);
  const faceId = (t: number): number => ID_TRI0 + t * 6 + 5;
  const shellId = (s: number): number => ID_SHELL0 + s;

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let buf = "";
  const FLUSH_AT = 4_000_000;
  const emit = (s: string): void => {
    buf += s;
    if (buf.length >= FLUSH_AT) { chunks.push(enc.encode(buf)); buf = ""; }
  };

  emit(HEADER);
  emit(
    "#1 = APPLICATION_PROTOCOL_DEFINITION('international standard'," +
      "'automotive_design',2000,#2);\n" +
    "#2 = APPLICATION_CONTEXT('core data for automotive mechanical design processes');\n" +
    "#3 = SHAPE_DEFINITION_REPRESENTATION(#4,#10);\n" +
    "#4 = PRODUCT_DEFINITION_SHAPE('','',#5);\n" +
    "#5 = PRODUCT_DEFINITION('design','',#6,#9);\n" +
    "#6 = PRODUCT_DEFINITION_FORMATION('','',#7);\n" +
    "#7 = PRODUCT('Body','Body','',(#8));\n" +
    "#8 = PRODUCT_CONTEXT('',#2,'mechanical');\n" +
    "#9 = PRODUCT_DEFINITION_CONTEXT('part definition',#2,'design');\n",
  );

  emit(`#${ID_MSSR} = MANIFOLD_SURFACE_SHAPE_REPRESENTATION('',(#${ID_AXIS},#${ID_SSM}),#${ID_CTX});\n`);
  emit(`#${ID_AXIS} = AXIS2_PLACEMENT_3D('',#${ID_AP},#${ID_DZ},#${ID_DX});\n`);
  emit(`#${ID_AP} = CARTESIAN_POINT('',(0.,0.,0.));\n`);
  emit(`#${ID_DZ} = DIRECTION('',(0.,0.,1.));\n`);
  emit(`#${ID_DX} = DIRECTION('',(1.,0.,0.));\n`);

  // Surface model references all shells (forward refs — OCCT resolves the graph).
  emit(`#${ID_SSM} = SHELL_BASED_SURFACE_MODEL('',(`);
  for (let s = 0; s < nShells; s++) emit(s === 0 ? `#${shellId(s)}` : `,#${shellId(s)}`);
  emit("));\n");

  // Shared vertices.
  for (let i = 0; i < P; i++) {
    emit(`#${ID_VERT0 + i} = CARTESIAN_POINT('',(${fmtReal(positions[i * 3]!)},${fmtReal(positions[i * 3 + 1]!)},${fmtReal(positions[i * 3 + 2]!)}));\n`);
  }

  // Per-triangle faces.
  const PROG_EVERY = Math.max(1, Math.floor(F / 100));
  for (let t = 0; t < F; t++) {
    const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
    const ax = positions[a * 3]!, ay = positions[a * 3 + 1]!, az = positions[a * 3 + 2]!;
    const bx = positions[b * 3]!, by = positions[b * 3 + 1]!, bz = positions[b * 3 + 2]!;
    const cx = positions[c * 3]!, cy = positions[c * 3 + 1]!, cz = positions[c * 3 + 2]!;

    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const base = ID_TRI0 + t * 6;
    const loop = base, bound = base + 1, dir = base + 2, axis = base + 3, plane = base + 4, face = base + 5;
    const va = ID_VERT0 + a, vb = ID_VERT0 + b, vc = ID_VERT0 + c;

    emit(
      `#${loop} = POLY_LOOP('',(#${va},#${vb},#${vc}));\n` +
      `#${bound} = FACE_OUTER_BOUND('',#${loop},.T.);\n` +
      `#${dir} = DIRECTION('',(${fmtReal(nx)},${fmtReal(ny)},${fmtReal(nz)}));\n` +
      `#${axis} = AXIS2_PLACEMENT_3D('',#${va},#${dir},$);\n` +
      `#${plane} = PLANE('',#${axis});\n` +
      `#${face} = ADVANCED_FACE('',(#${bound}),#${plane},.T.);\n`,
    );

    if (onProgress && t % PROG_EVERY === 0) onProgress({ phase: "Writing STEP", frac: 0.25 + 0.7 * (t / F) });
  }

  // Units / context.
  emit(
    `#${ID_CTX} = ( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${ID_UNC})) ` +
      `GLOBAL_UNIT_ASSIGNED_CONTEXT((#${ID_U1},#${ID_U2},#${ID_U3})) ` +
      `REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') );\n` +
    `#${ID_U1} = ( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) );\n` +
    `#${ID_U2} = ( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) );\n` +
    `#${ID_U3} = ( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() );\n` +
    `#${ID_UNC} = UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#${ID_U1},` +
      `'distance_accuracy_value','confusion accuracy');\n`,
  );

  // Shells — each holds one chunk of faces (small shells → fast OCCT read).
  for (let s = 0; s < nShells; s++) {
    const start = s * FACES_PER_SHELL;
    const end = Math.min(start + FACES_PER_SHELL, F);
    emit(`#${shellId(s)} = OPEN_SHELL('',(`);
    for (let t = start; t < end; t++) {
      emit(t === start ? `#${faceId(t)}` : ((t - start) % 20 === 0 ? `,\n#${faceId(t)}` : `,#${faceId(t)}`));
    }
    emit("));\n");
  }

  emit(FOOTER);
  if (onProgress) onProgress({ phase: "Writing STEP", frac: 1 });

  if (buf.length) { chunks.push(enc.encode(buf)); buf = ""; }
  let total = 0;
  for (const ch of chunks) total += ch.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i]!, off);
    off += chunks[i]!.length;
    (chunks as unknown as (Uint8Array | null)[])[i] = null;
  }
  return out;
}
