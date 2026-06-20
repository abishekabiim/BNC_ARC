/**
 * Tier-1 export validation — pure byte-level checks, no WASM dependency.
 *
 * Runs synchronously after every kernel export call and before the browser
 * download is triggered.  Validates file-format signatures and minimum byte
 * counts so that corrupt or empty exports are surfaced immediately as error
 * banners rather than silently downloaded.
 */

export type ExportFormat = "step" | "stl" | "brep" | "iges";

export interface ValidationResult {
  ok:       boolean;
  warning?: string;   // non-fatal — show badge, still download
  error?:   string;   // fatal    — show banner, suppress download
}

// ─────────────────────────────────────────────────────────────────────────────
// Thresholds
// ─────────────────────────────────────────────────────────────────────────────

const MIN_BYTES: Record<ExportFormat, number> = {
  step:  500,   // trivial STEP for a single box is ~2 KB
  stl:    50,   // zero-triangle ASCII STL is ~22 bytes ("solid\nendsolid\n")
  brep:  100,
  iges:  200,
};

// ─────────────────────────────────────────────────────────────────────────────
// Header helpers
// ─────────────────────────────────────────────────────────────────────────────

function ascii(bytes: Uint8Array, start: number, len: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + len));
}

function hasHeader(bytes: Uint8Array, format: ExportFormat): boolean {
  switch (format) {
    case "step":
      // ISO-10303-21; on the first line
      return ascii(bytes, 0, 20).includes("ISO-10303-21;");

    case "stl":
      // ASCII STL always opens with "solid" (space or name follows)
      return ascii(bytes, 0, 5) === "solid";

    case "brep":
      // OCCT BREP: "CASCADE Topology V..." (current) or "DBRep_DrawableShape" (legacy)
      return ascii(bytes, 0, 7) === "CASCADE" || ascii(bytes, 0, 4) === "DBRe";

    case "iges":
      // Fixed 80-column format.  Column 73 (0-based index 72) of the first
      // line is the section code; the Start section always uses 'S' (0x53).
      return bytes.length >= 80 && bytes[72] === 0x53;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public validator
// ─────────────────────────────────────────────────────────────────────────────

export function validateExport(bytes: Uint8Array, format: ExportFormat): ValidationResult {
  if (bytes.length < MIN_BYTES[format]) {
    const msg = format === "stl"
      ? "STL export produced empty geometry — shape may be degenerate"
      : `${format.toUpperCase()} export is too small (${bytes.length} B) — possible empty geometry`;
    return { ok: false, error: msg };
  }

  if (!hasHeader(bytes, format)) {
    return { ok: false, error: `${format.toUpperCase()} export has invalid file header` };
  }

  return { ok: true };
}
