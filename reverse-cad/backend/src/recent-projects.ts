/**
 * Recent Projects — the objects the user has downloaded from this app, as one list.
 *
 * Two sources:
 *  - every download the app makes is recorded here: the file, the object's name, a picture of it
 *    and the script it was built from. A browser download lands wherever the browser puts it and
 *    the app is never told where, so the copy kept here is what makes the list complete;
 *  - folders the user keeps downloads in (they are moved out of Downloads by hand) are read in
 *    place.
 *
 * An entry is a FILE, known by its content (SHA-1, first 16 hex digits): a download that later
 * turns up in a watched folder is one entry, not two, and its name and picture follow the file
 * when it is renamed or moved. The list shows each OBJECT once: the files of one object (named
 * alike - every STEP export is a new file, its header carries the time) are one card, the newest,
 * and taking it off the list or renaming it does that for all of them.
 *
 * Nothing in a watched folder is ever written, renamed or removed. "Remove" hides the entry in
 * this list; the object's name is kept here, beside the list, not in the file's name.
 *
 * On disk (assets/recent-projects, not under version control):
 *   index.json           folders, what is known about each entry, the files seen in the folders
 *   files/<id>.<ext>     the downloads the app recorded
 *   thumbs/<id>.png      pictures
 *   scripts/<id>.dsl     the script a recorded download was built from
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

/** Where the list is kept. ARC_RECENT_STORE overrides it (the tests use a folder of their own). */
export const RECENT_STORE = process.env.ARC_RECENT_STORE || path.resolve(__dirname, "..", "assets", "recent-projects");

/** How many recorded downloads keep their file here; older ones stay listed only while a watched folder has them. */
export const KEPT_DOWNLOADS = 100;

const FORMATS: Record<string, string> = {
  ".step": "STEP", ".stp": "STEP", ".stl": "STL", ".fcstd": "FCStd",
  ".igs": "IGES", ".iges": "IGES", ".brep": "BREP", ".brp": "BREP",
};

/** The CAD format a file name stands for, or null when it is not a model file. */
export function formatOf(fileName: string): string | null {
  return FORMATS[path.extname(fileName).toLowerCase()] ?? null;
}

/** An entry's id: hex digits, 16 of them - and nothing that could leave the folder. */
export const isProjectId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{16}$/.test(id);

export interface RecentProject {
  id: string;
  /** The object's name: given by the app or the user, else read from the file name. */
  name: string;
  /** False when no name is known (the file is called after the request that made it, or after nothing). */
  named: boolean;
  /** A parametric export (…-parametric.FCStd). */
  parametric: boolean;
  fileName: string;
  format: string;
  bytes: number;
  /** When it was downloaded (ms). */
  at: number;
  /** The watched folder the file is in, or null when only the app's own copy exists. */
  folder: string | null;
  origin: "download" | "folder";
  /** When its picture was made (ms), or null when it has none. */
  thumbAt: number | null;
  /** The script it was built from is kept: it opens as the model itself, not as an imported file. */
  script: boolean;
  /** How many downloads of this object there are (this one, the newest, included). */
  copies: number;
}

export interface RecentFolder { path: string; ok: boolean; count: number; error?: string }

export interface RecentList { projects: RecentProject[]; folders: RecentFolder[]; hidden: number }

interface Item {
  name?: string;
  hidden?: boolean;
  download?: { fileName: string; bytes: number; at: number };
  thumbAt?: number;
  script?: boolean;
}
interface Seen { bytes: number; mtimeMs: number; id: string }
interface Index { folders: string[]; items: Record<string, Item>; seen: Record<string, Seen> }

/* ── names ─────────────────────────────────────────────────────────────────── */

/** What the app calls a download it has no name for, and other stems that name nothing. */
const NO_NAME = /^(anvil draw 3d model|bnc arc model|model|untitled|export|download|step|part|object|file)$/i;
/** A request typed in the chat ("create a 3D model of this image") is not the object's name. */
const A_REQUEST = /^(please |can you |could you )?(create|make|build|generate|design|draw|convert|give|show|turn)\b.*\b(3d|model|image|drawing|picture|photo|step|object|part|this)\b/i;

/** Two names are the same object when their letters and digits agree, case and punctuation aside. */
export function sameObjectKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when a name says what the object is (and not how it was asked for). */
export function isObjectName(name: string): boolean {
  const words = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return words.length > 0 && !NO_NAME.test(words) && !A_REQUEST.test(words);
}

