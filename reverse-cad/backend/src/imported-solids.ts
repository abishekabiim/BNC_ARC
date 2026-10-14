/**
 * Geometry a model script holds without being able to say it — kept here, by key.
 *
 * An imported STEP is read back into features so that it can be edited (tools/parametric,
 * POST /api/import/step-script). What no feature was read for is neither dropped nor
 * approximated: the script names the piece,
 *
 *     solid1 = box(41.2, 30, 12.5, "imported:3fa9c2d1e0b7a455")
 *
 * and the piece's own STEP — exactly as it is in the file — is written to
 * assets/imported-solids/<key>.step. The key is the SHA-1 of that STEP's data (its first 16
 * hex digits), so the same piece is the same file however often it is imported.
 *
 * Whoever builds the script fetches the piece from here: the browser at
 * GET /api/imported-solid/<key>, the command-line build tools straight from the folder
 * (frontend/src/cad/imported-solids.ts). A script that names a piece is only as good as this
 * folder — the files in it are part of the models that name them.
 */
import * as fs from "fs";
import * as path from "path";

/** Where the pieces are kept. ARC_SOLID_STORE overrides it (the build tools read the same variable). */
export const SOLID_STORE = process.env.ARC_SOLID_STORE || path.resolve(__dirname, "..", "assets", "imported-solids");

/** A key as the converter writes it: hex digits, 8 to 40 of them — and nothing that could leave the folder. */
export const isSolidKey = (key: unknown): key is string => typeof key === "string" && /^[0-9a-f]{8,40}$/.test(key);

/** The keys a script names, in the order it names them. */
export function solidKeysIn(script: string): string[] {
  const out: string[] = [];
  for (const m of script.matchAll(/"imported:([0-9a-f]{8,40})"/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

/**
 * Write the pieces a converter run handed over (key → base64 STEP). Returns the keys now
 * on disk. A piece that is already there is left as it is: same key, same geometry.
 */
export function saveImportedSolids(solids: unknown, dir: string = SOLID_STORE): string[] {
  if (!solids || typeof solids !== "object") return [];
  const kept: string[] = [];
  for (const [key, b64] of Object.entries(solids as Record<string, unknown>)) {
    if (!isSolidKey(key) || typeof b64 !== "string" || b64.length < 200) continue;
    const file = path.join(dir, `${key}.step`);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(dir, { recursive: true });
      // (whole or not at all: a build tool may be reading the folder at this moment)
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, Buffer.from(b64, "base64"));
      fs.renameSync(tmp, file);
    }
    kept.push(key);
  }
  return kept;
}

/** The file of a kept piece, or null when this folder does not have it. */
export function importedSolidFile(key: string, dir: string = SOLID_STORE): string | null {
  if (!isSolidKey(key)) return null;
  const file = path.join(dir, `${key}.step`);
  return fs.existsSync(file) ? file : null;
}

/** The pieces a script names that this folder does not have (a script must not be offered without them). */
export function missingSolids(script: string, dir: string = SOLID_STORE): string[] {
  return solidKeysIn(script).filter((key) => !importedSolidFile(key, dir));
}
