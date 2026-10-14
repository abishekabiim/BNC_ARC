/**
 * Parses DSL source text into a list of FeatureItem objects for the Feature Tree panel.
 *
 * We parse the raw DSL text rather than walking the IR tree so that variable
 * names — which exist only in the source — are preserved in the display.
 */

export type FeatureKind =
  | "box" | "cylinder" | "sphere"
  | "sketch" | "extrude" | "revolve"
  | "fillet" | "chamfer"
  | "union" | "subtract"
  | "translate" | "rotateX" | "rotateY" | "rotateZ"
  | "linearPattern" | "circularPattern" | "mirror"
  | "other";

export interface FeatureItem {
  /** Variable name, if this line is an assignment. Null for bare calls. */
  name: string | null;
  /** Canonical operation kind. */
  kind: FeatureKind;
  /** Raw operation name from source (may differ from kind for method calls). */
  op: string;
  /** Raw argument string (trimmed). */
  args: string;
  /** 0-based index of the source line. */
  line: number;
}

const KIND_MAP: Record<string, FeatureKind> = {
  box:             "box",
  cylinder:        "cylinder",
  sphere:          "sphere",
  sketch:          "sketch",
  extrude:         "extrude",
  revolve:         "revolve",
  fillet:          "fillet",
  chamfer:         "chamfer",
  union:           "union",
  subtract:        "subtract",
  translate:       "translate",
  rotateX:         "rotateX",
  rotateY:         "rotateY",
  rotateZ:         "rotateZ",
  linearPattern:   "linearPattern",
  circularPattern: "circularPattern",
  mirror:          "mirror",
};

export function toKind(op: string): FeatureKind {
  return KIND_MAP[op] ?? "other";
}

export function parseDslFeatures(code: string): FeatureItem[] {
  const items: FeatureItem[] = [];
  const lines = code.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const t = raw.trim();

    if (!t || t.startsWith("//") || t.startsWith("#")) continue;

    // Bare assignment: name = op(args...)
    const assignMatch = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.*?)\)\s*;?$/);
    if (assignMatch) {
      const [, varName, op, args] = assignMatch;
      items.push({ name: varName!, kind: toKind(op!), op: op!, args: (args ?? "").trim(), line: i });
      continue;
    }

    // Bare call with possible return: op(args...) — last line is the result
    const callMatch = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.*?)\)\s*;?$/);
    if (callMatch) {
      const [, op, args] = callMatch;
      items.push({ name: null, kind: toKind(op!), op: op!, args: (args ?? "").trim(), line: i });
      continue;
    }

    // Sketch method calls: sk.line(...), sk.rectangle(...)
    const methodMatch = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\.\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.*?)\)\s*;?$/);
    if (methodMatch) {
      const [, obj, method, args] = methodMatch;
      items.push({ name: null, kind: toKind(method!), op: `${obj!}.${method!}`, args: (args ?? "").trim(), line: i });
    }
  }

  return items;
}

/** Icon character for each feature kind. */
export const FEATURE_ICONS: Record<FeatureKind, string> = {
  box:             "▭",
  cylinder:        "⊙",
  sphere:          "○",
  sketch:          "✏",
  extrude:         "↑",
  revolve:         "↺",
  fillet:          "⌒",
  chamfer:         "◢",
  union:           "⊕",
  subtract:        "⊖",
  translate:       "↗",
  rotateX:         "↻",
  rotateY:         "↻",
  rotateZ:         "↻",
  linearPattern:   "⋯",
  circularPattern: "◉",
  mirror:          "↔",
  other:           "·",
};
