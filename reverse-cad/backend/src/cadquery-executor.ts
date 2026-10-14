import { execFile } from "child_process";
import { writeFileSync, readFileSync, unlinkSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const PYTHON_HEADER = `\
import cadquery as cq
import math

# ── N-ary union/cut (BNC ARC injected) ───────────────────────────────────────
# Real Workplane.union()/.cut() take exactly one "other" shape (plus tol/glue/
# clean kwargs) — TypeError if a model with many measured sub-parts (spokes,
# fasteners, ribs) is folded in with shape.union(a, b, c, ...) instead of a
# chain/loop. Patch both to accept any number of positional shapes and fold
# them via repeated calls to the real method, so that common (if technically
# invalid) N-ary call shape works instead of crashing the whole generation.
_bnc_orig_union = cq.Workplane.union
_bnc_orig_cut = cq.Workplane.cut

def _bnc_fold(orig, self, others, kwargs):
    if len(others) <= 1:
        return orig(self, *others, **kwargs)
    result = self
    for other in others:
        result = orig(result, other, **kwargs)
    return result

cq.Workplane.union = lambda self, *others, **kwargs: _bnc_fold(_bnc_orig_union, self, others, kwargs)
cq.Workplane.cut = lambda self, *others, **kwargs: _bnc_fold(_bnc_orig_cut, self, others, kwargs)

# ── Safe fillet / chamfer (BNC ARC injected) ─────────────────────────────────
# Never crashes — falls back to the underlying solid when no suitable edges.
# IMPORTANT: on failure we cannot just return wp — if wp is a pre-filtered edge
# selection (e.g. _sf(shape.edges(">Z"), r)), wp itself has zero solids, so
# returning it verbatim would wipe out the geometry entirely. findSolid() walks
# back up the parent chain to recover the actual solid the edges were selected from.
def _sf(wp, r):
    try: return wp.fillet(r)
    except Exception:
        try: return wp.newObject([wp.findSolid()])
        except Exception: return wp

def _sc(wp, d):
    try: return wp.chamfer(d)
    except Exception:
        try: return wp.newObject([wp.findSolid()])
        except Exception: return wp

# ── Hollow tube between two XZ-plane points (BNC ARC injected) ───────────────
# NEVER redefine — safety guards prevent empty-solid crashes.
def _tube_xz(x1, z1, x2, z2, r=15, t=2, y=0):
    dx, dz = x2 - x1, z2 - z1
    L = math.sqrt(dx*dx + dz*dz)
    r = max(r, 3); t = min(t, r - 1)
    outer = cq.Workplane("XY").circle(r).extrude(L).translate((0, 0, -L / 2))
    inner = cq.Workplane("XY").circle(max(1, r - t)).extrude(L + 2).translate((0, 0, -L / 2 - 1))
    cyl = outer.cut(inner)
    ang = math.degrees(math.atan2(dx, dz))
    return cyl.rotate((0, 0, 0), (0, 1, 0), ang).translate(((x1 + x2) / 2, y, (z1 + z2) / 2))

# ── Safe wheel — XZ plane, axle along Y, side-view = circle (BNC ARC injected)
# NEVER redefine — ring safety guards (t_in < t_out-8, rim_i < rim_R-8)
# prevent "Workplane must have >=1 solid" crashes even with extreme parameters.
# cy = Y offset: 0 for motorcycles/bicycles; +-TRACK/2 for 4-wheel vehicles.
def _make_wheel(cx, wr, tw, hub_r=25, n_spokes=6, cy=0):
    cross_r = min(tw * 0.45, wr * 0.26)
    t_out   = wr + cross_r
    t_in    = max(wr - cross_r, hub_r * 3.0)
    t_in    = min(t_in, t_out - 8)           # safety: always >=8 mm gap
    raw  = (cq.Workplane("XZ").circle(t_out).extrude(tw)
              .cut(cq.Workplane("XZ").circle(t_in).extrude(tw + 4).translate((0, -2, 0)))
              .translate((0, -tw / 2, 0)))
    tyre = _sf(raw, cross_r * 0.5)
    rim_R = t_in - 3
    rim_i = min(max(hub_r * 1.9, 15), rim_R - 8)  # safety: always >=8 mm gap
    rim_w = tw * 0.22
    rim  = (cq.Workplane("XZ").circle(rim_R).extrude(rim_w)
              .cut(cq.Workplane("XZ").circle(rim_i).extrude(rim_w + 4).translate((0, -2, 0)))
              .translate((0, -rim_w / 2, 0)))
    hub  = (cq.Workplane("XZ").circle(hub_r).extrude(tw * 0.85)
              .translate((0, -tw * 0.425, 0)))
    slen = max(rim_R - hub_r - 4, 20)
    sp   = (cq.Workplane("XZ").rect(5, slen).extrude(3)
              .translate((0, -1.5, hub_r + slen / 2)))
    spokes = sp
    for i in range(1, n_spokes):
        spokes = spokes.union(sp.rotate((0, 0, 0), (0, 1, 0), i * 360 / n_spokes))
    return tyre.union(rim).union(hub).union(spokes).translate((cx, cy, wr))

`;

// Injected right before export — CadQuery's .union() does NOT error when two
// shapes don't actually touch; it silently returns a compound of disconnected
// solids, which exports to a perfectly valid STEP file. That's how a mug
// handle floating 50mm off the body, or a car wheel not touching the arch,
// ships without ever raising an exception — nothing downstream checks
// CONNECTIVITY, only that geometry compiles. This makes it a real error, so
// runCadQueryWithRetry's existing auto-repair loop (index.ts) catches and
// fixes it the same way it fixes a crash. Skipped for genuine multi-part
// PARTS-dict assemblies, where separate solids are intentional.
const CONNECTIVITY_CHECK = `
# ── BNC ARC: single-object connectivity check (injected) ────────────────────
_bnc_parts_dict = globals().get('PARTS')
if not (isinstance(_bnc_parts_dict, dict) and len(_bnc_parts_dict) > 1):
    try:
        _bnc_shape = result.val() if hasattr(result, 'val') else result
        _bnc_solids = _bnc_shape.Solids()
    except Exception:
        _bnc_solids = []
    if len(_bnc_solids) > 1:
        _bnc_disconnected = []
        for _bnc_i in range(len(_bnc_solids)):
            _bnc_touches = False
            for _bnc_j in range(len(_bnc_solids)):
                if _bnc_i == _bnc_j:
                    continue
                try:
                    _bnc_d = _bnc_solids[_bnc_i].distance(_bnc_solids[_bnc_j])
                except Exception:
                    _bnc_d = 999999
                if _bnc_d < 0.5:
                    _bnc_touches = True
                    break
            if not _bnc_touches:
                _bnc_disconnected.append(_bnc_i)
        if _bnc_disconnected:
            raise ValueError(
                f"Result contains {len(_bnc_solids)} disconnected solids — solid index(es) "
                f"{_bnc_disconnected} do not touch or overlap any other part of the model "
                f"(nearest gap >= 0.5mm). Every sub-feature (handle, boss, spoke, wheel, etc.) "
                f"must actually intersect the body it's unioned to before calling .union() — "
                f"move/resize it so the shapes overlap, don't just place them adjacent. If "
                f"multiple independent parts are genuinely intended, expose them via a "
                f"top-level PARTS dict with 2+ entries instead of unioning into one result."
            )
`;

// Injected at the end of every user script to extract named PARTS dict.
const PARTS_FOOTER = (partsOutFile: string) => `

# ── BNC ARC: named-parts export (injected) ─────────────────────────────────
import json as _bnc_json, base64 as _bnc_b64, tempfile as _bnc_tmp, os as _bnc_os
_bnc_PARTS = globals().get('PARTS')
if isinstance(_bnc_PARTS, dict) and len(_bnc_PARTS) > 1:
    _bnc_out = {}
    for _bnc_k, _bnc_v in list(_bnc_PARTS.items()):
        _bnc_pf = _bnc_tmp.mktemp(suffix='.step')
        try:
            cq.exporters.export(_bnc_v, _bnc_pf)
            with open(_bnc_pf, 'rb') as _bnc_f:
                _bnc_out[str(_bnc_k)] = _bnc_b64.b64encode(_bnc_f.read()).decode()
        except Exception: pass
        finally:
            try: _bnc_os.unlink(_bnc_pf)
            except: pass
    if _bnc_out:
        with open(r"""${partsOutFile}""", 'w') as _bnc_f:
            _bnc_json.dump(_bnc_out, _bnc_f)
`.replace("${partsOutFile}", partsOutFile);

const TIMEOUT_MS = 60_000;

// Candidates in order of preference (Windows: py launcher first, then python, then python3)
const PYTHON_CANDIDATES = ["py", "python", "python3"];

let _pythonExe: string | null = null;

/** Find whichever Python executable works on this system and cache it. */
async function getPythonExe(): Promise<string> {
  if (_pythonExe) return _pythonExe;

  for (const exe of PYTHON_CANDIDATES) {
    try {
      const { stdout } = await execFileAsync(
        exe,
        ["-c", "import cadquery; print('ok')"],
        { timeout: 10_000, encoding: "utf8" },
      );
      if (stdout.trim() === "ok") {
        console.log(`[cadquery] using Python executable: ${exe}`);
        _pythonExe = exe;
        return exe;
      }
    } catch {
      // try next
    }
  }

  throw new Error(
    `Python + CadQuery not found. Tried: ${PYTHON_CANDIDATES.join(", ")}. ` +
    `Install CadQuery: pip install cadquery`,
  );
}

export interface CadQueryOutput {
  step: Buffer;
  /** Named parts from PARTS dict — name → base64-encoded STEP. */
  parts?: Record<string, string>;
}

/**
 * Execute CadQuery Python code in a subprocess and return the STEP bytes
 * plus any named parts exported from a top-level PARTS dict.
 *
 * The code must assign the final solid to `result`.
 * Pre-imported: cadquery as cq, math.
 */
export async function executeCadQuery(userCode: string): Promise<CadQueryOutput> {
  const exe = await getPythonExe();

  const id = `cq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const srcFile    = join(tmpdir(), `${id}.py`);
  const outFile    = join(tmpdir(), `${id}.step`);
  const partsFile  = join(tmpdir(), `${id}_parts.json`);

  const script =
    PYTHON_HEADER +
    userCode +
    CONNECTIVITY_CHECK +
    `\n\ncq.exporters.export(result, r"""${outFile}""")\n` +
    PARTS_FOOTER(partsFile);

  writeFileSync(srcFile, script, "utf8");

  try {
    await execFileAsync(exe, [srcFile], {
      timeout: TIMEOUT_MS,
      maxBuffer: 10 * 1024 * 1024,
      encoding: "utf8",
    });

    if (!existsSync(outFile)) {
      throw new Error(
        "CadQuery produced no output. Make sure the final shape is assigned to `result`.",
      );
    }

    const step = readFileSync(outFile);

    // Read parts JSON if PARTS dict was present.
    let parts: Record<string, string> | undefined;
    if (existsSync(partsFile)) {
      try {
        parts = JSON.parse(readFileSync(partsFile, "utf8")) as Record<string, string>;
      } catch {
        // ignore malformed JSON
      }
    }

    return { step, parts };
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException & { stderr?: unknown };
    const stderrRaw: string =
      e.stderr instanceof Buffer ? e.stderr.toString("utf8")
      : typeof e.stderr === "string" ? e.stderr
      : "";
    const raw: string = stderrRaw.trim() || (err as Error).message || "CadQuery execution failed";
    const cleaned = raw.replace(new RegExp(srcFile.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), "g"), "<script>");
    const lines = cleaned.split(/\r?\n/).map((l: string) => l.trim()).filter((l: string) => l.length > 0);
    const summary = lines[lines.length - 1] ?? cleaned;
    console.error("[cadquery] traceback:\n" + cleaned);
    throw new Error(summary);
  } finally {
    try { unlinkSync(srcFile);   } catch { /* ignore */ }
    try { unlinkSync(outFile);   } catch { /* ignore */ }
    try { unlinkSync(partsFile); } catch { /* ignore */ }
  }
}

/** Returns true when Python + CadQuery are available on this system. */
export async function isCadQueryAvailable(): Promise<boolean> {
  try {
    await getPythonExe();
    return true;
  } catch {
    return false;
  }
}
