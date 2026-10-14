/**
 * Extracts editable numeric parameters from DSL code for a specific part name.
 * Each PartParam carries the exact character range so it can be replaced in-place.
 */

export interface PartParam {
  /** Unique key: `${charStart}` */
  id: string;
  /** Absolute character start of the number in the full code string. */
  charStart: number;
  /** Absolute character end (exclusive). */
  charEnd: number;
  /** Parsed numeric value. */
  value: number;
  /** Human-readable label, e.g. "Width", "Radius". */
  label: string;
  /** DSL function this param belongs to, e.g. "box", "translate". */
  funcName: string;
  /** Suggested unit label shown next to the input. */
  unit: string;
}

// For each function, define argument labels in order.
// null → skip (shape/variable arg, not a number we expose for editing).
const FUNC_ARGS: Record<string, Array<string | null>> = {
  box:       ["Width", "Depth", "Height"],
  cylinder:  ["Height", "Radius"],
  sphere:    ["Radius"],
  cone:      ["Height", "Radius 1", "Radius 2"],
  torus:     ["Major R", "Minor R"],
  fillet:    [null, "Radius"],
  chamfer:   [null, "Distance"],
  translate: [null, "X", "Y", "Z"],
  rotateX:   [null, "Angle"],
  rotateY:   [null, "Angle"],
  rotateZ:   [null, "Angle"],
  scale:     [null, "Scale"],
  extrude:   [null, "Depth"],
  revolve:   [null, "Angle"],
  offset:    [null, "Distance"],
};

const ANGLE_FUNCS = new Set(["rotateX", "rotateY", "rotateZ", "revolve"]);

/** Split a comma-separated argument string respecting nested parens. */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") { depth++; cur += ch; }
    else if (ch === ")") { depth--; cur += ch; }
    else if (ch === "," && depth === 0) { out.push(cur); cur = ""; }
    else { cur += ch; }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Find all lines in `code` where `varName = funcName(...)` and extract
 * numeric literals as editable parameters.
 */
export function extractPartParams(code: string, partName: string): PartParam[] {
  const lines = code.split("\n");
  const results: PartParam[] = [];
  const seenIds = new Set<string>();
  let lineStart = 0;

  for (const line of lines) {
    // Match: identifier = funcName(...)
    const m = line.match(/^(\w+)\s*=\s*(\w+)\s*\((.+)\)\s*$/);
    // (box(w, d, h, "imported:...") is a piece kept from an imported file: its numbers are its size, not a setting)
    if (m && m[1] === partName && !line.includes('"imported:')) {
      const funcName = m[2];
      const argLabels = FUNC_ARGS[funcName];

      if (argLabels) {
        const parenOpen = line.indexOf("(");
        const parenClose = line.lastIndexOf(")");
        if (parenOpen === -1 || parenClose === -1) { lineStart += line.length + 1; continue; }

        const argsStr = line.slice(parenOpen + 1, parenClose);
        const args = splitArgs(argsStr);
        const unit = ANGLE_FUNCS.has(funcName) ? "°" : "mm";

        let argOffset = parenOpen + 1; // position within line of this arg's start

        for (let i = 0; i < args.length; i++) {
          const rawArg = args[i];
          const label = argLabels[i] ?? null;

          if (label !== null) {
            const trimmed = rawArg.trim();
            // Only expose pure numeric literals (int or float, optionally negative)
            if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
              const leading = rawArg.indexOf(trimmed);
              const charStart = lineStart + argOffset + leading;
              const charEnd = charStart + trimmed.length;
              const id = `${charStart}`;
              if (!seenIds.has(id)) {
                seenIds.add(id);
                results.push({
                  id,
                  charStart,
                  charEnd,
                  value: parseFloat(trimmed),
                  label,
                  funcName,
                  unit,
                });
              }
            }
          }

          argOffset += rawArg.length + 1; // +1 for comma
        }
      }
    }

    lineStart += line.length + 1; // +1 for \n
  }

  return results;
}

/**
 * Replace the number at [charStart, charEnd) with `newValue`.
 * Returns the updated code string with all other positions intact.
 */
export function applyParamEdit(
  code: string,
  charStart: number,
  charEnd: number,
  newValue: number,
): string {
  // Format: keep integer when possible, up to 4 decimal places otherwise.
  const formatted = Number.isInteger(newValue) ? String(newValue) : newValue.toFixed(4).replace(/\.?0+$/, "");
  return code.slice(0, charStart) + formatted + code.slice(charEnd);
}