/**
 * The object's name as far as a file name tells it. The app's downloads are called
 * "<name>[-parametric]-<yyyymmdd>-<hhmm>.<ext>"; a browser adds " (2)" to a second copy.
 */
export function objectName(fileName: string): { name: string; named: boolean; parametric: boolean } {
  let stem = path.basename(fileName).replace(/\.[A-Za-z0-9]+$/, "");
  stem = stem.replace(/\s*\(\d+\)$/, "");
  stem = stem.replace(/[-_ ]\d{8}(?:[-_ ]\d{4,6})?$/, "");
  const parametric = /[-_ ]parametric$/i.test(stem);
  if (parametric) stem = stem.replace(/[-_ ]parametric$/i, "");
  const words = stem.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!isObjectName(words)) return { name: "Unnamed object", named: false, parametric };
  return { name: words.charAt(0).toUpperCase() + words.slice(1), named: true, parametric };
}

/* ── the index ─────────────────────────────────────────────────────────────── */

function loadIndex(dir: string): Index {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")) as Partial<Index>;
    return {
      folders: Array.isArray(raw.folders) ? raw.folders.filter((f): f is string => typeof f === "string") : [],
      items: raw.items && typeof raw.items === "object" ? raw.items : {},
      seen: raw.seen && typeof raw.seen === "object" ? raw.seen : {},
    };
  } catch {
    return { folders: [], items: {}, seen: {} };
  }
}

function saveIndex(dir: string, index: Index): void {
  fs.mkdirSync(dir, { recursive: true });
  // (whole or not at all: a listing may be reading it at this moment)
  const file = path.join(dir, "index.json");
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(index, null, 1));
  fs.renameSync(tmp, file);
}

const sameFolder = (a: string, b: string): boolean =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

const storeFile = (dir: string, id: string, fileName: string): string =>
  path.join(dir, "files", `${id}${path.extname(fileName).toLowerCase()}`);
const thumbFileOf = (dir: string, id: string): string => path.join(dir, "thumbs", `${id}.png`);
const scriptFileOf = (dir: string, id: string): string => path.join(dir, "scripts", `${id}.dsl`);

const drop = (file: string): void => { try { fs.unlinkSync(file); } catch { /* not there */ } };

/* ── content ids ───────────────────────────────────────────────────────────── */

const HASH_WHOLE_UP_TO = 64 * 1024 * 1024;
const HASH_HEAD = 8 * 1024 * 1024;

/** The id of a file's content. A very large file is known by its first 8 MB and its length. */
export function idOfBytes(data: Buffer): string {
  const h = crypto.createHash("sha1");
  if (data.length <= HASH_WHOLE_UP_TO) h.update(data);
  else { h.update(data.subarray(0, HASH_HEAD)); h.update(`|${data.length}`); }
  return h.digest("hex").slice(0, 16);
}

async function idOfFile(file: string, bytes: number): Promise<string> {
  if (bytes <= HASH_WHOLE_UP_TO) return idOfBytes(await fs.promises.readFile(file));
  const handle = await fs.promises.open(file, "r");
  try {
    const head = Buffer.alloc(HASH_HEAD);
    await handle.read(head, 0, HASH_HEAD, 0);
    const h = crypto.createHash("sha1");
    h.update(head); h.update(`|${bytes}`);
    return h.digest("hex").slice(0, 16);
  } finally { await handle.close(); }
}

/* ── watched folders ───────────────────────────────────────────────────────── */

