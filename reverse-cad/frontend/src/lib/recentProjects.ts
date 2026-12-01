/**
 * Recent Projects: how the list is read out on the page — sizes, dates, the months it is
 * grouped by, what the search box and the format keys let through.
 */
import type { RecentProject } from "../api";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** 2994570 → "2.9 MB". */
export function formatBytes(bytes: number): string {
  if (!(bytes > 0)) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** "06 Oct 2026" — the day as a drawing's title block writes it. */
export function formatDay(at: number): string {
  const d = new Date(at);
  return `${p2(d.getDate())} ${MONTHS[d.getMonth()]!.slice(0, 3)} ${d.getFullYear()}`;
}

/** "11:21" */
export function formatTime(at: number): string {
  const d = new Date(at);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export interface MonthGroup { key: string; label: string; items: RecentProject[] }

/** The list in the order it came (newest first), cut where the month changes. */
export function groupByMonth(projects: RecentProject[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const p of projects) {
    const d = new Date(p.at);
    const key = `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(p);
    else groups.push({ key, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, items: [p] });
  }
  return groups;
}

const FORMAT_ORDER = ["STEP", "FCStd", "STL", "IGES", "BREP"];

/** The formats that occur in the list, in a fixed order (the filter keys). */
export function formatsIn(projects: RecentProject[]): string[] {
  const have = new Set(projects.map((p) => p.format));
  return [...FORMAT_ORDER.filter((f) => have.has(f)), ...[...have].filter((f) => !FORMAT_ORDER.includes(f)).sort()];
}

/** What the search box and the format key let through. Every word typed must occur in the name, the file name or the folder. */
export function filterProjects(projects: RecentProject[], query: string, format: string | null): RecentProject[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return projects.filter((p) => {
    if (format && p.format !== format) return false;
    if (words.length === 0) return true;
    const text = `${p.name} ${p.fileName} ${p.folder ?? ""} ${p.format}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** A folder's path, short enough for a card: its last two names ("…\object 1\whole object"). */
export function shortFolder(folder: string, keep = 2): string {
  const parts = folder.split(/[\\/]+/).filter(Boolean);
  if (parts.length <= keep + 1) return folder;
  return `…\\${parts.slice(-keep).join("\\")}`;
}

/** What the workbench can show: a STEP is read by the kernel, an STL is drawn as it is. */
export const canOpen = (p: Pick<RecentProject, "format" | "script">): boolean =>
  p.script || p.format === "STEP" || p.format === "STL";

/** The entries a picture can be rendered for and that have none yet. */
export const withoutPicture = (projects: RecentProject[]): RecentProject[] =>
  projects.filter((p) => p.thumbAt === null && (p.format === "STEP" || p.format === "STL"));

/** What the app calls a download it has no name for, and other stems that name nothing. */
const NO_NAME = /^(anvil draw 3d model|bnc arc model|model|untitled|export|download|step|part|object|file)$/i;
/** A request typed in the chat ("create a 3D model of this image") is not the object's name. */
const A_REQUEST = /^(please |can you |could you )?(create|make|build|generate|design|draw|convert|give|show|turn)\b.*\b(3d|model|image|drawing|picture|photo|step|object|part|this)\b/i;

/**
 * The object's name as far as a file's name tells it, or "" when it tells nothing: the app's
 * downloads are called "<name>[-parametric]-<yyyymmdd>-<hhmm>.<ext>". The same reading the
 * backend makes for the list (recent-projects.ts, objectName) — used here for a file that is
 * imported, so that what is exported from it carries its name.
 */
export function nameFromFile(fileName: string): string {
  let stem = fileName.replace(/^.*[\\/]/, "").replace(/\.[A-Za-z0-9]+$/, "");
  stem = stem.replace(/\s*\(\d+\)$/, "").replace(/[-_ ]\d{8}(?:[-_ ]\d{4,6})?$/, "").replace(/[-_ ]parametric$/i, "");
  const words = stem.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!words || NO_NAME.test(words) || A_REQUEST.test(words)) return "";
  return words.charAt(0).toUpperCase() + words.slice(1);
}
