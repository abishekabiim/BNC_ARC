/**
 * Does a model script build, in the app's own kernel, into the part it was read from?
 *
 * The script of an imported STEP is written by the CAD kernel (tools/parametric), which has
 * checked the features against the solid — in ITS geometry engine. The app rebuilds the
 * script with a different build of that engine, and the two do not always agree: a cut
 * through a rounded surface that one makes cleanly, the other returns as a corrupt solid
 * (the PET bottle's valleys through the arcs of its base, 2026-10-09: volume -3601 mm3, no
 * error raised). A script is therefore built once here, with the app's kernel, before it
 * is offered as the editable form of a part, and held against the part's volume and size.
 *
 * The build runs in a process of its own (mcp-server's build tool), at low priority.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn } from "child_process";
import { SOLID_STORE } from "./imported-solids";

const BUILD_TOOL = path.resolve(__dirname, "..", "..", "mcp-server", "src", "build-cli.ts");

export type Built =
  | { kind: "built"; volume: number; size: [number, number, number] | null }
  | { kind: "failed"; reason: string }
  /** No build tool beside this server (a compiled deployment): the script goes out unchecked. */
  | { kind: "unavailable"; reason: string };

function tsxCli(): string | null {
  try { return require.resolve("tsx/cli"); } catch { return null; }
}

/** What the build tool printed, as a result. */
export function parseBuild(out: string): Built {
  const failed = out.match(/ROOT FAILED :: ([^\r\n]*)/);
  if (failed) return { kind: "failed", reason: failed[1].trim().slice(0, 300) };
  const v = out.match(/^VOLUME: (-?[0-9.]+) mm3/m);
  if (!v) {
    const err = out.match(/Error: ([^\r\n]*)/);
    return { kind: "failed", reason: (err ? err[1].trim() : "the build reported no volume").slice(0, 300) };
  }
  const s = out.match(/ROOT SIZE: ([0-9.]+) x ([0-9.]+) x ([0-9.]+) mm/);
  return { kind: "built", volume: Number(v[1]), size: s ? [Number(s[1]), Number(s[2]), Number(s[3])] : null };
}

/** Builds a script with the app's kernel and reports the volume and size of what came out. */
export function buildScript(script: string, timeoutMs = 6 * 60 * 1000): Promise<Built> {
  const cli = tsxCli();
  if (!cli || !fs.existsSync(BUILD_TOOL)) {
    return Promise.resolve({ kind: "unavailable", reason: "the build tool is not installed beside this server" });
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arc-script-"));
  const file = path.join(dir, "import.dsl");
  fs.writeFileSync(file, script, "utf8");
  return new Promise<Built>((resolve) => {
    const child = spawn(process.execPath, [cli, BUILD_TOOL, file, "--volume"], {
      cwd: path.dirname(path.dirname(BUILD_TOOL)),
      // (a script may name pieces kept from the imported file: the build reads them from this folder)
      env: { ...process.env, ARC_SOLID_STORE: SOLID_STORE },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    try { if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here: runs as it is */ }
    let out = "";
    let done = false;
    const keep = (d: Buffer) => { out = (out + d.toString("utf8")).slice(-40000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const finish = (b: Built) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a temporary folder: left to the system */ }
      resolve(b);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ kind: "failed", reason: `the build did not finish in ${Math.round(timeoutMs / 60000)} minutes` });
    }, timeoutMs);
    child.on("error", (e) => finish({ kind: "unavailable", reason: e.message }));
    child.on("close", () => finish(parseBuild(out)));
  });
}

/**
 * Is what was built the part? null if it is; otherwise why not, in words for the user.
 * `tolerance` is the share of the volume the two may differ by; a side may differ by
 * 0.5 mm or 0.5 %, whichever is more (a true arc where the file has facets moves a
 * bounding box by the facets' sag).
 */
export function differs(
  built: Built,
  wantVolume: number,
  wantSize: number[] | null,
  tolerance: number,
): string | null {
  if (built.kind !== "built") return built.reason;
  if (!(built.volume > 0)) return `it built a solid of volume ${built.volume.toFixed(1)} mm3`;
  const off = Math.abs(built.volume - wantVolume) / wantVolume;
  if (off > tolerance) {
    return `it built ${built.volume.toFixed(1)} mm3 where the part has ${wantVolume.toFixed(1)} mm3 (${(100 * off).toFixed(2)}% off)`;
  }
  if (built.size && wantSize && wantSize.length === 3) {
    for (let i = 0; i < 3; i++) {
      if (Math.abs(built.size[i] - wantSize[i]) > Math.max(0.5, 0.005 * wantSize[i])) {
        return `it built ${built.size.map((x) => x.toFixed(2)).join(" x ")} mm where the part is ` +
          `${wantSize.map((x) => x.toFixed(2)).join(" x ")} mm`;
      }
    }
  }
  return null;
}
