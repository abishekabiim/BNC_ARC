/**
 * Direct-manipulation edit layer.
 *
 * The Viewer lets the user resize the whole model, move a part, attach two
 * parts, or delete a part. Rather than rewriting the DSL text (fragile across
 * nested unions), edits are stored as a small overlay and applied to the model
 * at the IR-node level — producing an "effective" model that is used for BOTH
 * rendering and export, so what you see is exactly what you get in the STEP/STL.
 *
 * Edits are keyed by part name, matching the names the parts panel shows
 * (multi-body: body name; colored single-body: the color() label / "Part N").
 */

import type { CadNode, NamedBody } from "./dsl";
import { extractColoredParts } from "./evaluate";

export type Vec3 = [number, number, number];

/** One user-added hole: position + a face normal snapped to the nearest cardinal axis. */
export interface HoleEdit {
  partName: string;
  point: Vec3;
  /** Snapped to whichever of x/y/z the clicked face's normal was closest to. */
  axis: "x" | "y" | "z";
  diameter: number;
  depth: number;
}

/** A duplicate of an existing part, offset so it doesn't sit exactly on top of the source. */
export interface DuplicateEdit {
  source: string;
  name: string;
  offset: Vec3;
}

export interface ModelEdits {
  /** Uniform scale of the whole model (1 = original size). */
  scale: number;
  /** Per-part uniform scale (1 = original size for that part), scaled in the
   *  part's own local frame so it grows/shrinks in place. */
  partScale: Record<string, number>;
  /** Per-part translation (mm), accumulated from move-gizmo drags. */
  offsets: Record<string, Vec3>;
  /** Per-part rotation in degrees [x, y, z], applied in the part's own local
   *  frame (same reasoning as partScale) so it spins in place rather than
   *  orbiting around the assembly origin. */
  rotations: Record<string, Vec3>;
  /** Names of parts removed from the model. */
  deleted: string[];
  /** Groups of part names merged into a single part (first name = leader). */
  attach: string[][];
  /** Extra copies of existing parts. */
  duplicates: DuplicateEdit[];
  /** User-added holes, keyed to the part they cut into. */
  holes: HoleEdit[];
  /** Per-part color overrides (hex), replacing the DSL-authored color(). */
  colors: Record<string, string>;
}

/**
 * Bookkeeping key for edits (rotate / hole / duplicate) targeting an
 * indivisible single-body model — one with no color()-labeled parts to pick
 * from individually. Never shown to the user (there's no parts list to show
 * it in); it only has to match between the Viewer's single-body click/gizmo
 * handlers and applyModelEdits's pseudo-part lookup below.
 */
export const SINGLE_BODY_PART_NAME = "__whole_model__";

export const IDENTITY_EDITS: ModelEdits = {
  scale: 1, partScale: {}, offsets: {}, rotations: {}, deleted: [], attach: [], duplicates: [], holes: [], colors: {},
};

export function hasEdits(e: ModelEdits): boolean {
  return (
    e.scale !== 1 ||
    e.deleted.length > 0 ||
    e.attach.length > 0 ||
    e.duplicates.length > 0 ||
    e.holes.length > 0 ||
    Object.keys(e.colors).length > 0 ||
    Object.values(e.partScale).some((s) => s !== 1) ||
    Object.values(e.offsets).some(([x, y, z]) => x !== 0 || y !== 0 || z !== 0) ||
    Object.values(e.rotations).some(([x, y, z]) => x !== 0 || y !== 0 || z !== 0)
  );
}

export interface EditablePart {
  name: string;
  color?: string;
  node: CadNode;
}

export interface EffectiveModel {
  finalNode: CadNode | null;
  multiBodies: NamedBody[] | null;
}

/**
 * The separable parts of a model, or null when it is a single indivisible body.
 * Multi-body assemblies expose their bodies directly; colored single-body models
 * are split on their color() branches (same list the parts panel renders).
 */
export function modelParts(
  baseNode: CadNode | null,
  baseMultiBody: { bodies: NamedBody[] } | null,
): EditablePart[] | null {
  if (baseMultiBody) {
    return baseMultiBody.bodies.map((b) => ({ name: b.name, color: b.color, node: b.node }));
  }
  if (!baseNode) return null;
  const colored = extractColoredParts(baseNode);
  if (colored && colored.length > 1) {
    return colored.map((p, i) => ({ name: p.label ?? `Part ${i + 1}`, color: p.hex, node: p.node }));
  }
  return null;
}

