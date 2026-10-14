/**
 * Structural clones of the frontend SketchPlane, SketchSegment, SketchDef types.
 * Declared here so the kernel module has no imports from the frontend.
 */

export type SketchPlane = "xy" | "xz" | "yz";

export type SketchSegment =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "arc"; cx: number; cy: number; r: number; a1: number; a2: number }
  | { kind: "circle"; cx: number; cy: number; r: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "spline"; points: Array<[number, number]> }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { kind: "polygon"; points: Array<[number, number]> };

export interface SketchDef {
  plane: SketchPlane;
  segments: SketchSegment[];
}
