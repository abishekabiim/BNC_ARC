/**
 * Parametric FCStd export: runs tools/parametric/arc_parametric.py inside the
 * BNC CAD / FreeCAD command-line kernel.
 *
 * The kernel does the real work — it builds the sketches, constrains each one with
 * its own solver until 0 degrees of freedom remain, recomputes the features and
 * compares the result with the model's STEP — so the file that comes back is one
 * the CAD program itself wrote and checked, not hand-assembled XML.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn } from "child_process";
import type { StandardsJob } from "./standards";

export interface ParametricRequest {
  name?: string;
  bodies?: Array<{ name: string; color?: string; node: unknown }> | null;
  raws?: Record<string, string>;
  step?: string | null;
  /**
   * How the model tree is written. "partdesign" (the default): a PartDesign Body per body,
   * built from Pad / Pocket / Revolution / Groove / Fillet … features. "part": the same
   * sketches under Part-workbench Extrude / Fuse / Cut features.
   */
  format?: "partdesign" | "part";
  /**
   * "script": no file is written. The features read out of the STEP come back as the app's
   * own model script (report.script), with the part's dimensions declared as parameters, so
   * that an imported part can be edited like one built here.
   */
  only?: "script";
  /**
   * STEP only, for tests: look for no feature at all, so that a part with good readings meets the
   * last ones — its round holes over a body kept as it is (a script), that body by its layers (a file).
   */
  assumeUnread?: boolean;
  /**
   * The modelling standard the result is written to (standards.ts): names, parameter labels,
   * a parameter table, what the finished file must satisfy. None: the converter's own ways.
   */
  standards?: StandardsJob | null;
}

export interface ParametricResult {
  fcstd: Buffer | null;
  report: Record<string, unknown>;
}

const SCRIPT = path.resolve(__dirname, "..", "tools", "parametric", "arc_parametric.py");

/** Find the CAD kernel's command-line executable. BNC_CAD_CMD / FREECAD_CMD override the search. */
export function findCadKernel(): string | null {
  const candidates: string[] = [];
  for (const k of ["BNC_CAD_CMD", "FREECAD_CMD"]) {
    const v = process.env[k];
    if (v) candidates.push(v);
  }
  if (process.platform === "win32") {
    const roots = [process.env["ProgramFiles"], process.env["ProgramFiles(x86)"], process.env["LOCALAPPDATA"] && path.join(process.env["LOCALAPPDATA"]!, "Programs")]
      .filter((r): r is string => !!r);
    for (const root of roots) {
      candidates.push(path.join(root, "BNC CAD", "bin", "BNCCADcmd.exe"));
      try {
        for (const dir of fs.readdirSync(root)) {
          if (/^freecad/i.test(dir)) {
            candidates.push(path.join(root, dir, "bin", "FreeCADCmd.exe"));
            candidates.push(path.join(root, dir, "bin", "freecadcmd.exe"));
          }
        }
      } catch { /* unreadable root */ }
    }
  } else {
    candidates.push(
      "/usr/bin/freecadcmd", "/usr/bin/FreeCADCmd", "/usr/local/bin/freecadcmd", "/usr/local/bin/FreeCADCmd",
      "/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd",
      "/Applications/FreeCAD.app/Contents/MacOS/FreeCADCmd",
    );
  }
  for (const c of candidates) {
    try { if (fs.statSync(c).isFile()) return c; } catch { /* keep looking */ }
  }
  return null;
}

const TIMEOUT_MS = 15 * 60 * 1000;
/**
 * Reading features out of a STEP solid is bounded to two minutes per solid inside the
 * kernel, but a geometry call that never returns cannot be stopped from inside. The kernel
 * touches its progress file every few seconds from a thread of its own (arc_parametric.py,
 * alive()), in every phase - reading, building, checking, writing - and that thread only
 * gets to run between two calls into the kernel. A file untouched for this long therefore
 * means ONE call that does not come back; the run is ended.
 *
 * (Until 2026-10-13 the file was touched while features were READ and at no other time: a
 * conversion that spent four minutes solving 36 sketches was ended as stalled, started
 * again without "that solid", ended again - and reported as "The CAD kernel keeps stalling
 * on this file. Its geometry may be damaged", of a file that was sound.)
 */