// ── node helpers ────────────────────────────────────────────────────────────

function translateNode(node: CadNode, [x, y, z]: Vec3): CadNode {
  if (x === 0 && y === 0 && z === 0) return node;
  return { type: "translate", x, y, z, child: node };
}

function scaleNode(node: CadNode, factor: number): CadNode {
  if (factor === 1) return node;
  return { type: "scale", factor, child: node };
}

function unionAll(nodes: CadNode[]): CadNode {
  return nodes.reduce((acc, n) => ({ type: "union", a: acc, b: n }));
}

/** Remove every color() wrapper in a node tree, keeping the geometry. */
function stripColors(node: CadNode): CadNode {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object" && "type" in v) {
      const n = v as { type: string; child?: unknown };
      if (n.type === "color") return walk(n.child);
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(n)) out[k] = walk(val);
      return out;
    }
    return v;
  };
  return walk(node) as CadNode;
}

function colorWrap(part: EditablePart): CadNode {
  return part.color
    ? { type: "color", hex: part.color, label: part.name, child: part.node }
    : part.node;
}

/**
 * Scale a part in its OWN local frame rather than around the world origin.
 * Most generator parts are built as "shape at origin, then translate() to its
 * assembly position" — if we naively wrapped the whole node in scale(), that
 * outer translate's distance would scale too, moving the part farther from
 * the assembly center instead of just growing/shrinking it in place. When the
 * node's outermost op IS a translate, scale only its child so the position is
 * left untouched; a part with no such wrapper is already built at its own
 * natural origin, where scaling around 0 is correct anyway.
 */
function scalePartInPlace(node: CadNode, factor: number): CadNode {
  if (factor === 1) return node;
  if (node.type === "translate") {
    return { ...node, child: scaleNode(node.child, factor) };
  }
  return scaleNode(node, factor);
}

/** Same in-place reasoning as scalePartInPlace, for rotation. */
function rotatePartInPlace(node: CadNode, [rx, ry, rz]: Vec3): CadNode {
  const wrap = (n: CadNode): CadNode => {
    let out = n;
    if (rx !== 0) out = { type: "rotate", axis: "x", deg: rx, child: out };
    if (ry !== 0) out = { type: "rotate", axis: "y", deg: ry, child: out };
    if (rz !== 0) out = { type: "rotate", axis: "z", deg: rz, child: out };
    return out;
  };
  if (rx === 0 && ry === 0 && rz === 0) return node;
  if (node.type === "translate") {
    return { ...node, child: wrap(node.child) };
  }
  return wrap(node);
}

/**
 * Build a hole as subtract(child, cylinder) using only existing node types —
 * no new IR needed. The cylinder is centered ON the clicked point and extends
 * symmetrically (±depth) along the snapped axis, so it reliably cuts into the
 * surface regardless of which way the face normal actually pointed (avoids
 * needing to resolve inward/outward sign, which the click alone can't tell).
 */
function holeNode(child: CadNode, hole: HoleEdit): CadNode {
  const r = hole.diameter / 2;
  const len = hole.depth * 2;
  // cylinder() is Z-aligned; rotate onto the target axis before positioning.
  let tool: CadNode = { type: "cylinder", h: len, rBottom: r, rTop: r };
  tool = { type: "translate", x: 0, y: 0, z: -len / 2, child: tool }; // center on its own axis
  if (hole.axis === "x") tool = { type: "rotate", axis: "y", deg: 90, child: tool };
  else if (hole.axis === "y") tool = { type: "rotate", axis: "x", deg: -90, child: tool };
  tool = translateNode(tool, hole.point);
  return { type: "subtract", a: child, b: tool };
}

// ── core ────────────────────────────────────────────────────────────────────

/**
 * Apply delete + per-part scale/offset/holes, merge attach-groups, then append
 * duplicates. Order matters: scale before offset (see scalePartInPlace), holes
 * after offset (so a hole's world-space click point still lands correctly on
 * the part after it's been moved), duplicates last (they copy from the
 * already-edited part so a duplicated part inherits its source's edits).
 */
