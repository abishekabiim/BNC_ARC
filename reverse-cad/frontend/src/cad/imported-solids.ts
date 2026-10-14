/**
 * Geometry a model script holds without being able to say it.
 *
 * An imported STEP is read back into features (backend/tools/parametric/arc_parametric.py) so
 * that it can be edited. What no feature was read for — a free-form body, a piece of one — is
 * not dropped and is not approximated: the script names it,
 *
 *     solid1 = box(41.2, 30, 12.5, "imported:3fa9c2d1e0b7a455")
 *
 * and its geometry (a STEP of that piece alone, exactly as it is in the file) is kept under
 * that key. The three numbers are the piece's size — what a reader that predates the word sees
 * (a block); the key is the first 16 hex digits of the SHA-1 of the piece's STEP data.
 *
 * Who holds the geometry:
 *   - the backend, on disk: backend/assets/imported-solids/<key>.step, served at
 *     GET /api/imported-solid/<key> (backend/src/imported-solids.ts);
 *   - this module, in memory, for the kernel that builds the script: filled by fetch in the
 *     browser (ensureImportedSolids), handed on to the build worker with each model, and read
 *     straight from the backend's folder under Node (build-cli, the backend's script check).
 */

export const IMPORTED_PREFIX = "imported:";

/** A key as the converter writes it: hex digits, 8 to 40 of them. */
export const isImportedKey = (key: unknown): key is string => typeof key === "string" && /^[0-9a-f]{8,40}$/.test(key);

const held = new Map<string, Uint8Array>();

export function provideImportedSolid(key: string, bytes: Uint8Array): void {
  if (isImportedKey(key) && bytes.byteLength > 0) held.set(key, bytes);
}

type NodeProcess = {
  versions?: { node?: string };
  env?: Record<string, string | undefined>;
  getBuiltinModule?: (id: string) => unknown;
};

/** Under Node: the piece from the backend's folder (ARC_SOLID_STORE, else backend/assets/imported-solids beside this checkout). */
function fromDisk(key: string): Uint8Array | undefined {
  const proc = (globalThis as { process?: NodeProcess }).process;
  if (!proc?.versions?.node || typeof proc.getBuiltinModule !== "function") return undefined;
  try {
    const fs = proc.getBuiltinModule("node:fs") as { existsSync(p: string): boolean; readFileSync(p: string): Uint8Array };
    const path = proc.getBuiltinModule("node:path") as { resolve(...p: string[]): string; dirname(p: string): string; join(...p: string[]): string };
    const url = proc.getBuiltinModule("node:url") as { fileURLToPath(u: string): string };
    const dirs: string[] = [];
    if (proc.env?.ARC_SOLID_STORE) dirs.push(proc.env.ARC_SOLID_STORE);
    const here = import.meta.url;
    if (typeof here === "string" && here.startsWith("file:")) {
      dirs.push(path.resolve(path.dirname(url.fileURLToPath(here)), "..", "..", "..", "backend", "assets", "imported-solids"));
    }
    for (const dir of dirs) {
      const file = path.join(dir, `${key}.step`);
      if (fs.existsSync(file)) return new Uint8Array(fs.readFileSync(file));
    }
  } catch { /* not readable here: the caller says so */ }
  return undefined;
}

/** The STEP of a kept piece, if this process has it (or, under Node, can read it from the backend's folder). */
export function importedSolidBytes(key: string): Uint8Array | undefined {
  if (!isImportedKey(key)) return undefined;
  let bytes = held.get(key);
  if (!bytes) {
    bytes = fromDisk(key);
    if (bytes) held.set(key, bytes);
  }
  return bytes;
}

/** Every kept piece a model names, wherever it sits in its tree (a CadNode, a list of bodies — any nesting). */
export function importedKeys(tree: unknown): string[] {
  const found = new Set<string>();
  const walk = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) walk(x); return; }
    const o = v as Record<string, unknown>;
    if (o.type === "imported" && isImportedKey(o.key)) { found.add(o.key); return; }
    for (const k in o) walk(o[k]);
  };
  walk(tree);
  return [...found];
}

/**
 * Make sure this process holds every one of these pieces, fetching what it lacks from the
 * backend. Rejects, naming the piece, when one cannot be had: a model must not be built
 * without part of itself.
 */
export async function ensureImportedSolids(
  keys: string[],
  fetchOne: (key: string) => Promise<Uint8Array> = async (key) => {
    const res = await fetch(`/api/imported-solid/${key}`);
    if (!res.ok) throw new Error(`the backend answered ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  },
): Promise<void> {
  for (const key of keys) {
    if (importedSolidBytes(key)) continue;
    try {
      provideImportedSolid(key, await fetchOne(key));
    } catch (e) {
      throw new Error(`The geometry of imported piece ${key} could not be loaded (${(e as Error).message}). Import the STEP file again.`);
    }
    if (!held.has(key)) throw new Error(`The geometry of imported piece ${key} is empty. Import the STEP file again.`);
  }
}

/** For the build worker: the pieces a model names that have not been handed to it yet. Marks them as handed. */
export function importedSolidsToSend(tree: unknown, sent: Set<string>): Array<{ key: string; bytes: Uint8Array }> {
  const out: Array<{ key: string; bytes: Uint8Array }> = [];
  for (const key of importedKeys(tree)) {
    if (sent.has(key)) continue;
    const bytes = importedSolidBytes(key);
    if (!bytes) continue;
    sent.add(key);
    out.push({ key, bytes });
  }
  return out;
}