/** A network drive that has gone away answers after a long time or never: a listing does not wait for it. */
function within<T>(ms: number, work: Promise<T>, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} did not answer within ${Math.round(ms / 1000)} s`)), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

interface FolderFile { file: string; fileName: string; bytes: number; mtimeMs: number; id: string }

async function readFolder(folder: string, seen: Record<string, Seen>, waitMs: number): Promise<{ ok: boolean; error?: string; files: FolderFile[] }> {
  const read = async (): Promise<FolderFile[]> => {
    const out: FolderFile[] = [];
    for (const entry of await fs.promises.readdir(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !formatOf(entry.name) || entry.name.startsWith("~$")) continue;
      const file = path.join(folder, entry.name);
      const stat = await fs.promises.stat(file);
      if (stat.size === 0) continue;
      const known = seen[file];
      const id = known && known.bytes === stat.size && known.mtimeMs === stat.mtimeMs
        ? known.id
        : await idOfFile(file, stat.size);
      out.push({ file, fileName: entry.name, bytes: stat.size, mtimeMs: stat.mtimeMs, id });
    }
    return out;
  };
  try {
    return { ok: true, files: await within(waitMs, read(), "The folder") };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    const error = code === "ENOENT" ? "This folder was not found." : code === "EACCES" || code === "EPERM" ? "This folder cannot be read." : (e as Error).message;
    return { ok: false, error, files: [] };
  }
}

/* ── the list ──────────────────────────────────────────────────────────────── */

/**
 * Everything the user has downloaded, newest first: the files in the watched folders and the
 * downloads recorded here, each file once.
 */
export async function listRecentProjects(dir: string = RECENT_STORE, waitMs = 20_000): Promise<RecentList> {
  const before = loadIndex(dir);
  const read = await Promise.all(before.folders.map((folder) => readFolder(folder, before.seen, waitMs)));

  // (the folders were read without holding the index: take it again, so that a download recorded meanwhile is kept)
  const index = loadIndex(dir);
  const inFolders = new Map<string, FolderFile>();
  const folders: RecentFolder[] = [];
  let changed = false;
  index.folders.forEach((folder) => {
    const at = before.folders.findIndex((f) => sameFolder(f, folder));
    const result = at >= 0 ? read[at]! : { ok: true, files: [] as FolderFile[] };
    folders.push({ path: folder, ok: result.ok, count: result.files.length, ...(result.error ? { error: result.error } : {}) });
    for (const f of result.files) {
      // (the same file in two folders is shown where it was seen first)
      if (!inFolders.has(f.id)) inFolders.set(f.id, f);
      const known = index.seen[f.file];
      if (!known || known.id !== f.id || known.bytes !== f.bytes || known.mtimeMs !== f.mtimeMs) {
        index.seen[f.file] = { bytes: f.bytes, mtimeMs: f.mtimeMs, id: f.id };
        changed = true;
      }
    }
    // A file that has left a folder that was read is forgotten (a folder that did not answer says nothing).
    if (result.ok) {
      const here = new Set(result.files.map((f) => f.file));
      for (const file of Object.keys(index.seen)) {
        if (sameFolder(path.dirname(file), folder) && !here.has(file)) { delete index.seen[file]; changed = true; }
      }
    }
  });
  for (const file of Object.keys(index.seen)) {
    if (!index.folders.some((folder) => sameFolder(path.dirname(file), folder))) { delete index.seen[file]; changed = true; }
  }
  if (changed) saveIndex(dir, index);

  const projects: RecentProject[] = [];
  let hidden = 0;
  const ids = new Set<string>([...inFolders.keys(), ...Object.keys(index.items).filter((id) => index.items[id]!.download)]);
  for (const id of ids) {
    const item = index.items[id] ?? {};
    const found = inFolders.get(id);
    if (item.hidden) { hidden++; continue; }
    const fileName = found?.fileName ?? item.download!.fileName;
    const format = formatOf(fileName);
    if (!format) continue;
    const said = objectName(fileName);
    projects.push({
      id,
      name: item.name ?? said.name,
      named: item.name ? true : said.named,
      parametric: said.parametric,
      fileName,
      format,
      bytes: found?.bytes ?? item.download!.bytes,
      at: item.download?.at ?? Math.round(found!.mtimeMs),
      folder: found ? path.dirname(found.file) : null,
      origin: item.download ? "download" : "folder",
      thumbAt: item.thumbAt && fs.existsSync(thumbFileOf(dir, id)) ? item.thumbAt : null,
      script: !!item.script && fs.existsSync(scriptFileOf(dir, id)),
      copies: 1,
    });
  }
  projects.sort((a, b) => b.at - a.at || a.name.localeCompare(b.name));
  // One card per object: the newest download of it stands for the others. A file without a name is its own.
  const byObject = new Map<string, RecentProject>();
  const listed: RecentProject[] = [];
  for (const p of projects) {
    const key = p.named ? sameObjectKey(p.name) : "";
    const newest = key ? byObject.get(key) : undefined;
    if (newest) { newest.copies++; continue; }
    if (key) byObject.set(key, p);
    listed.push(p);
  }
  return { projects: listed, folders, hidden };
}

/** Where an entry's file is: the copy kept here, else the file in a watched folder (as it was last seen). */
export function recentFile(id: string, dir: string = RECENT_STORE): { file: string; fileName: string } | null {
  if (!isProjectId(id)) return null;
  const index = loadIndex(dir);
  const download = index.items[id]?.download;
  if (download) {
    const file = storeFile(dir, id, download.fileName);
    if (fs.existsSync(file)) return { file, fileName: download.fileName };
  }
  for (const [file, seen] of Object.entries(index.seen)) {
    if (seen.id !== id || !index.folders.some((folder) => sameFolder(path.dirname(file), folder))) continue;
    try {
      const stat = fs.statSync(file);
      if (stat.isFile() && stat.size === seen.bytes && stat.mtimeMs === seen.mtimeMs) return { file, fileName: path.basename(file) };
    } catch { /* gone since it was seen */ }
  }
  return null;
}

const knows = (index: Index, id: string): boolean =>
  !!index.items[id] || Object.values(index.seen).some((s) => s.id === id);

/** The name each entry is listed under, for the entries that have one (what listRecentProjects shows). */
function listedNames(index: Index): Map<string, string> {
  const fileOf = new Map<string, string>();
  for (const [file, s] of Object.entries(index.seen)) if (!fileOf.has(s.id)) fileOf.set(s.id, path.basename(file));
  for (const [id, it] of Object.entries(index.items)) if (it.download && !fileOf.has(id)) fileOf.set(id, it.download.fileName);
  const names = new Map<string, string>();
  for (const [id, fileName] of fileOf) {
    const given = index.items[id]?.name;
    const said = objectName(fileName);
    if (given) names.set(id, given); else if (said.named) names.set(id, said.name);
  }
  return names;
}

/** The entries that are the same object as this one, itself included (an entry without a name is alone). */
function sameObject(index: Index, id: string): string[] {
  const names = listedNames(index);
  const own = names.get(id);
  if (!own) return [id];
  const key = sameObjectKey(own);
  return [...names].filter(([, n]) => sameObjectKey(n) === key).map(([other]) => other);
}

/* ── recording a download ──────────────────────────────────────────────────── */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isPng = (data: Buffer): boolean => data.length > 100 && data.length <= 4 * 1024 * 1024 && data.subarray(0, 8).equals(PNG);

function write(file: string, data: Buffer | string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

/**
 * Keep a download the app has just made. Returns its id, or null when the file is not a model.
 * The same file downloaded again is the same entry, moved to the top.
 */
export function recordDownload(
  input: { fileName: string; data: Buffer; name?: string | null; script?: string | null; thumb?: Buffer | null; at?: number },
  dir: string = RECENT_STORE,
): string | null {
  const fileName = path.basename(String(input.fileName ?? "")).slice(0, 200);
  if (!formatOf(fileName) || !input.data || input.data.length === 0) return null;
  const id = idOfBytes(input.data);
  const index = loadIndex(dir);
  const item: Item = index.items[id] ?? {};
  const file = storeFile(dir, id, fileName);
  if (!fs.existsSync(file)) write(file, input.data);
  item.download = { fileName, bytes: input.data.length, at: input.at ?? Date.now() };
  delete item.hidden;
  const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (name && isObjectName(name) && !item.name) item.name = name;
  if (typeof input.script === "string" && input.script.trim()) { write(scriptFileOf(dir, id), input.script); item.script = true; }
  if (input.thumb && isPng(input.thumb)) { write(thumbFileOf(dir, id), input.thumb); item.thumbAt = Date.now(); }
  index.items[id] = item;

  // Only the newest downloads keep their file here.
  const recorded = Object.entries(index.items).filter(([, it]) => it.download).sort((a, b) => b[1].download!.at - a[1].download!.at);
  for (const [oldId, old] of recorded.slice(KEPT_DOWNLOADS)) {
    drop(storeFile(dir, oldId, old.download!.fileName));
    drop(scriptFileOf(dir, oldId));
    delete old.download; delete old.script;
    if (!old.name && !old.hidden && !old.thumbAt) delete index.items[oldId];
  }
  saveIndex(dir, index);
  return id;
}

/* ── pictures, scripts, names ──────────────────────────────────────────────── */

/** Keep a picture (PNG) of an entry. False when the entry is not known or the data is not a picture. */
export function saveThumb(id: string, png: Buffer, dir: string = RECENT_STORE): boolean {
  if (!isProjectId(id) || !isPng(png)) return false;
  const index = loadIndex(dir);
  if (!knows(index, id)) return false;
  write(thumbFileOf(dir, id), png);
  index.items[id] = { ...(index.items[id] ?? {}), thumbAt: Date.now() };
  saveIndex(dir, index);
  return true;
}

export function thumbFile(id: string, dir: string = RECENT_STORE): string | null {
  if (!isProjectId(id)) return null;
  const file = thumbFileOf(dir, id);
  return fs.existsSync(file) ? file : null;
}

export function recentScript(id: string, dir: string = RECENT_STORE): string | null {
  if (!isProjectId(id)) return null;
  try { return fs.readFileSync(scriptFileOf(dir, id), "utf8"); } catch { return null; }
}

/**
 * Give an object its name - every download of it, so that they stay one card. An empty name goes back
 * to what each file's name says.
 */
export function renameProject(id: string, name: string, dir: string = RECENT_STORE): boolean {
  if (!isProjectId(id)) return false;
  const index = loadIndex(dir);
  if (!knows(index, id)) return false;
  const clean = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  for (const one of sameObject(index, id)) {
    const item: Item = index.items[one] ?? {};
    if (clean) item.name = clean; else delete item.name;
    if (Object.keys(item).length) index.items[one] = item; else delete index.items[one];
  }
  saveIndex(dir, index);
  return true;
}

/**
 * Take an object off the list - every download of it, or the next older one would take its place.
 * The copies kept here go; a file in a watched folder is the user's own and stays where it is - its
 * entry is only hidden.
 */
export function removeProject(id: string, dir: string = RECENT_STORE): boolean {
  if (!isProjectId(id)) return false;
  const index = loadIndex(dir);
  if (!knows(index, id)) return false;
  for (const one of sameObject(index, id)) {
    const item: Item = index.items[one] ?? {};
    if (item.download) drop(storeFile(dir, one, item.download.fileName));
    drop(scriptFileOf(dir, one));
    drop(thumbFileOf(dir, one));
    // (a file that is in no folder is gone with its copy: nothing is left to hide, or to show again)
    if (Object.values(index.seen).some((s) => s.id === one)) index.items[one] = { hidden: true, ...(item.name ? { name: item.name } : {}) };
    else delete index.items[one];
  }
  saveIndex(dir, index);
  return true;
}

/** Show again every entry that was taken off the list and whose file is still in a watched folder. */
export function restoreHidden(dir: string = RECENT_STORE): number {
  const index = loadIndex(dir);
  let n = 0;
  for (const [id, item] of Object.entries(index.items)) {
    if (!item.hidden) continue;
    delete item.hidden; n++;
    if (Object.keys(item).length === 0) delete index.items[id];
  }
  if (n) saveIndex(dir, index);
  return n;
}

/* ── folders ───────────────────────────────────────────────────────────────── */

/** Watch a folder the user keeps downloads in. Returns an error text, or null when it is watched now. */
export async function addFolder(folder: string, dir: string = RECENT_STORE, waitMs = 8000): Promise<string | null> {
  const typed = String(folder ?? "").trim().replace(/^"(.*)"$/, "$1").trim();
  if (!typed) return "Give the folder's full path.";
  if (!path.isAbsolute(typed)) return "Give the folder's full path, starting at the drive (for example D:\\CAD\\exports).";
  const resolved = path.resolve(typed);
  try {
    const stat = await within(waitMs, fs.promises.stat(resolved), "The folder");
    if (!stat.isDirectory()) return "That is a file, not a folder.";
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? "This folder was not found." : (e as Error).message;
  }
  const index = loadIndex(dir);
  if (index.folders.some((f) => sameFolder(f, resolved))) return null;
  index.folders.push(resolved);
  saveIndex(dir, index);
  return null;
}

/** Stop watching a folder. Its files are left as they are; what was recorded as downloaded stays listed. */
export function removeFolder(folder: string, dir: string = RECENT_STORE): boolean {
  const index = loadIndex(dir);
  const kept = index.folders.filter((f) => !sameFolder(f, path.resolve(String(folder ?? ""))));
  if (kept.length === index.folders.length) return false;
  index.folders = kept;
  saveIndex(dir, index);
  return true;
}
