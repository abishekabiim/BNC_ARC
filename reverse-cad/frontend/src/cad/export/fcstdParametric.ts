/**
 * Parametric FCStd exporter — converts DSL CadNode trees into editable
 * FreeCAD Part workbench objects (Part::Box, Part::Cylinder, Part::Fuse, etc.)
 *
 * Design rule: ALL placement transforms are pushed DOWN to leaf primitives.
 * Boolean ops (Cut, Fuse) always get identity Placement. This matches how
 * FreeCAD Part workbench actually evaluates geometry and avoids the ambiguity
 * of whether FreeCAD applies the boolean result's own Placement.
 *
 * FreeCAD 0.21 format notes:
 *  - Object elements MUST have an `id` attribute or they are silently dropped
 *  - Placement uses Px/Py/Pz + Q0/Q1/Q2/Q3 (not Pos="x y z" or Axis/Angle)
 *  - GuiDocument.xml SchemaVersion="1" with just Visibility properties works
 *    across 0.19-0.21. Without it every primitive operand is visible → stacked
 *    cylinders / overlapping shapes in the 3D viewport
 */

import { createZip } from "../../lib/zip";
import type { CadNode } from "../dsl";

// ── Quaternion helpers ────────────────────────────────────────────────────────

type Quat = [number, number, number, number]; // [w, x, y, z]

function axisAngleToQuat(ax: number, ay: number, az: number, deg: number): Quat {
  const r = (deg * Math.PI) / 180 / 2;
  const s = Math.sin(r);
  const len = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
  return [Math.cos(r), (ax / len) * s, (ay / len) * s, (az / len) * s];
}

function quatMultiply(q1: Quat, q2: Quat): Quat {
  const [w1, x1, y1, z1] = q1;
  const [w2, x2, y2, z2] = q2;
  return [
    w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
    w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
    w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
    w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
  ];
}