export const STALL_MS = 4 * 60 * 1000;
const MAX_RESTARTS = 4;

/** A run that stopped answering: the solid it was on, and what it was doing with it. */
export type Stalled = { kind: "stalled"; solid: number; phase: string | null; of: number | null };
type RunEnd = { kind: "exit"; log: string } | Stalled | { kind: "timeout" };

const DOING: Record<string, string> = {
  reading: "reading the part's features",
  building: "building the features it had read",
  checking: "checking the result against the part",
  writing: "writing the file",
};

/**
 * What to do about a run that stopped answering.
 *
 * While a solid's features are being READ, the run is started again without that solid: it is
 * then read by its slices, which nothing hangs in. That helps once a solid, and for no more
 * than MAX_RESTARTS solids. A run that stops answering while it BUILDS the features, CHECKS the
 * result or WRITES the file would stop at the same place again - there is nothing to leave out
 * - so it is not started again: the conversion ends there, and says where.
 */
export function afterStall(end: Stalled, skipped: number[]): { retryWithout: number } | { error: string } {
  const reading = end.phase === null || end.phase === "reading";
  if (reading && !skipped.includes(end.solid) && skipped.length < MAX_RESTARTS) return { retryWithout: end.solid };
  const which = end.of !== null && end.of > 1 ? ` (solid ${end.solid + 1} of ${end.of})` : "";
  const again = reading && skipped.includes(end.solid) ? ", and again when it was read a simpler way" : "";
  const many = reading && !skipped.includes(end.solid) ? ` It had already stopped on ${skipped.length} other solids of this file.` : "";
  return {
    error:
      `The CAD kernel stopped answering while ${DOING[end.phase ?? "reading"] ?? "working on the part"}${which}${again}: ` +
      `one of its operations did not come back within ${Math.round(STALL_MS / 60000)} minutes.${many} ` +
      "The part is not converted; the model on screen is unchanged.",
  };
}