function editParts(parts: EditablePart[], edits: ModelEdits): EditablePart[] {
  const deleted = new Set(edits.deleted);

  let working: EditablePart[] = parts
    .filter((p) => !deleted.has(p.name))
    .map((p) => {
      const scaled = scalePartInPlace(p.node, edits.partScale[p.name] ?? 1);
      const rotated = rotatePartInPlace(scaled, edits.rotations[p.name] ?? [0, 0, 0]);
      const off = edits.offsets[p.name];
      const moved = off ? translateNode(rotated, off) : rotated;
      const partHoles = edits.holes.filter((h) => h.partName === p.name);
      const holed = partHoles.reduce((n, h) => holeNode(n, h), moved);
      const hex = edits.colors[p.name];
      if (holed === p.node && !hex) return p;
      return { ...p, node: holed, color: hex ?? p.color };
    });

  for (const group of edits.attach) {
    const members = new Set(group.filter((n) => !deleted.has(n)));
    const memberParts = working.filter((p) => members.has(p.name));
    if (memberParts.length < 2) continue;
    const leaderName = group.find((n) => members.has(n))!; // first surviving member
    const leader = memberParts.find((p) => p.name === leaderName) ?? memberParts[0]!;
    const merged: EditablePart = {
      name: leader.name,
      color: leader.color,
      node: unionAll(memberParts.map((p) => p.node)),
    };
    working = working
      .map((p) => (p.name === leaderName ? merged : p))
      .filter((p) => !(members.has(p.name) && p.name !== leaderName));
  }

  for (const dup of edits.duplicates) {
    const source = working.find((p) => p.name === dup.source);
    if (!source) continue;
    working.push({
      name: dup.name,
      color: source.color,
      node: translateNode(source.node, dup.offset),
    });
  }

  return working;
}

/**
 * Build the effective model (node + optional multi-body) from a base model and
 * the active edits. With no edits this returns the base model unchanged.
 */
export function applyModelEdits(
  baseNode: CadNode | null,
  baseMultiBody: { bodies: NamedBody[] } | null,
  edits: ModelEdits,
): EffectiveModel {
  if (!hasEdits(edits)) {
    return { finalNode: baseNode, multiBodies: baseMultiBody ? baseMultiBody.bodies : null };
  }

  const parts = modelParts(baseNode, baseMultiBody);

  // No separable (color-labeled) parts: still let rotate/hole/duplicate edits
  // apply to the body as a single pseudo-part (keyed by SINGLE_BODY_PART_NAME),
  // reusing editParts() so this stays consistent with the multi-part path. A
  // plain scale-only edit set reduces to the exact same output as before,
  // since unionAll() of a single untouched node is that node unchanged.
  if (!parts) {
    if (!baseNode) return { finalNode: null, multiBodies: null };
    // A whole-model color override must win over any color() label inside the
    // DSL (a single labelled body, or a label on just one sub-shape), so drop
    // those inner labels and let the outer colorWrap color the entire object.
    const body = edits.colors[SINGLE_BODY_PART_NAME] ? stripColors(baseNode) : baseNode;
    const edited = editParts([{ name: SINGLE_BODY_PART_NAME, node: body }], edits);
    if (edited.length === 0) return { finalNode: null, multiBodies: null };
    // colorWrap so a user-picked color override (edits.colors) survives — it's
    // a no-op for parts with no color set.
    return { finalNode: scaleNode(unionAll(edited.map(colorWrap)), edits.scale), multiBodies: null };
  }

  const edited = editParts(parts, edits);
  if (edited.length === 0) return { finalNode: null, multiBodies: null };

  // Multi-body assembly: keep separate bodies; scale each about the origin.
  if (baseMultiBody) {
    const bodies: NamedBody[] = edited.map((p) => ({
      name: p.name,
      color: p.color,
      node: scaleNode(p.node, edits.scale),
    }));
    return { finalNode: unionAll(bodies.map((b) => b.node)), multiBodies: bodies };
  }

  // Colored single-body: re-wrap each part in color(), union, scale at the top.
  // evaluate()/exportStep() re-extract the colored parts from this node, so the
  // parts panel and multi-body STEP export keep working after edits.
  const unionNode = unionAll(edited.map(colorWrap));
  return { finalNode: scaleNode(unionNode, edits.scale), multiBodies: null };
}