// v' = q * v * q^-1  (rotate vector by unit quaternion)
function rotateVec(q: Quat, vx: number, vy: number, vz: number): [number, number, number] {
  const [qw, qx, qy, qz] = q;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

// ── Placement ─────────────────────────────────────────────────────────────────

interface Placement { px: number; py: number; pz: number; rot: Quat; }

const ID_P: Placement = { px: 0, py: 0, pz: 0, rot: [1, 0, 0, 0] };

function translate(p: Placement, dx: number, dy: number, dz: number): Placement {
  // The offset is in parent space — rotate it by the current quaternion so
  // FreeCAD's "rotate-first, translate-second" model stays consistent.
  const [rx, ry, rz] = rotateVec(p.rot, dx, dy, dz);
  return { ...p, px: p.px + rx, py: p.py + ry, pz: p.pz + rz };
}

function rotate(p: Placement, axis: "x" | "y" | "z", deg: number): Placement {
  const av: [number, number, number] =
    axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : [0, 0, 1];
  return { ...p, rot: quatMultiply(p.rot, axisAngleToQuat(...av, deg)) };
}

// ── XML helpers ───────────────────────────────────────────────────────────────

function f(n: number): string { return parseFloat(n.toFixed(6)).toString(); }

// FreeCAD 0.21 Placement: separate Px/Py/Pz + Q0-Q3 quaternion.
function pxml(p: Placement): string {
  const [qw, qx, qy, qz] = p.rot;
  return (
    `<PropertyPlacement Px="${f(p.px)}" Py="${f(p.py)}" Pz="${f(p.pz)}"` +
    ` Q0="${f(qw)}" Q1="${f(qx)}" Q2="${f(qy)}" Q3="${f(qz)}"/>`
  );
}

function propStr(name: string, val: string): string {
  return `\n      <Property name="${name}" type="App::PropertyString"><String value="${val}"/></Property>`;
}
function propF(name: string, type: string, val: number): string {
  return `\n      <Property name="${name}" type="${type}"><Float value="${f(val)}"/></Property>`;
}
function propLink(name: string, target: string): string {
  return `\n      <Property name="${name}" type="App::PropertyLink"><Link value="${target}"/></Property>`;
}
function propBool(name: string, val: boolean): string {
  return `\n      <Property name="${name}" type="App::PropertyBool"><Bool value="${val}"/></Property>`;
}
function propPlacement(p: Placement): string {
  return `\n      <Property name="Placement" type="App::PropertyPlacement">\n        ${pxml(p)}\n      </Property>`;
}

// ── Export context ────────────────────────────────────────────────────────────

interface ExportCtx {
  objs: Array<{ type: string; name: string; id: number }>;
  data: Array<{ name: string; propsXml: string }>;
  counter: Record<string, number>;
  nextId: number;
  warnings: string[];
  // Names of objects that should be hidden in the 3D viewport — these are
  // the raw primitive operands consumed by a Cut/Fuse/Fillet. Without hiding
  // them, FreeCAD shows both the primitives AND the boolean result stacked.
  hidden: Set<string>;
}

function freshName(ctx: ExportCtx, base: string): string {
  ctx.counter[base] = (ctx.counter[base] ?? 0) + 1;
  const n = ctx.counter[base]!;
  return n === 1 ? base : `${base}${String(n).padStart(3, "0")}`;
}

function pushObj(ctx: ExportCtx, type: string, name: string, propsXml: string): void {
  const id = ctx.nextId++;
  const count = (propsXml.match(/<Property /g) ?? []).length;
  ctx.objs.push({ type, name, id });
  ctx.data.push({
    name,
    propsXml:
      `\n    <Object name="${name}">\n      <Properties Count="${count}">${propsXml}\n      </Properties>\n    </Object>`,
  });
}

// ── Edge-count helper ─────────────────────────────────────────────────────────

/**
 * Returns the number of edges a node will produce in FreeCAD so we can
 * generate a complete edge list for Part::Fillet / Part::Chamfer.
 *
 * FreeCAD Part primitives have fixed, known edge counts:
 *   Part::Box      → 12 edges (4 top + 4 bottom + 4 vertical)
 *   Part::Cylinder → 2 edges  (top circle + bottom circle, full 360°)
 *   Part::Sphere   → 0 edges  (a closed sphere has no edges)
 *
 * Returns -1 when the count is unknown (complex booleans, extrude, etc.)
 * so callers can fall back gracefully.
 */
function knownEdgeCount(node: CadNode): number {
  switch (node.type) {
    case "box":      return 12;
    case "cylinder": return 2;   // two circular edges (top + bottom) for full 360° cylinder or cone
    case "sphere":   return 0;   // no fillable edges on a full sphere
    // transparent wrappers — look through them
    case "translate":
    case "rotate":
    case "color":
      return knownEdgeCount(node.child);
    default:
      return -1; // booleans, extrude, revolve, etc. — unknown topology
  }
}

// ── Core walker ───────────────────────────────────────────────────────────────

/**
 * Walk a CadNode, emitting FreeCAD Part objects into ctx.
 *
 * Key design rule: accumulated placement `p` is pushed ALL THE WAY DOWN to
 * leaf primitives (box/cylinder/sphere). Boolean operations (Cut, Fuse) always
 * get identity Placement so FreeCAD computes them from correctly-placed operands.
 *
 * `overrideName` lets callers (multi-body export) name the root object after
 * the DSL body variable rather than an auto-generated "Box001" etc.
 */
function emitNode(
  ctx: ExportCtx,
  node: CadNode,
  p: Placement,
  overrideName?: string,
): string | null {
  switch (node.type) {

    // ── Primitives (carry all accumulated placement) ──────────────────────

    case "box": {
      const name = overrideName ?? freshName(ctx, "Box");
      // Our box convention: centred X/Y, base at z=0.
      // FreeCAD Part::Box corner is at origin. Shift by (-w/2, -d/2, 0),
      // rotating the offset by the current quaternion so it stays correct
      // for any accumulated rotation.
      const bp = translate(p, -node.w / 2, -node.d / 2, 0);
      pushObj(ctx, "Part::Box", name,
        propStr("Label", name) +
        propPlacement(bp) +
        propF("Length", "App::PropertyLength", node.w) +
        propF("Width",  "App::PropertyLength", node.d) +
        propF("Height", "App::PropertyLength", node.h),
      );
      return name;
    }

    case "cylinder": {
      const name = overrideName ?? freshName(ctx, "Cylinder");
      const isCone = Math.abs(node.rTop - node.rBottom) > 0.001;
      if (isCone) {
        // FreeCAD Part::Cone supports Radius1 (bottom) / Radius2 (top) — exact match
        // for our cylinder(h, rBottom, rTop) tapered-cylinder convention.
        pushObj(ctx, "Part::Cone", name,
          propStr("Label", name) +
          propPlacement(p) +
          propF("Radius1", "App::PropertyLength", node.rBottom) +
          propF("Radius2", "App::PropertyLength", node.rTop) +
          propF("Height",  "App::PropertyLength", node.h) +
          propF("Angle",   "App::PropertyAngle",  360),
        );
      } else {
        pushObj(ctx, "Part::Cylinder", name,
          propStr("Label", name) +
          propPlacement(p) +
          propF("Radius", "App::PropertyLength", node.rBottom) +
          propF("Height", "App::PropertyLength", node.h) +
          propF("Angle",  "App::PropertyAngle",  360),
        );
      }
      return name;
    }

    case "sphere": {
      const name = overrideName ?? freshName(ctx, "Sphere");
      pushObj(ctx, "Part::Sphere", name,
        propStr("Label", name) +
        propPlacement(p) +
        propF("Radius", "App::PropertyLength", node.r) +
        propF("Angle1", "App::PropertyAngle", -90) +
        propF("Angle2", "App::PropertyAngle",  90) +
        propF("Angle3", "App::PropertyAngle", 360),
      );
      return name;
    }

    // ── Transform wrappers (fold into p, pass down) ───────────────────────

    case "translate":
      return emitNode(ctx, node.child, translate(p, node.x, node.y, node.z), overrideName);

    case "rotate":
      return emitNode(ctx, node.child, rotate(p, node.axis, node.deg), overrideName);

    case "color":
      return emitNode(ctx, node.child, p, overrideName);

    // ── Boolean ops (pass p to operands → IDENTITY on result) ─────────────
    //
    // Transforms are pushed to the leaves so FreeCAD evaluates operands in
    // their correct world positions before applying the boolean operation.

    case "union": {
      const a = emitNode(ctx, node.a, p);
      const b = emitNode(ctx, node.b, p);
      // If one side uses unsupported ops (revolve, extrude…) it returns null.
      // Gracefully degrade: union with null = just the non-null side.
      if (!a && !b) return null;
      if (!a) return b;
      if (!b) return a;
      // Hide operands — they're intermediate shapes; only the Fuse result
      // should appear in the 3D viewport.
      ctx.hidden.add(a);
      ctx.hidden.add(b);
      const name = overrideName ?? freshName(ctx, "Fusion");
      pushObj(ctx, "Part::Fuse", name,
        propStr("Label", name) +
        propPlacement(ID_P) +
        propLink("Base", a) +
        propLink("Tool", b) +
        propBool("Refine", false),
      );
      return name;
    }

    case "subtract": {
      // Emit base FIRST. If base is null (e.g. it came from revolve/extrude),
      // bail out immediately — do NOT emit the tool shape. Emitting the tool
      // and returning it as a substitute causes "Tool shape is null" errors in
      // FreeCAD when the broken Part::Cut gets used downstream.
      const a = emitNode(ctx, node.a, p);
      if (!a) return null;
      const b = emitNode(ctx, node.b, p);
      if (!b) return a; // nothing to subtract → return base unchanged
      // Hide operands — only the Cut result should appear in the 3D viewport.
      ctx.hidden.add(a);
      ctx.hidden.add(b);
      const name = overrideName ?? freshName(ctx, "Cut");
      pushObj(ctx, "Part::Cut", name,
        propStr("Label", name) +
        propPlacement(ID_P) +
        propLink("Base", a) +
        propLink("Tool", b) +
        propBool("Refine", false),
      );
      return name;
    }

    // ── Fillet / Chamfer → Part::Fillet / Part::Chamfer ──────────────────
    //
    // FreeCAD requires an explicit edge list. We know the edge count for
    // primitives (box=12, cylinder=2). For complex shapes (booleans etc.)
    // we fall back to exporting the child without the rounding and warn.

    case "fillet": {
      const ec = knownEdgeCount(node.child);
      if (ec <= 0) {
        // Complex shape (boolean result, revolve, etc.) — edge topology is
        // unknown so we can't specify which edges to fillet. Export the
        // underlying shape with sharp edges; geometry is still correct.
        ctx.warnings.push(
          `"fillet" on a boolean/complex shape exported with sharp edges — ` +
          `open in ANVIL DRAW 3D to see the rounded version.`,
        );
        return emitNode(ctx, node.child, p, overrideName);
      }
      const baseName = emitNode(ctx, node.child, p);
      if (!baseName) return null;
      ctx.hidden.add(baseName); // hide the un-filleted base shape
      const name = overrideName ?? freshName(ctx, "Fillet");
      const r = f(node.radius);
      const edgeRows = Array.from({ length: ec }, (_, i) =>
        `\n          <FilletEdge edgenr="${i + 1}" radius1="${r}" radius2="${r}"/>`,
      ).join("");
      pushObj(ctx, "Part::Fillet", name,
        propStr("Label", name) +
        propPlacement(ID_P) +
        propLink("Base", baseName) +
        `\n      <Property name="Edges" type="Part::PropertyFilletEdges">` +
        `\n        <FilletEdges count="${ec}">${edgeRows}` +
        `\n        </FilletEdges>` +
        `\n      </Property>`,
      );
      return name;
    }

    case "chamfer": {
      const ec = knownEdgeCount(node.child);
      if (ec <= 0) {
        ctx.warnings.push(
          `"chamfer" on a boolean/complex shape exported with sharp edges — ` +
          `open in ANVIL DRAW 3D to see the chamfered version.`,
        );
        return emitNode(ctx, node.child, p, overrideName);
      }
      const baseName = emitNode(ctx, node.child, p);
      if (!baseName) return null;
      ctx.hidden.add(baseName); // hide the un-chamfered base shape
      const name = overrideName ?? freshName(ctx, "Chamfer");
      const d = f(node.distance);
      const edgeRows = Array.from({ length: ec }, (_, i) =>
        `\n          <ChamferEdge edgenr="${i + 1}" size="${d}" size2="${d}"/>`,
      ).join("");
      pushObj(ctx, "Part::Chamfer", name,
        propStr("Label", name) +
        propPlacement(ID_P) +
        propLink("Base", baseName) +
        `\n      <Property name="Edges" type="Part::PropertyChamferEdges">` +
        `\n        <ChamferEdges count="${ec}">${edgeRows}` +
        `\n        </ChamferEdges>` +
        `\n      </Property>`,
      );
      return name;
    }

    // ── Unsupported ops → export child as best-effort fallback ────────────

    case "extrude":
    case "revolve":
    case "loft":
    case "sweep":
    case "linearPattern":
    case "circularPattern":
    case "mirror": {
      // These operations have no direct Part workbench equivalent that can be
      // round-tripped from our DSL parameters. Shapes that depend on them are
      // omitted from the FCStd rather than exported as broken/null geometry —
      // the upstream subtract/union null-guards will drop those branches cleanly.
      ctx.warnings.push(
        `"${node.type}" shapes are omitted from FCStd (not representable as ` +
        `Part workbench primitives). Open in ANVIL DRAW 3D to see the full model.`,
      );
      // linearPattern / circularPattern / mirror DO have a child — export it
      if ("child" in node) return emitNode(ctx, (node as { child: CadNode }).child, p, overrideName);
      return null; // extrude / revolve / loft / sweep have no fallback child
    }

    default:
      ctx.warnings.push("Unknown DSL node skipped.");
      return null;
  }
}

// ── Document builders ─────────────────────────────────────────────────────────

/**
 * GuiDocument.xml — controls 3D viewport visibility for each object.
 *
 * Without this file FreeCAD defaults every object to visible, which means all
 * raw primitive operands (Cylinder, Cylinder002 …) appear stacked on top of the
 * Part::Cut / Part::Fuse results that reference them.
 *
 * FORMAT RULES — verified byte-for-byte against a real BNC CAD / FreeCAD 0.21
 * .FCStd written by the kernel itself (FreeCADCmd.exe):
 *
 *  - <ViewProvider> carries name + expanded + treeRank. It NEVER carries a
 *    `file` attribute. (An earlier theory put `file=""` here — that was wrong.)
 *
 *  - The recurring "XML Attribute: 'file' not found" (thrown once per object)
 *    comes from the per-object color/material properties: ShapeAppearance
 *    (App::PropertyMaterialList → <MaterialList file="…"/>) and DiffuseColor
 *    (App::PropertyColorList → <ColorList file="…"/>). FreeCAD's restore reads
 *    getAttribute("file") on those elements unconditionally, so any such
 *    element lacking `file` throws N times (once per <ViewProvider>).
 *
 *  - THE FIX (part 1): emit ONLY the Visibility property and NO color/material
 *    props. App::PropertyBool serialises as <Bool value="true"/> with no `file`
 *    on any code path, so the failing lookup becomes structurally impossible
 *    regardless of object count. Omitted Gui properties simply fall back to
 *    constructor defaults (each body renders in its default ShapeColor — fine).
 *
 *  - THE FIX (part 2): a trailing <Camera settings="…"/> element after
 *    </ViewProviderData> is MANDATORY. Gui::Document::RestoreDocFile reads
 *    ViewProviderData and then expects <Camera>; hitting </Document> instead
 *    makes the XML reader throw → "Reading failed from embedded file:
 *    GuiDocument.xml". Verified empirically against FreeCAD 1.1.1 (BNC CAD's
 *    kernel): identical files differing ONLY by the presence of <Camera> —
 *    without it the kernel reports "Reading failed", with it the open is clean.
 *
 *  - Do NOT declare HasExpansion="1" on <Document> unless an <Expand> tree is
 *    also written — declaring it without the tree triggers the same read error.
 */

// A valid default orthographic camera. Coordinates are cosmetic (the user can
// always View ▸ Fit All); its mere PRESENCE is what stops the read from failing.
const GUIDOC_CAMERA =
  `  <Camera settings="OrthographicCamera {&#10;` +
  `  viewportMapping ADJUST_CAMERA&#10;` +
  `  position 0 0 100&#10;` +
  `  orientation 0 0 1  0&#10;` +
  `  nearDistance 1&#10;  farDistance 10000&#10;  aspectRatio 1&#10;` +
  `  focalDistance 100&#10;  height 200&#10;&#10;}&#10;"/>\n`;

function buildGuiDocumentXml(ctx: ExportCtx): string {
  const entries = ctx.objs.map((o) => {
    const visible = !ctx.hidden.has(o.name);
    // lowercase true/false is what the real kernel writes — do NOT change to 1/0
    return (
      `    <ViewProvider name="${o.name}" expanded="0" treeRank="-1">\n` +
      `      <Properties Count="1" TransientCount="0">\n` +
      `        <Property name="Visibility" type="App::PropertyBool" status="1">` +
      `<Bool value="${visible}"/></Property>\n` +
      `      </Properties>\n` +
      `    </ViewProvider>`
    );
  });
  return (
    `<?xml version='1.0' encoding='utf-8'?>\n` +
    `<Document SchemaVersion="1">\n` +
    `  <ViewProviderData Count="${ctx.objs.length}">\n` +
    entries.join("\n") + "\n" +
    `  </ViewProviderData>\n` +
    GUIDOC_CAMERA +
    `</Document>`
  );
}

function buildDocumentXml(ctx: ExportCtx, modelName: string): string {
  const count = ctx.objs.length;
  // Each Object MUST have an `id` attribute — FreeCAD 0.21 silently drops
  // objects that are missing it, which causes empty 3D viewports.
  const objsXml = ctx.objs
    .map((o) => `    <Object type="${o.type}" name="${o.name}" id="${o.id}"/>`)
    .join("\n");
  const dataXml = ctx.data.map((d) => d.propsXml).join("\n");

  return (
    `<?xml version='1.0' encoding='utf-8'?>\n` +
    `<Document SchemaVersion="4" ProgramVersion="0.21.2 " FileVersion="1">\n` +
    `  <Properties Count="2">\n` +
    `    <Property name="Label" type="App::PropertyString"><String value="${modelName}"/></Property>\n` +
    `    <Property name="CreatedBy" type="App::PropertyString"><String value="ANVIL DRAW 3D"/></Property>\n` +
    `  </Properties>\n` +
    `  <Objects Count="${count}">\n${objsXml}\n  </Objects>\n` +
    `  <ObjectData Count="${count}">\n${dataXml}\n  </ObjectData>\n` +
    `</Document>`
  );
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface FcstdParametricResult {
  bytes: Uint8Array;
  warnings: string[];
  supported: boolean;
}

function makeCtx(): ExportCtx {
  return { objs: [], data: [], counter: {}, nextId: 1, warnings: [], hidden: new Set() };
}

function buildResult(ctx: ExportCtx, modelName: string): FcstdParametricResult {
  if (ctx.objs.length === 0)
    ctx.warnings.push("No parametric objects generated — model may use only unsupported operations.");
  const enc = new TextEncoder();
  const bytes = createZip([
    { name: "Document.xml",    data: enc.encode(buildDocumentXml(ctx, modelName)) },
    { name: "GuiDocument.xml", data: enc.encode(buildGuiDocumentXml(ctx)) },
  ]);
  return { bytes, warnings: ctx.warnings, supported: ctx.objs.length > 0 };
}

/**
 * Walk a union tree and collect every colour() node that has a label.
 * Returns `true` only when EVERY leaf in the union is a labelled color node
 * (so the whole model decomposes cleanly into named parts).
 */
function collectLabelledParts(
  node: CadNode,
  acc: Array<{ name: string; node: CadNode }>,
): boolean {
  if (node.type === "color" && node.label) {
    acc.push({ name: node.label, node: node.child });
    return true;
  }
  if (node.type === "union") {
    return collectLabelledParts(node.a, acc) && collectLabelledParts(node.b, acc);
  }
  return false;
}

/** Single-body export: one CadNode → FCStd with Part primitives.
 *
 * When the tree is entirely composed of labelled `color()` branches joined by
 * `union()`, each labelled part is exported as its own named FreeCAD object so
 * the model tree reads "headband / headPad / rCupBody …" instead of "Fusion013".
 */
export function exportFcstdParametric(
  node: CadNode,
  modelName = "BNC_ARC_Model",
): FcstdParametricResult {
  // Try to extract named colour parts first
  const labelled: Array<{ name: string; node: CadNode }> = [];
  if (collectLabelledParts(node, labelled) && labelled.length > 1) {
    return exportFcstdParametricMultiBody(labelled, modelName);
  }

  const ctx = makeCtx();
  emitNode(ctx, node, ID_P);
  return buildResult(ctx, modelName);
}

/**
 * Multi-body export: each named body becomes a top-level Part object in FreeCAD.
 * The body's DSL name is used as the FreeCAD object name so the tree reads:
 *   chassis, basePlate, keyboard … (instead of Fusion039).
 */
export function exportFcstdParametricMultiBody(
  bodies: Array<{ name: string; node: CadNode; color?: string }>,
  modelName = "BNC_ARC_Model",
): FcstdParametricResult {
  const ctx = makeCtx();
  for (const body of bodies) {
    const safeName = body.name.replace(/[^A-Za-z0-9_]/g, "_");
    emitNode(ctx, body.node, ID_P, safeName);
  }
  return buildResult(ctx, modelName);
}