/** One run of the kernel on the job file. Resolves when it exits, stalls on a solid, or runs out of time. */
function runKernel(kernel: string, jobPath: string, progressPath: string | null, deadline: number): Promise<RunEnd> {
  return new Promise<RunEnd>((resolve, reject) => {
    const child = spawn(kernel, [SCRIPT], {
      // ARC_PARAM_PARENT: the kernel ends itself when this server is gone (a restart while it
      // works) - nobody would be waiting for its result, and the next conversion would run beside it.
      env: { ...process.env, ARC_PARAM_JOB: jobPath, ARC_PARAM_PARENT: String(process.pid) },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    // The kernel works one core flat out for as long as a conversion takes. Below normal
    // priority, it gives way to whatever else the machine is being used for.
    try { if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here: runs as it is */ }
    let log = "";
    let done = false;
    const keep = (d: Buffer) => { log = (log + d.toString("utf8")).slice(-4000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const finish = (end: RunEnd) => {
      if (done) return;
      done = true;
      clearInterval(watch);
      if (end.kind !== "exit") child.kill();
      resolve(end);
    };
    const watch = setInterval(() => {
      if (Date.now() > deadline) return finish({ kind: "timeout" });
      if (!progressPath) return;
      try {
        const age = Date.now() - fs.statSync(progressPath).mtimeMs;
        if (age > STALL_MS) {
          const at = JSON.parse(fs.readFileSync(progressPath, "utf8")) as { solid?: number; phase?: unknown; of?: unknown };
          if (typeof at.solid === "number") {
            finish({
              kind: "stalled", solid: at.solid,
              phase: typeof at.phase === "string" ? at.phase : null,
              of: typeof at.of === "number" ? at.of : null,
            });
          }
        }
      } catch { /* no solid started yet */ }
    }, 5000);
    child.on("error", (e) => { clearInterval(watch); if (!done) { done = true; reject(e); } });
    child.on("close", () => finish({ kind: "exit", log }));
  });
}

/**
 * One kernel at a time. Importing a STEP asks for its script while the user may already be
 * asking for its FCStd; two kernels side by side take two cores for minutes and make the
 * machine they run on sluggish. A second request waits for the first.
 */
let kernelQueue: Promise<unknown> = Promise.resolve();

/** Runs a heavy job (a kernel, a build) when every one asked for before it has finished. */
export function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = kernelQueue.then(job);
  kernelQueue = run.catch(() => undefined);
  return run;
}

export function runParametricExport(req: ParametricRequest): Promise<ParametricResult> {
  return exclusive(() => convert(req));
}

async function convert(req: ParametricRequest): Promise<ParametricResult> {
  const kernel = findCadKernel();
  if (!kernel) {
    throw new Error(
      "Parametric export needs BNC CAD (or FreeCAD) installed on the machine that runs the backend. " +
      "Install it, or set BNC_CAD_CMD to the path of BNCCADcmd.exe / FreeCADCmd.",
    );
  }
  if (!fs.existsSync(SCRIPT)) throw new Error(`Converter script not found: ${SCRIPT}`);
  const hasTree = Array.isArray(req.bodies) && req.bodies.length > 0;
  if (!hasTree && !req.step) throw new Error("Nothing to convert: send the model's feature tree or its STEP.");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arc-param-"));
  try {
    const raws: Record<string, string> = {};
    for (const [id, b64] of Object.entries(req.raws ?? {})) {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) continue;
      const p = path.join(dir, `raw_${id}.step`);
      fs.writeFileSync(p, Buffer.from(b64, "base64"));
      raws[id] = p;
    }
    let stepPath: string | null = null;
    if (req.step) {
      stepPath = path.join(dir, "model.step");
      fs.writeFileSync(stepPath, Buffer.from(req.step, "base64"));
    }
    const out = path.join(dir, "model.FCStd");
    const reportPath = path.join(dir, "report.json");
    const jobPath = path.join(dir, "job.json");
    // Only a STEP read solid by solid reports progress; a feature tree is one unit of work.
    const progressPath = hasTree ? null : path.join(dir, "progress.json");
    const deadline = Date.now() + TIMEOUT_MS;
    const skip: number[] = [];
    let tail = "";
    for (;;) {
      if (progressPath) fs.rmSync(progressPath, { force: true });
      fs.writeFileSync(jobPath, JSON.stringify({
        name: (req.name ?? "ARC model").slice(0, 120),
        out, report: reportPath, step: stepPath,
        bodies: hasTree ? req.bodies : null,
        raws,
        standards: req.standards ?? null,
        format: req.format === "part" ? "part" : "partdesign",
        only: !hasTree && req.only === "script" ? "script" : undefined,
        assume_unread: !hasTree && req.assumeUnread === true ? true : undefined,
        progress: progressPath,
        skip,
      }));
      const end = await runKernel(kernel, jobPath, progressPath, deadline);
      if (end.kind === "exit") { tail = end.log; break; }
      if (end.kind === "timeout") throw new Error("The CAD kernel did not finish within 15 minutes.");
      const next = afterStall(end, skip);
      if ("error" in next) throw new Error(next.error);
      skip.push(next.retryWithout);
    }

    if (!fs.existsSync(reportPath)) {
      throw new Error(`The CAD kernel produced no report. Last output: ${tail.slice(-600) || "(none)"}`);
    }
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8")) as Record<string, unknown>;
    const fcstd = report.ok === true && fs.existsSync(out) ? fs.readFileSync(out) : null;
    return { fcstd, report };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp dir cleanup is best-effort */ }
  }
}
