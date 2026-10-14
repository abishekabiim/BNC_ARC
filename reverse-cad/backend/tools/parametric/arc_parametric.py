# -*- coding: utf-8 -*-
"""BNC ARC -> parametric FCStd.

Run inside the FreeCAD / BNC CAD command-line kernel:
    set ARC_PARAM_JOB=<job.json>  &&  BNCCADcmd.exe arc_parametric.py

job.json
    name     model name
    progress (STEP only) path of a file that says the kernel is at work: rewritten as each solid is started
             and at each phase of it - {solid, of, faces, phase, at}, phase "reading" | "building" | "checking"
             | "writing" - and touched every few seconds in between (see alive())
    skip     (STEP only) indices of solids to keep as they are - see parametric-export.ts
    assume_unread (STEP only) true: no pad, turned profile or loft is looked for - every solid is taken as one
             nothing was read from, so that only the last readings apply: its round holes over a body kept
             as it is (a script), that body by its layers (a file). The tests use it to meet those readings
             on a small part that has better ones.
    out      path of the .FCStd to write
    report   path of the JSON report to write
    step     path of the whole model as STEP (reference for the verification; the ONLY input when `bodies` is null)
    bodies   [{name, color, node}]  the ARC feature tree (CadNode JSON) per body, or null
    raws     {id: path.step}        exact geometry of sub-trees the tree converter cannot express

    format   "partdesign" (default) or "part" - see below
    only     "script" (STEP only): no file is written. The features read out of the STEP go into the report
             as the app's own model script (report["script"], see DslWriter), its dimensions declared as
             parameters - which is what lets the app edit an imported part. Where facets were rebuilt as
             true arcs, report["script_as_drawn"] is the same script with every outline as it is in the
             file: the app's kernel cannot always cut through the surfaces the arcs turn into, so the
             caller builds the script before offering it (backend/src/script-check.ts) and falls back.

    standards {name, version, rules}: the modelling standard the result is written to - a team's "skill file"
             (backend/assets/standards/SKILL.md describes every rule; backend/src/standards.ts checks them).
             What a feature and a sketch are called, how the script's parameters are labelled, a table of
             parameters in the file that the features take their values from, whether facets are rebuilt as
             arcs, and what the finished file must satisfy. See apply_standards and DslWriter.param; the
             report says what was applied and what the file does not meet (report["standards"]).

    ARC_PARAM_PARENT=<pid> (environment): the process waiting for the result. The kernel ends itself when
    that process is gone, instead of working on unseen beside the next conversion.

What comes out
    A PartDesign Body per body of the model, built up in order the way a part is modelled by hand: each
    sketch sits in the body on one of its origin planes and drives a Pad or Pocket (extrusions), a
    Revolution or Groove (turned profiles), a Loft or a Helix, with Fillet / Chamfer features where the
    model has them. A part that PartDesign can only say as "this body minus / plus / common with that
    one" gets a tool body and a Boolean feature (see BodyBuilder).

    The features are built as Part-workbench objects first (Part::Extrusion / Revolution / Loft / Sweep
    under Part::MultiFuse / Cut / Common, Part::Fillet / Chamfer): that build is the one checked against
    the model, and every PartDesign feature and every finished body is checked against it in turn. With
    format "part", or for a body PartDesign cannot reproduce, those Part features are what is written.

    Only the features the part needs: the same profile drawn twice is a Pad and not a Loft, bosses or
    pockets of one height share a sketch, holes that repeat are one sketch of circles, and a solid read
    from STEP gets one extrusion per floor / wall / boss - not one per slice between two levels.

    Every sketch is constrained with the real solver until it reports 0 degrees of freedom, using
    design-intent constraints first (coincident, tangent, horizontal/vertical, on-axis, symmetric, equal)
    and driving dimensions for whatever freedom is left. Nothing is "blocked".

    The dimensions read as on a drawing (SketchBuilder._constrain / _layout): where an edge lies and how
    far a hole is from the origin rather than the length of every segment, a 30 degree chamfer as 30
    degrees, a row of holes dimensioned once; plain values, named only where the model names them
    (Width, Diameter); placed in rows outside the outline. "Equal" and "level with" marks, which the
    sketcher draws with the numbers of their constraints, are in the sketch's virtual space.

    With no feature tree (an imported STEP file) the features are read back out of each solid - see
    StepRecogniser: extrusions, turned profiles, holes in any direction, fillets and chamfers as one
    feature each, and a slot, hole or boss that repeats round an axis once, under a PolarPattern.

    A turned part with cuts that stop at something inside it (valleys between the feet of a bottle, which
    end at the floor behind them) is the turned outline, the cutters - each read from its own flat and
    lofted sides (cutters), repeated under a PolarPattern and cut one at a time - and the inner part put
    back after them (core_of). A ridge turned about an axis of its own, set at an angle to the part's, is
    a Revolution about that axis with its foot sunk into the body (turned_on).

    A solid joined from stacked pieces can have cracks in it: faces lying on each other, with no material
    between, where two pieces met flat. They are no part of the part. The outline is drawn without them
    (without_cracks), their faces are measured on the solid (hidden_area) and left out of the area the
    result is held against, and the report says how many there were (report["notes"]).

    A blend the model makes on chosen edges - fillet(shape, r, region): the sharp edges whose middle lies in
    a region; several regions each at its own radius, in one operation - is a Fillet / Chamfer on those
    edges, picked by the same rule on the rebuilt parent (edges_in) and kept if it reproduces the model's
    own solid. Sizes that MEET at a corner (R1 with R0.9 round the root of a boss) are one operation in any
    kernel and a PartDesign Fillet has one size: that blend is a Part Fillet on a body that holds the
    features under it (BodyBuilder.blend_part). And one free-form body minus another - the rounded outside
    of a shell minus its rounded cavity - is a Part Cut of the two bodies (part_cut): a PartDesign Boolean
    of two such bodies does not come back in this kernel. A feature repeated round an axis in the model
    (circularPattern of one extrusion or revolution) is that feature once and a PolarPattern.

    What fits no such reading - a free-form surface - is read by its sections along an axis and built as
    a Loft through sketches of them, each section one closed spline held by its poles (by_sections), so
    that an imported part is sketch-driven throughout. Such a loft comes close and no more: how close is
    measured (on a mesh; the kernel's own volume of a free-form solid can be whole percents out) and
    reported, and a piece it cannot say to within 1 % stays fixed geometry, and is reported as that.

    A model that has a feature tree is read from its solid all the same in two cases, only ever at
    export and without touching the stored model:
      - its tree takes many sketches (SIMPLER_FROM) and the solid is a plain or turned part that reads
        as far fewer (simpler_from_solid): a dome built as stacks of frusta becomes one Revolution whose
        bends are true arcs - one smooth face each, not a band per frustum;
      - its tree does not compute in this kernel.

    The result is then compared with the model's own STEP (volume, area, centre of mass, tight bounding
    box) and the report says "exact", "explained" (differs for a stated, bounded reason - a faceted curve
    rebuilt as a true arc, say), "differs" or "failed". It never reports a match it did not measure.
    Set ARC_PARAM_DEBUG to a file path for a trace of the feature decisions.
"""
import base64, hashlib, json, math, os, re, sys, tempfile, time, traceback, zipfile

import FreeCAD as App
import Part
import Sketcher

V = App.Vector
EPS = 1e-7
T0 = time.time()
WARN = []


def warn(msg):
    if msg not in WARN:
        WARN.append(msg)


STD = {}      # the rules of this job's modelling standard (job["standards"]["rules"]); empty: the converter's own ways


def std(path, default=None):
    """A rule of the job's standard by its path ("parameters.labels.diameter"), or `default` where it has none."""
    cur = STD
    for key in path.split("."):
        if not isinstance(cur, dict) or key not in cur: return default
        cur = cur[key]
    return cur


ALIVE = {"path": None, "said": {}}


def alive(path):
    """job["progress"]: the caller's sign that this kernel is still at work. The caller (parametric-export.ts)
    ends a run whose file has not been touched for four minutes - a geometry call that never comes back
    cannot be stopped from inside - so the file is touched every few seconds from a thread of its own, in
    EVERY phase. The thread only gets to run between two calls into the kernel: silence then means what it
    should, one call that does not return - and never again a long row of calls that each do (36 sketches
    of a sliced part, solved one after the other, were taken for a hang: 2026-10-13)."""
    ALIVE["path"] = path
    if not path: return
    import threading
    def beat():
        while True:
            time.sleep(5.0)
            try: os.utime(ALIVE["path"], None)
            except Exception: pass                    # (not written yet: no solid has been started)
    t = threading.Thread(target=beat, name="alive")
    t.daemon = True
    t.start()


def phase(name, **more):
    """What the kernel is doing now, for whoever watches the progress file: which solid, and whether its
    features are being read, built, checked or written. A run that stops answering is ended by the caller -
    and what it does next depends on where that was (only a solid that could not be READ is worth leaving out)."""
    path = ALIVE["path"]
    if not path: return
    said = ALIVE["said"]
    said.update(more)
    said["phase"], said["at"] = name, time.time()
    try:
        with open(path, "w") as f: json.dump(said, f)
    except Exception: pass


def dbg(*a):
    """Trace file for development: set ARC_PARAM_DEBUG to a path."""
    path = os.environ.get("ARC_PARAM_DEBUG")
    if path:
        with open(path, "a", encoding="utf-8") as f: f.write("%7.1f  " % (time.time() - T0) + " ".join(str(x) for x in a) + "\n")


# ───────────────────────────────────────────── small affine algebra (3x3 + translation)
class Aff(object):
    __slots__ = ("L", "t")

    def __init__(self, L=None, t=None):
        self.L = L or [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
        self.t = t or [0.0, 0.0, 0.0]

    def mul(self, o):                      # self o other  (other is applied first)
        L = [[sum(self.L[i][k] * o.L[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
        t = [sum(self.L[i][k] * o.t[k] for k in range(3)) + self.t[i] for i in range(3)]
        return Aff(L, t)

    def pt(self, p):
        return [sum(self.L[i][k] * p[k] for k in range(3)) + self.t[i] for i in range(3)]

    def vec(self, p):
        return [sum(self.L[i][k] * p[k] for k in range(3)) for i in range(3)]

    def det(self):
        L = self.L
        return (L[0][0] * (L[1][1] * L[2][2] - L[1][2] * L[2][1]) - L[0][1] * (L[1][0] * L[2][2] - L[1][2] * L[2][0])
                + L[0][2] * (L[1][0] * L[2][1] - L[1][1] * L[2][0]))

    @staticmethod
    def translate(x, y, z):
        return Aff(None, [float(x), float(y), float(z)])

    @staticmethod
    def rotate(axis, deg):
        c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        if axis == "x": return Aff([[1, 0, 0], [0, c, -s], [0, s, c]])
        if axis == "y": return Aff([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        return Aff([[c, -s, 0], [s, c, 0], [0, 0, 1]])

    @staticmethod
    def scale(f):
        return Aff([[f, 0, 0], [0, f, 0], [0, 0, f]])

    @staticmethod
    def mirror(plane):
        d = {"xy": [1, 1, -1], "xz": [1, -1, 1], "yz": [-1, 1, 1]}[plane]
        return Aff([[d[0], 0, 0], [0, d[1], 0], [0, 0, d[2]]])


def vsub(a, b): return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
def vadd(a, b): return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
def vmul(a, k): return [a[0] * k, a[1] * k, a[2] * k]
def vdot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def vcross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
def vlen(a): return math.sqrt(vdot(a, a))


def vnorm(a):
    n = vlen(a)
    return [a[0] / n, a[1] / n, a[2] / n] if n > 0 else [0.0, 0.0, 0.0]


def snap(x, tol=1e-9):
    """Remove numerical dust so 39.99999999 becomes 40 and -0.0 becomes 0."""
    r = round(x, 6)
    return r + 0.0 if abs(x - r) < 1e-7 else x


# ───────────────────────────────────────────── 2D profile helpers
# segment forms:
#   ("L", (x1, y1), (x2, y2))
#   ("A", (cx, cy), r, a0, a1)        counter-clockwise from angle a0 to a1 (radians), a1 > a0
#   ("C", (cx, cy), r)
def seg_ends(s):
    if s[0] == "L": return s[1], s[2]
    if s[0] == "A":
        (cx, cy), r, a0, a1 = s[1], s[2], s[3], s[4]
        return (cx + r * math.cos(a0), cy + r * math.sin(a0)), (cx + r * math.cos(a1), cy + r * math.sin(a1))
    return None, None


def pdist(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])


def chain_loops(segs, tol=1.2e-3):
    """Order segments into closed loops. Returns [[(seg, reversed)]]; circles are loops of one.

    Same rule as the ARC kernel (sketch-wire.ts): segments are taken in the order they were written,
    each in whichever direction continues the loop, and ends up to 0.001 mm apart are one point.
    Segments that do not continue the current loop are looked up by their end points instead."""
    loops, pool = [], []
    for s in segs:
        if s[0] == "C": loops.append([(s, False)])
        elif s[0] == "L" and pdist(s[1], s[2]) < 1e-7: continue
        else: pool.append(s)
    while pool:
        s = pool.pop(0)
        a, b = seg_ends(s)
        rev = False
        if pool:                                   # orient the first segment so that it leads into the second
            na, nb = seg_ends(pool[0])
            if min(pdist(a, na), pdist(a, nb)) + 1e-12 < min(pdist(b, na), pdist(b, nb)): rev = True
        start, cur = (b, a) if rev else (a, b)
        loop = [(s, rev)]
        while pdist(cur, start) > tol and pool:
            hit = None
            ca, cb = seg_ends(pool[0])              # the next segment as written
            if min(pdist(ca, cur), pdist(cb, cur)) <= tol:
                hit = (0, pdist(cb, cur) < pdist(ca, cur))
            else:
                best = None
                for i, c in enumerate(pool):
                    ca, cb = seg_ends(c)
                    d = min(pdist(ca, cur), pdist(cb, cur))
                    if d <= tol and (best is None or d < best[0]): best = (d, i, pdist(cb, cur) < pdist(ca, cur))
                if best: hit = (best[1], best[2])
            if hit is None: break
            c = pool.pop(hit[0]); ca, cb = seg_ends(c)
            loop.append((c, hit[1])); cur = ca if hit[1] else cb
        if pdist(cur, start) > tol:
            raise ValueError("open sketch profile (gap %.4f mm)" % pdist(cur, start))
        loops.append(tidy_loop(loop))
    return loops


def tidy_loop(loop, tol=1e-6):
    """Join neighbours that are really one curve: two arcs of the same circle, two collinear lines.
    A slot end written as two quarter arcs is one half arc; the designer meant one."""
    if len(loop) < 2: return loop
    def oriented(s, rev):
        a, b = seg_ends(s)
        return (b, a) if rev else (a, b)
    out = list(loop)
    changed = True
    while changed and len(out) > 1:
        changed = False
        n = len(out)
        for i in range(n):
            (s1, r1), (s2, r2) = out[i], out[(i + 1) % n]
            if i == (i + 1) % n: break
            if s1[0] == "A" and s2[0] == "A" and r1 == r2 and pdist(s1[1], s2[1]) < tol and abs(s1[2] - s2[2]) < tol:
                first, second = (s2, s1) if r1 else (s1, s2)            # counter-clockwise order
                a0 = first[3]; sweep = (first[4] - first[3]) + (second[4] - second[3])
                if sweep < 2 * math.pi - 1e-6:
                    merged = (("A", first[1], first[2], a0, a0 + sweep), r1)
                    j = (i + 1) % n
                    out[i] = merged; out.pop(j); changed = True; break
            if s1[0] == "L" and s2[0] == "L" and n > 3:
                a, b = oriented(s1, r1); c, d = oriented(s2, r2)
                v1 = (b[0] - a[0], b[1] - a[1]); v2 = (d[0] - c[0], d[1] - c[1])
                if abs(v1[0] * v2[1] - v1[1] * v2[0]) <= 1e-9 * max(1.0, pdist(a, b) * pdist(c, d)) and v1[0] * v2[0] + v1[1] * v2[1] > 0:
                    out[i] = (("L", a, d), False); out.pop((i + 1) % n); changed = True; break
    return out


def poly_to_segs(pts, tol=1e-7):
    out = []
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        if pdist(a, b) > tol: out.append(("L", (a[0], a[1]), (b[0], b[1])))
    return out


def clean_polygon(pts, tol=5e-3):
    """Closed polygon without numerical dust: no repeated vertices, no zero-width spikes (a -> b -> a)."""
    pts = list(pts)
    changed = True
    while changed and len(pts) > 2:
        changed = False
        for i in range(len(pts)):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            if pdist(a, b) < tol:                 # repeated vertex
                pts.pop(i); changed = True; break
            if pdist(a, c) < tol:                 # spike out to b and straight back
                j = (i + 1) % len(pts)
                for k in sorted((i, j), reverse=True): pts.pop(k)
                changed = True; break
    return pts


def merge_collinear(pts, tol=1e-7):
    """Drop vertices that lie on the straight line between their neighbours (closed polygon)."""
    changed = True
    pts = clean_polygon(pts)
    while changed and len(pts) > 3:
        changed = False
        for i in range(len(pts)):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
            dt = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])
            if abs(cr) <= tol * max(1.0, pdist(a, b) * pdist(b, c)) and dt > 0:
                pts.pop(i); changed = True; break
    return pts


def circle3(a, b, c):
    d = 2.0 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
    if abs(d) < 1e-12: return None
    ux = ((a[0] ** 2 + a[1] ** 2) * (b[1] - c[1]) + (b[0] ** 2 + b[1] ** 2) * (c[1] - a[1]) + (c[0] ** 2 + c[1] ** 2) * (a[1] - b[1])) / d
    uy = ((a[0] ** 2 + a[1] ** 2) * (c[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (a[0] - c[0]) + (c[0] ** 2 + c[1] ** 2) * (b[0] - a[0])) / d
    return (ux, uy), math.hypot(a[0] - ux, a[1] - uy)


def lsq_circle(P):
    """Least-squares circle through points (Kasa). Returns ((cx, cy), r, max residual) or None."""
    n = len(P)
    mx = sum(p[0] for p in P) / n; my = sum(p[1] for p in P) / n
    Suu = Suv = Svv = Suuu = Svvv = Suvv = Svuu = 0.0
    for p in P:
        u, v = p[0] - mx, p[1] - my
        Suu += u * u; Suv += u * v; Svv += v * v
        Suuu += u * u * u; Svvv += v * v * v; Suvv += u * v * v; Svuu += v * u * u
    det = Suu * Svv - Suv * Suv
    if abs(det) < 1e-18: return None
    b1 = 0.5 * (Suuu + Suvv); b2 = 0.5 * (Svvv + Svuu)
    uc = (b1 * Svv - b2 * Suv) / det; vc = (b2 * Suu - b1 * Suv) / det
    r = math.sqrt(uc * uc + vc * vc + (Suu + Svv) / n)
    c = (uc + mx, vc + my)
    return c, r, max(abs(math.hypot(p[0] - c[0], p[1] - c[1]) - r) for p in P)


def fit_arcs(pts, tol=3e-3, min_segs=3, max_turn_deg=22.0):
    """Closed polygon -> segments, replacing runs of facets that sample one circle by a true arc.
    A run needs >= min_segs facets, one turn direction, small turn angles and a least-squares circle
    that every vertex sits on, so a hexagon stays a hexagon while an arc cut into slices is an arc again.
    Each arc is rebuilt to pass EXACTLY through its two end vertices, so the loop stays closed."""
    n = len(pts)
    if n < 5: return poly_to_segs(pts)
    def P(i): return pts[i % n]
    def turn(i):
        a, b, c = P(i - 1), P(i), P(i + 1)
        v1 = (b[0] - a[0], b[1] - a[1]); v2 = (c[0] - b[0], c[1] - b[1])
        return math.degrees(math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]))
    turns = [turn(j) for j in range(n)]
    def smooth(j, sign): return 0.4 < turns[j % n] * sign <= max_turn_deg
    start = 0
    for j in range(n):                # begin at a corner, never in the middle of an arc
        if not (0.4 < abs(turns[j]) <= max_turn_deg): start = j; break
    arcs = {}                         # first facet -> (count, centre, r, ccw)
    i, scanned = start, 0
    while scanned < n:
        got = None
        sign = 1.0 if turns[(i + 1) % n] > 0 else -1.0
        k = min_segs
        if scanned + k <= n and all(smooth(i + j, sign) for j in range(1, k)):
            fit = lsq_circle([P(i + j) for j in range(k + 1)])
            if fit and fit[2] <= tol:
                while scanned + k < n and smooth(i + k, sign):
                    nf = lsq_circle([P(i + j) for j in range(k + 2)])
                    if not nf or nf[2] > tol: break
                    fit = nf; k += 1
                got = (k, fit[0], fit[1], sign > 0)
        if got:
            arcs[i % n] = got; i += got[0]; scanned += got[0]
        else:
            i += 1; scanned += 1
    if not arcs: return poly_to_segs(pts)
    segs, i, done = [], start, 0
    while done < n:
        if (i % n) in arcs:
            k, c, r, ccw = arcs[i % n]
            p0, p1 = P(i), P(i + k)
            # snap the centre onto the perpendicular bisector of the end points: the arc then hits both exactly
            mx, my = 0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1])
            dx, dy = p1[0] - p0[0], p1[1] - p0[1]
            L = math.hypot(dx, dy) or 1.0
            bx, by = -dy / L, dx / L
            t = (c[0] - mx) * bx + (c[1] - my) * by
            cx, cy = mx + bx * t, my + by * t
            r = math.hypot(p0[0] - cx, p0[1] - cy)
            a0 = math.atan2(p0[1] - cy, p0[0] - cx); a1 = math.atan2(p1[1] - cy, p1[0] - cx)
            if ccw:
                while a1 <= a0: a1 += 2 * math.pi
                segs.append(("A", (cx, cy), r, a0, a1))
            else:                                   # stored counter-clockwise, travelled backwards by the loop
                while a0 <= a1: a0 += 2 * math.pi
                segs.append(("A", (cx, cy), r, a1, a0))
            i += k; done += k
        else:
            a, b2 = P(i), P(i + 1)
            if pdist(a, b2) > 1e-7: segs.append(("L", (a[0], a[1]), (b2[0], b2[1])))
            i += 1; done += 1
    return segs


def without_cracks(segs, tol=5e-3):
    """A turned outline can run in along a line and straight back out along it: a crack - two faces of the
    solid lying on each other, with nothing between them. Solids built by joining stacked pieces have them
    wherever two pieces met flat and the join left the meeting faces in. They hold no material, so the part
    is the same without them, and a sketch cannot have them (a profile that touches itself).
    -> (the outline without them, how many there were, the area of the faces they were: both sides)"""
    try:
        loops = chain_loops(segs)
    except Exception:
        return segs, 0, 0.0
    out, count, area = [], 0, 0.0
    for loop in loops:
        if any(sg[0] != "L" for sg, _ in loop):
            out += [sg for sg, _ in loop]; continue
        pts = [(sg[2] if rev else sg[1]) for sg, rev in loop]
        changed = True
        while changed and len(pts) > 3:
            changed = False
            for i in range(len(pts)):
                a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
                if pdist(a, b) < tol:                                  # the same point twice
                    pts.pop(i); changed = True; break
                if pdist(a, c) < tol:                                  # in to b and straight back: a crack
                    count += 1
                    area += 2.0 * math.pi * (abs(a[0]) + abs(b[0])) * pdist(a, b)
                    for k in sorted((i, (i + 1) % len(pts)), reverse=True): pts.pop(k)
                    changed = True; break
        out += poly_to_segs(pts)
    return out, count, area


def loop_area(loop):
    """Signed area of an ordered loop (arcs by their chord + segment area)."""
    a = 0.0
    for s, rev in loop:
        if s[0] == "C": return math.pi * s[2] ** 2
        p, q = seg_ends(s)
        if rev: p, q = q, p
        a += 0.5 * (p[0] * q[1] - q[0] * p[1])
        if s[0] == "A":
            th = s[4] - s[3]
            seg = 0.5 * s[2] ** 2 * (th - math.sin(th))
            a += -seg if rev else seg
    return a


# ───────────────────────────────────────────── the sketch constrainer
class SketchBuilder(object):
    """Creates one Sketcher sketch from 2D loops and constrains it to 0 degrees of freedom."""

    def __init__(self, doc, stats):
        self.doc, self.stats = doc, stats

    def build(self, name, frame, loops, intent="extrude", label=None, dim_names=None):
        o, u, v = frame
        n = vcross(u, v)
        m = App.Matrix(u[0], v[0], n[0], o[0], u[1], v[1], n[1], o[1], u[2], v[2], n[2], o[2], 0, 0, 0, 1)
        sk = self.doc.addObject("Sketcher::SketchObject", name)
        sk.Placement = App.Placement(m)
        if label: sk.Label = label
        geo = []                                   # per loop: [(gid, kind, start_pos, end_pos, seg)]
        for loop in loops:
            lg = []
            for s, rev in loop:
                if s[0] == "L":
                    p, q = (s[2], s[1]) if rev else (s[1], s[2])
                    if q[0] < p[0] - EPS and abs(q[1] - p[1]) > EPS:
                        # a slanted edge is drawn left to right, so that its angle reads as on a drawing (30, not 150)
                        gid = sk.addGeometry(Part.LineSegment(V(snap(q[0]), snap(q[1]), 0), V(snap(p[0]), snap(p[1]), 0)), False)
                        lg.append((gid, "L", 2, 1, ("L", q, p)))
                        continue
                    gid = sk.addGeometry(Part.LineSegment(V(snap(p[0]), snap(p[1]), 0), V(snap(q[0]), snap(q[1]), 0)), False)
                    lg.append((gid, "L", 1, 2, ("L", p, q)))
                elif s[0] == "A":
                    (cx, cy), r, a0, a1 = s[1], s[2], s[3], s[4]
                    gid = sk.addGeometry(Part.ArcOfCircle(Part.Circle(V(snap(cx), snap(cy), 0), V(0, 0, 1), r), a0, a1), False)
                    lg.append((gid, "A", 2, 1, s) if rev else (gid, "A", 1, 2, s))
                else:
                    gid = sk.addGeometry(Part.Circle(V(snap(s[1][0]), snap(s[1][1]), 0), V(0, 0, 1), s[2]), False)
                    lg.append((gid, "C", 3, 3, s))
            geo.append(lg)
        self._constrain(sk, geo, intent, dim_names or {})
        return sk

    def build_spline(self, name, frame, pts):
        """A closed free-form outline as ONE periodic B-spline through pts, so that a loft through such
        sketches is one smooth face and not a strip for every arc. The sketcher holds a spline by its
        poles: each gets two dimensions from the origin, which leaves the sketch nothing free. Those
        dimensions (dozens of them, on points that are not on the curve) are in the sketch's virtual
        space, so that the sketch shows the curve and its poles and no thicket of numbers."""
        o, u, v = frame
        n = vcross(u, v)
        sk = self.doc.addObject("Sketcher::SketchObject", name)
        sk.Placement = App.Placement(App.Matrix(u[0], v[0], n[0], o[0], u[1], v[1], n[1], o[1], u[2], v[2], n[2], o[2], 0, 0, 0, 1))
        curve = Part.BSplineCurve()
        curve.interpolate(Points=[V(p[0], p[1], 0) for p in pts], PeriodicFlag=True)
        gid = sk.addGeometry(curve, False)
        sk.exposeInternalGeometry(gid)                # the poles as circles, their weights already tied together
        sk.solve()
        own = sk.ConstraintCount
        def held(i, along_x):
            c = sk.Geometry[i].Center
            val = c.x if along_x else c.y
            if abs(val) < 1e-7: return Sketcher.Constraint("PointOnObject", i, 3, -2 if along_x else -1)
            if val > 0: return Sketcher.Constraint("DistanceX" if along_x else "DistanceY", -1, 1, i, 3, val)
            return Sketcher.Constraint("DistanceX" if along_x else "DistanceY", i, 3, -1, 1, -val)
        poles = [i for i in range(sk.GeometryCount) if i != gid and type(sk.Geometry[i]).__name__ == "Circle"]
        # all at once: the poles are independent of each other, and one solve does where two a pole would take long
        sk.addConstraint([held(i, along_x) for i in poles for along_x in (True, False)])
        clean = sk.solve() == 0 and sk.DoF == 0
        if clean:
            try: clean = not (sk.RedundantConstraints or sk.ConflictingConstraints)
            except Exception: pass
        if not clean:                                 # ...one by one then, each only if the solver takes it
            for i in range(sk.ConstraintCount - 1, own - 1, -1): sk.delConstraint(i)
            sk.solve()
            for i in poles:
                for along_x in (True, False): self._try(sk, held(i, along_x))
        self._heal(sk)
        try: sk.recompute()
        except Exception: pass
        st = self.stats
        for i in range(own, sk.ConstraintCount):
            try:
                sk.setVirtualSpace(i, True); st["marks_in_virtual_space"] += 1
            except Exception: pass
        st["sketches"] += 1; st["spline_sketches"] += 1
        st["constraints"] += sk.ConstraintCount
        for c in sk.Constraints:
            k = self.KIND.get(c.Type)
            if k: st[k] += 1
        dof = sk.DoF
        dbg("  %s: a closed spline through %d points, %d constraints, %d degrees of freedom left" % (sk.Name, len(pts), sk.ConstraintCount, dof))
        if dof == 0: st["fully_constrained"] += 1
        else:
            st["under_constrained"].append({"sketch": sk.Name, "dof": dof})
            warn("sketch %s still has %d degrees of freedom" % (sk.Name, dof))
        return sk

    def build_wires(self, name, frame, loops):
        """The outlines of ONE slice of a shape no feature says (StepRecogniser.by_layers), as the cut shows
        them: every edge as what it is - ("L", p, q) a line, ("A", centre, r, a0, a1) an arc, ("C", centre, r)
        a circle, ("B", points) any other curve as a spline through points of it - outlines and the holes
        in them in one sketch. Such an outline has no design intent to find, so it is held where it lies:
        a line by the coordinates of its ends, a circle by its centre and radius, an arc by its centre,
        its radius and one coordinate of each end, which leaves nothing free - those dimensions, hundreds
        on a real section, are in the sketch's virtual space - and a spline by ONE Block constraint.

        Not by its poles: a spline through 33 points has 35 of them, each a circle tied to the curve and
        held by two dimensions. A slice through the rounded edges and the lettering of a moulded cover
        (140 - 190 edges, most of them such curves) came to 2 100 - 2 900 constraints, and the sketcher
        took 35 - 117 s to solve EACH of 36 such sketches. Blocked, a curve is not the solver's business
        at all, and the same sketch is solved in under a second."""
        o, u, v = frame
        n = vcross(u, v)
        sk = self.doc.addObject("Sketcher::SketchObject", name)
        sk.Placement = App.Placement(App.Matrix(u[0], v[0], n[0], o[0], u[1], v[1], n[1], o[1], u[2], v[2], n[2], o[2], 0, 0, 0, 1))
        drawn = []                                            # (kind, its geometry, the helper geometry it brought)
        for loop in loops:
            for g in loop:
                if g[0] == "L": geo = Part.LineSegment(V(g[1][0], g[1][1], 0), V(g[2][0], g[2][1], 0))
                elif g[0] == "A": geo = Part.ArcOfCircle(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]), g[3], g[4])
                elif g[0] == "C": geo = Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2])
                else:
                    geo = Part.BSplineCurve()
                    geo.interpolate(Points=[V(q[0], q[1], 0) for q in g[1]])
                gid = sk.addGeometry(geo, False)
                drawn.append((g[0], gid))
        sk.solve()
        own = sk.ConstraintCount
        def held(i, pos, along_x):
            q = sk.getPoint(i, pos)
            val = q.x if along_x else q.y
            if abs(val) < 1e-7: return Sketcher.Constraint("PointOnObject", i, pos, -2 if along_x else -1)
            if val > 0: return Sketcher.Constraint("DistanceX" if along_x else "DistanceY", -1, 1, i, pos, val)
            return Sketcher.Constraint("DistanceX" if along_x else "DistanceY", i, pos, -1, 1, -val)
        cons = []
        for kind, gid in drawn:
            if kind == "L": pts = [(gid, 1), (gid, 2)]
            elif kind == "A":
                # An arc: its centre, its radius, and ONE coordinate of each end - the one that end moves
                # along most. Both coordinates of both ends and the radius are five numbers too, but on a
                # half circle they do not say where the centre is (it may slide across the chord, to first
                # order): the solver calls one of them redundant, drops it, and the sketch has a degree of
                # freedom left. Lettering is made of half circles.
                arc = sk.Geometry[gid]
                cons.append(Sketcher.Constraint("Radius", gid, arc.Radius))
                cons += [held(gid, 3, True), held(gid, 3, False)]
                for pos in (1, 2):
                    q = sk.getPoint(gid, pos)
                    cons.append(held(gid, pos, abs(q.y - arc.Center.y) >= abs(q.x - arc.Center.x)))
                continue
            elif kind == "C":
                pts = [(gid, 3)]
                cons.append(Sketcher.Constraint("Radius", gid, sk.Geometry[gid].Radius))
            else:
                cons.append(Sketcher.Constraint("Block", gid))          # the whole curve, as it lies
                continue
            for i, pos in pts: cons += [held(i, pos, True), held(i, pos, False)]
        # all at once: the points are independent of each other, and one solve does where one a point would take long
        sk.addConstraint(cons)
        clean = sk.solve() == 0 and sk.DoF == 0
        if clean:
            try: clean = not (sk.RedundantConstraints or sk.ConflictingConstraints)
            except Exception: pass
        if not clean: self._heal(sk)
        try: sk.recompute()
        except Exception: pass
        st = self.stats
        for i in range(own, sk.ConstraintCount):
            try:
                sk.setVirtualSpace(i, True); st["marks_in_virtual_space"] += 1
            except Exception: pass
        st["sketches"] += 1; st["slice_sketches"] = st.get("slice_sketches", 0) + 1
        # (the coordinates that hold the outline are not dimensions of the model: counted as constraints only)
        st["constraints"] += sk.ConstraintCount
        dof = sk.DoF
        dbg("  %s: a slice of %d outlines, %d edges, %d constraints, %d degrees of freedom left" % (
            sk.Name, len(loops), len(drawn), sk.ConstraintCount, dof))
        if dof and os.environ.get("ARC_PARAM_DEBUG"):
            kinds = {}
            for kind, _ in drawn: kinds[kind] = kinds.get(kind, 0) + 1
            try: dbg("    not held: asked for %d constraints, has %d of its own + %d; edges %s; solve %s" % (
                len(cons), own, sk.ConstraintCount - own, kinds, sk.solve()))
            except Exception as e: dbg("    not held: %s" % e)
        if dof == 0: st["fully_constrained"] += 1
        else:
            st["under_constrained"].append({"sketch": sk.Name, "dof": dof})
            warn("sketch %s still has %d degrees of freedom" % (sk.Name, dof))
        return sk

    # -- helpers -------------------------------------------------------------------------------
    @staticmethod
    def _live_pt(sk, item, pos):
        """A point of the geometry AS CURRENTLY SOLVED. Dimensions lock this state, so they can never
        disagree with a constraint (a tangency, a closed gap) that has already nudged the geometry."""
        g = sk.Geometry[item[0]]
        if item[1] == "L": p = g.StartPoint if pos == 1 else g.EndPoint
        elif item[1] == "C" or pos == 3: p = g.Center
        else: p = g.StartPoint if pos == 1 else g.EndPoint
        return (snap(p.x), snap(p.y))

    @staticmethod
    def _live_r(sk, item):
        return snap(sk.Geometry[item[0]].Radius)

    @staticmethod
    def _pt(item, pos):
        gid, kind, sp, ep, s = item
        if kind == "L": return s[1] if pos == 1 else s[2]
        if kind == "C": return s[1]
        (cx, cy), r, a0, a1 = s[1], s[2], s[3], s[4]
        if pos == 3: return (cx, cy)
        a = a0 if pos == 1 else a1
        return (cx + r * math.cos(a), cy + r * math.sin(a))

    @staticmethod
    def _tangent_at(item, pos, leaving):
        """Unit travel direction of the loop at an end of the segment."""
        gid, kind, sp, ep, s = item
        if kind == "L":
            d = (s[2][0] - s[1][0], s[2][1] - s[1][1])
            if sp == 2: d = (-d[0], -d[1])             # drawn against the way the loop runs
        else:
            a = s[3] if pos == 1 else s[4]
            d = (-math.sin(a), math.cos(a))            # counter-clockwise tangent
            if sp == 2: d = (-d[0], -d[1])             # loop runs the arc backwards
        n = math.hypot(d[0], d[1]) or 1.0
        return (d[0] / n, d[1] / n)

    def _heal(self, sk):
        """Make the sketch solve cleanly again. The solver's verdict on redundancy is numerical: a set it
        accepted one step ago can read as redundant after the geometry has moved. Whatever it names is
        dropped (it carries no freedom, by definition) until the sketch is clean."""
        for _ in range(16):
            rc = sk.solve()
            try: named = sorted(set(list(sk.RedundantConstraints or []) + list(sk.ConflictingConstraints or [])), reverse=True)
            except Exception: named = []
            if rc == 0 and not named: return True
            if not named: return False
            for i in named:
                if 1 <= i <= sk.ConstraintCount: sk.delConstraint(i - 1)
        return sk.solve() == 0

    def _try(self, sk, con):
        d0 = sk.DoF
        if d0 <= 0: return False
        idx = sk.addConstraint(con)
        rc = sk.solve()
        bad = rc != 0 or sk.DoF >= d0
        if not bad:
            try: bad = bool(sk.RedundantConstraints) or bool(sk.ConflictingConstraints) or bool(sk.PartiallyRedundantConstraints)
            except Exception: bad = False
        if bad:
            sk.delConstraint(idx)
            if sk.solve() != 0: self._heal(sk)
            return False
        return True

    def _dim(self, sk, make, base, names, live, nominal=None):
        """Add one driving dimension. The designed value is tried first when the solved geometry sits within
        the weld tolerance of it - 5 rather than 5.00022 - and the solved value is the fall-back."""
        vals = []
        if nominal is not None and abs(nominal - live) <= 2e-3 and abs(nominal) > 1e-9: vals.append(snap(nominal))
        if not vals or abs(vals[0] - live) > 1e-9: vals.append(snap(live))
        for v in vals:
            if abs(v) < 1e-9: continue
            if self._try(sk, make(v)):
                if base not in self.UNNAMED:              # Width, Depth, Diameter: what the model calls them
                    k = names.get(base, 0) + 1; names[base] = k
                    try: sk.renameConstraint(sk.ConstraintCount - 1, base if k == 1 else "%s%d" % (base, k))
                    except Exception: pass
                return True
        return False

    UNNAMED = ("R", "Dia", "L", "X", "Y")

    @staticmethod
    def _plain(v):
        """How round a value is: 0 for a whole number, then halves, tenths, hundredths, anything."""
        for rank, unit in enumerate((1.0, 0.5, 0.1, 0.01)):
            if abs(v / unit - round(v / unit)) < 1e-6: return rank
        return 4

    def _constrain(self, sk, geo, intent, dim_names):
        C = Sketcher.Constraint
        st = self.stats
        names = {}
        items = [it for lg in geo for it in lg]
        by_gid = dict((it[0], it) for it in items)
        # 1. joints: every loop is closed with coincident points - tangent where the curve is smooth.
        #    Each one is checked: a tangency the solver cannot take cleanly falls back to plain coincidence.
        sk.solve()
        def clean():
            try: return not (sk.RedundantConstraints or sk.ConflictingConstraints)
            except Exception: return True
        for lg in geo:
            if len(lg) == 1 and lg[0][1] == "C": continue
            for i, a in enumerate(lg):
                b = lg[(i + 1) % len(lg)]
                if a[0] == b[0]: continue
                smooth = False
                if a[1] == "A" or b[1] == "A":
                    ta, tb = self._tangent_at(a, a[3], False), self._tangent_at(b, b[2], True)
                    smooth = abs(ta[0] * tb[1] - ta[1] * tb[0]) < 3e-3 and ta[0] * tb[0] + ta[1] * tb[1] > 0
                if smooth:
                    d0 = sk.DoF
                    idx = sk.addConstraint(C("Tangent", a[0], a[3], b[0], b[2]))
                    if sk.solve() == 0 and sk.DoF <= d0 - 3 and clean(): continue
                    sk.delConstraint(idx); sk.solve()
                idx = sk.addConstraint(C("Coincident", a[0], a[3], b[0], b[2]))
                if sk.solve() != 0 or not clean():
                    sk.delConstraint(idx); sk.solve()        # already implied by the joints around it
        if sk.DoF <= 0:
            return self._finish(sk)
        # 2. anchors on the sketch origin
        seen = set()
        for it in items:
            for pos in ((3,) if it[1] == "C" else (1, 2, 3) if it[1] == "A" else (1, 2)):
                p = self._pt(it, pos)
                key = (round(p[0], 6), round(p[1], 6))
                if abs(p[0]) < EPS and abs(p[1]) < EPS and key not in seen:
                    if self._try(sk, C("Coincident", it[0], pos, -1, 1)): seen.add(key)
        # 3. horizontal / vertical lines
        for it in items:
            if it[1] != "L": continue
            (x1, y1), (x2, y2) = it[4][1], it[4][2]
            if abs(y1 - y2) < EPS and self._try(sk, C("Horizontal", it[0])): pass
            elif abs(x1 - x2) < EPS and self._try(sk, C("Vertical", it[0])): pass
        # 4. points that sit on an axis (revolution axis, centre lines)
        for it in items:
            for pos in ((3,) if it[1] in ("C", "A") else (1, 2)):
                if sk.DoF <= 0: break
                p = self._pt(it, pos)
                if abs(p[0]) < EPS and abs(p[1]) > EPS and self._try(sk, C("PointOnObject", it[0], pos, -2)): pass
                elif abs(p[1]) < EPS and abs(p[0]) > EPS and self._try(sk, C("PointOnObject", it[0], pos, -1)): pass
        for it in items:
            if it[1] != "L": continue
            for pos in (1, 2):
                if sk.DoF <= 0: break
                p = self._pt(it, pos)
                if abs(p[0]) < EPS and abs(p[1]) > EPS and self._try(sk, C("PointOnObject", it[0], pos, -2)): pass
                elif abs(p[1]) < EPS and abs(p[0]) > EPS and self._try(sk, C("PointOnObject", it[0], pos, -1)): pass
        # 5. symmetry about the origin / the axes (mirror-image vertices, centres)
        if sk.DoF > 0:
            verts = []
            for it in items:
                for pos in ((3,) if it[1] == "C" else (1,)):
                    verts.append((self._pt(it, pos), it[0], pos))
            vmap = {}
            for p, g, pos in verts: vmap.setdefault((round(p[0], 5), round(p[1], 5)), (g, pos))
            done = set()
            for p, g, pos in verts:
                if sk.DoF <= 0: break
                k = (round(p[0], 5), round(p[1], 5))
                if k in done: continue
                for mk, ref in (((-k[0], -k[1]), (-1, 1)), ((-k[0], k[1]), (-2,)), ((k[0], -k[1]), (-1,))):
                    mk = (round(mk[0], 5), round(mk[1], 5))
                    if mk == k or mk not in vmap or mk in done: continue
                    g2, pos2 = vmap[mk]
                    if self._try(sk, C("Symmetric", g, pos, g2, pos2, *ref)):
                        done.add(k); done.add(mk); break
        # 6. equal radii
        if sk.DoF > 0:
            last = {}
            for it in items:
                if it[1] not in ("C", "A"): continue
                key = (it[1], round(it[4][2], 6))
                if key not in last or self._try(sk, C("Equal", last[key], it[0])): last[key] = it[0]
        # 7. driving dimensions for the freedom that is left
        located = ({}, {})                         # per axis: coordinate -> a point that carries its dimension
        placed = {}                                # (x, y) -> a point that has been placed there
        def ordinate(g, pos, p0, axes=(0, 1)):
            """X and Y of one point from the sketch origin. A point on an axis is put ON the axis, and one
            level with a point that is already dimensioned is lined up with that point: a row of holes
            has its distance written once. A point where another already is, is simply put on it."""
            it = by_gid[g]
            if len(axes) == 2:
                p = self._live_pt(sk, it, pos)
                twin = placed.get((round(p[0], 5), round(p[1], 5)))
                if twin is not None and twin != (g, pos) and self._try(sk, C("Coincident", twin[0], twin[1], g, pos)): return
            if len(axes) == 2:
                # the rounder of the two first: the other often follows from a tangency, and then the odd
                # number (X = 13.2982 beside Y = 12) is never written
                p = self._live_pt(sk, it, pos)
                if abs(p[0]) > 1e-7 and abs(p[1]) > 1e-7 and self._plain(abs(p[1])) < self._plain(abs(p[0])): axes = (1, 0)
            for axis in axes:
                if sk.DoF <= 0: break
                p = self._live_pt(sk, it, pos)
                if abs(p[axis]) < 1e-7:
                    if abs(p[1 - axis]) > 1e-7: self._try(sk, C("PointOnObject", g, pos, -2 if axis == 0 else -1))
                    continue
                key = round(p[axis], 5)
                mate = located[axis].get(key)
                if mate is not None and mate != (g, pos) and self._try(sk, C("Vertical" if axis == 0 else "Horizontal", mate[0], mate[1], g, pos)):
                    located[axis][key] = (g, pos)          # the next one lines up with this one: a chain, not a fan
                    continue
                kind = "DistanceX" if axis == 0 else "DistanceY"
                make = (lambda v, kind=kind: C(kind, -1, 1, g, pos, v)) if p[axis] > 0 else (lambda v, kind=kind: C(kind, g, pos, -1, 1, v))
                nom = abs(p0[axis]) if p0 is not None and p0[axis] * p[axis] > 0 else None
                if self._dim(sk, make, "X" if axis == 0 else "Y", names, abs(p[axis]), nom): located[axis].setdefault(key, (g, pos))
            if len(axes) == 2:
                p = self._live_pt(sk, it, pos)
                placed.setdefault((round(p[0], 5), round(p[1], 5)), (g, pos))
        def radii():
            for it in items:
                if sk.DoF <= 0: return
                if it[1] == "C": self._dim(sk, lambda v, g=it[0]: C("Diameter", g, v), dim_names.get("dia", "Dia"), names, 2 * self._live_r(sk, it), 2 * it[4][2])
                elif it[1] == "A": self._dim(sk, lambda v, g=it[0]: C("Radius", g, v), "R", names, self._live_r(sk, it), it[4][2])
        def centres():
            cs = [it for it in items if it[1] in ("C", "A")]
            cs.sort(key=lambda it: abs(it[4][1][0]) + abs(it[4][1][1]))
            for it in cs:
                if sk.DoF <= 0: return
                ordinate(it[0], 3, it[4][1])
        def lengths():
            hv = [it for it in items if it[1] == "L"]
            hv.sort(key=lambda it: -pdist(it[4][1], it[4][2]))
            for it in hv:
                if sk.DoF <= 0: return
                (x1, y1), (x2, y2) = it[4][1], it[4][2]
                (lx1, ly1), (lx2, ly2) = self._live_pt(sk, it, 1), self._live_pt(sk, it, 2)
                if abs(y1 - y2) < EPS: self._dim(sk, lambda v, g=it[0]: C("Distance", g, v), dim_names.get("h", "L"), names, abs(lx2 - lx1), abs(x2 - x1))
                elif abs(x1 - x2) < EPS: self._dim(sk, lambda v, g=it[0]: C("Distance", g, v), dim_names.get("v", "L"), names, abs(ly2 - ly1), abs(y2 - y1))
        def spans():
            """An edge that straddles an axis evenly gets its full length: 200 across, not 100 from the middle."""
            for it in items:
                if sk.DoF <= 0: return
                if it[1] != "L": continue
                (x1, y1), (x2, y2) = it[4][1], it[4][2]
                (lx1, ly1), (lx2, ly2) = self._live_pt(sk, it, 1), self._live_pt(sk, it, 2)
                if abs(y1 - y2) < EPS and abs(x1 + x2) < EPS and abs(x1) > EPS:
                    self._dim(sk, lambda v, g=it[0]: C("Distance", g, v), dim_names.get("h", "L"), names, abs(lx2 - lx1), abs(x2 - x1))
                elif abs(x1 - x2) < EPS and abs(y1 + y2) < EPS and abs(y1) > EPS:
                    self._dim(sk, lambda v, g=it[0]: C("Distance", g, v), dim_names.get("v", "L"), names, abs(ly2 - ly1), abs(y2 - y1))
        def edges():
            """Where each straight edge lies - X of an upright one, Y of a level one. These are the numbers
            the part was designed with; the lengths of the edges follow from them."""
            hv = [it for it in items if it[1] == "L"]
            hv.sort(key=lambda it: -pdist(it[4][1], it[4][2]))
            for it in hv:
                if sk.DoF <= 0: return
                (x1, y1), (x2, y2) = it[4][1], it[4][2]
                if abs(x1 - x2) < EPS: ordinate(it[0], 1, it[4][1], (0,))
                elif abs(y1 - y2) < EPS: ordinate(it[0], 1, it[4][1], (1,))
        def angles():
            """A slanted edge at a round angle (a 30 or 45 degree chamfer) is dimensioned by that angle -
            once: the next edge at the same angle is made parallel to the first."""
            first = {}
            for it in items:
                if sk.DoF <= 0: return
                if it[1] != "L": continue
                (x1, y1), (x2, y2) = it[4][1], it[4][2]
                if abs(x1 - x2) < EPS or abs(y1 - y2) < EPS: continue
                nom = math.degrees(math.atan2(y2 - y1, x2 - x1))
                # (only an edge that rises from left to right: the sketcher writes a falling one as "-30")
                if abs(nom / 5.0 - round(nom / 5.0)) > 2e-6 or nom <= 0: continue
                a1, a2 = self._live_pt(sk, it, 1), self._live_pt(sk, it, 2)
                want = math.radians(round(nom / 5.0) * 5.0)
                if abs(math.atan2(a2[1] - a1[1], a2[0] - a1[0]) - want) > 1e-4: continue
                key = int(round(nom / 5.0))
                if key in first and self._try(sk, C("Parallel", first[key], it[0])): continue
                if self._try(sk, C("Angle", it[0], want)): first.setdefault(key, it[0])
        def ordinates():
            pts = []
            for it in items:
                for pos in ((3,) if it[1] == "C" else (3, 1, 2) if it[1] == "A" else (1, 2)):
                    p = self._pt(it, pos); pts.append((abs(p[0]) + abs(p[1]), p, it[0], pos))
            pts.sort(key=lambda t: t[0])
            for _, p0, g, pos in pts:
                if sk.DoF <= 0: return
                ordinate(g, pos, p0)
        def slants():
            for it in items:
                if sk.DoF <= 0: return
                if it[1] != "L": continue
                (x1, y1), (x2, y2) = it[4][1], it[4][2]
                if abs(x1 - x2) < EPS or abs(y1 - y2) < EPS: continue
                g = it[0]
                both = ((0, "DistanceX"), (1, "DistanceY"))
                if self._plain(abs(y2 - y1)) < self._plain(abs(x2 - x1)): both = both[::-1]     # the rounder of the two first
                for axis, kind in both:
                    if sk.DoF <= 0: return
                    a1, a2 = self._live_pt(sk, it, 1), self._live_pt(sk, it, 2)
                    d = a2[axis] - a1[axis]
                    nom = abs((x2 - x1) if axis == 0 else (y2 - y1))
                    make = (lambda v, kind=kind: C(kind, g, 1, g, 2, v)) if d > 0 else (lambda v, kind=kind: C(kind, g, 2, g, 1, v))
                    self._dim(sk, make, "X" if axis == 0 else "Y", names, abs(d), nom)
        def closer():
            """Ask the solver which elements can still move and pin exactly those."""
            for _ in range(24):
                if sk.DoF <= 0: return
                try: free = sorted(set((int(g), int(pp)) for g, pp in sk.getGeometryWithDependentParameters()))
                except Exception: return
                before = sk.DoF
                for g, pos in free:
                    if sk.DoF <= 0: return
                    it = by_gid.get(g)
                    if it is None: continue
                    if pos == 0:
                        if it[1] == "A": self._dim(sk, lambda v, g=g: C("Radius", g, v), "R", names, self._live_r(sk, it), it[4][2])
                        elif it[1] == "C": self._dim(sk, lambda v, g=g: C("Diameter", g, v), dim_names.get("dia", "Dia"), names, 2 * self._live_r(sk, it), 2 * it[4][2])
                        else:
                            a1, a2 = self._live_pt(sk, it, 1), self._live_pt(sk, it, 2)
                            self._dim(sk, lambda v, g=g: C("Distance", g, v), "L", names, pdist(a1, a2), pdist(it[4][1], it[4][2]))
                    elif pos in (1, 2, 3) and not (it[1] == "L" and pos == 3):
                        ordinate(g, pos, self._pt(it, pos))
                if sk.DoF >= before: return
        order = (radii, centres, ordinates, lengths, slants, closer) if intent == "revolve" \
            else (radii, centres, spans, edges, angles, lengths, slants, ordinates, closer)
        for step in order:
            if sk.DoF > 0: step()
        return self._finish(sk)

    # ---- where the dimension labels go -------------------------------------------------------
    VIEW = (700.0, 480.0)          # the window a sketch is taken to be looked at in, zoomed to fit (pixels)
    ZOOM_OUT = 3.0                 # ... and the furthest it is taken to be zoomed out to make room for dimensions

    def _layout(self, sk):
        """Put the dimensions where a drawing has them, with no label on top of another. Left alone,
        every label lands 10 mm from what it measures - on the geometry and on its neighbours.

        A label is as large on screen as the font is, whatever the zoom, so the room it needs in the
        sketch is worked out for the sketch seen whole in a window (VIEW). Radii, diameters and angles
        are set at their curve first, clear of the outline. Lengths and positions then stand in rows
        outside the outline, the shortest nearest to it: a label too wide for its own span is set
        beside the span, and none is put on another label or where an extension line has to pass."""
        try:
            for i, dist, pos in self._plan_labels(sk):
                if dist is not None: sk.setLabelDistance(i, dist)
                if pos is not None: sk.setLabelPosition(i, pos)
        except Exception as e:
            dbg("  layout of %s left as it is: %s" % (sk.Name, e))
        try:
            for i, c in enumerate(sk.Constraints):
                if c.Type in ("Equal", "Parallel") or (c.Type in ("Vertical", "Horizontal") and c.Second != -2000):
                    # "equal to that one", "parallel to that one", "level with that one" are drawn as a mark
                    # followed by the numbers of the constraints behind it; a pattern of holes becomes columns of numbers.
                    # They go to the sketch's other (virtual) space: one click away, and still in the list.
                    sk.setVirtualSpace(i, True)
                    self.stats["marks_in_virtual_space"] += 1
        except Exception as e:
            dbg("  marks of %s left where they are: %s" % (sk.Name, e))

    @staticmethod
    def _label(c):
        """The text the sketcher writes for a dimension: what counts here is how long it is."""
        if c.Type == "Angle": s = "%.6g °" % abs(math.degrees(c.Value))
        else: s = ("R" if c.Type == "Radius" else "⌀" if c.Type == "Diameter" else "") + "%.6g mm" % abs(c.Value)
        return "%s = %s" % (c.Name, s) if c.Name else s

    @staticmethod
    def _hits(box, a, b):
        """Does the straight piece a-b pass through the box (x0, y0, x1, y1)?"""
        t0, t1 = 0.0, 1.0
        dx, dy = b[0] - a[0], b[1] - a[1]
        for p, q in ((-dx, a[0] - box[0]), (dx, box[2] - a[0]), (-dy, a[1] - box[1]), (dy, box[3] - a[1])):
            if abs(p) < 1e-12:
                if q < 0: return False
            else:
                t = q / p
                if p < 0: t0 = max(t0, t)
                else: t1 = min(t1, t)
                if t0 > t1: return False
        return True

    @staticmethod
    def _over(a, b):
        return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]

    def _plan_labels(self, sk):
        UNDEF = -2000
        geo = sk.Geometry
        outline, xs, ys = [], [], []                 # the geometry as straight pieces
        for g in geo:
            tn = type(g).__name__
            if tn == "LineSegment": pts = [(g.StartPoint.x, g.StartPoint.y), (g.EndPoint.x, g.EndPoint.y)]
            elif tn in ("Circle", "ArcOfCircle"):
                a0, a1 = (0.0, 2 * math.pi) if tn == "Circle" else (g.FirstParameter, g.LastParameter)
                n = max(2, int(math.ceil((a1 - a0) / (math.pi / 12))))
                pts = [(g.Center.x + g.Radius * math.cos(a0 + (a1 - a0) * k / n), g.Center.y + g.Radius * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
            else: continue
            outline += list(zip(pts, pts[1:]))
            xs += [q[0] for q in pts]; ys += [q[1] for q in pts]
        if not xs: return []
        box = (min(xs), max(xs), min(ys), max(ys))
        def point(g, pos):
            if g in (-1, -2) and pos == 1: return (0.0, 0.0)
            q = sk.getPoint(g, pos)
            return (q.x, q.y)
        straight, curved = [], []
        for i, c in enumerate(sk.Constraints):
            t = c.Type
            if t in ("DistanceX", "DistanceY", "Distance"):
                if c.Second != UNDEF and c.SecondPos != 0: p1, p2 = point(c.First, c.FirstPos), point(c.Second, c.SecondPos)
                elif c.Second != UNDEF: continue
                elif c.FirstPos != 0: p1, p2 = (0.0, 0.0), point(c.First, c.FirstPos)
                else: p1, p2 = point(c.First, 1), point(c.First, 2)
                real = [q for q in (p1, p2) if abs(q[0]) > 1e-9 or abs(q[1]) > 1e-9] or [p1, p2]      # not the origin end
                straight.append({"i": i, "t": t, "p1": p1, "p2": p2, "n": len(self._label(c)),
                                 "at": (sum(q[0] for q in real) / len(real), sum(q[1] for q in real) / len(real))})
            elif t in ("Radius", "Diameter") or (t == "Angle" and c.Second == UNDEF):
                curved.append({"i": i, "t": t, "g": geo[c.First], "n": len(self._label(c)), "v": c.Value})
        try: font = App.ParamGet("User parameter:BaseApp/Preferences/View").GetInt("EditSketcherFontSize", 17)
        except Exception: font = 17
        cw_px, th_px = 0.53 * font, 0.95 * font
        # how many millimetres a pixel is once the sketch AND its dimensions fill the window: the rows
        # widen the picture, which shrinks it, which widens the labels - a few rounds settle it. A profile
        # with dozens of dimensions never settles (its rows alone are taller than the window): there the
        # labels are sized for the outline filling a third of the window, and one pans to read them.
        alone = max((box[1] - box[0]) / self.VIEW[0], (box[3] - box[2]) / self.VIEW[1], 1e-9)
        mm, most = alone / 0.6, alone * self.ZOOM_OUT
        for _ in range(8):
            cw, th = cw_px * mm, th_px * mm
            at_curves = self._at_curves(curved, outline, box, cw, th, [], [])
            plan, boxes, lines = [], list(at_curves[1]), list(at_curves[2])
            ext = self._rows(straight, box, cw, th, plan, boxes, lines)
            need = max((ext[1] - ext[0]) / self.VIEW[0], (ext[3] - ext[2]) / self.VIEW[1])
            if need <= mm * 1.02 or mm >= most: break
            mm = min(need, most)
        # the rows kept off the curve labels; with the rows known, each curve label takes the best place left
        n_boxes, n_lines = len(at_curves[1]), len(at_curves[2])
        last = self._at_curves(curved, outline, box, cw, th, boxes[n_boxes:], lines[n_lines:])
        # what is left over is counted, so that the report can say so
        final = boxes[n_boxes:] + last[1]
        self.stats["labels_placed"] += len(final)
        for a in range(len(final)):
            p = final[a]
            e = 0.08 * (min(p[2] - p[0], p[3] - p[1]))          # labels that only touch are not on each other
            self.stats["label_overlaps"] += sum(1 for q in final[a + 1:] if p[0] + e < q[2] and p[2] - e > q[0] and p[1] + e < q[3] and p[3] - e > q[1])
        return plan + last[0]

    def _at_curves(self, curved, outline, box, cw, th, taken, drawn):
        """Radius, diameter and angle labels: each at its curve, where the least of the outline, of the
        labels and lines already there (`taken`, `drawn`) and of the labels set before it is in the
        way. -> (settings, label boxes, leader lines) of these labels alone"""
        cx, cy = 0.5 * (box[0] + box[1]), 0.5 * (box[2] + box[3])
        size = max(box[1] - box[0], box[3] - box[2], 1e-6)
        plan, boxes, lines = [], list(taken), list(drawn)
        turn = 2 * math.pi
        for d in sorted(curved, key=lambda d: -abs(d["v"])):
            g = d["g"]
            tw = d["n"] * cw + 0.6 * th
            best = None
            if d["t"] == "Angle":
                # the sketcher draws the arc about the middle of the edge and the label half way along it
                mid = (0.5 * (g.StartPoint.x + g.EndPoint.x), 0.5 * (g.StartPoint.y + g.EndPoint.y))
                whole = math.atan2(g.EndPoint.y - g.StartPoint.y, g.EndPoint.x - g.StartPoint.x)
                for rank, r in enumerate((2.4 * th, 3.6 * th, 5.0 * th, 7.0 * th)):
                    pc = (mid[0] + r * math.cos(whole / 2), mid[1] + r * math.sin(whole / 2))
                    bx = (pc[0] - tw / 2, pc[1] - th / 2, pc[0] + tw / 2, pc[1] + th / 2)
                    n = 1000 * sum(1 for q in boxes if self._over(bx, q)) + 8 * sum(1 for p, q in drawn if self._hits(bx, p, q)) + rank
                    legs = [(mid, (mid[0] + 1.3 * r, mid[1])), (mid, (mid[0] + 1.3 * r * math.cos(whole), mid[1] + 1.3 * r * math.sin(whole)))]
                    if best is None or n < best[0]: best = (n, r / 2.0, None, bx, legs)     # the sketcher doubles an angle's distance
            else:
                c, r = (g.Center.x, g.Center.y), g.Radius
                if type(g).__name__ == "Circle":
                    away = math.atan2(c[1] - cy, c[0] - cx) if abs(c[0] - cx) + abs(c[1] - cy) > 1e-6 * size else math.pi / 4
                    first = (math.floor(away / (math.pi / 2)) + 0.5) * (math.pi / 2)        # the diagonal pointing away from the middle
                    angles = [first + k * math.pi / 2 for k in range(4)] + [first + math.pi / 4 + k * math.pi / 2 for k in range(4)]
                    start = None
                else:
                    a0, a1 = g.FirstParameter, g.LastParameter
                    angles = [a0 + f * (a1 - a0) for f in ((0.5, 0.3, 0.7, 0.15, 0.85) if a1 - a0 > 0.5 else (0.5,))]
                    # off the end of the arc too: the sketcher then carries the arc on as a thin helper line
                    angles += [0.5 * (a0 + a1) + t for t in (1.0, -1.0, 2.0, -2.0, math.pi)]
                    start = a0 % turn
                near = tw / 2 + 0.6 * th
                reach = [(near, 0), (near + 1.6 * th, 3)] + ([(-near, 2)] if r > tw + 1.2 * th else [])
                for rank, a in enumerate(angles):
                    a = a % turn                                # as the sketcher counts an arc: from its start, upwards
                    if start is not None and a < start - 1e-9: a += turn
                    ca, sa = math.cos(a), math.sin(a)
                    hx, hy = 0.5 * (tw * abs(ca) + th * abs(sa)), 0.5 * (tw * abs(sa) + th * abs(ca))
                    for dist, extra in reach:
                        pc = (c[0] + (r + dist) * ca, c[1] + (r + dist) * sa)
                        bx = (pc[0] - hx, pc[1] - hy, pc[0] + hx, pc[1] + hy)
                        n = 1000 * sum(1 for q in boxes if self._over(bx, q)) + 30 * sum(1 for p, q in outline if self._hits(bx, p, q)) \
                            + 8 * sum(1 for p, q in lines if self._hits(bx, p, q)) + extra + min(rank, 3)
                        if best is None or n < best[0]: best = (n, dist, a if abs(a - 10.0) > 1e-6 else a + 1e-4, bx, [(c, pc)])
            if best is None: continue
            plan.append((d["i"], best[1], best[2]))
            boxes.append(best[3]); lines += best[4]
        return plan, boxes[len(taken):], lines[len(drawn):]

    def _rows(self, dims, box, cw, th, plan, boxes, lines):
        """Rows of dimensions round the outline, for labels cw wide per character and th high (in mm),
        keeping off the labels and lines already in `boxes` / `lines`. Adds its settings
        [(constraint, LabelDistance, LabelPosition)], label boxes and lines to the three lists and
        returns the extent of the whole picture."""
        x0, x1, y0, y1 = box
        size = max(x1 - x0, y1 - y0, 1e-6)
        cx, cy = 0.5 * (x0 + x1), 0.5 * (y0 + y1)
        clear, arrow, tail = 0.35 * th, 0.9 * th, 1.4 * th
        first, step = 1.6 * th, 1.9 * th
        over = 2.4 * th                                 # how far the sketcher draws an extension line past its dimension line
        sides = {"top": [], "bottom": [], "left": [], "right": []}
        for d in dims:
            p1, p2 = d["p1"], d["p2"]
            dx, dy = p2[0] - p1[0], p2[1] - p1[1]
            tw = d["n"] * cw + 0.6 * th
            if d["t"] == "DistanceX" or (d["t"] == "Distance" and abs(dy) < 1e-7 * size):
                sides["top" if d["at"][1] >= cy else "bottom"].append({"d": d, "lo": min(p1[0], p2[0]), "hi": max(p1[0], p2[0]), "sign": 1.0 if dx >= 1e-7 else -1.0, "tw": tw})
            elif d["t"] == "DistanceY" or abs(dx) < 1e-7 * size:
                sides["right" if d["at"][0] >= cx else "left"].append({"d": d, "lo": min(p1[1], p2[1]), "hi": max(p1[1], p2[1]), "sign": 1.0 if dy >= 1e-7 else -1.0, "tw": tw})
            else:                                           # along a slanted edge: beside it, on the outer side
                ln = math.hypot(dx, dy) or 1.0
                nx, ny = -dy / ln, dx / ln
                mid = (0.5 * (p1[0] + p2[0]), 0.5 * (p1[1] + p2[1]))
                out = 1.0 if (mid[0] - cx) * nx + (mid[1] - cy) * ny >= 0 else -1.0
                plan.append((d["i"], out * first, 0.0))
                pc = (mid[0] + out * first * nx, mid[1] + out * first * ny)
                hx, hy = 0.5 * (tw * abs(dx) + th * abs(dy)) / ln, 0.5 * (tw * abs(dy) + th * abs(dx)) / ln
                boxes.append((pc[0] - hx, pc[1] - hy, pc[0] + hx, pc[1] + hy))
        def drawn(side, k, ta, tb, oa, ob, p1, p2):
            """The label box and the lines of a dimension set in row k of a side, and where that row is."""
            off = first + k * step
            if side in ("top", "bottom"):
                yt, past = (y1 + off, over) if side == "top" else (y0 - off, -over)
                return (ta, yt - th / 2, tb, yt + th / 2), [((oa, yt), (ob, yt)), (p1, (p1[0], yt + past)), (p2, (p2[0], yt + past))], yt
            xt, past = (x1 + off, over) if side == "right" else (x0 - off, -over)
            return (xt - th / 2, ta, xt + th / 2, tb), [((xt, oa), (xt, ob)), (p1, (xt + past, p1[1])), (p2, (xt + past, p2[1]))], xt
        for side in ("top", "bottom", "left", "right"):
            order = sorted(sides[side], key=lambda r: (r["hi"] - r["lo"], r["lo"]))
            placed = []
            others = (list(boxes), list(lines))             # what was put down before this side
            for done, r in enumerate(order):
                lo, hi, tw = r["lo"], r["hi"], r["tw"]
                mid = 0.5 * (lo + hi)
                d, p1, p2, sign = r["d"], r["d"]["p1"], r["d"]["p2"], r["sign"]
                # extension lines still to come: they will run out past this row
                later = [e for q in order[done + 1:] for e in (q["lo"], q["hi"]) if abs(e - lo) > 1e-9 and abs(e - hi) > 1e-9]
                ways = []                                   # (label from, label to, line from, line to)
                if hi - lo >= tw + 2 * arrow: ways.append((mid - tw / 2, mid + tw / 2, lo, hi))
                ways.append((hi + 1.2 * arrow, hi + 1.2 * arrow + tw, lo - tail, hi + 1.2 * arrow + tw))      # beside the span
                ways.append((lo - 1.2 * arrow - tw, lo - 1.2 * arrow, lo - 1.2 * arrow - tw, hi + tail))
                def trouble(k, ta, tb, oa, ob):
                    n = sum(1 for e in later if ta - clear < e < tb + clear)
                    for q in placed:
                        if q["tier"] == k and oa < q["ob"] + clear and ob > q["oa"] - clear: n += 100       # on top of its neighbour
                        # an extension line runs from the outline to its own row and a little past it
                        if q["tier"] >= k - 1 and q["tier"] != k and any(ta - clear < e < tb + clear for e in (q["lo"], q["hi"])): n += 10
                        if q["tier"] <= k + 1 and q["tier"] != k and any(q["ta"] - clear < e < q["tb"] + clear for e in (lo, hi)): n += 10
                    bx, ls, _ = drawn(side, k, ta, tb, oa, ob, p1, p2)
                    for q in others[0]:
                        if self._over(bx, q): n += 100                                                       # on a label that is not of this side
                        n += 10 * sum(1 for a, b in ls if self._hits(q, a, b))
                    return n + 10 * sum(1 for a, b in others[1] if self._hits(bx, a, b))
                top = max([q["tier"] for q in placed] + [-1]) + 1
                pick = None
                for k in range(top + 4):
                    for w in ways:
                        n = trouble(k, *w)
                        if pick is None or n < pick[0]: pick = (n, k, w)
                        if n == 0: break
                    if pick[0] == 0: break
                _, k, (ta, tb, oa, ob) = pick
                placed.append({"tier": k, "ta": ta, "tb": tb, "oa": oa, "ob": ob, "lo": lo, "hi": hi})
                bx, ls, at = drawn(side, k, ta, tb, oa, ob, p1, p2)
                along = (0.5 * (ta + tb) - mid) * sign          # the label slid along the dimension line
                plan.append((d["i"], ((at - p2[1]) if side in ("top", "bottom") else (p2[0] - at)) * sign, along))
                boxes.append(bx); lines += ls
        ext = [x0, x1, y0, y1]
        for bx in boxes: ext = [min(ext[0], bx[0]), max(ext[1], bx[2]), min(ext[2], bx[1]), max(ext[3], bx[3])]
        for a, b in lines:
            for q in (a, b): ext = [min(ext[0], q[0]), max(ext[1], q[0]), min(ext[2], q[1]), max(ext[3], q[1])]
        return ext

    KIND = {"Coincident": "coincident", "Tangent": "tangent", "Horizontal": "horizontal", "Vertical": "vertical",
            "PointOnObject": "on_axis", "Symmetric": "symmetric", "Equal": "equal", "Distance": "dimensions",
            "DistanceX": "dimensions", "DistanceY": "dimensions", "Radius": "dimensions", "Diameter": "dimensions", "Angle": "dimensions"}

    def _finish(self, sk):
        self._heal(sk)
        try: sk.recompute()
        except Exception: pass
        if "Invalid" in sk.State: self._heal(sk)
        self._layout(sk)
        dof = sk.DoF
        st = self.stats
        st["sketches"] += 1
        st["constraints"] += sk.ConstraintCount
        st["named_dimensions"] += sum(1 for c in sk.Constraints if c.Name)
        for c in sk.Constraints:
            k = self.KIND.get(c.Type)
            if k: st[k] += 1
        if dof == 0: self.stats["fully_constrained"] += 1
        else:
            self.stats["under_constrained"].append({"sketch": sk.Name, "dof": dof})
            warn("sketch %s still has %d degrees of freedom" % (sk.Name, dof))
        return sk


# ───────────────────────────────────────────── ARC feature tree -> leaves + booleans
SKETCH_PLANES = {
    "xy": ([0, 0, 1], [1, 0, 0], [0, 1, 0]),      # (normal used by extrude / offset, sketch +X, sketch +Y)
    "xz": ([0, 1, 0], [1, 0, 0], [0, 0, 1]),
    "yz": ([1, 0, 0], [0, 1, 0], [0, 0, 1]),
}


def sketchdef_segments(sd):
    segs = []
    for s in sd.get("segments", []):
        k = s["kind"]
        if k == "line": segs.append(("L", (s["x1"], s["y1"]), (s["x2"], s["y2"])))
        elif k == "arc":
            a0, a1 = math.radians(s["a1"]), math.radians(s["a2"])
            while a1 <= a0: a1 += 2 * math.pi
            segs.append(("A", (s["cx"], s["cy"]), s["r"], a0, a1))
        elif k == "circle": segs.append(("C", (s["cx"], s["cy"]), s["r"]))
        elif k == "rect":
            x, y, w, h = s["x"], s["y"], s["w"], s["h"]
            segs += poly_to_segs([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])
        elif k == "polygon": segs += poly_to_segs([(p[0], p[1]) for p in s["points"]])
        else: raise NotImplementedError("sketch segment '%s'" % k)
    return segs


def sketch_frame(sd, M):
    """World frame (origin, u, v), the extrude normal and the uniform scale of an ARC sketch under M."""
    nrm, ux, vx = SKETCH_PLANES[sd.get("plane", "xy")]
    off = float(sd.get("offset") or 0.0)
    o = M.pt(vmul(nrm, off)); u = M.vec(ux); v = M.vec(vx); n = M.vec(nrm)
    s = vlen(u)
    return (o, vnorm(u), vnorm(v)), vnorm(n), s


def turn_vec(v, d, deg):
    """The vector v turned by deg degrees about the direction d (right-handed)."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return vadd(vadd(vmul(v, c), vmul(vcross(d, v), s)), vmul(d, vdot(d, v) * (1.0 - c)))


def turn_pt(p, p0, d, deg): return vadd(p0, turn_vec(vsub(p, p0), d, deg))


def turned_ir(n, p0, d, deg):
    """A feature (and all under it) turned by deg degrees about the axis d through p0."""
    m = dict((k, v) for k, v in n.items() if not k.startswith("_"))
    if "frame" in m:
        o, u, v = m["frame"]
        m["frame"] = (turn_pt(o, p0, d, deg), turn_vec(u, d, deg), turn_vec(v, d, deg))
    if n["op"] == "extrude": m["dir"] = turn_vec(m["dir"], d, deg)
    elif n["op"] == "loft":
        m["sections"] = [((turn_pt(o, p0, d, deg), turn_vec(u, d, deg), turn_vec(v, d, deg)), segs) for (o, u, v), segs in m["sections"]]
        if "dir" in m: m["dir"] = turn_vec(m["dir"], d, deg)
    elif n["op"] == "revolve": m["base"], m["axis"] = turn_pt(m["base"], p0, d, deg), turn_vec(m["axis"], d, deg)
    elif n["op"] == "frustum":
        m["o"] = turn_pt(m["o"], p0, d, deg)
        for k in ("d", "u", "v"): m[k] = turn_vec(m[k], d, deg)
    elif n["op"] == "polar": m["axis"] = (turn_pt(m["axis"][0], p0, d, deg), turn_vec(m["axis"][1], d, deg))
    for key in ("kids", "tools"):
        if key in m: m[key] = [turned_ir(k, p0, d, deg) for k in m[key]]
    for key in ("base", "child"):
        if isinstance(m.get(key), dict): m[key] = turned_ir(m[key], p0, d, deg)
    return m


def same_segs(a, b, tol=1e-7):
    """Two profiles written out segment for segment alike."""
    if len(a) != len(b): return False
    for g, h in zip(a, b):
        if g[0] != h[0]: return False
        if g[0] == "L":
            if pdist(g[1], h[1]) > tol or pdist(g[2], h[2]) > tol: return False
        else:
            if pdist(g[1], h[1]) > tol or abs(g[2] - h[2]) > tol: return False
            if g[0] == "A" and (abs(g[3] - h[3]) > tol or abs(g[4] - h[4]) > tol): return False
    return True


def scale_segs(segs, s):
    if abs(s - 1.0) < 1e-12: return segs
    out = []
    for g in segs:
        if g[0] == "L": out.append(("L", (g[1][0] * s, g[1][1] * s), (g[2][0] * s, g[2][1] * s)))
        elif g[0] == "A": out.append(("A", (g[1][0] * s, g[1][1] * s), g[2] * s, g[3], g[4]))
        else: out.append(("C", (g[1][0] * s, g[1][1] * s), g[2] * s))
    return out


class TreeConverter(object):
    # what emit() notes on a node for the PartDesign writer: the feature it made, its sketch(es), and
    # how a blend or a helix turned out
    NOTES = ("_f", "_s", "_sk", "_sks", "_blend", "_gone", "_fallback", "_helix", "_regions", "_stacked")

    def __init__(self, doc, raws, stats, partdesign=False):
        self.doc, self.raws, self.stats = doc, raws, stats
        self.sb = SketchBuilder(doc, stats)
        self.counter = {}
        self.hidden = []
        self.partdesign = partdesign
        self.as_part = False               # set while a body PartDesign could not say is built as Part features after all
        self.bb = BodyBuilder(self)

    def name(self, base):
        self.counter[base] = self.counter.get(base, 0) + 1
        return "%s%03d" % (base, self.counter[base])

    def snapshot(self):
        """Everything an attempt may touch, so a reading that does not hold can be taken back whole."""
        return (len(self.doc.Objects), json.loads(json.dumps(self.stats)), dict(self.counter), list(self.hidden), list(WARN))

    def rollback(self, snap):
        mark, stats, counter, hidden, warned = snap
        for o in list(self.doc.Objects)[mark:][::-1]:
            try: self.doc.removeObject(o.Name)
            except Exception: pass
        self.stats.clear(); self.stats.update(stats)
        self.counter = counter
        del self.hidden[:]; self.hidden.extend(hidden)
        del WARN[:]; WARN.extend(warned)

    # -- 1. normalise: fold transforms into the leaves, expand patterns, n-ary booleans ----------
    def norm(self, node, M):
        t = node.get("type")
        if t == "color": return self.norm(node["child"], M)
        if t == "translate": return self.norm(node["child"], M.mul(Aff.translate(node["x"], node["y"], node["z"])))
        if t == "rotate": return self.norm(node["child"], M.mul(Aff.rotate(node["axis"], node["deg"])))
        if t == "scale": return self.norm(node["child"], M.mul(Aff.scale(node["factor"])))
        if t == "mirror": return self.norm(node["child"], M.mul(Aff.mirror(node["plane"])))
        if t == "linearPattern":
            kids = [self.norm(node["child"], M.mul(Aff.translate(node["dx"] * i, node["dy"] * i, node["dz"] * i))) for i in range(max(1, int(node["count"])))]
            return self.mk_union(kids)
        if t == "circularPattern":
            c = max(1, int(node["count"])); step = float(node["totalAngle"]) / c
            first = self.norm(node["child"], M)
            if c > 1 and first["op"] in ("extrude", "revolve", "loft") and M.det() > 0:
                # one feature repeated round an axis: said once, and a pattern turns it the rest of the way
                return {"op": "polar", "kids": [first], "axis": (M.pt([0, 0, 0]), vnorm(M.vec([0, 0, 1]))), "count": c, "step": step}
            return self.mk_union([first] + [self.norm(node["child"], M.mul(Aff.rotate("z", step * i))) for i in range(1, c)])
        if t == "union": return self.mk_union([self.norm(node["a"], M), self.norm(node["b"], M)])
        recipe = self.recipe(node) if "child" in node or t == "boss" else None
        if recipe is not None: return self.norm(recipe, M)
        if t == "intersect":
            kids = []
            for k in (self.norm(node["a"], M), self.norm(node["b"], M)):
                kids += k["kids"] if k["op"] == "common" else [k]
            return {"op": "common", "kids": kids}
        if t == "subtract":
            base = self.norm(node["a"], M); tool = self.norm(node["b"], M)
            tools = tool["kids"] if tool["op"] == "union" else [tool]
            if base["op"] == "cut": return {"op": "cut", "base": base["base"], "tools": base["tools"] + tools}
            return {"op": "cut", "base": base, "tools": tools}
        return self.leaf(node, M)

    @staticmethod
    def recipe(node):
        """hole / slot / pocket / counterbore / countersink / boss written out as the primitives and
        booleans the ARC kernel builds them from (evaluate.ts), so each becomes its own sketch-driven cut."""
        t = node.get("type")
        def cyl(h, r0, r1=None): return {"type": "cylinder", "h": h, "rBottom": r0, "rTop": r0 if r1 is None else r1}
        def mv(n, x, y, z): return {"type": "translate", "x": x, "y": y, "z": z, "child": n}
        def uni(a, b): return {"type": "union", "a": a, "b": b}
        def cut(tool): return {"type": "subtract", "a": node["child"], "b": tool}
        try:
            if t == "hole":
                ov = 10.0 if node.get("through") else 0.0
                z = node["z"] - ov / 2 if node.get("through") else node["z"]
                return cut(mv(cyl(node["depth"] + ov, node["diameter"] / 2.0), node["x"], node["y"], z))
            if t == "slot":
                r = node["width"] / 2.0
                ov = 10.0 if node.get("through") else 0.0
                h = node["depth"] + ov
                z = node["z"] - ov / 2 if node.get("through") else node["z"]
                dx, dy = node["x2"] - node["x1"], node["y2"] - node["y1"]
                L = math.hypot(dx, dy)
                tool = uni(uni(mv({"type": "box", "w": max(L, 1e-3), "d": node["width"], "h": h}, -L / 2, -r, 0),
                               mv(cyl(h, r), -L / 2, 0, 0)), mv(cyl(h, r), L / 2, 0, 0))
                tool = {"type": "rotate", "axis": "z", "deg": math.degrees(math.atan2(dy, dx)), "child": tool}
                return cut(mv(tool, (node["x1"] + node["x2"]) / 2.0, (node["y1"] + node["y2"]) / 2.0, z))
            if t == "arcSlot":
                rw = node["width"] / 2.0
                ov = 10.0 if node.get("through") else 0.0
                h = node["depth"] + ov
                z = node["z"] - ov / 2 if node.get("through") else node["z"]
                a1, a2, cx, cy, r = node["a1"], node["a2"], node["cx"], node["cy"], node["r"]
                N = max(4, int(math.ceil(abs(a2 - a1) / 10.0)))
                step = (a2 - a1) / N
                tool = None
                for i in range(N):
                    g1, g2 = math.radians(a1 + i * step), math.radians(a1 + (i + 1) * step)
                    p1 = (cx + r * math.cos(g1), cy + r * math.sin(g1)); p2 = (cx + r * math.cos(g2), cy + r * math.sin(g2))
                    sl = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
                    bx = mv({"type": "box", "w": max(sl, 1e-3), "d": node["width"], "h": h}, -sl / 2, -rw, 0)
                    bx = {"type": "rotate", "axis": "z", "deg": math.degrees(math.atan2(p2[1] - p1[1], p2[0] - p1[0])), "child": bx}
                    seg = uni(mv(cyl(h, rw), p1[0], p1[1], z), mv(bx, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, z))
                    tool = uni(tool, seg) if tool else seg
                ga = math.radians(a2)
                return cut(uni(tool, mv(cyl(h, rw), cx + r * math.cos(ga), cy + r * math.sin(ga), z)))
            if t == "pocket" and "sketch" in node:
                ov = 10.0 if node.get("through") else 0.0
                z = node["z"] - ov / 2 if node.get("through") else node["z"]
                return cut(mv({"type": "extrude", "sketch": node["sketch"], "depth": node["depth"] + ov}, 0, 0, z))
            if t == "counterbore":
                x, y, z = node["x"], node["y"], node["z"]
                cb = mv(cyl(node["cbDepth"], node["cbDiameter"] / 2.0), x, y, z - node["cbDepth"])
                bore = mv(cyl(node["depth"] + 10, node["diameter"] / 2.0), x, y, z - node["cbDepth"] - node["depth"] - 10)
                return cut(uni(cb, bore))
            if t == "countersink":
                x, y, z = node["x"], node["y"], node["z"]
                r = node["diameter"] / 2.0
                cs = r / math.tan(math.radians(node["csAngle"] / 2.0))
                return cut(uni(mv(cyl(cs, 0.0, r), x, y, z - cs), mv(cyl(node["depth"] + 10, r), x, y, z - cs - node["depth"] - 10)))
            if t == "boss" and "outerDiameter" in node and not node.get("filletRadius"):
                ro, ri, h = node["outerDiameter"] / 2.0, node["innerDiameter"] / 2.0, node["height"]
                tan = math.tan(math.radians(node["draftAngle"])) if node.get("draftAngle") else 0.0
                rt = max(ri + 0.5, ro - h * tan) if tan > 0 else ro
                return {"type": "subtract", "a": cyl(h, ro, rt), "b": cyl(h, ri)}
        except KeyError:
            return None
        return None

    @staticmethod
    def mk_union(kids):
        flat = []
        for k in kids: flat += k["kids"] if k["op"] == "union" else [k]
        return flat[0] if len(flat) == 1 else {"op": "union", "kids": flat}

    def raw(self, node, M, why):
        rid = node.get("rawId")
        if rid is None or str(rid) not in self.raws:
            raise NotImplementedError("'%s' cannot be made parametric (%s) and no exact geometry was supplied" % (node.get("type"), why))
        return {"op": "raw", "path": self.raws[str(rid)], "M": M, "kind": node.get("type")}

    def leaf(self, node, M):
        t = node.get("type")
        try:
            if t == "box":
                s = vlen(M.vec([1, 0, 0]))
                w, d, h = node["w"] * s, node["d"] * s, node["h"] * s
                segs = poly_to_segs([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)])
                return {"op": "extrude", "frame": (M.pt([0, 0, 0]), vnorm(M.vec([1, 0, 0])), vnorm(M.vec([0, 1, 0]))),
                        "segs": segs, "dir": vnorm(M.vec([0, 0, 1])), "len": h, "kind": "box"}
            if t == "cylinder":
                s = vlen(M.vec([0, 0, 1]))
                return {"op": "frustum", "o": M.pt([0, 0, 0]), "d": vnorm(M.vec([0, 0, 1])), "h": node["h"] * s,
                        "r0": node["rBottom"] * s, "r1": node["rTop"] * s, "u": vnorm(M.vec([1, 0, 0])), "v": vnorm(M.vec([0, 1, 0]))}
            if t == "sphere":
                s = vlen(M.vec([1, 0, 0])); r = node["r"] * s
                segs = [("A", (0.0, 0.0), r, -math.pi / 2, math.pi / 2), ("L", (0.0, r), (0.0, -r))]
                return {"op": "revolve", "frame": (M.pt([0, 0, 0]), vnorm(M.vec([1, 0, 0])), vnorm(M.vec([0, 0, 1]))),
                        "segs": segs, "base": M.pt([0, 0, 0]), "axis": vnorm(M.vec([0, 0, 1])), "angle": 360.0, "kind": "sphere"}
            if t == "extrude":
                frame, n, s = sketch_frame(node["sketch"], M)
                depth = float(node["depth"]) * s
                d = n if depth >= 0 else vmul(n, -1)
                return {"op": "extrude", "frame": frame, "segs": scale_segs(sketchdef_segments(node["sketch"]), s), "dir": d, "len": abs(depth), "kind": "extrude", "fit": True}
            if t == "revolve":
                frame, n, s = sketch_frame(node["sketch"], M)
                ax = {"x": [1, 0, 0], "y": [0, 1, 0], "z": [0, 0, 1]}[node.get("axis", "z")]
                ang = float(node.get("angle", 360.0)) * (1.0 if M.det() > 0 else -1.0)
                return {"op": "revolve", "frame": frame, "segs": scale_segs(sketchdef_segments(node["sketch"]), s),
                        "base": M.pt([0, 0, 0]), "axis": vnorm(M.vec(ax)), "angle": ang, "kind": "revolve", "fit": True}
            if t == "loft" and not node.get("guides") and node.get("sketches"):
                secs = []
                for sd in node["sketches"]:
                    frame, n, s = sketch_frame(sd, M)
                    secs.append((frame, scale_segs(sketchdef_segments(sd), s)))
                if len(secs) == 2:
                    # the same profile drawn again on a parallel plane straight above: that is an extrusion
                    (f1, s1), (f2, s2) = secs
                    rise = vsub(f2[0], f1[0])
                    if vlen(rise) > 1e-9 and vlen(vsub(f1[1], f2[1])) < 1e-9 and vlen(vsub(f1[2], f2[2])) < 1e-9 \
                       and vlen(vcross(rise, vcross(f1[1], f1[2]))) < 1e-9 * max(1.0, vlen(rise)) and same_segs(s1, s2):
                        # (the outline stays exactly as drawn: a loft's sections were never arc-fitted)
                        return {"op": "extrude", "frame": f1, "segs": s1, "dir": vnorm(rise), "len": vlen(rise), "kind": "extrude"}
                return {"op": "loft", "sections": secs, "ruled": len(secs) == 2}
            if t == "helix" and "coilDia" in node:
                fallback = None
                try: fallback = self.raw(node, M, "helical sweep")
                except NotImplementedError: pass
                det = M.det()
                if det <= 0:                                   # a mirrored coil is the other hand: keep it exact
                    if fallback is None: raise NotImplementedError("mirrored helix")
                    return fallback
                s = det ** (1.0 / 3.0)
                return {"op": "helix", "M": M, "s": s, "R": node["coilDia"] / 2.0 * s, "pitch": node["pitch"] * s, "turns": float(node["turns"]),
                        "wr": node["wireDia"] / 2.0 * s, "raw": fallback, "vscale": det}
            if t == "sweep":
                got = self.torus(node, M)
                if got: return got
                return self.raw(node, M, "general sweep")
            if t in ("fillet", "chamfer") and not node.get("refs") and isinstance(node.get("child"), dict):
                got = None if isinstance(node.get("within"), dict) else self.rounded_cylinder(node, M)
                if got: return got
                return self.blend(node, M)
        except NotImplementedError as e:
            return self.raw(node, M, str(e))
        except (KeyError, TypeError) as e:
            return self.raw(node, M, "incomplete feature data (%s)" % e)
        return self.raw(node, M, "no sketch-based equivalent")

    def blend(self, node, M):
        """fillet() / chamfer() of a general solid: a real Fillet / Chamfer feature on the parametric
        parent - on every edge, or with `within` (and `also`) on the sharp edges that lie in a region,
        each region at its own size. It is kept only if it reproduces the model's own geometry (see emit)."""
        t = node["type"]
        fallback = None
        try: fallback = self.raw(node, M, "edge blend on a general shape")
        except NotImplementedError: pass
        try:
            child = self.norm(node["child"], M)
        except NotImplementedError:
            if fallback is None: raise
            return fallback
        s = abs(M.det()) ** (1.0 / 3.0)
        size = float(node["radius"] if t == "fillet" else node["distance"]) * s
        if size <= 0: return child
        out = {"op": "blend", "kind": t, "size": size, "child": child, "raw": fallback, "vscale": abs(M.det())}
        if isinstance(node.get("within"), dict):
            # the regions are shapes of the model's own script (a box over the top, a ring round a boss):
            # built here as features too, only to ask which edges lie in them (emit_blend)
            try:
                regions = [(size, self.norm(node["within"], M))]
                for more in node.get("also") or []:
                    regions.append((float(more["radius" if t == "fillet" else "distance"]) * s, self.norm(more["within"], M)))
            except (NotImplementedError, KeyError, TypeError):
                if fallback is None: raise NotImplementedError("the region of a %s cannot be built" % t)
                return fallback
            out["regions"] = regions
        return out

    def torus(self, node, M):
        """sweep(circle, circular path whose axis lies in the profile plane) = revolution of the profile."""
        path = node["path"]; prof = node["profile"]
        ps = path.get("segments", [])
        if len(ps) != 1 or ps[0]["kind"] != "circle": return None
        pframe, pn, s = sketch_frame(path, M)
        o, u, v = pframe
        centre = vadd(o, vadd(vmul(u, ps[0]["cx"] * s), vmul(v, ps[0]["cy"] * s)))
        frame, n, s2 = sketch_frame(prof, M)
        # the path axis must lie in the profile plane: the axis is perpendicular to the profile normal and the centre is on the plane
        fn = vcross(frame[1], frame[2])
        if abs(vdot(fn, pn)) > 1e-6 or abs(vdot(fn, vsub(centre, frame[0]))) > 1e-5: return None
        self.stats["sweeps_as_revolutions"] += 1
        return {"op": "revolve", "frame": frame, "segs": scale_segs(sketchdef_segments(prof), s2), "base": centre, "axis": pn, "angle": 360.0, "kind": "torus"}

    def rounded_cylinder(self, node, M):
        """fillet()/chamfer() of a plain cylinder: both circular edges, drawn straight into the profile."""
        c = node["child"]; Mc = M
        while c.get("type") in ("color", "translate", "rotate"):
            if c["type"] == "translate": Mc = Mc.mul(Aff.translate(c["x"], c["y"], c["z"]))
            elif c["type"] == "rotate": Mc = Mc.mul(Aff.rotate(c["axis"], c["deg"]))
            c = c["child"]
        if c.get("type") != "cylinder" or abs(c["rBottom"] - c["rTop"]) > 1e-9: return None
        s = vlen(Mc.vec([0, 0, 1])); r, h = c["rBottom"] * s, c["h"] * s
        e = float(node["radius"] if node["type"] == "fillet" else node["distance"]) * s
        if e <= 0 or e * 2 > h + 1e-9 or e > r + 1e-9: return None
        if node["type"] == "fillet":
            segs = [("L", (0.0, 0.0), (r - e, 0.0)), ("A", (r - e, e), e, -math.pi / 2, 0.0), ("L", (r, e), (r, h - e)),
                    ("A", (r - e, h - e), e, 0.0, math.pi / 2), ("L", (r - e, h), (0.0, h)), ("L", (0.0, h), (0.0, 0.0))]
        else:
            segs = poly_to_segs([(0.0, 0.0), (r - e, 0.0), (r, e), (r, h - e), (r - e, h), (0.0, h)])
        segs = [g for g in segs if not (g[0] == "L" and pdist(g[1], g[2]) < 1e-9)]
        return {"op": "revolve", "frame": (Mc.pt([0, 0, 0]), vnorm(Mc.vec([1, 0, 0])), vnorm(Mc.vec([0, 0, 1]))), "segs": segs,
                "base": Mc.pt([0, 0, 0]), "axis": vnorm(Mc.vec([0, 0, 1])), "angle": 360.0, "kind": "rounded cylinder"}

    # -- 2. intelligence: coaxial cylinders / cones in one union become ONE revolved profile -----
    def merge_coaxial(self, kids):
        fr = [k for k in kids if k["op"] == "frustum"]
        rest = [k for k in kids if k["op"] != "frustum"]
        groups = []
        for f in fr:
            c = f["d"]
            big = max(range(3), key=lambda i: abs(c[i]))
            if c[big] < 0: c = vmul(c, -1)
            p0 = vsub(f["o"], vmul(c, vdot(f["o"], c)))
            for g in groups:
                if vlen(vcross(g["c"], c)) < 1e-6 and vlen(vsub(g["p0"], p0)) < 1e-5:
                    g["items"].append(f); break
            else:
                groups.append({"c": c, "p0": p0, "items": [f]})
        out = list(rest)
        singles = [g["items"][0] for g in groups if len(g["items"]) == 1]
        stepped = []
        for g in groups:
            if len(g["items"]) == 1:
                continue
            c, p0 = g["c"], g["p0"]
            fl = []
            for f in g["items"]:
                ta = vdot(vsub(f["o"], p0), c)
                if vdot(f["d"], c) > 0: fl.append((ta, ta + f["h"], f["r0"], f["r1"]))
                else: fl.append((ta - f["h"], ta, f["r1"], f["r0"]))
            g["fl"] = fl
            g["steps"] = self.plain_steps(fl)
            if g["steps"] and len(g["steps"]) > 1: stepped.append(g)
        # Stepped holes or bosses that repeat (six counterbored bolt holes) are fewer features as circles:
        # every step that starts at one level and has one depth is ONE sketch of circles, whatever the
        # number of holes. A stepped bore that is the only one of its kind is one turned profile.
        def kind(g, step): return (round(step[0], 6), round(step[1] - step[0], 6), tuple(round(x, 6) for x in g["c"]))
        shared = {}
        for g in stepped:
            for k in set(kind(g, s) for s in g["steps"]): shared[k] = shared.get(k, 0) + 1
        for g in stepped:
            g["circles"] = all(shared[kind(g, s)] > 1 for s in g["steps"])
        for g in groups:
            if len(g["items"]) == 1:
                continue
            c, p0, fl = g["c"], g["p0"], g["fl"]
            if g.get("circles"):
                u = self.perp(c)
                self.stats["merged_coaxial"] += len(g["items"]) - len(g["steps"])
                for t0, t1, r in g["steps"]:
                    singles.append({"op": "frustum", "o": vadd(p0, vmul(c, t0)), "d": c, "h": t1 - t0, "r0": r, "r1": r, "u": u, "v": vcross(c, u)})
                continue
            for prof in envelope(fl):
                self.stats["merged_coaxial"] += len(g["items"])
                u = self.perp(c)
                rs = sorted(set(round(q[0], 9) for q in prof)); ts = sorted(set(round(q[1], 9) for q in prof))
                if len(prof) == 4 and len(rs) == 2 and rs[0] == 0.0 and len(ts) == 2:
                    # same-radius pieces end to end are one plain cylinder: a circle, with the other holes
                    singles.append({"op": "frustum", "o": vadd(p0, vmul(c, ts[0])), "d": c, "h": ts[1] - ts[0], "r0": rs[1], "r1": rs[1],
                                    "u": u, "v": vcross(c, u)})
                    continue
                fitted = fit_arcs(prof) if std("sketches.arcs_for_facets", True) is not False else poly_to_segs(prof)
                self.stats["arcs_recovered"] += sum(1 for sg in fitted if sg[0] == "A")
                out.append({"op": "revolve", "frame": (p0, u, c), "segs": fitted, "base": p0, "axis": c, "angle": 360.0,
                            "kind": "profile of %d coaxial steps" % len(g["items"]), "intent": "revolve"})
        out += self.group_circles(singles)
        return out

    @staticmethod
    def plain_steps(fl, tol=2e-3):
        """Coaxial pieces [(t0, t1, r0, r1)] as plain cylinders [(t0, t1, r)], same-radius pieces end to
        end joined into one - or None when one of them is a cone."""
        if any(abs(f[2] - f[3]) > 1e-9 for f in fl): return None
        by_r = {}
        for t0, t1, r, _ in fl: by_r.setdefault(round(r, 7), []).append((t0, t1))
        steps = []
        for r, runs in by_r.items():
            runs.sort()
            cur = list(runs[0])
            for a, b in runs[1:]:
                if a <= cur[1] + tol: cur[1] = max(cur[1], b)
                else:
                    steps.append((cur[0], cur[1], r)); cur = [a, b]
            steps.append((cur[0], cur[1], r))
        # a step that lies wholly inside a wider one adds nothing
        return [s for s in steps if not any(o is not s and o[2] > s[2] and o[0] <= s[0] + tol and o[1] >= s[1] - tol for o in steps)]

    def group_circles(self, cyls):
        """Cylinders with one direction, one start plane and one length become a single sketch of circles,
        placed from the part origin - so a bolt pattern is one sketch with its spacing dimensioned."""
        out, sets = [], []
        for f in cyls:
            if abs(f["r0"] - f["r1"]) > 1e-9:
                out.append(self.single_frustum(f)); continue
            lvl = vdot(f["o"], f["d"])
            for g in sets:
                if vlen(vsub(g["d"], f["d"])) < 1e-6 and abs(g["lvl"] - lvl) < 1e-6 and abs(g["h"] - f["h"]) < 1e-6:
                    c2 = (vdot(vsub(f["o"], g["o"]), g["u"]), vdot(vsub(f["o"], g["o"]), g["v"]))
                    if all(pdist(c2, c) >= r + f["r0"] + 1e-6 for c, r in g["circles"]):
                        g["circles"].append((c2, f["r0"])); g["as_is"] = g["as_is"] and bool(f.get("as_is")); break
            else:
                d = f["d"]; u, v = self.plane_axes(d)
                o = vmul(d, lvl)                                    # the part origin projected onto the start plane
                c2 = (vdot(vsub(f["o"], o), u), vdot(vsub(f["o"], o), v))
                sets.append({"d": d, "lvl": lvl, "h": f["h"], "o": o, "u": u, "v": v, "circles": [(c2, f["r0"])], "first": f,
                             "as_is": bool(f.get("as_is"))})
        for g in sets:
            if len(g["circles"]) == 1:
                out.append(self.single_frustum(g["first"])); continue
            self.stats["patterned_circles"] += len(g["circles"])
            node = {"op": "extrude", "frame": (g["o"], g["u"], g["v"]), "segs": [("C", (snap(c[0]), snap(c[1])), r) for c, r in g["circles"]],
                    "dir": g["d"], "len": g["h"], "kind": "circle pattern"}
            if g["as_is"]: node["as_is"] = True              # (holes of a body kept as it is: see StepRecogniser.by_holes)
            out.append(node)
        return out

    @staticmethod
    def plane_axes(d):
        """Right-handed in-plane axes for a plane with normal d, lined up with the world axes where possible."""
        for a, b in (([1, 0, 0], [0, 1, 0]), ([0, 1, 0], [0, 0, 1]), ([0, 0, 1], [1, 0, 0])):
            if abs(abs(vdot(vcross(a, b), d)) - 1.0) < 1e-9:
                return (a, b) if vdot(vcross(a, b), d) > 0 else (b, a)
        u = TreeConverter.perp(d)
        return u, vcross(d, u)

    @staticmethod
    def perp(c):
        for a in ([1, 0, 0], [0, 1, 0], [0, 0, 1]):
            if abs(vdot(a, c)) < 0.9:
                return vnorm(vsub(a, vmul(c, vdot(a, c))))
        return [1, 0, 0]

    def single_frustum(self, f):
        if abs(f["r0"] - f["r1"]) < 1e-9:
            # drawn where it is on the part: the sketch starts at the part origin (slid onto the circle's
            # plane), so the position of a hole is a dimension in its sketch and not hidden in the placement
            d = f["d"]; u, v = self.plane_axes(d)
            o = vmul(d, vdot(f["o"], d))
            at = (snap(vdot(vsub(f["o"], o), u)), snap(vdot(vsub(f["o"], o), v)))
            out = {"op": "extrude", "frame": (o, u, v), "segs": [("C", at, f["r0"])], "dir": d, "len": f["h"], "kind": "cylinder"}
            if f.get("as_is"): out["as_is"] = True          # (a hole in a body kept as it is: see StepRecogniser.by_holes)
            return out
        pts = [(0.0, 0.0), (f["r0"], 0.0), (f["r1"], f["h"]), (0.0, f["h"])]
        pts = merge_collinear([p for i, p in enumerate(pts) if pdist(p, pts[i - 1]) > 1e-9])
        return {"op": "revolve", "frame": (f["o"], f["u"], f["d"]), "segs": poly_to_segs(pts), "base": f["o"], "axis": f["d"], "angle": 360.0, "kind": "cone", "intent": "revolve"}

    @staticmethod
    def spread(kids):
        """A union among the parts of a union, or among the tools of a cut, is just more of the same."""
        out = []
        for k in kids:
            out += TreeConverter.spread(k["kids"]) if k["op"] == "union" else [k]
        return out

    @staticmethod
    def seg_box(segs):
        xs, ys = [], []
        for g in segs:
            if g[0] == "L": xs += [g[1][0], g[2][0]]; ys += [g[1][1], g[2][1]]
            else: xs += [g[1][0] - g[2], g[1][0] + g[2]]; ys += [g[1][1] - g[2], g[1][1] + g[2]]
        return (min(xs), min(ys), max(xs), max(ys))

    def group_prisms(self, kids):
        """Extrusions that start on one plane and have one height, with outlines that keep clear of each
        other, are ONE sketch holding all of the outlines: two bosses of a height are one pad, the
        pockets of one depth one pocket."""
        out, sets = [], []
        for k in kids:
            if k["op"] != "extrude" or not k["segs"]:
                out.append(k); continue
            o, u, v = k["frame"]
            nrm = vcross(u, v)
            segs = k["segs"]
            if k.get("fit"):
                had = sum(1 for sg in segs if sg[0] == "A")
                segs = self.refit(segs)
                self.stats["arcs_recovered"] += max(0, sum(1 for sg in segs if sg[0] == "A") - had)
            key = tuple(round(x, 7) for x in list(u) + list(v) + list(k["dir"]) + [vdot(o, nrm), k["len"]])
            box = self.seg_box(segs)
            for st in sets:
                if st["key"] != key: continue
                sh = (vdot(vsub(o, st["o"]), u), vdot(vsub(o, st["o"]), v))
                b = (box[0] + sh[0], box[1] + sh[1], box[2] + sh[0], box[3] + sh[1])
                if all(b[2] < q[0] - 1e-6 or b[0] > q[2] + 1e-6 or b[3] < q[1] - 1e-6 or b[1] > q[3] + 1e-6 for q in st["boxes"]):
                    for g in segs:
                        if g[0] == "L": st["node"]["segs"].append(("L", (g[1][0] + sh[0], g[1][1] + sh[1]), (g[2][0] + sh[0], g[2][1] + sh[1])))
                        else: st["node"]["segs"].append((g[0], (g[1][0] + sh[0], g[1][1] + sh[1])) + tuple(g[2:]))
                    st["boxes"].append(b); st["n"] += 1
                    break
            else:
                node = dict(k); node["segs"] = list(segs); node.pop("fit", None)
                sets.append({"key": key, "o": o, "boxes": [box], "node": node, "n": 1, "first": k})
                out.append(node)
        for st in sets:
            if st["n"] > 1:
                st["node"]["kind"] = "profiles"
                self.stats["merged_profiles"] += st["n"]
            else:                                      # on its own: exactly as it came
                out[next(i for i, x in enumerate(out) if x is st["node"])] = st["first"]
        return out

    def optimise(self, n):
        if n["op"] == "union":
            kids = self.group_prisms(self.merge_coaxial([k if k["op"] == "frustum" else self.optimise(k) for k in self.spread(n["kids"])]))
            return kids[0] if len(kids) == 1 else {"op": "union", "kids": kids}
        if n["op"] == "common":
            return {"op": "common", "kids": [self.optimise(k) if k["op"] != "frustum" else self.single_frustum(k) for k in n["kids"]]}
        if n["op"] == "cut":
            base = self.optimise(n["base"]) if n["base"]["op"] != "frustum" else self.single_frustum(n["base"])
            tools = self.group_prisms(self.merge_coaxial([k if k["op"] == "frustum" else self.optimise(k) for k in self.spread(n["tools"])]))
            return {"op": "cut", "base": base, "tools": tools}
        if n["op"] == "frustum": return self.single_frustum(n)
        if n["op"] == "polar":
            n = dict(n)
            kids = []
            for k in self.merge_coaxial([k if k["op"] == "frustum" else self.optimise(k) for k in self.spread(n["kids"])]):
                kids += k["kids"] if k["op"] == "union" else [k]
            n["kids"] = kids
            return n
        if n["op"] in ("blend", "edge_blend"):
            n = dict(n); n["child"] = self.optimise(n["child"])
            if n.get("regions"): n["regions"] = [(size, self.optimise(r)) for size, r in n["regions"]]
            return n
        return n

    # -- 3. emit FreeCAD objects ---------------------------------------------------------------
    def emit(self, n, top_name=None):
        for k in self.NOTES: n.pop(k, None)
        f = self._emit(n, top_name)
        n["_f"] = f
        return f

    def _emit(self, n, top_name=None):
        doc = self.doc
        op = n["op"]
        if op == "extrude":
            segs = n["segs"]
            if n.get("fit"):
                had = sum(1 for sg in segs if sg[0] == "A")
                segs = self.refit(segs)
                self.stats["arcs_recovered"] += max(0, sum(1 for sg in segs if sg[0] == "A") - had)
            loops = chain_loops(segs)
            names = {"h": "Width", "v": "Depth"} if n.get("kind") == "box" else {"dia": "Diameter"} if n.get("kind") == "cylinder" else {}
            sk = self.sb.build(self.name("Sketch"), n["frame"], loops, "extrude", dim_names=names)
            f = doc.addObject("Part::Extrusion", top_name or self.name("Extrude"))
            f.Base = sk; f.DirMode = "Custom"; f.Dir = V(*n["dir"]); f.LengthFwd = n["len"]; f.Solid = True
            self.hidden.append(sk); self.stats["extrusions"] += 1
            n["_sk"] = sk
            return f
        if op == "revolve":
            segs = n["segs"]
            if n.get("fit"):
                had = sum(1 for sg in segs if sg[0] == "A")
                segs = self.refit(segs)
                self.stats["arcs_recovered"] += max(0, sum(1 for sg in segs if sg[0] == "A") - had)
            loops = chain_loops(segs)
            sk = self.sb.build(self.name("Sketch"), n["frame"], loops, n.get("intent", "revolve"))
            if n.get("cracks"):
                self.stats["cracks_closed"] += n["cracks"][0]; self.stats["crack_area"] += n["cracks"][1]
            f = doc.addObject("Part::Revolution", top_name or self.name("Revolve"))
            f.Source = sk; f.Base = V(*n["base"]); f.Axis = V(*n["axis"]); f.Angle = n["angle"]; f.Solid = True
            self.hidden.append(sk); self.stats["revolutions"] += 1
            n["_sk"] = sk
            return f
        if op == "loft":
            def drawn(frame, segs):
                # a free-form outline (StepRecogniser.by_sections) is one closed spline, ("S", points)
                if segs and segs[0][0] == "S": return self.sb.build_spline(self.name("Sketch"), frame, segs[0][1])
                # a slice of a shape no feature says (by_layers): its outlines as the cut shows them
                if segs and segs[0][0] == "W": return self.sb.build_wires(self.name("Sketch"), frame, segs[0][1])
                return self.sb.build(self.name("Sketch"), frame, chain_loops(segs), "extrude")
            if n.get("pad"):
                # one free-form outline, the same from end to end: an extrusion of it
                sk = drawn(*n["sections"][0])
                f = doc.addObject("Part::Extrusion", top_name or self.name("Extrude"))
                f.Base = sk; f.DirMode = "Custom"; f.Dir = V(*n["dir"]); f.LengthFwd = n["len"]; f.Solid = True
                if n.get("layer"): f.FaceMakerClass = "Part::FaceMakerBullseye"       # (outlines, the holes in them, islands in those)
                self.hidden.append(sk); self.stats["extrusions"] += 1
                n["_sk"] = sk
                return f
            sks = []
            for frame, segs in n["sections"]:
                sk = drawn(frame, segs)
                sks.append(sk); self.hidden.append(sk)
            f = doc.addObject("Part::Loft", top_name or self.name("Loft"))
            f.Sections = sks; f.Solid = True; f.Ruled = bool(n["ruled"]); f.Closed = False
            if n.get("approx"): self.stats["section_lofts"] += 1
            elif len(sks) > 2: self.stats["smooth_lofts"] += 1
            self.stats["lofts"] += 1
            n["_sks"] = sks
            return f
        if op == "raw":
            shp = Part.read(n["path"])
            M = n["M"]
            m = App.Matrix(M.L[0][0], M.L[0][1], M.L[0][2], M.t[0], M.L[1][0], M.L[1][1], M.L[1][2], M.t[1],
                           M.L[2][0], M.L[2][1], M.L[2][2], M.t[2], 0, 0, 0, 1)
            # the sub-tree was exported in its own frame: apply everything above it in the tree
            rigid = abs(M.det() - 1.0) < 1e-9
            f = doc.addObject("Part::Feature", top_name or self.name("Imported"))
            f.Shape = shp if rigid else shp.transformGeometry(m)
            if rigid: f.Placement = App.Placement(m)
            f.Label = "%s (not parametric: %s)" % (f.Name, n.get("kind"))
            self.stats["raw_leaves"] += 1
            self.stats["raw_kinds"].append(n.get("kind"))
            warn("a '%s' feature has no sketch-based equivalent and was kept as fixed geometry" % n.get("kind"))
            return f
        if op == "shape":
            f = doc.addObject("Part::Feature", top_name or self.name("Fixed"))
            f.Shape = n["shape"]
            f.Label = "%s (not parametric)" % f.Name
            self.stats["raw_leaves"] += 1
            self.stats["raw_kinds"].append(n.get("kind") or "solid")
            warn("a piece of a solid could not be read as an extruded or turned feature and was kept as fixed geometry")
            return f
        if op == "union":
            kids = [self.emit(k) for k in n["kids"]]
            if len(kids) > 2 and any(k.get("layer") for k in n["kids"]):
                if self.partdesign and not self.as_part and all(k.get("layer") and k.get("pad") and k["sections"][0][1][0][0] == "W" for k in n["kids"]):
                    # For a PartDesign body the slices become Pads, and of this build only the SOLID is used:
                    # what the body is held against. It is joined as plain geometry - as document features
                    # the 35 joins of a 36-slice cover took 4 1/2 minutes (each one names every face of a
                    # stack that has thousands), to be removed again the moment the body stands.
                    joined = n["kids"][0].get("_stack")
                    stack = joined[1] if joined and joined[0] == tuple(id(k) for k in n["kids"]) else None
                    if stack is None:
                        for k in n["kids"]:
                            piece = StepRecogniser.slice_prism(k)
                            stack = piece if stack is None else stack.fuse(piece)
                    # Where two slices have a wall in common the join leaves it in pieces, one a slice - and a
                    # seam at every level, which the kernel then calls a wire that crosses itself: a cut through
                    # such a stack (a cross hole) was "a fatal error". With the pieces of one surface made one
                    # face again, the stack is a valid solid of two thirds the faces.
                    try:
                        whole = stack.removeSplitter()
                        if not whole.isNull() and whole.isValid() and abs(whole.Volume - stack.Volume) <= 1e-6 * abs(stack.Volume): stack = whole
                    except Exception: pass
                    f = doc.addObject("Part::Feature", (top_name or self.name("Stack")))
                    f.Shape = stack
                    self.hidden += kids; self.stats["booleans"] += 1
                    n["_stacked"] = True
                    return f
                # A stack of slices: each lies on the one below. Joined all at once, the kernel does not
                # come back from thirty of them; two at a time, it takes seconds.
                f = kids[0]
                for i, k in enumerate(kids[1:]):
                    last = i == len(kids) - 2
                    j = doc.addObject("Part::MultiFuse", (top_name if last and top_name else None) or self.name("Fuse"))
                    j.Shapes = [f, k]; j.Refine = False; self.hidden += [f, k]
                    f = j
                self.stats["booleans"] += 1
                return f
            f = doc.addObject("Part::MultiFuse", top_name or self.name("Fuse"))
            f.Shapes = kids; f.Refine = False; self.hidden += kids; self.stats["booleans"] += 1
            return f
        if op == "common":
            kids = [self.emit(k) for k in n["kids"]]
            f = kids[0]
            for i, k in enumerate(kids[1:]):
                last = i == len(kids) - 2
                c = doc.addObject("Part::Common", (top_name if last and top_name else None) or self.name("Common"))
                c.Base = f; c.Tool = k; c.Refine = False; self.hidden += [f, k]; self.stats["booleans"] += 1
                f = c
            return f
        if op == "polar":
            # {kids, axis: (point, direction), count, step}: the kids, and count - 1 more sets of them, each
            # turned a further `step` degrees about the axis. For a PartDesign body only the first set is
            # features (it becomes Pad / Pocket / ... + PolarPattern) and the turned sets are plain copies
            # for the check; in a Part-workbench file every set is built as features of its own.
            p0, d = n["axis"]
            firsts = [self.emit(k) for k in n["kids"]]
            parts = list(firsts)
            if self.partdesign and not self.as_part:
                doc.recompute()
                for i in range(1, int(n["count"])):
                    for f0 in firsts:
                        c = doc.addObject("Part::Feature", self.name("Copy"))
                        sh = f0.Shape.copy()
                        sh.rotate(V(*p0), V(*d), i * n["step"])
                        c.Shape = sh
                        parts.append(c)
            else:
                for i in range(1, int(n["count"])):
                    parts += [self.emit(turned_ir(k, p0, d, i * n["step"])) for k in n["kids"]]
            if len(parts) == 1: return parts[0]
            if any(k.get("apart") for k in n["kids"]):
                # cutters that are applied one at a time (see the cut below): kept side by side, not joined
                n["apart"] = True
                f = doc.addObject("Part::Compound", top_name or self.name("Cutters"))
                f.Links = parts; self.hidden += parts
                return f
            f = doc.addObject("Part::MultiFuse", top_name or self.name("Fuse"))
            f.Shapes = parts; f.Refine = False; self.hidden += parts; self.stats["booleans"] += 1
            return f
        if op == "blend":
            return self.emit_blend(n, top_name)
        if op == "helix":
            return self.emit_helix(n, top_name)
        if op == "edge_blend":
            return self.emit_edge_blend(n, top_name)
        if op == "cut":
            base = self.emit(n["base"])
            # A fixed tool (pieces of a solid no feature was read for) is cut on its own, after the features:
            # joined to them first, pieces that lie against each other make a tool the cut cannot use.
            fixed = [k for k in n["tools"] if k["op"] == "shape"]
            drawn = [k for k in n["tools"] if k["op"] != "shape"]
            f = base
            apart = [k for k in drawn if k.get("apart") or (k["op"] == "polar" and any(q.get("apart") for q in k["kids"]))]
            drawn = [k for k in drawn if not any(k is q for q in apart)]
            if self.partdesign and not self.as_part and n["base"].get("_stacked") and drawn and not fixed and not apart:
                # What is cut out of a stack of slices (a cross hole, read on its own): for a PartDesign body
                # this build is only what the body is held against, so it is cut as plain geometry, like
                # the stack itself was joined. The kernel's Cut FEATURE on such a stack - thousands of faces,
                # each to be named - ended in "a fatal error occurred when running boolean operation".
                tools = [self.emit(k) for k in drawn]
                doc.recompute()
                shape = base.Shape
                for t in tools: shape = shape.cut(t.Shape)
                f = doc.addObject("Part::Feature", top_name or self.name("Cut"))
                f.Shape = shape
                self.hidden += [base] + tools; self.stats["booleans"] += len(tools)
                return f
            groups = ([drawn] if drawn else []) + [[k] for k in fixed]
            steps = []                                      # the tools, in the order they are cut
            for group in groups:
                tools = [self.emit(k) for k in group]
                if len(tools) > 1:
                    tool = doc.addObject("Part::MultiFuse", self.name("Tools"))
                    tool.Shapes = tools; tool.Refine = False; self.hidden += tools
                else: tool = tools[0]
                steps.append(tool)
            for k in apart:
                # Cutters read out of one cut (StepRecogniser.cutters) overlap each other and run on far past
                # the part; joined into one tool first, the kernel loses some of them. One at a time, then.
                tool = self.emit(k)
                if tool.TypeId == "Part::Compound":
                    steps += list(tool.Links); self.hidden.append(tool)
                else: steps.append(tool)
            for i, tool in enumerate(steps):
                last = i == len(steps) - 1
                c = doc.addObject("Part::Cut", (top_name if last and top_name else None) or self.name("Cut"))
                c.Base = f; c.Tool = tool; c.Refine = False; self.hidden += [f, tool]; self.stats["booleans"] += 1
                f = c
            return f
        raise RuntimeError("unknown op " + op)

    def emit_edge_blend(self, n, top_name):
        """One Fillet / Chamfer feature on edges recognised in an imported solid, each at its own size.
        The edges are found again on the rebuilt parent by where they lie; the result must be the solid it
        was read from, otherwise the same material is removed by plain cuts (n["fallback"])."""
        doc = self.doc
        snap = self.snapshot()
        try:
            child = self.emit(n["child"])
            doc.recompute()
            shp = child.Shape
            want = list(zip(n["edges"], n["sizes"]))
            picked = []
            for i, e in enumerate(shp.Edges):
                if e.Length < 1e-7: continue
                mid = Part.Vertex(e.valueAt(0.5 * (e.FirstParameter + e.LastParameter)))
                box = e.BoundBox
                for w, size in want:
                    wb = w.BoundBox
                    if box.XMin > wb.XMax + 1e-4 or box.XMax < wb.XMin - 1e-4 or box.YMin > wb.YMax + 1e-4 or box.YMax < wb.YMin - 1e-4 \
                       or box.ZMin > wb.ZMax + 1e-4 or box.ZMax < wb.ZMin - 1e-4: continue
                    if w.distToShape(mid)[0] < 1e-5:
                        picked.append((i + 1, size)); break
            if not picked: raise RuntimeError("no edge of the rebuilt body lies on the blended edges")
            f = doc.addObject("Part::Fillet" if n["kind"] == "fillet" else "Part::Chamfer",
                              top_name or self.name("Fillet" if n["kind"] == "fillet" else "Chamfer"))
            f.Base = child
            f.Edges = [(i, size, size) for i, size in picked]
            doc.recompute()
            if f.Shape.isNull() or "Invalid" in f.State or not same_solid(f.Shape, n["ref"]):
                raise RuntimeError("the %s feature does not reproduce the solid" % n["kind"])
            self.hidden.append(child); self.stats["blends"] += 1
            edges = shp.Edges
            n["_blend"] = [(edges[i - 1], size) for i, size in picked]
            return f
        except Exception as e:
            dbg("  edge blend fell back:", e)
            self.rollback(snap)
            fb = n["fallback"]() if callable(n["fallback"]) else n["fallback"]
            self.stats["step_fixed_volume"] += StepRecogniser.raw_volume(fb)
            n["_fallback"] = self.optimise(fb)
            return self.emit(n["_fallback"], top_name)

    def emit_helix(self, n, top_name):
        """helix(): a Helix feature (pitch, height, radius) swept by a fully constrained circle sketch that
        stands square to the spine at its start. Kept only if it reproduces the model's own coil."""
        doc = self.doc
        mark = len(doc.Objects)
        keep_stats = json.loads(json.dumps(self.stats)); keep_counter = dict(self.counter)
        keep_hidden = list(self.hidden); keep_warn = list(WARN)
        ref = None
        if n.get("raw"):
            try:
                rs = Part.read(n["raw"]["path"])
                ref = (rs.Volume * n["vscale"], rs.Area * n["vscale"] ** (2.0 / 3.0))
            except Exception: ref = None
        try:
            M, s = n["M"], n["s"]
            R, pitch, turns, wr = n["R"], n["pitch"], n["turns"], n["wr"]
            rot = [[M.L[i][j] / s for j in range(3)] for i in range(3)]
            hx = doc.addObject("Part::Helix", self.name("Helix"))
            hx.Pitch = pitch; hx.Height = pitch * turns; hx.Radius = R; hx.Angle = 0.0
            hx.Placement = App.Placement(App.Matrix(rot[0][0], rot[0][1], rot[0][2], M.t[0], rot[1][0], rot[1][1], rot[1][2], M.t[1],
                                                    rot[2][0], rot[2][1], rot[2][2], M.t[2], 0, 0, 0, 1))
            slope = pitch / (2 * math.pi)
            tl = math.hypot(R, slope)
            R3 = Aff(rot, [0.0, 0.0, 0.0])
            o = M.pt([R / s, 0.0, 0.0])
            u = R3.vec([1.0, 0.0, 0.0])
            v = R3.vec([0.0, slope / tl, -R / tl])              # u x v = the spine's tangent at its start
            sk = self.sb.build(self.name("Sketch"), (o, u, v), [[(("C", (0.0, 0.0), wr), False)]], "extrude", dim_names={"dia": "WireDiameter"})
            f = doc.addObject("Part::Sweep", top_name or self.name("Sweep"))
            f.Sections = [sk]; f.Spine = (hx, ["Edge1"]); f.Solid = True; f.Frenet = True
            doc.recompute()
            fs = f.Shape
            good = (not fs.isNull()) and fs.isValid() and "Invalid" not in f.State and fs.Volume > 0
            dbg("helix", "null" if fs.isNull() else (fs.isValid(), round(fs.Volume, 3), round(fs.Area, 3)), "ref", ref)
            if good and ref:
                good = abs(fs.Volume - ref[0]) <= 1e-3 * max(ref[0], 1.0) and abs(fs.Area - ref[1]) <= 2e-3 * max(ref[1], 1.0)
            if not good: raise RuntimeError("the swept helix does not reproduce the model")
            self.hidden += [sk, hx]; self.stats["helices"] += 1
            n["_helix"] = sk
            return f
        except Exception as e:
            dbg("  helix fell back:", e)
            for o_ in list(doc.Objects)[mark:][::-1]:
                try: doc.removeObject(o_.Name)
                except Exception: pass
            self.stats.clear(); self.stats.update(keep_stats)
            self.counter = keep_counter; self.hidden = keep_hidden
            del WARN[:]; WARN.extend(keep_warn)
            if not n.get("raw"): raise
            return self.emit(n["raw"], top_name)

    @staticmethod
    def sharp_edges(shp, min_deg=1.0, at=(0.5,)):
        """Ids (1-based) of the edges where two faces meet at an angle. A tangent joint has nothing to round,
        and asking the blend for one is what makes it fail. `at`: where along the edge the angle is measured -
        an edge is sharp if it is at any of them."""
        out = []
        for i, e in enumerate(shp.Edges):
            try:
                fs = shp.ancestorsOfType(e, Part.Face)
                if len(fs) != 2: continue
                for k in at:
                    pt = e.valueAt(e.FirstParameter + (e.LastParameter - e.FirstParameter) * k)
                    ns = []
                    for f in fs:
                        u, v = f.Surface.parameter(pt)
                        ns.append(f.normalAt(u, v))
                    if math.degrees(ns[0].getAngle(ns[1])) > min_deg:
                        out.append(i + 1); break
            except Exception:
                continue
        return out

    def region_solids(self, regions):
        """The regions of fillet(shape, r, region, ...) as solids: built like any feature, measured, and taken
        out of the document again - they are no part of the model."""
        out = []
        for size, ir in regions:
            snap = self.snapshot()
            try:
                f = self.emit(copy_ir(ir))
                self.doc.recompute()
                shape = f.Shape.copy()
            finally:
                self.rollback(snap)
            if shape.isNull() or not shape.Solids: raise RuntimeError("the region of a blend did not compute")
            out.append((size, shape))
        return out

    @staticmethod
    def edges_in(shp, solids):
        """{edge id: size} by the app kernel's own rule (ops.ts roundWithin): the SHARP edges - 3 degrees or
        more, measured at three points - whose middle lies inside a region or on its skin. Where regions
        overlap, the later one decides."""
        picked = {}
        for i in TreeConverter.sharp_edges(shp, 3.0, (0.5, 0.25, 0.75)):
            e = shp.Edges[i - 1]
            mid = e.valueAt(0.5 * (e.FirstParameter + e.LastParameter))
            for size, solid in solids:
                try:
                    if solid.isInside(mid, 1e-6, True): picked[i] = size
                except Exception:
                    pass
        return picked

    def emit_blend(self, n, top_name):
        """Fillet / Chamfer feature over every edge of the parent, with the kernel's own fall-back radii.
        Accepted when it matches the exact geometry of this sub-tree; otherwise the exact geometry is used."""
        doc = self.doc
        mark = len(doc.Objects)
        keep_stats = json.loads(json.dumps(self.stats)); keep_counter = dict(self.counter)
        keep_hidden = list(self.hidden); keep_warn = list(WARN)
        ref, ref_ok = None, True
        if n.get("raw"):
            try:
                rs = Part.read(n["raw"]["path"])
                ref = (rs.Volume * n.get("vscale", 1.0), rs.Area * n.get("vscale", 1.0) ** (2.0 / 3.0))
                ref_ok = rs.isValid()
            except Exception: ref = None
        try:
            child = self.emit(n["child"])
            doc.recompute()
            shp = child.Shape
            dbg("blend", n["kind"], n["size"], "parent", child.Name, "null" if shp.isNull() else (shp.isValid(), round(shp.Volume, 3), round(shp.Area, 3), len(shp.Edges)), "ref", ref)
            if shp.isNull() or not shp.isValid(): raise RuntimeError("parent of the %s did not compute" % n["kind"])
            if ref and abs(shp.Volume - ref[0]) <= 2e-5 * max(ref[0], 1.0) and abs(shp.Area - ref[1]) <= 5e-5 * max(ref[1], 1.0):
                # the kernel could not blend this solid at any radius and kept it unblended: so do we
                warn("a %s the kernel could not apply was left out, as in the model" % n["kind"])
                n["_gone"] = True
                return child
            fname = top_name or self.name("Fillet" if n["kind"] == "fillet" else "Chamfer")
            edges = shp.Edges
            if n.get("regions"):
                # the parent as the app's kernel has it: faces on one surface joined (it joins them after
                # every boolean); a seam left where two pieces met is what a blend stops at
                tidy = doc.addObject("Part::Refine", self.name("Refine"))
                tidy.Source = child
                doc.recompute()
                if tidy.Shape.isNull() or not same_solid(tidy.Shape, shp): raise RuntimeError("the parent of the %s could not be tidied" % n["kind"])
                self.hidden.append(child)
                child, shp = tidy, tidy.Shape
                edges = shp.Edges
                n["_regions"] = self.region_solids(n["regions"])
                picked = self.edges_in(shp, n["_regions"])
                if not picked: raise RuntimeError("no sharp edge of the parent lies in the region of the %s" % n["kind"])
                f = doc.addObject("Part::Fillet" if n["kind"] == "fillet" else "Part::Chamfer", fname)
                f.Base = child
                f.Edges = [(i, size, size) for i, size in sorted(picked.items())]
                doc.recompute()
                fs = f.Shape
                dbg("  in its region", len(picked), "of", len(edges), "edges", sorted(set(picked.values())),
                    "null" if fs.isNull() else (fs.isValid(), round(fs.Volume, 3), round(fs.Area, 3)), f.State)
                good = (not fs.isNull()) and fs.isValid() and "Invalid" not in f.State and fs.Volume > 0
                if good and ref:
                    good = abs(fs.Volume - ref[0]) <= 3e-4 * max(ref[0], 1.0) and abs(fs.Area - ref[1]) <= 1e-3 * max(ref[1], 1.0)
                if not good:
                    try: fs.check(True)
                    except Exception as why: dbg("    not sound:", str(why)[:300])
                    raise RuntimeError("the %s on the edges in its region does not reproduce the model" % n["kind"])
                self.hidden.append(child); self.stats["blends"] = self.stats.get("blends", 0) + 1
                n["_blend"] = [(edges[i - 1], size) for i, size in sorted(picked.items())]
                return f
            every = list(range(1, len(edges) + 1))
            sharp = self.sharp_edges(shp)
            sets = [every] + ([sharp] if sharp and len(sharp) < len(every) else [])
            # The model's own blend is the target. If that geometry is not even a valid solid (the kernel
            # forced a radius through), a valid feature at the designed size is the better answer.
            for must_match in ((True, False) if ref and not ref_ok else (True,)):
                for ids in sets:
                    for k in (1.0, 0.5, 0.25):
                        f = doc.addObject("Part::Fillet" if n["kind"] == "fillet" else "Part::Chamfer", fname)
                        f.Base = child
                        f.Edges = [(i, n["size"] * k, n["size"] * k) for i in ids]
                        doc.recompute()
                        good = False
                        try:
                            fs = f.Shape
                            dbg("  try", "match" if must_match else "valid", len(ids), k, "null" if fs.isNull() else (fs.isValid(), round(fs.Volume, 3), round(fs.Area, 3)), f.State)
                            good = (not fs.isNull()) and fs.isValid() and "Invalid" not in f.State and fs.Volume > 0
                            if good and ref and must_match:
                                good = abs(fs.Volume - ref[0]) <= 3e-4 * max(ref[0], 1.0) and abs(fs.Area - ref[1]) <= 1e-3 * max(ref[1], 1.0)
                        except Exception: good = False
                        if good:
                            if ref and not must_match:
                                warn("the model's own %s is not a valid solid; it was rebuilt as a %s feature of %.4g mm on %d edges"
                                     % (n["kind"], n["kind"], n["size"] * k, len(ids)))
                            self.hidden.append(child); self.stats["blends"] = self.stats.get("blends", 0) + 1
                            n["_blend"] = [(edges[i - 1], n["size"] * k) for i in ids]
                            return f
                        doc.removeObject(f.Name)
            if ref and not ref_ok:
                # Neither kernel can blend this solid: the model's version is an invalid solid, and one
                # invalid operand takes every boolean above it down with it. The parent is valid.
                warn("a %.4g mm %s could not be built on one feature (the model's own version of it is not a valid solid); "
                     "that feature is exported without it" % (n["size"], n["kind"]))
                self.stats["blends_left_out"] = self.stats.get("blends_left_out", 0) + 1
                n["_gone"] = True
                return child
            raise RuntimeError("the %s feature does not reproduce the model" % n["kind"])
        except Exception as e:
            dbg("  blend fell back:", e)
            for o in list(doc.Objects)[mark:][::-1]:
                try: doc.removeObject(o.Name)
                except Exception: pass
            self.stats.clear(); self.stats.update(keep_stats)
            self.counter = keep_counter; self.hidden = keep_hidden
            del WARN[:]; WARN.extend(keep_warn)
            if not n.get("raw"): raise
            return self.emit(n["raw"], top_name)

    @staticmethod
    def refit(segs):
        """Arc-fit a profile that is one closed polygon of straight facets; leave anything else alone."""
        if std("sketches.arcs_for_facets", True) is False: return segs       # the standard: outlines as they are
        if any(g[0] != "L" for g in segs): return segs
        try: loops = chain_loops(segs)
        except Exception: return segs
        if len(loops) != 1: return segs
        pts = []
        for s, rev in loops[0]:
            pts.append(s[2] if rev else s[1])
        fitted = fit_arcs(merge_collinear(pts))
        # Facets along a curve and the curve itself enclose all but the same area. A taper whose steps
        # happen to turn evenly does not: drawn as an arc it would bulge.
        try:
            was, now = abs(loop_area(loops[0])), abs(loop_area(chain_loops(fitted)[0]))
            if abs(now - was) > 2e-3 * max(was, 1e-9): return segs
        except Exception:
            return segs
        return fitted

    def plan(self, node):
        """The features a body will be built from: the model's tree, tidied."""
        return self.optimise(self.norm(node, Aff()))

    def convert(self, node, top_name, truth=None):
        return self.finish(self.plan(node), top_name, truth=truth)

    def finish(self, tree, top_name, accept=None, truth=None):
        """The optimised tree as document objects. It is built as Part features first - that build is
        what `accept` checks (it raises when the features are not the model) - and is then said again
        as a PartDesign Body, which takes the sketches over and replaces the Part features. A tree
        PartDesign cannot say keeps its Part features. `truth` is the model's own solid for this
        tree, where there is one to compare with."""
        snap = self.snapshot()
        f = self.emit(tree, None if self.partdesign else top_name)
        dbg("finish: %d sketches drawn; computing the features" % self.stats["sketches"])
        self.doc.recompute()
        dbg("finish: features computed; held against the solid")
        if accept is not None: accept(f)
        if not self.partdesign: return f
        dbg("finish: accepted; said again as a PartDesign body")
        body = self.bb.build(tree, top_name, f, snap[0], truth)
        dbg("finish: body %s" % ("built" if body is not None else "could not be built"))
        if body is not None: return body
        self.rollback(snap)
        self.as_part = True
        try: f = self.emit(tree, top_name)
        finally: self.as_part = False
        self.doc.recompute()
        self.stats["part_workbench_bodies"] += 1
        warn("'%s' could not be written as a PartDesign body; it is built from Part features instead" % top_name)
        return f

    def fixed(self, shape, top_name):
        """A solid kept exactly as it is. In a PartDesign file it is the base feature of a body, so that
        pads and pockets can still be added to it."""
        doc = self.doc
        if not self.partdesign:
            f = doc.addObject("Part::Feature", top_name)
            f.Shape = shape
            f.Label = "%s (not parametric)" % top_name
            return f
        src = doc.addObject("Part::Feature", self.name("Imported"))
        src.Shape = shape
        src.Label = "%s (not parametric)" % src.Name
        b = doc.addObject("PartDesign::Body", top_name)
        if hasattr(b, "AllowCompound"): b.AllowCompound = True
        b.BaseFeature = src
        b.Label = "%s (not parametric)" % top_name
        self.bb.keep.add(src.Name)
        self.stats["bodies"] += 1; self.stats["base_features"] += 1
        return b


def envelope(fl, tol=2e-3):
    """Outer profile r(t) of a union of coaxial solid frusta [(t0, t1, r0, r1)] -> list of closed polygons [(r, t)].
    Stations closer than `tol` are one station: slices written with 4 decimals leave micron gaps between them,
    and those must not become slots in the profile."""
    fl = [f for f in fl if f[1] - f[0] > tol]
    if not fl: return []
    def rad(f, t):
        t = min(max(t, f[0]), f[1])
        return f[2] + (f[3] - f[2]) * (t - f[0]) / (f[1] - f[0])
    raw = []
    for f in fl: raw += [f[0], f[1]]
    for i in range(len(fl)):
        for j in range(i + 1, len(fl)):
            a, b = fl[i], fl[j]
            lo, hi = max(a[0], b[0]), min(a[1], b[1])
            if hi - lo <= tol: continue
            da, db = rad(a, lo) - rad(b, lo), rad(a, hi) - rad(b, hi)
            if da * db < -1e-12:
                t = lo + (hi - lo) * da / (da - db)
                if lo + tol < t < hi - tol: raw.append(t)
    raw.sort()
    ts = []
    for t in raw:                                   # cluster stations
        if ts and t - ts[-1] <= tol: continue
        ts.append(t)
    profs, cur = [], []
    for a, b in zip(ts, ts[1:]):
        mid = 0.5 * (a + b)
        cover = [f for f in fl if f[0] - tol <= mid <= f[1] + tol]
        if not cover:
            if cur: profs.append(cur); cur = []
            continue
        f = max(cover, key=lambda f: rad(f, mid))
        cur.append((rad(f, a), a)); cur.append((rad(f, b), b))
    if cur: profs.append(cur)
    out = []
    for pr in profs:
        pts = [(0.0, pr[0][1])] + pr + [(0.0, pr[-1][1])]
        pts = [(snap(max(p[0], 0.0)), snap(p[1])) for p in pts]
        clean = merge_collinear(pts)
        if len(clean) >= 3: out.append(clean)
    return out


# ───────────────────────────────────────────── PartDesign: the same features, as a Body
PD_COUNTERS = ("bodies", "helper_bodies", "pads", "pockets", "pd_revolutions", "grooves", "pd_lofts", "pd_helices",
               "pd_fillets", "pd_chamfers", "pd_booleans", "base_features", "part_workbench_bodies", "part_cuts")


def edges_on(shape, wanted):
    """Ids (1-based) of the edges of `shape` that lie on one of the `wanted` edges. Edges are matched by
    where they are, so it does not matter how either solid happens to split them up."""
    out = []
    boxes = [(w, w.BoundBox) for w in wanted]
    for i, e in enumerate(shape.Edges):
        if e.Length < 1e-7: continue
        mid = Part.Vertex(e.valueAt(0.5 * (e.FirstParameter + e.LastParameter)))
        box = e.BoundBox
        for w, wb in boxes:
            if box.XMin > wb.XMax + 1e-4 or box.XMax < wb.XMin - 1e-4 or box.YMin > wb.YMax + 1e-4 or box.YMax < wb.YMin - 1e-4 \
               or box.ZMin > wb.ZMax + 1e-4 or box.ZMax < wb.ZMin - 1e-4: continue
            if w.distToShape(mid)[0] < 1e-5:
                out.append(i + 1); break
    return out


def gap(a, b):
    """How far apart two solids are, as one number: the largest of their relative differences in volume,
    area and centre of mass, weighted as same_solid weighs them (same_solid(a, b, rel) is gap <= rel)."""
    try:
        if a.isNull() or b.isNull(): return float("inf")
        return max(abs(a.Volume - b.Volume) / max(abs(b.Volume), 1e-9),
                   abs(a.Area - b.Area) / (10 * max(b.Area, 1e-9)),
                   shape_com(a).distanceToPoint(shape_com(b)) / (10 * max(b.BoundBox.DiagonalLength, 1e-6)))
    except Exception:
        return float("inf")


class BodyBuilder(object):
    """Says a feature tree in PartDesign: a Body built up in order, the way a part is modelled by hand -
    Pad and Pocket for extrusions, Revolution and Groove for turned profiles, Loft, Helix, Fillet, Chamfer.

    It starts from a tree that has just been built as Part features (TreeConverter.emit), and that build
    is its reference. The sketches are the same fully constrained sketches, moved into the body and
    attached to its origin planes. Every Pad / Pocket / Revolution is compared with the solid the
    reference made from that sketch (one pointing the wrong way is turned round, anything else stops the
    body), and the finished body with the finished reference.

    A union adds its parts one after another, a cut removes its tools one after another. A part that is
    itself "this minus that" in the middle of a union is built in place when its cuts do not reach into
    what is already there (then the order makes no difference); otherwise it becomes a body of its own
    and joins through a Boolean feature - PartDesign has no other way to say it.
    """
    LEAF = ("extrude", "revolve", "loft")
    KEPT = ("Sketcher::SketchObject", "Part::Feature")      # what a body takes over from the reference build

    def __init__(self, tc):
        self.doc, self.tc, self.stats = tc.doc, tc, tc.stats
        self.counter = {}
        self.keep = set()          # Part objects a body stands on (geometry with no features)
        self.grown = {}            # a body of slices: its volume after the last slice (see joined)
        self.taken = set()         # sketches that are inside a body
        self.blended = set()       # bodies with a Fillet / Chamfer in them (see tidy)

    def name(self, base):
        self.counter[base] = self.counter.get(base, 0) + 1
        return "%s%03d" % (base, self.counter[base])

    # ---- one tree -> one body (and the tool bodies it needs); None when PartDesign cannot say it
    def build(self, tree, name, reference, mark, truth=None):
        doc = self.doc
        was = (dict(self.counter), set(self.keep), set(self.taken), set(self.blended))
        try:
            made = list(doc.Objects)[mark:]
            ref = reference.Shape
            if ref.isNull() or any("Invalid" in o.State for o in made): raise RuntimeError("its Part features did not all compute")
            self.capture(tree)
            for o in made[::-1]:
                if o.TypeId not in self.KEPT: doc.removeObject(o.Name)
            body = self.top(tree, name)
            doc.recompute()
            bad = [o.Name for o in list(doc.Objects)[mark:] if "Invalid" in o.State]
            if bad: raise RuntimeError("did not compute: %s" % ", ".join(bad[:4]))
            # The body must be the solid the Part features made. Where the two differ a little it is the
            # booleans that differ (a body is fused one feature at a time, the reference all at once), and
            # then the body stands if it is at least as close to the model itself (`truth`) as the reference is.
            off = gap(body.Shape, ref)
            if off > (1e-3 if self.loose(tree) else 1e-4) and not (truth is not None and gap(body.Shape, truth) <= max(gap(ref, truth), 1e-4)) \
               and not same_solid(body.Shape, ref):
                raise RuntimeError("the body is not the solid its features make (volume %s, reference %.4f, apart by %.2e)" % (
                    "none" if body.Shape.isNull() else "%.4f" % body.Shape.Volume, ref.Volume, off))
            if off > 1e-4: dbg("partdesign: %s differs from its Part build by %.2e and is accepted" % (name, off))
            for o in list(doc.Objects)[mark:][::-1]:
                if o.TypeId in self.KEPT and o.Name not in self.taken and o.Name not in self.keep: doc.removeObject(o.Name)
            self.stats["bodies"] += 1
            return body
        except Exception as e:
            dbg("partdesign: %s stays as Part features: %s" % (name, e))
            keep = os.environ.get("ARC_PARAM_KEEP")
            if keep and os.environ.get("ARC_PARAM_DEBUG"):
                try: doc.saveCopy(keep.replace(".FCStd", ".body.FCStd")); dbg("partdesign:   the document with that body: %s" % keep.replace(".FCStd", ".body.FCStd"))
                except Exception as e2: dbg("partdesign:   not kept: %s" % e2)
            for body_pass in (False, True):                 # features first, then the bodies they are in
                for o in list(doc.Objects)[mark:][::-1]:
                    try:
                        if o.TypeId.startswith("PartDesign::") and (o.TypeId == "PartDesign::Body") == body_pass: doc.removeObject(o.Name)
                    except Exception: pass
            self.counter, self.keep, self.taken, self.blended = was
            return None

    def capture(self, n):
        """Keep the solid each node made: the Part features themselves are about to go."""
        try: n["_s"] = n["_f"].Shape
        except Exception: n.pop("_s", None)
        for k in n.get("kids", []) + n.get("tools", []): self.capture(k)
        for key in ("base", "child", "_fallback", "raw"):
            k = n.get(key)
            if isinstance(k, dict) and "op" in k: self.capture(k)

    def loose(self, n):
        """Smooth lofts are free-form surfaces, and a union of those comes out very slightly different
        depending on the order it is made in."""
        n = self.real(n)
        if n["op"] == "loft" and len(n.get("sections", [])) > 2: return True
        return any(self.loose(k) for k in StepRecogniser.children(n))

    @staticmethod
    def real(n):
        """The node that was actually built: a blend the model left out is its parent, a blend that had
        to be cut by hand is those cuts."""
        while n["op"] in ("blend", "edge_blend"):
            if n.get("_gone"): n = n["child"]
            elif n.get("_fallback"): n = n["_fallback"]
            else: break
        return n

    def has_blend(self, n):
        """Is there a Fillet / Chamfer feature anywhere in this part of the tree?"""
        n = self.real(n)
        if n["op"] in ("blend", "edge_blend") and n.get("_blend"): return True
        return any(self.has_blend(k) for k in StepRecogniser.children(n))

    def bodily(self, t):
        """Would cutting this tool out of a body take a body of its own (and a Boolean)?"""
        t = self.real(t)
        if t["op"] in self.LEAF + ("polar",): return False
        if t["op"] == "helix" and t.get("_helix"): return False
        if t["op"] == "union": return any(self.bodily(k) for k in t["kids"])
        return True

    @staticmethod
    def freeform(shape):
        """Has the solid a face that is neither flat nor round (a blend on a curved body, a loft)?"""
        try:
            plain = (Part.Plane, Part.Cylinder, Part.Cone, Part.Sphere, Part.Toroid)
            return any(not isinstance(f.Surface, plain) for f in shape.Faces)
        except Exception:
            return True

    def top(self, n, name):
        """The finished part: a Body - or, where it is one free-form body minus another (the rounded
        outside of a shell minus its rounded cavity), a Part Cut of the two bodies."""
        r = self.real(n)
        if r["op"] == "cut":
            apart = [t for t in r["tools"] if self.bodily(t)]
            shapes = [r["base"].get("_s")] + [t.get("_s") for t in apart]
            if apart and all(x is not None for x in shapes) and self.freeform(shapes[0]) and any(self.freeform(x) for x in shapes[1:]):
                return self.part_cut(r, apart, name)
        return self.body(n, name)

    def part_cut(self, r, apart, name):
        """base - tools as Part Cut features over PartDesign bodies. PartDesign's own Boolean is the same
        operation, but on two free-form (rounded) bodies it does not finish in this kernel: the plain cut of
        the very same two solids takes under a second."""
        doc = self.doc
        rest = [t for t in r["tools"] if not any(t is q for q in apart)]
        cur = self.body({"op": "cut", "base": r["base"], "tools": rest} if rest else r["base"], self.name("Body"))
        cur.Label = "%s body" % name
        doc.recompute()
        self.tidy(cur)
        for i, t in enumerate(apart):
            tr = self.real(t)
            plan = self.blend_plan(tr) if tr["op"] == "blend" and tr.get("_blend") else None
            before = set(o.Name for o in doc.Objects)
            choices = []
            if plan and len(plan[1]) > 1 and self.sizes_meet(plan[0]):
                # the one-operation blend itself, no body round it: as it is, and with its faces joined
                f = self.blend_part(tr, *plan, tidied=False)
                choices = [lambda f=f: f, lambda f=f: self.refined(f)]
            else:
                tb = self.body(t, self.name("Tool"))
                self.stats["helper_bodies"] += 1
                doc.recompute()
                self.tidy(tb)
                choices = [lambda tb=tb: tb]
            for o in doc.Objects:                              # the body the tool's features are in
                if o.Name not in before and o.TypeId == "PartDesign::Body": o.Label = "%s cut-out%s" % (name, "" if len(apart) == 1 else " %d" % (i + 1))
            last = i == len(apart) - 1
            c = doc.addObject("Part::Cut", name if last else self.name("Cut"))
            c.Base = cur; c.Refine = False
            for k, choice in enumerate(choices):
                c.Tool = choice()
                dbg("  %s: %s minus %s ..." % (c.Name, cur.Name, c.Tool.Name))
                doc.recompute()
                if "Invalid" not in c.State and not c.Shape.isNull() and c.Shape.isValid() and c.Shape.Volume > 0: break
                if k == len(choices) - 1: raise RuntimeError("the cut %s of two bodies failed: %s" % (c.Name, c.getStatusString()))
            dbg("  %s: volume %.4f" % (c.Name, c.Shape.Volume))
            self.stats["part_cuts"] += 1
            cur = c
        return cur

    def body(self, n, name):
        b = self.doc.addObject("PartDesign::Body", name)
        if hasattr(b, "AllowCompound"): b.AllowCompound = True      # a part may be in pieces on the way
        self.grown.pop(b.Name, None)                                # (a body of this name may have been tried before)
        self.add(n, b)
        return b

    # ---- material added
    def add(self, n, b):
        n = self.real(n)
        op = n["op"]
        if op == "extrude": return self.pad(n, b, True)
        if op == "revolve": return self.turn(n, b, True)
        if op == "loft": return self.pad(n, b, True) if n.get("pad") else self.loft(n, b, True)
        if op == "helix" and n.get("_helix"): return self.helix(n, b, True)
        if op == "polar": return self.polar(n, b, True)
        if op == "union":
            for k in self.in_order(n["kids"], b.Tip is None): self.add(k, b)
            return
        if op == "cut" and (b.Tip is None or self.clear_of(b, n["tools"])):
            self.add(n["base"], b)
            for t in n["tools"]: self.sub(t, b)
            return
        if b.Tip is not None:
            # a part with a history of its own, joining what is already there: built apart, then fused
            self.stats["helper_bodies"] += 1
            return self.boolean(b, self.body(n, self.name("Body")), "Fuse")
        if op == "common":
            self.add(n["kids"][0], b)
            for k in n["kids"][1:]:
                self.stats["helper_bodies"] += 1
                self.boolean(b, self.body(k, self.name("Body")), "Common")
            return
        if op in ("blend", "edge_blend"): return self.blend(n, b)
        if op in ("raw", "shape", "helix"): return self.base(n["_f"], b)
        raise RuntimeError("no PartDesign feature for '%s'" % op)

    # ---- material removed
    def sub(self, n, b):
        n = self.real(n)
        op = n["op"]
        if op == "extrude": return self.pad(n, b, False)
        if op == "revolve": return self.turn(n, b, False)
        if op == "loft": return self.pad(n, b, False) if n.get("pad") else self.loft(n, b, False)
        if op == "helix" and n.get("_helix"): return self.helix(n, b, False)
        if op == "polar": return self.polar(n, b, False)
        if op == "union":
            for k in n["kids"]: self.sub(k, b)
            return
        self.stats["helper_bodies"] += 1
        return self.boolean(b, self.body(n, self.name("Tool")), "Cut")

    def clear_of(self, b, tools):
        """True when no tool reaches into what the body already is: cutting them after the part has
        been added then removes exactly what cutting them before would have."""
        try:
            have = b.Tip.Shape
            box = have.BoundBox
            for t in tools:
                s = t.get("_s")
                if s is None or s.isNull(): return False
                if not box.intersect(s.BoundBox): continue
                if have.common(s).Volume > 1e-7 * max(s.Volume, 1e-9): return False
            return True
        except Exception:
            return False

    def in_order(self, kids, starting):
        """The order a union is built in: first a part that has a history of its own (it can then be
        built in place), else the largest; after that, each part touching what is already there."""
        kids = list(kids)
        if len(kids) < 2: return kids
        # a stack of slices is built from its first slice up, as it would be modelled
        if all(k.get("layer") for k in kids): return kids
        first = 0
        if starting:
            own = [i for i, k in enumerate(kids) if self.real(k)["op"] not in self.LEAF + ("polar",)]
            first = own[0] if own else max(range(len(kids)), key=lambda i: self.volume(kids[i]))
        done, left = [kids[first]], kids[:first] + kids[first + 1:]
        if len(kids) > 24: return done + left
        while left:
            for i, k in enumerate(left):
                if any(self.touch(k, d) for d in done):
                    done.append(left.pop(i)); break
            else:
                done.append(left.pop(0))                  # nothing touches it: a part in two pieces
        return done

    @staticmethod
    def volume(n):
        try: return n["_s"].Volume
        except Exception: return 0.0

    @staticmethod
    def touch(a, b):
        try:
            sa, sb = a["_s"], b["_s"]
            if not sa.BoundBox.intersect(sb.BoundBox): return False
            return sa.distToShape(sb)[0] < 1e-6
        except Exception:
            return True

    # ---- sketches: the same sketch, now in the body, on one of its origin planes
    def take(self, sk, b):
        if sk.Name in self.taken: sk = self.doc.copyObject(sk, False)      # one profile used twice
        want = App.Placement(sk.Placement)
        b.addObject(sk)
        normal = want.Rotation.multVec(V(0, 0, 1))
        planes = [o for o in b.Origin.OutList if getattr(o, "Role", "").endswith("_Plane")]
        plane = next((p for p in planes if abs(abs(p.Placement.Rotation.multVec(V(0, 0, 1)).dot(normal)) - 1.0) < 1e-9), None)
        if plane is None: plane = next(p for p in planes if p.Role == "XY_Plane")
        sk.AttachmentSupport = [(plane, "")]
        sk.MapMode = "FlatFace"
        sk.AttachmentOffset = plane.Placement.inverse().multiply(want)
        sk.recompute()
        if (sk.Placement.Base - want.Base).Length > 1e-7 or not sk.Placement.Rotation.isSame(want.Rotation, 1e-9):
            sk.AttachmentSupport = None; sk.MapMode = "Deactivated"; sk.Placement = want; sk.recompute()
        self.taken.add(sk.Name)
        return sk

    @staticmethod
    def made(f):
        """What a feature adds or removes, in the document's frame. A feature keeps it in its own frame,
        and that is the frame of the plane the body's first sketch lies on."""
        s = f.AddSubShape.copy()
        s.Placement = f.Placement.multiply(s.Placement)
        return s

    def settle(self, f, n, what, rel=1e-5):
        """Compute the feature and hold it against the solid the reference made from the same sketch."""
        target = n.get("_s")
        if target is None: raise RuntimeError("%s %s has nothing to be checked against" % (what, f.Name))
        for attempt in (0, 1):
            self.doc.recompute()
            if "Invalid" not in f.State and not f.Shape.isNull() and same_solid(self.made(f), target, rel):
                if os.environ.get("ARC_PARAM_DEBUG"):
                    dbg("  %s: volume %.4f, reference %.4f (%+.2e)" % (f.Name, self.made(f).Volume, target.Volume, self.made(f).Volume / target.Volume - 1.0))
                return f
            if attempt == 0 and hasattr(f, "Reversed"): f.Reversed = not f.Reversed
        try:
            a = self.made(f)
            dbg("  settle %s: made vol %.5f area %.5f com %s box %s | wanted vol %.5f area %.5f com %s box %s" % (
                f.Name, a.Volume, a.Area, shape_com(a), a.BoundBox, target.Volume, target.Area, shape_com(target), target.BoundBox))
        except Exception as e: dbg("  settle", f.Name, "no shape:", e)
        raise RuntimeError("%s %s does not make the solid of its sketch (%s)" % (what, f.Name, f.getStatusString()))

    def pad(self, n, b, additive):
        sk = self.take(n["_sk"], b)
        kind = "Pad" if additive else "Pocket"
        f = b.newObject("PartDesign::" + kind, self.name(kind))
        f.Profile = sk; f.Type = "Length"; f.Length = n["len"]; f.Refine = False
        along = sk.Placement.Rotation.multVec(V(0, 0, 1)).dot(V(*n["dir"])) > 0
        f.Reversed = (not along) if additive else along        # a Pad goes out of its sketch, a Pocket into it
        self.stats["pads" if additive else "pockets"] += 1
        before = self.grown.get(b.Name) if additive and n.get("layer") else None
        f = self.settle(f, n, kind)
        if additive and n.get("layer"): self.joined(f, n, b, before)
        return f

    # How far below its own plane a slice-pad may reach for the kernel to join it (mm), tried in this order.
    REACH = (0.002, 0.01, 0.05)

    def joined(self, f, n, b, before):
        """A slice of a stack (StepRecogniser.by_layers) must have become part of the body: the body has
        to have grown by it. PartDesign's join of a pad that lies flat on the body, its outline partly
        within a micrometre of the one below, comes back with the body UNCHANGED as often as not - no
        error, and a part that is short by a slice. Such a pad is given a hair of reach below its plane
        ("Two lengths"), which makes the join an ordinary one; the body is measured again, and a pad the
        kernel takes neither way stops the body."""
        own = n["_s"].Volume
        def size():
            return None if "Invalid" in f.State or f.Shape.isNull() else f.Shape.Volume
        now = size()
        if before is None:                                   # the first slice: the body IS this pad
            if now is not None: self.grown[b.Name] = now
            return
        for reach in (0.0,) + self.REACH:
            if reach:
                f.Type = "TwoLengths"; f.Length2 = reach
                self.doc.recompute()
                now = size()
            if now is not None and now - before >= 0.5 * own:
                if reach:
                    self.stats["slices_rejoined"] = self.stats.get("slices_rejoined", 0) + 1
                    dbg("  %s: left out of the body as drawn; taken with %.3f mm of reach below its plane (body %.3f, was %.3f, pad %.3f)" % (
                        f.Name, reach, now, before, own))
                self.grown[b.Name] = now
                return
        f.Type = "Length"
        raise RuntimeError("Pad %s is not taken into the body by the kernel's join (the body stays at %.3f mm3; the pad is %.3f)" % (f.Name, before, own))

    def axis(self, point, direction, sk, b):
        """What a Revolution turns about: the sketch's own axis, one of the body's, or a datum line."""
        p, a = V(*point), V(*direction)
        a.normalize()
        def is_line(q, d):
            w = p - q
            return a.cross(d).Length < 1e-6 and (w - d * w.dot(d)).Length < 1e-6
        if sk is not None:
            rot, o = sk.Placement.Rotation, sk.Placement.Base
            if is_line(o, rot.multVec(V(0, 1, 0))): return (sk, ["V_Axis"])
            if is_line(o, rot.multVec(V(1, 0, 0))): return (sk, ["H_Axis"])
        for role, d in (("X_Axis", V(1, 0, 0)), ("Y_Axis", V(0, 1, 0)), ("Z_Axis", V(0, 0, 1))):
            if is_line(V(0, 0, 0), d): return (next(x for x in b.Origin.OutList if getattr(x, "Role", "") == role), [""])
        ln = b.newObject("PartDesign::Line", self.name("Axis"))
        ln.Placement = App.Placement(p, App.Rotation(V(0, 0, 1), a))
        ln.recompute()
        return (ln, [""])

    def turn(self, n, b, additive):
        sk = self.take(n["_sk"], b)
        kind = "Revolution" if additive else "Groove"
        f = b.newObject("PartDesign::" + kind, self.name(kind))
        f.Profile = sk; f.ReferenceAxis = self.axis(n["base"], n["axis"], sk, b)
        f.Angle = min(360.0, abs(n["angle"])); f.Reversed = n["angle"] < 0; f.Refine = False
        self.stats["pd_revolutions" if additive else "grooves"] += 1
        return self.settle(f, n, kind)

    def polar(self, n, b, additive):
        """A feature that repeats about an axis - the slots round a dome, a ring of bosses: the first one
        as a Pad / Pocket / Revolution / Groove, and a PolarPattern that turns it the rest of the way."""
        before = b.Tip.Shape if b.Tip is not None else None
        feats = []
        for k in n["kids"]:
            k = self.real(k)
            if k["op"] == "extrude": feats.append(self.pad(k, b, additive))
            elif k["op"] == "revolve": feats.append(self.turn(k, b, additive))
            elif k["op"] == "loft": feats.append(self.pad(k, b, additive) if k.get("pad") else self.loft(k, b, additive))
            else: raise RuntimeError("a '%s' cannot be repeated by a PolarPattern" % k["op"])
        pp = b.newObject("PartDesign::PolarPattern", self.name("PolarPattern"))
        pp.Originals = feats
        pp.Axis = self.axis(n["axis"][0], n["axis"][1], None, b)
        pp.Mode = "offset"; pp.Offset = n["step"]; pp.Occurrences = int(n["count"]); pp.Refine = False
        b.Tip = pp                                     # a pattern does not become the tip by itself
        every = n["_s"]
        def expected(one_by_one):
            """What the body must be after the pattern - worked out in one go, or copy by copy."""
            if before is None: return every
            if not one_by_one: return before.fuse(every) if additive else before.cut(every)
            sh = before
            for sd in every.Solids: sh = sh.fuse(sd) if additive else sh.cut(sd)
            return sh
        want = expected(False)
        for attempt in (0, 1):
            self.doc.recompute()
            if "Invalid" not in pp.State and not pp.Shape.isNull() and same_solid(pp.Shape, want): break
            if attempt == 0: pp.Reversed = not pp.Reversed
        else:
            # The kernel's booleans are not always the same twice on surfaces that nearly coincide. Before the
            # pattern is called wrong, the expectation is worked out a second way.
            pp.Reversed = not pp.Reversed
            self.doc.recompute()
            again = expected(True)
            dbg("  %s: body %.4f, expected %.4f, expected copy by copy %.4f" % (pp.Name, pp.Shape.Volume if not pp.Shape.isNull() else -1.0, want.Volume, again.Volume))
            if "Invalid" in pp.State or pp.Shape.isNull() or not same_solid(pp.Shape, again):
                raise RuntimeError("PolarPattern %s does not put the copies where they belong (%s)" % (pp.Name, pp.getStatusString()))
        self.stats["pd_patterns"] += 1
        return pp

    def loft(self, n, b, additive):
        sks = [self.take(s, b) for s in n["_sks"]]
        f = b.newObject("PartDesign::AdditiveLoft" if additive else "PartDesign::SubtractiveLoft", self.name("Loft"))
        f.Profile = sks[0]; f.Sections = sks[1:]; f.Ruled = bool(n["ruled"]); f.Closed = False; f.Refine = False
        self.stats["pd_lofts"] += 1
        return self.settle(f, n, "Loft", 1e-3 if n.get("approx") else 1e-4)

    def helix(self, n, b, additive):
        sk = self.take(n["_helix"], b)
        M, s = n["M"], n["s"]
        f = b.newObject("PartDesign::AdditiveHelix" if additive else "PartDesign::SubtractiveHelix", self.name("Helix"))
        f.Profile = sk; f.ReferenceAxis = self.axis(M.t, [M.L[i][2] / s for i in range(3)], sk, b)
        f.Mode = "pitch-height-angle"; f.Pitch = n["pitch"]; f.Height = n["pitch"] * n["turns"]; f.Refine = False
        self.stats["pd_helices"] += 1
        return self.settle(f, n, "Helix", 1e-3)

    # ---- fillets and chamfers on the body as it stands
    def blend(self, n, b):
        pairs = n.get("_blend")
        if not pairs: return self.base(n["_f"], b)                    # the model's own blend, kept as fixed geometry
        pairs, sizes, kind, count = self.blend_plan(n)
        fillet = kind == "Fillet"
        if len(sizes) > 1 and self.sizes_meet(pairs): return self.blend_between(n, b, pairs, sizes, kind, count)
        self.add(n["child"], b)
        self.blended.add(b.Name)
        start = b.Tip
        # One feature per size (a PartDesign blend has one). Where two sizes meet at a corner the kernel
        # may join them made in one order and not in the other: largest first, then smallest first.
        orders = [sizes] + ([sizes[::-1]] if len(sizes) > 1 else [])
        for attempt, order in enumerate(orders):
            made = []
            try:
                for size in order:
                    tip = b.Tip
                    ids = edges_on(tip.Shape, [e for e, s in pairs if round(s, 9) == size])
                    if not ids: raise RuntimeError("no edge of the body lies where the %s belongs" % kind)
                    sharp = [i for i in TreeConverter.sharp_edges(tip.Shape) if i in set(ids)]
                    f = b.newObject("PartDesign::" + kind, self.name(kind))
                    made.append(f)
                    for chosen in [ids] + ([sharp] if sharp and len(sharp) < len(ids) else []):
                        f.Base = (tip, ["Edge%d" % i for i in chosen])
                        if fillet: f.Radius = size
                        else: f.Size = size
                        f.Refine = False
                        self.doc.recompute()
                        if "Invalid" not in f.State and not f.Shape.isNull(): break
                    else:
                        raise RuntimeError("%s %s failed: %s" % (kind, f.Name, f.getStatusString()))
                    self.stats[count] += 1
                if not same_solid(b.Tip.Shape, n["_s"]):
                    raise RuntimeError("the %s feature does not make the blended solid (volume %.4f area %.4f on %d edges, reference %.4f area %.4f on %d)" % (
                        kind, b.Tip.Shape.Volume, b.Tip.Shape.Area, len(ids), n["_s"].Volume, n["_s"].Area, len(pairs)))
                return
            except Exception as e:
                if attempt == len(orders) - 1: raise
                dbg("  %s sizes %s in that order: %s - the other order is tried" % (kind, order, e))
                self.stats[count] -= sum(1 for f in made if "Invalid" not in f.State and not f.Shape.isNull())
                for f in made[::-1]:
                    try: self.doc.removeObject(f.Name)
                    except Exception: pass
                b.Tip = start
                self.doc.recompute()

    @staticmethod
    def blend_plan(n):
        """(edges with their sizes, the sizes largest first, "Fillet" / "Chamfer", the counter it goes under)"""
        pairs = n["_blend"]
        fillet = n["kind"] == "fillet"
        return pairs, sorted(set(round(z, 9) for _, z in pairs), reverse=True), "Fillet" if fillet else "Chamfer", "pd_fillets" if fillet else "pd_chamfers"

    @staticmethod
    def sizes_meet(pairs):
        """Do edges of different sizes share a corner? Then they are one operation: made one size after the
        other, the kernel cannot join the second to the first."""
        at = {}
        for e, size in pairs:
            for v in e.Vertexes:
                at.setdefault((round(v.X, 5), round(v.Y, 5), round(v.Z, 5)), set()).add(round(size, 9))
        return any(len(v) > 1 for v in at.values())

    def blend_between(self, n, b, pairs, sizes, kind, count):
        """A blend in one operation with each edge at its own size - which a PartDesign Fillet / Chamfer
        cannot say (it has one size): the features so far become a body of their own, a Part Fillet /
        Chamfer on that body rounds the edges (blend_part), and this body starts from it."""
        self.base(self.blend_part(n, pairs, sizes, kind, count), b)
        self.blended.add(b.Name)

    def refined(self, f):
        """A Part feature with the faces that lie on one surface joined (the feature itself if that changes it)."""
        doc = self.doc
        tidy = doc.addObject("Part::Refine", self.name("Refine"))
        tidy.Source = f
        doc.recompute()
        if "Invalid" in tidy.State or tidy.Shape.isNull() or not same_solid(tidy.Shape, f.Shape):
            doc.removeObject(tidy.Name)
            return f
        return tidy

    def blend_part(self, n, pairs, sizes, kind, count, tidied=True):
        """The features under a blend as a body of their own, and ONE Part Fillet / Chamfer on that body
        with each edge at its size. -> that feature, with the faces that lie on one surface joined.

        Whether the kernel can make such a blend depends on how the faces of the body happen to be cut up,
        not only on its form: it is tried on the body as the features leave it, and then with its faces
        joined."""
        doc = self.doc
        pre = self.body(n["child"], self.name("Body"))
        self.stats["helper_bodies"] += 1
        doc.recompute()
        tip = pre.Tip
        want = n["child"].get("_s")
        f = None
        for joined in (False, True):
            if joined:
                if tip is None or not hasattr(tip, "Refine"): break
                tip.Refine = True
                doc.recompute()
            shp = pre.Shape
            if shp.isNull() or (want is not None and not same_solid(shp, want)):
                raise RuntimeError("the body under the %s is not the solid its features make" % kind)
            chosen = []
            if n.get("_regions"):
                # by the blend's own rule, on this body: its sharp edges whose middle lies in a region
                chosen = sorted(TreeConverter.edges_in(shp, n["_regions"]).items())
            else:
                for size in sizes:
                    chosen += [(i, size) for i in edges_on(shp, [e for e, sz in pairs if round(sz, 9) == size])]
            if not chosen: raise RuntimeError("no edge of the body lies where the %s belongs" % kind)
            dbg("  %s on a body of its own: %d edges of %d on %s%s (the reference build had %d)" % (
                kind, len(chosen), len(shp.Edges), pre.Name, ", faces joined" if joined else "", len(pairs)))
            f = doc.addObject("Part::Fillet" if kind == "Fillet" else "Part::Chamfer", self.name(kind))
            f.Base = pre
            f.Edges = [(i, size, size) for i, size in chosen]
            doc.recompute()
            if "Invalid" not in f.State and not f.Shape.isNull() and f.Shape.isValid() and same_solid(f.Shape, n["_s"]): break
            dbg("  %s %s: %s" % (kind, f.Name, "no shape" if f.Shape.isNull() else "volume %.4f, wanted %.4f, sound %s" % (f.Shape.Volume, n["_s"].Volume, f.Shape.isValid())))
            doc.removeObject(f.Name)
            f = None
        if f is None: raise RuntimeError("the %s with sizes %s does not make the blended solid" % (kind, sizes))
        f.Label = "%s (%s)" % (f.Name, ", ".join(("R%g" if kind == "Fillet" else "%g") % z for z in sizes))
        self.stats[count] += 1
        self.stats["mixed_blends"].append([kind] + list(sizes))
        # (a body that goes on from here gets it without the seams the features left)
        return self.refined(f) if tidied else f

    # ---- geometry that has no features: the body starts from it
    def base(self, part_obj, b):
        if b.Tip is not None: raise RuntimeError("a base feature can only start a body")
        b.BaseFeature = part_obj
        self.keep.add(part_obj.Name)
        self.doc.recompute()
        if b.Tip is None or b.Tip.Shape.isNull(): raise RuntimeError("the body did not take its base feature")
        self.stats["base_features"] += 1

    def tidy(self, body):
        """The body's last feature with the faces that lie on one surface joined - undone if that changes the solid."""
        tip = body.Tip
        if tip is None or not hasattr(tip, "Refine") or tip.Refine: return
        try:
            before = tip.Shape.copy()
            tip.Refine = True
            self.doc.recompute()
            dbg("  %s: faces joined at %s, %d -> %d" % (body.Name, tip.Name, len(before.Faces), 0 if tip.Shape.isNull() else len(tip.Shape.Faces)))
            if "Invalid" in tip.State or tip.Shape.isNull() or not same_solid(tip.Shape, before):
                tip.Refine = False
                self.doc.recompute()
        except Exception:
            try: tip.Refine = False; self.doc.recompute()
            except Exception: pass

    def boolean(self, b, other, kind):
        if self.freeform(b.Shape) and self.freeform(other.Shape):
            # (it would not come back: the knob minus its cavity ran for minutes where the plain cut takes a second)
            raise RuntimeError("a PartDesign Boolean of two free-form bodies does not finish in this kernel")
        if b.Name in self.blended or other.Name in self.blended:
            # rounded bodies carry a seam wherever two features met; a Boolean of two of them is slow, or fails
            self.tidy(b); self.tidy(other)
        f = b.newObject("PartDesign::Boolean", self.name("Boolean"))
        f.setObjects([other]); f.Type = kind; f.Refine = False
        self.stats["pd_booleans"] += 1
        dbg("  %s: %s %s %s ..." % (f.Name, b.Name, kind, other.Name))
        self.doc.recompute()
        if "Invalid" in f.State or f.Shape.isNull(): raise RuntimeError("Boolean %s failed: %s" % (f.Name, f.getStatusString()))
        dbg("  %s: volume %.4f" % (f.Name, f.Shape.Volume))
        return f


# ───────────────────────────────────────────── STEP -> features (no feature tree available)
def _v3(p): return [p.x, p.y, p.z]


def canon_dir(d):
    """One representative for a direction and its opposite: the largest component is positive."""
    d = vnorm(d)
    big = max(range(3), key=lambda i: abs(d[i]))
    return vmul(d, -1.0) if d[big] < 0 else [x + 0.0 for x in d]


def shape_com(shape):
    acc, tot = V(0, 0, 0), 0.0
    for sd in shape.Solids:
        acc = acc + sd.CenterOfMass * sd.Volume; tot += sd.Volume
    return acc * (1.0 / tot) if tot > 0 else acc


PLAIN_SURFACES = ("Plane", "Cylinder", "Cone", "Sphere", "Toroid")


def fineness(*shapes):
    """How fine a mesh to measure these solids on, as a fraction of their size. A free-form face takes
    the kernel most of a minute to mesh as finely as the others are measured, so solids that have one
    are compared on a coarser mesh - the same for both, so that what it leaves out, it leaves out of both."""
    for s in shapes:
        if any(type(f.Surface).__name__ not in PLAIN_SURFACES for f in s.Faces): return 2e-4
    return 2e-5


def mesh_measure(shape, diag=None, fine=2e-5):
    """(volume, centre of mass, area) of a solid from a fine mesh of it. Slower and a little less exact
    than the kernel's own integrals, but steady: the kernel's volume of one and the same solid can come
    out a part in a thousand apart when its faces carry many cut-outs."""
    if diag is None: diag = max(shape.BoundBox.DiagonalLength, 1e-6)
    pts, tris = shape.tessellate(max(fine * diag, 1e-4))
    P = [(p.x, p.y, p.z) for p in pts]                      # plain numbers: a free-form face is a million triangles
    vol = area = ax = ay = az = 0.0
    for i, j, k in tris:
        x0, y0, z0 = P[i]; x1, y1, z1 = P[j]; x2, y2, z2 = P[k]
        v = x0 * (y1 * z2 - z1 * y2) + y0 * (z1 * x2 - x1 * z2) + z0 * (x1 * y2 - y1 * x2)   # six times the signed volume of the tetrahedron on the origin
        vol += v
        ax += (x0 + x1 + x2) * v; ay += (y0 + y1 + y2) * v; az += (z0 + z1 + z2) * v
        ux, uy, uz, wx, wy, wz = x1 - x0, y1 - y0, z1 - z0, x2 - x0, y2 - y0, z2 - z0
        cx, cy, cz = uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx
        area += math.sqrt(cx * cx + cy * cy + cz * cz)
    if abs(vol) < 1e-12: return 0.0, V(0, 0, 0), area / 2.0
    k = 1.0 / (4.0 * vol)
    return abs(vol) / 6.0, V(ax * k, ay * k, az * k), area / 2.0


def copy_ir(n):
    """A reading, copied: dicts and lists of its own, the same shapes and sketches."""
    if isinstance(n, dict): return dict((k, copy_ir(v)) for k, v in n.items())
    if isinstance(n, list): return [copy_ir(v) for v in n]
    return n


def point_in_face(f):
    """A point of a face inside its outline, and the face's normal there (None if none is found)."""
    try:
        u0, u1, v0, v1 = f.ParameterRange
        for n in (2, 3, 5, 7, 11):
            for i in range(1, n):
                for j in range(1, n):
                    u, v = u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * j / n
                    if f.isPartOfDomain(u, v): return f.valueAt(u, v), f.normalAt(u, v)
    except Exception:
        pass
    return None


def hidden_area(solid):
    """Area of the faces of a solid that have its material on BOTH sides: cracks - two faces lying on each
    other with nothing between them, left inside where pieces that met flat were joined. They are counted
    in the solid's surface area, and they are no part of its surface."""
    eps = max(1e-6 * solid.BoundBox.DiagonalLength, 1e-4)
    total = 0.0
    for f in solid.Faces:
        got = point_in_face(f)
        if not got: continue
        pt, n = got
        try:
            if solid.isInside(pt + n * eps, 1e-7, False) and solid.isInside(pt - n * eps, 1e-7, False): total += f.Area
        except Exception:
            pass
    return total


def same_solid(a, b, rel=1e-4, hidden=0.0):
    """Do two shapes describe the same solid: volume, surface area and centre of mass. Where the kernel's
    measures say "not quite" (within 0.3 %), the two are measured again on a mesh, alike for both.
    `hidden`: area of faces b has inside it that a was built without (cracks: see without_cracks)."""
    try:
        if a.isNull() or b.isNull(): return False
        diag = max(b.BoundBox.DiagonalLength, 1e-6)
        def close(va, vb, ca, cb, sa, sb):
            return abs(va - vb) <= rel * max(abs(vb), 1e-9) and abs(sa + hidden - sb) <= 10 * rel * max(sb, 1e-9) \
                and ca.distanceToPoint(cb) <= 10 * rel * diag
        va, vb = a.Volume, b.Volume
        if close(va, vb, shape_com(a), shape_com(b), a.Area, b.Area): return True
        fine = fineness(a, b)
        # (under free-form faces the kernel's volume can be whole percents out: no verdict from it there)
        if fine <= 2e-5 and abs(va - vb) > max(3e-3, rel) * max(abs(vb), 1e-9): return False
        ma, mb = mesh_measure(a, diag, fine), mesh_measure(b, diag, fine)
        return close(ma[0], mb[0], ma[1], mb[1], ma[2], mb[2])
    except Exception:
        return False


class StepRecogniser(object):
    """Rebuilds a B-Rep solid, which carries no history, as sketch-driven features.

    A solid is read as one of
      a. a cylinder or cone,
      b. an extrusion: every face is a cap (square to one axis) or a wall (parallel to it) - the outline
         becomes one sketch, round holes become circles cut out of it,
      c. a turned part: every face is a surface of revolution about one axis - the half section becomes
         the profile sketch,
      d. a stack of extrusions along one axis (steps, blind pockets).
    When it is none of these, the faces that do not belong to the best such reading (cross holes, chamfers,
    fillets, keyways, bosses) are taken off, the plain body underneath is read as above, and what was taken
    off is put back as features:
      - a fillet or chamfer of one size on the body's edges, if that reproduces the solid,
      - a hole as its full cylinder, even where another hole crosses it,
      - a flat face as a cut over its own outline, a rounded edge as a cut with the arc in its sketch.
    The axis may be any direction the part has a flat face or a bore along, not only X, Y, Z.

    A turned part with things cut into it or standing on it is read by slices instead (by_turning): the
    outline its sections share is the body, what differs are the cuts and additions, and those that
    repeat evenly round the axis are read once and repeated ("polar"). Nothing is taken off the solid
    for this, so it stays quick on a part of hundreds of faces - where it is tried first.

    What is still unread after that - a free-form piece, or all of a free-form solid - is read by its
    sections (by_sections): Pads where the outline stays the same along an axis, Lofts where it changes.

    And what its sections do not say either - the lofts through them come out wrong, or it has too many
    faces to loft - is read by its LAYERS (by_layers): sliced along the direction most of its surface
    runs along, each slice extruded over its own layer, slices with one outline joined into one pad.
    Every solid has this reading: it is exact where the walls run along the axis and a staircase of
    thin pads where they lean or curve, and how far it is from the solid is measured and reported.
    It is what makes a parametric file of EVERY part (the user's rule, 2026-10-12: "if user convert to
    parametric it only should download in parametric only"); the app's own script keeps such a piece
    exactly as it is instead (DslWriter.fixed), so nothing shown in the app is an approximation.

    The result goes through the same optimiser as an ARC feature tree (coaxial steps become one profile,
    hole patterns one sketch) and is then compared with the solid. A piece that fits no reading at all is
    kept as fixed geometry, and only that piece.
    """
    MAX_DEPTH = 3
    TOO_MUCH = 4000                # faces to take off x faces of the solid: beyond this one call runs for minutes
    TOTAL_SECONDS = 480.0          # for the whole file; the caller allows 15 minutes

    def __init__(self, doc, stats, partdesign=False):
        self.doc, self.stats = doc, stats
        self.tc = TreeConverter(doc, {}, stats, partdesign)
        self.stop_all = time.time() + self.TOTAL_SECONDS
        self.stop = self.stop_all
        self.progress, self.beat = None, 0.0               # the caller's progress file, and when it was last touched
        self.slices_only = False                           # read by slices and plain booleans only (simpler_from_solid)
        self.assume_unread = False                         # look for no feature at all (job["assume_unread"])

    def late(self):
        """Past this solid's time budget: finish with what has been read, keep the rest as it is."""
        now = time.time()
        if self.progress and now - self.beat > 5.0:         # still working (see parametric-export.ts)
            self.beat = now
            try: os.utime(self.progress, None)
            except Exception: pass
        return now > self.stop

    @property
    def hidden(self):
        return self.tc.hidden

    # ---- entry point: one solid -> one feature
    def convert(self, solid, top_name, budget=120.0, sections_only=False):
        snap = self.tc.snapshot()
        self.stop = min(self.stop_all, time.time() + min(budget, 20.0 + 0.5 * len(solid.Faces)))
        try:
            if time.time() > self.stop_all: raise RuntimeError("out of time for this file")
            if not solid.isValid(): raise RuntimeError("the solid itself is not valid")
            ir = {"op": "shape", "shape": solid, "kind": "solid"} if sections_only else self.recognise(solid, 0)
            share = [0.0]                               # how much of the solid is read by its sections
            left = self.raw_volume(ir)
            if left > 0 and not self.slices_only:
                # What no pad, pocket or turned profile was found for is read by its sections, as lofts
                # (by_sections) - in time of its own: it takes slices only, nothing that can hang.
                dbg("step: no exact reading for %.1f%% of the solid: by its sections" % (100.0 * left / solid.Volume))
                self.stop = min(self.stop_all, max(self.stop, time.time() + 60.0))
                ir = self.completed(ir, layers=True)
                share[0] = (left - self.raw_volume(ir)) / solid.Volume
            raw = self.raw_volume(ir)
            if ir["op"] == "shape": raise RuntimeError("no sketch-driven reading")
            layered = self.layer_count(ir)              # (counted here: the optimiser may redraw the pads as one sketch)
            arcs0, lofts0 = self.stats["arcs_recovered"], self.stats["section_lofts"]
            cracks0, inside = (self.stats["cracks_closed"], self.stats["crack_area"]), []
            def accept(f):
                # facets rebuilt as true arcs differ from the facets by the chord error, and by no more
                rel = 5e-3 if self.stats["arcs_recovered"] > arcs0 else 1e-4
                # ...and a loft through sections from its piece by SECTION_TOL at most, of that piece
                if self.stats["section_lofts"] > lofts0: rel = max(rel, 1e-4 + self.SECTION_TOL * min(1.0, share[0]))
                # ...and a stack of layers by LAYER_TOL: its steps are not the solid's faces (its area says so too)
                if layered: rel = max(rel, 1e-4 + self.LAYER_TOL * min(1.0, share[0]))
                # ...and a solid with cracks in it counts the faces of those cracks in its area; the features,
                # drawn without them, have none. How much that is, is measured on the solid itself.
                hidden = 0.0
                if self.stats["cracks_closed"] > cracks0[0]:
                    if not inside:
                        inside.append(hidden_area(solid))
                        dbg("step: the solid has %.1f mm2 of faces with material on both sides (of %.1f)" % (inside[0], solid.Area))
                    hidden = inside[0]
                    self.stats["crack_area"] = cracks0[1] + hidden
                if same_solid(f.Shape, solid, rel, hidden): return
                fs = f.Shape
                dbg("step: check failed: volume %s vs %.3f, area %s vs %.3f, tolerance %g" % (
                    "null" if fs.isNull() else "%.3f" % fs.Volume, solid.Volume, "null" if fs.isNull() else "%.3f" % fs.Area, solid.Area, rel),
                    [o.Name + ":" + o.getStatusString() for o in self.doc.Objects if "Invalid" in o.State][:4])
                if os.environ.get("ARC_PARAM_DEBUG"):
                    # what each feature holds: the pad that is not its slice is the one to look at
                    for o in self.doc.Objects:
                        if o.TypeId not in ("Part::Extrusion", "Part::MultiFuse", "Part::Cut"): continue
                        try:
                            sh = o.Shape
                            dbg("step:     %s (%s): volume %.2f, %d solids, %d faces, valid %s%s" % (
                                o.Name, o.TypeId.split("::")[1], sh.Volume, len(sh.Solids), len(sh.Faces), sh.isValid(),
                                ", of %s (%d wires)" % (o.Base.Name, len(o.Base.Shape.Wires)) if o.TypeId == "Part::Extrusion" else ""))
                        except Exception as e: dbg("step:     %s: %s" % (o.Name, e))
                    keep = os.environ.get("ARC_PARAM_KEEP")
                    if keep:
                        try: self.doc.saveCopy(keep); dbg("step:     the document as it failed: %s" % keep)
                        except Exception as e: dbg("step:     not kept: %s" % e)
                raise RuntimeError("the recognised features do not reproduce the solid")
            phase("building")
            again = self.tc.snapshot()
            before = self.stats["step_fixed_volume"]
            while True:
                try:
                    f = self.tc.finish(self.tc.optimise(ir), top_name, accept, solid)
                    break
                except Exception as e:
                    if self.stats["arcs_recovered"] > arcs0:
                        dbg("step: with arcs for the facets:", e, "- once more with the facets as they are")
                        self.tc.rollback(again)
                        self.as_drawn(ir)
                    elif share[0] > 0:
                        dbg("step: with lofts through sections:", e, "- once more with those pieces as they are")
                        self.tc.rollback(again)
                        ir = self.unsectioned(ir)
                        share[0] = 0.0
                        layered = 0
                        raw = self.raw_volume(ir)
                        if ir["op"] == "shape": raise
                    else:
                        raise
            # a blend that had to fall back to plain cuts has counted the fixed pieces of those cuts itself
            swapped = self.stats["step_fixed_volume"] - before
            fixed = min(solid.Volume, swapped if swapped > 0 else raw)
            self.stats["step_fixed_volume"] = before + fixed
            self.stats["layers"] = self.stats.get("layers", 0) + layered
            if fixed < (1.0 - 1e-9) * solid.Volume: self.stats["step_solids_parametric"] += 1
            return f
        except Exception as e:
            dbg("step: solid kept as fixed geometry:", e)
            self.tc.rollback(snap)
            self.stats["raw_leaves"] += 1; self.stats["raw_kinds"].append("solid")
            self.stats["step_fixed_volume"] += solid.Volume
            warn("a solid could not be read as extruded or turned features and was kept as fixed geometry")
            return self.tc.fixed(solid, top_name)

    def read(self, solid):
        """The features of a solid as a reading only - no sketch is drawn for it. -> (the reading, whether
        the solid it stands for is the solid: True, False, or None where that cannot be worked out, and
        the same reading with every outline as it is in the file - None where no facets were rebuilt as
        arcs, and the two are one)"""
        self.stop = min(self.stop_all, time.time() + min(120.0, 20.0 + 0.5 * len(solid.Faces)))
        ir = self.recognise(solid, 0)
        if self.raw_volume(ir) > 0:
            self.stop = min(self.stop_all, max(self.stop, time.time() + 60.0))
            ir = self.completed(ir)
        plain = None
        if self.fitted(ir):
            try:
                plain = copy_ir(ir)
                self.as_drawn(plain)
                plain = self.tc.optimise(plain)
            except Exception as e:
                dbg("script: no reading with the outlines as drawn: %s" % e)
                plain = None
        ir = self.tc.optimise(ir)
        try:
            same = same_solid(self.solid_of(ir), solid, 1e-3, hidden_area(solid) if self.cracked(ir) else 0.0)
        except Exception as e:
            dbg("script: the reading could not be checked: %s" % e)
            same = None
        return ir, same, plain

    @classmethod
    def fitted(cls, n):
        """Is any outline under n one whose facets may be rebuilt as arcs?"""
        return bool(n.get("fit")) or any(cls.fitted(k) for k in cls.children(n))

    @classmethod
    def cracked(cls, n):
        """Was any outline under n drawn without cracks the solid has in it?"""
        return bool(n.get("cracks")) or any(cls.cracked(k) for k in cls.children(n))

    @classmethod
    def as_drawn(cls, n):
        """Take the leave to rebuild facets as arcs back, everywhere under n."""
        n.pop("fit", None)
        for k in cls.children(n): cls.as_drawn(k)

    @staticmethod
    def children(n):
        """Sub-features of a node (a revolve also has a "base", but that is its axis point)."""
        kids = n.get("kids", []) + n.get("tools", []) + ([n["base"]] if isinstance(n.get("base"), dict) else [])
        return kids + ([n["child"]] if isinstance(n.get("child"), dict) else [])

    @classmethod
    def raw_volume(cls, n):
        if n["op"] == "shape": return n["shape"].Volume
        return sum(cls.raw_volume(k) for k in cls.children(n))

    @classmethod
    def count(cls, n):
        return 1 + sum(cls.count(k) for k in cls.children(n))

    # ---- what a face is
    @staticmethod
    def describe(f):
        s = f.Surface; tn = type(s).__name__
        try:
            if tn == "Plane": return ("plane", vnorm(_v3(s.Axis)), _v3(f.Vertexes[0].Point) if f.Vertexes else _v3(s.Position))
            if tn == "Cylinder": return ("cyl", vnorm(_v3(s.Axis)), _v3(s.Center), s.Radius)
            if tn == "Cone": return ("cone", vnorm(_v3(s.Axis)), _v3(s.Apex))
            if tn == "Toroid": return ("torus", vnorm(_v3(s.Axis)), _v3(s.Center), s.MinorRadius)
            if tn == "Sphere": return ("sphere", None, _v3(s.Center))
        except Exception:
            pass
        return ("other",)

    @staticmethod
    def on_axis(p, p0, d, tol=1e-5):
        w = vsub(p, p0)
        return vlen(vsub(w, vmul(d, vdot(w, d)))) <= tol

    @staticmethod
    def fits_prism(info, d):
        if info[0] == "plane":
            a = abs(vdot(info[1], d))
            return a > 1.0 - 1e-10 or a < 1e-6
        if info[0] == "cyl": return vlen(vcross(info[1], d)) < 1e-6
        return False

    def fits_revolve(self, info, d, p0):
        k = info[0]
        if k == "plane": return vlen(vcross(info[1], d)) < 1e-6
        if k in ("cyl", "cone", "torus"): return vlen(vcross(info[1], d)) < 1e-6 and self.on_axis(info[2], p0, d)
        if k == "sphere": return self.on_axis(info[2], p0, d)
        return False

    def fits(self, cand):
        if cand[0] == "revolve": return lambda i: self.fits_revolve(i, cand[1], cand[2])
        return lambda i: self.fits_prism(i, cand[1])

    @staticmethod
    def with_caps(faces, odd):
        """Indices of the odd faces plus every face that belongs to them: one that touches only odd faces
        (the flat end of a boss, the floor of a blind cross hole), or one most of whose outline runs along
        them (the sliver where a faceted round meets the body). Such a face fits the reading by accident,
        and a feature comes off only as a whole."""
        adj = {}
        for k, f in enumerate(faces):
            for e in f.Edges: adj.setdefault(e.hashCode(), []).append(k)
        odd = set(odd)
        sliver = 0.002 * sum(f.Area for f in faces)        # "most of its outline" is only trusted for slivers
        grew = True
        while grew:
            grew = False
            for k, f in enumerate(faces):
                if k in odd: continue
                along = total = 0.0
                for e in f.Edges:
                    other = [j for j in adj.get(e.hashCode(), []) if j != k]
                    if not other: continue
                    total += e.Length
                    if other[0] in odd: along += e.Length
                if total > 0 and (along >= total - 1e-9 or (along >= 0.6 * total and f.Area < sliver)):
                    odd.add(k); grew = True
        return sorted(odd)

    # ---- candidate readings, best first: (share of the surface that agrees, kind, axis, point on axis)
    def readings(self, faces, infos):
        total = sum(f.Area for f in faces) or 1.0
        out, seen_p, seen_r = [], {}, []
        for i in infos:
            if i[0] in ("plane", "cyl") and len(seen_p) < 60:
                d = canon_dir(i[1])
                seen_p.setdefault(tuple(round(x, 6) for x in d), d)
            if i[0] in ("cyl", "cone", "torus", "sphere") and len(seen_r) < 60:
                d = canon_dir(i[1]) if i[1] else [0.0, 0.0, 1.0]
                p0 = vsub(i[2], vmul(d, vdot(i[2], d)))
                if not any(vlen(vcross(c[0], d)) < 1e-6 and vlen(vsub(c[1], p0)) < 1e-5 for c in seen_r): seen_r.append((d, p0))
        for a in ([1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]): seen_p.setdefault(tuple(a), a)
        for d in seen_p.values():
            out.append((sum(f.Area for f, i in zip(faces, infos) if self.fits_prism(i, d)) / total, "prism", d, None))
        for d, p0 in seen_r:
            out.append((sum(f.Area for f, i in zip(faces, infos) if self.fits_revolve(i, d, p0)) / total, "revolve", d, p0))
        out.sort(key=lambda t: (-round(t[0], 6), 0 if t[1] == "revolve" else 1))
        return out

    # ---- geometry of edges in a sketch frame
    @staticmethod
    def edges_to_segs(edges, o, u, v):
        segs = []
        def to2(p): d = [p.x - o[0], p.y - o[1], p.z - o[2]]; return (snap(vdot(d, u)), snap(vdot(d, v)))
        for e in edges:
            # An edge left lying INSIDE a face (where two fields of a profile were joined, say) bounds
            # nothing: drawn into the sketch it is a loose line, and the whole outline reads as open.
            if e.Orientation not in ("Forward", "Reversed"): continue
            c = e.Curve
            tn = type(c).__name__
            if tn in ("Line", "LineSegment"):
                p, q = to2(e.Vertexes[0].Point), to2(e.Vertexes[-1].Point)
                if pdist(p, q) > 1e-7: segs.append(("L", p, q))
            elif tn == "Circle":
                cen = to2(c.Center); r = c.Radius
                if len(e.Vertexes) < 2 or e.Vertexes[0].Point.distanceToPoint(e.Vertexes[-1].Point) < 1e-7 and abs(e.LastParameter - e.FirstParameter) > 6.0:
                    segs.append(("C", cen, r))
                else:
                    p = to2(e.valueAt(e.FirstParameter)); q = to2(e.valueAt(e.LastParameter)); m = to2(e.valueAt(0.5 * (e.FirstParameter + e.LastParameter)))
                    a0 = math.atan2(p[1] - cen[1], p[0] - cen[0]); am = math.atan2(m[1] - cen[1], m[0] - cen[0]); a1 = math.atan2(q[1] - cen[1], q[0] - cen[0])
                    def ccw(a, b):
                        d = (b - a) % (2 * math.pi); return d
                    if ccw(a0, am) < ccw(a0, a1):       # p -> m -> q runs counter-clockwise
                        while a1 <= a0: a1 += 2 * math.pi
                        segs.append(("A", cen, r, a0, a1))
                    else:
                        while a0 <= a1: a0 += 2 * math.pi
                        segs.append(("A", cen, r, a1, a0))
            else:
                raise NotImplementedError("edge type %s" % tn)
        return segs

    @staticmethod
    def sound(segs, least=6e-3):
        """Is this small cut worth a sketch of its own? One built over a sliver face (what a faceted round
        leaves where it meets a flat) has edges at the scale of the weld tolerance; they collapse when the
        sketch is solved and the cut fails. Outlines and turned profiles are not screened with this - the
        sketch welds such an edge into its neighbours there."""
        for g in segs:
            if g[0] == "L" and pdist(g[1], g[2]) < least: return False
            if g[0] == "A" and g[2] * (g[4] - g[3]) < least: return False
            if g[0] == "C" and g[2] < least: return False
        return bool(segs)

    @staticmethod
    def cutting_plane(centre, x, y, n, x0, x1, y0, y1):
        """A rectangle in the plane through `centre` spanned by x, y (x cross y = n)."""
        m = App.Matrix(x[0], y[0], n[0], centre[0], x[1], y[1], n[1], centre[1], x[2], y[2], n[2], centre[2], 0, 0, 0, 1)
        pl = Part.makePlane(x1 - x0, y1 - y0, V(x0, y0, 0))
        pl.Placement = App.Placement(m)
        return pl

    # ---- b / d. extrusion, or a stack of them, along d
    def prism(self, S, d, infos, single_only=False):
        """An extrusion along d, or a stack of them: one extrusion for each part of the solid that ends at
        one height - a floor, the walls standing on it, a boss, a flange - and not one for every slice
        between two levels. Round holes are taken out of the sections first and come back as cuts."""
        if not all(self.fits_prism(i, d) for i in infos): return None
        raw_levels = sorted(vdot(i[2], d) for i in infos if i[0] == "plane" and abs(vdot(i[1], d)) > 0.5)
        levels = []
        for z in raw_levels:
            if not levels or z - levels[-1] > 1e-6: levels.append(z)
        if len(levels) < 2 or (single_only and len(levels) != 2): return None
        u, v = TreeConverter.plane_axes(d)
        bb = S.BoundBox
        size = bb.DiagonalLength * 2 + 10
        c = [bb.Center.x, bb.Center.y, bb.Center.z]
        flat = vsub(c, vmul(d, vdot(c, d)))                 # the box centre, slid onto the plane through the origin
        dv = V(*d)
        slabs, holes = [], []                               # slab: [z0, z1, its section slid onto the plane through the origin]
        for z0, z1 in zip(levels, levels[1:]):
            zm = 0.5 * (z0 + z1)
            sec = S.common(self.cutting_plane(vadd(flat, vmul(d, zm)), u, v, d, -size, size, -size, size))
            faces = []
            for fc in sec.Faces:
                outer = fc.OuterWire
                keep, round_holes = [outer], 0
                for w in fc.Wires:
                    if w.isSame(outer): continue
                    es = w.Edges
                    if len(es) == 1 and type(es[0].Curve).__name__ == "Circle":
                        cc = _v3(es[0].Curve.Center)
                        holes.append({"op": "frustum", "o": vsub(cc, vmul(d, zm - z0)), "d": d, "h": z1 - z0,
                                      "r0": es[0].Curve.Radius, "r1": es[0].Curve.Radius, "u": u, "v": v})
                        round_holes += 1
                    else:
                        keep.append(w)
                if round_holes: fc = Part.makeFace(keep, "Part::FaceMakerBullseye") if len(keep) > 1 else Part.Face(outer)
                faces.append(fc.translated(dv * (-zm)))
            if not faces: return None
            slabs.append([z0, z1, faces[0] if len(faces) == 1 else Part.makeCompound(faces)])
        if not slabs: return None
        try:
            pieces = self.columns(slabs)
        except Exception as e:
            dbg("step: prism stack read slice by slice (%s)" % e)
            pieces = [(f, z0, z1) for z0, z1, region in slabs for f in region.Faces]
        layers = []
        for face, z0, z1 in sorted(pieces, key=lambda p: (p[1], -p[0].Area * (p[2] - p[1]))):
            segs = []
            for w in face.Wires: segs += self.edges_to_segs(w.Edges, [0.0, 0.0, 0.0], u, v)
            layers.append({"op": "extrude", "frame": (vmul(d, snap(z0)), u, v), "segs": segs, "dir": d, "len": z1 - z0, "kind": "prism", "fit": True})
        if not layers: return None
        base = layers[0] if len(layers) == 1 else {"op": "union", "kids": layers}
        return {"op": "cut", "base": base, "tools": holes} if holes else base

    def columns(self, slabs):
        """A stack of slabs [z0, z1, section] as the fewest sensible extrusions [(face, z0, z1)].

        Slabs with the same section are one slab. Then, from the top down: whatever is not yet accounted
        for in a slab ends at that slab's top, and each connected piece of it is extruded from there down
        as far as the solid goes on under the whole piece - the wall of a housing from its rim to the
        bottom, a boss from its top to the bottom, the floor last. A piece may overlap material that is
        already there (the wall stands in the floor); where the whole part of the solid around it has
        the simpler outline, that outline is used (the floor is the full outline, not what shows
        between the bosses)."""
        merged = []
        for z0, z1, region in slabs:
            if merged and abs(merged[-1][1] - z0) < 1e-9 and self.same_region(merged[-1][2], region): merged[-1][1] = z1
            else: merged.append([z0, z1, region])
        n = len(merged)
        A = [m[2] for m in merged]
        eps = 1e-7 * max(max(a.Area for a in A), 1.0)
        def minus(a, b):
            r = a.cut(b)
            return r if any(f.Area > eps for f in r.Faces) else None
        def inside(a, b):
            return not any(f.Area > eps for f in a.cut(b).Faces)
        left = list(A)
        out = []
        for j in range(n - 1, -1, -1):
            for _ in range(400):
                if left[j] is None: break
                tops = [f for f in left[j].Faces if f.Area > eps]
                if not tops:
                    left[j] = None; break
                t = max(tops, key=lambda f: f.Area)
                i = j
                while i > 0 and inside(t, A[i - 1]): i -= 1
                # the part of the solid that runs through all of these slabs and holds this piece
                through = A[i]
                for k in range(i + 1, j + 1): through = through.common(A[k])
                whole = next((f for f in through.Faces if f.Area > eps and inside(t, f)), None)
                if whole is not None and self.outline_size(whole) <= self.outline_size(t): t = whole
                out.append((t, merged[i][0], merged[j][1]))
                for k in range(i, j + 1):
                    if left[k] is not None: left[k] = minus(left[k], t)
            else:
                raise RuntimeError("the stack does not come apart")
        return out

    @staticmethod
    def same_region(a, b):
        try:
            if abs(a.Area - b.Area) > 1e-7 * max(a.Area, 1.0) or len(a.Faces) != len(b.Faces): return False
            lim = 1e-7 * max(a.Area, 1.0)
            return a.cut(b).Area <= lim and b.cut(a).Area <= lim
        except Exception:
            return False

    @staticmethod
    def outline_size(face):
        """How much there is to draw: the segments of the outline once neighbours on one line or one circle
        are joined (a boolean leaves them split)."""
        n = 0
        for w in face.Wires:
            es = w.OrderedEdges if hasattr(w, "OrderedEdges") else w.Edges
            m = len(es)
            if m < 2: n += m; continue
            def key(e):
                c = e.Curve; tn = type(c).__name__
                if tn in ("Line", "LineSegment"):
                    t = e.tangentAt(e.FirstParameter)
                    return ("L", round(abs(t.x), 6), round(abs(t.y), 6), round(abs(t.z), 6))
                if tn == "Circle": return ("C", round(c.Center.x, 5), round(c.Center.y, 5), round(c.Center.z, 5), round(c.Radius, 5))
                return (id(e),)
            keys = [key(e) for e in es]
            n += sum(1 for q in range(m) if keys[q] != keys[q - 1]) or 1
        return n

    # ---- a / c. turned about the axis (d through p0)
    def revolve(self, S, d, p0, infos):
        if not all(self.fits_revolve(i, d, p0) for i in infos): return None
        u = TreeConverter.perp(d)
        n = vcross(u, d)
        bb = S.BoundBox
        size = bb.DiagonalLength * 2 + 10
        c = [bb.Center.x, bb.Center.y, bb.Center.z]
        pc = vadd(p0, vmul(d, vdot(vsub(c, p0), d)))        # the point of the axis level with the part
        sec = S.common(self.cutting_plane(pc, u, d, n, 0.0, size, -size, size))
        if not sec.Faces: return None
        segs = []
        for fc in sec.Faces:
            for w in fc.Wires: segs += self.edges_to_segs(w.Edges, p0, u, d)
        ir = {"op": "revolve", "frame": (p0, u, d), "segs": segs, "base": p0, "axis": d, "angle": 360.0, "kind": "turned", "intent": "revolve",
              "fit": True}
        return self.as_frustum(ir) or self.as_steps(ir) or ir

    @staticmethod
    def as_frustum(ir):
        """A turned profile that is just a rectangle or trapezoid on the axis is a cylinder / cone."""
        segs = ir["segs"]
        if not (3 <= len(segs) <= 4) or any(s[0] != "L" for s in segs): return None
        pts = []
        for s in segs:
            for p in (s[1], s[2]):
                if not any(pdist(p, q) < 1e-7 for q in pts): pts.append(p)
        if len(pts) != len(segs): return None
        on = sorted(p[1] for p in pts if abs(p[0]) < 1e-7)
        off = [p for p in pts if abs(p[0]) >= 1e-7]
        if len(on) != 2 or on[1] - on[0] < 1e-7: return None
        t0, t1 = on
        r0 = [p[0] for p in off if abs(p[1] - t0) < 1e-7]; r1 = [p[0] for p in off if abs(p[1] - t1) < 1e-7]
        if len(r0) + len(r1) != len(off) or len(r0) > 1 or len(r1) > 1: return None
        p0, u, d = ir["frame"]
        return {"op": "frustum", "o": vadd(p0, vmul(d, t0)), "d": d, "h": t1 - t0, "r0": r0[0] if r0 else 0.0, "r1": r1[0] if r1 else 0.0,
                "u": u, "v": vcross(d, u)}

    @staticmethod
    def as_steps(ir):
        """A turned profile that is a staircase on the axis - a counterbored hole, a stepped pin - is its
        cylinders, one on the other. Left as cylinders, the steps of holes that repeat can share a sketch
        of circles; a single one is put back together as one profile (TreeConverter.merge_coaxial)."""
        segs = ir["segs"]
        if not (5 <= len(segs) <= 40) or any(s[0] != "L" for s in segs): return None
        try: loops = chain_loops(segs)
        except Exception: return None
        if len(loops) != 1: return None
        pts = [(s[2] if rev else s[1]) for s, rev in loops[0]]
        if any(p[0] < -1e-7 for p in pts): return None
        m = len(pts)
        runs = []                                      # (t0, t1, r) for each stretch that runs along the axis
        for q in range(m):
            a, b = pts[q], pts[(q + 1) % m]
            if abs(a[0] - b[0]) < 1e-7:                # along the axis: on it (r = 0), or the wall of a step
                if a[0] > 1e-7: runs.append((min(a[1], b[1]), max(a[1], b[1]), a[0]))
            elif abs(a[1] - b[1]) > 1e-7: return None  # a cone
        runs.sort()
        if len(runs) < 2: return None
        ts = sorted(p[1] for p in pts if abs(p[0]) < 1e-7)
        if not ts or abs(runs[0][0] - ts[0]) > 1e-6 or abs(runs[-1][1] - ts[-1]) > 1e-6: return None
        for x, y in zip(runs, runs[1:]):
            if abs(x[1] - y[0]) > 1e-6: return None    # steps must follow one another with no undercut
        p0, u, d = ir["frame"]
        return {"op": "union", "kids": [{"op": "frustum", "o": vadd(p0, vmul(d, t0)), "d": d, "h": t1 - t0, "r0": r, "r1": r, "u": u, "v": vcross(d, u)}
                                        for t0, t1, r in runs]}

    # ---- a..d on the solid as it is
    def plain(self, S, infos=None, only=None):
        faces = S.Faces
        if infos is None: infos = [self.describe(f) for f in faces]
        def attempt(fn, *a):
            try: return fn(*a)
            except Exception as e:
                dbg("step: %s failed: %s" % (fn.__name__, e)); return None
        if only:
            cands = [only]
        else:
            cands = [(k, d, p0) for share, k, d, p0 in self.readings(faces, infos) if share > 1.0 - 1e-9]
        rax = [c for c in cands if c[0] == "revolve"][:4]
        pax = [c[1] for c in cands if c[0] == "prism"][:8]
        turned = None
        for _, d, p0 in rax:
            turned = attempt(self.revolve, S, d, p0, infos)
            if turned: break
        if turned and turned["op"] == "frustum": return turned
        for d in pax:
            got = attempt(self.prism, S, d, infos, True)
            if got: return got
        if turned: return turned
        best = None
        for d in pax:
            got = attempt(self.prism, S, d, infos, False)
            if got and (best is None or self.count(got) < self.count(best)): best = got
        return best

    # ---- the general case: take the features off, read the body, put the features back
    def recognise(self, S, depth, blends=0):
        infos = [self.describe(f) for f in S.Faces]
        if self.assume_unread: return {"op": "shape", "shape": S, "kind": "solid"}
        got = self.plain(S, infos)
        if got: return got
        if self.slices_only:
            # A model that has its own feature tree to fall back on gets only the readings that cannot keep
            # the kernel busy: nothing is taken off the solid.
            got = self.by_turning(S, infos, depth) if depth < self.MAX_DEPTH and not self.late() else None
            return got or {"op": "shape", "shape": S, "kind": "solid"}
        found = []
        # A solid of many faces is sliced first: taking faces off it (below) is what can take minutes.
        heavy = len(S.Faces) > 150
        if heavy and depth < self.MAX_DEPTH and not self.late():
            got = self.by_turning(S, infos, depth)
            if got:
                if self.raw_volume(got) <= 0.05 * S.Volume: return got
                found.append(got)
        if blends < 3 and not self.late():
            got = self.by_blend(S, infos, depth, blends)
            if got:
                if self.raw_volume(got) <= 1e-9: return got
                found.append(got)                    # the body under the blend was not fully read: see if another reading does better
        if depth < self.MAX_DEPTH and not self.late():
            got = self.by_features(S, infos, depth)
            if got:
                if self.raw_volume(got) <= 1e-9: return got
                found.append(got)
        if depth < self.MAX_DEPTH and not self.late():
            got = self.by_split(S, infos, depth)
            if got: found.append(got)
        if not heavy and depth < self.MAX_DEPTH and not self.late() and not any(self.raw_volume(g) <= 1e-9 for g in found):
            got = self.by_turning(S, infos, depth)
            if got: found.append(got)
        if found: return min(found, key=self.raw_volume)
        return {"op": "shape", "shape": S, "kind": "solid"}

    # ---- a solid nothing was read from still has its round holes
    MAX_HOLES = 60

    def by_holes(self, S, infos=None):
        """Whatever else a part is, a round hole in it is a cylinder cut out of it. Where no reading was
        found for the solid as a whole, its round holes are read on their own: every full cylinder whose
        material lies outside it. Each is filled - its own cylinder put back, which lies wholly in the
        hole, so cutting it out again gives the solid exactly - and what is left is the body, as it is.

        -> body minus the holes' cylinders. The body is fixed geometry (or read by its sections, for a
        file); the holes are features, each diameter a parameter, the same holes round an axis a pattern."""
        faces = S.Faces
        if infos is None: infos = [self.describe(f) for f in faces]
        groups = {}
        for i, (f, info) in enumerate(zip(faces, infos)):
            if info[0] != "cyl": continue
            try:
                u0, u1, v0, v1 = f.ParameterRange
                um, vm = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
                pt, nrm = _v3(f.valueAt(um, vm)), _v3(f.normalAt(um, vm))
            except Exception:
                continue
            ax, c, r = info[1], info[2], info[3]
            rel = vsub(pt, c)
            if vdot(nrm, vsub(rel, vmul(ax, vdot(rel, ax)))) >= 0: continue        # material inside it: a boss, a rounded edge
            a = canon_dir(ax)
            foot = vsub(c, vmul(a, vdot(c, a)))                                    # the axis' point nearest the origin
            key = (tuple(round(x, 5) for x in a), tuple(round(x, 4) for x in foot), round(r, 5))
            g = groups.setdefault(key, {"a": a, "foot": foot, "r": r, "turn": 0.0, "ts": []})
            g["turn"] += abs(u1 - u0)
            for e in f.Edges:
                try: g["ts"] += [vdot(_v3(q), a) for q in e.discretize(Number=9)]
                except Exception: g["ts"] += [vdot(_v3(vx.Point), a) for vx in e.Vertexes]
        holes = [g for g in groups.values() if g["turn"] > 2.0 * math.pi - 1e-3 and g["ts"] and max(g["ts"]) - min(g["ts"]) > 1e-6]
        if not holes or len(holes) > self.MAX_HOLES: return None
        small = max(1e-7 * S.Volume, 1e-9)
        body, tools = S, []
        for g in sorted(holes, key=lambda g: -g["r"]):
            if self.late(): break
            lo, hi = min(g["ts"]), max(g["ts"])
            a, r = g["a"], g["r"]
            o = vadd(g["foot"], vmul(a, lo))
            try:
                plug = Part.makeCylinder(r, hi - lo, V(*o), V(*a))
                if S.common(plug).Volume > max(small, 1e-6 * plug.Volume): continue  # not all hole: something stands in it
                filled = body.fuse(plug)
                if filled.isNull() or not filled.isValid() or len(filled.Solids) != 1: continue
                filled = filled.Solids[0]
            except Exception as e:
                dbg("step:   hole R%g not filled: %s" % (r, e)); continue
            # the cutter runs on a little past an end that is open, so that a larger hole still goes right through -
            # where nothing stands in the way of that
            ext = max(r, 1.0)
            c0, c1 = lo, hi
            for end, sign in ((lo, -1.0), (hi, 1.0)):
                try:
                    probe = V(*vadd(g["foot"], vmul(a, end + sign * 1e-3 * max(hi - lo, 1e-3))))
                    if S.isInside(probe, 1e-7, True): continue                      # a blind end: the hole stops here
                    more = Part.makeCylinder(r, ext, V(*vadd(g["foot"], vmul(a, end if sign > 0 else end - ext))), V(*a))
                    if S.common(more).Volume > small: continue
                    if sign < 0: c0 = lo - ext
                    else: c1 = hi + ext
                except Exception:
                    pass
            body = filled
            tools.append({"op": "frustum", "o": vadd(g["foot"], vmul(a, c0)), "d": a, "h": c1 - c0, "r0": r, "r1": r, "kind": "hole", "as_is": True})
        if not tools: return None
        node = {"op": "cut", "base": {"op": "shape", "shape": body, "kind": "solid"}, "tools": tools}
        try:
            if not same_solid(self.solid_of(node), S, 1e-4):
                dbg("step: holes: the body minus its %d holes is not the solid" % len(tools)); return None
        except Exception as e:
            dbg("step: holes: %s" % e); return None
        dbg("step: %d round holes read on their own (diameters %s); the body is kept as it is" % (
            len(tools), sorted(set(round(2.0 * t["r0"], 4) for t in tools))))
        return node

    # ---- a turned part with features, read by slicing: no face is taken off the solid
    def by_turning(self, S, infos, depth):
        """A turned part with things cut into it or standing on it - a vented dome, a flange with slots.
        Sliced through its axis at a number of angles, such a part shows the same outline wherever no
        feature is in the way: that outline, turned, is the body. What the body has and the solid does
        not are the cuts; what the solid has and the body does not, the additions. Cuts and additions
        that repeat evenly round the axis are read once and repeated. Only slices and plain booleans
        are used, which stay quick on a solid of hundreds of faces where taking the feature faces off
        (by_features) can keep the kernel busy for minutes."""
        v0 = S.Volume
        small = max(1e-7 * v0, 1e-9)
        best, tried = None, 0
        for share, kind, d, p0 in self.readings(S.Faces, infos):
            if kind != "revolve": continue
            if share < 0.5 or tried >= 2 or self.late(): break
            tried += 1
            try:
                got = self.turned_body(S, d, p0)
                if got is None: continue
                body, base, sec, x = got
                voids = [p for p in body.cut(S).Solids if p.Volume > small]
                adds = [p for p in S.cut(body).Solids if p.Volume > small]
                # (a rough balance only: it catches a boolean that went wrong, and the kernel's volume of a
                # solid like this is steady to a few parts in 100 000 at best; the reading is checked whole later)
                if abs(body.Volume - sum(p.Volume for p in voids) + sum(p.Volume for p in adds) - v0) > 2e-4 * v0:
                    dbg("step:   turned body %.3f - cuts %.3f + additions %.3f is not the solid %.3f" % (
                        body.Volume, sum(p.Volume for p in voids), sum(p.Volume for p in adds), v0)); continue
                core = None
                try: core = self.core_of(voids, d, p0)
                except Exception as e: dbg("step:   no inner part worked out: %s" % e)
                if core:
                    outer = S.cut(core[1])              # what the cuts were made in
                    node = self.with_features(outer, body, base, voids, adds, p0, d, small, depth, sec, x, skin=Part.makeCompound([body, core[1]]))
                    node = {"op": "union", "kids": [node, core[0]]}
                else:
                    node = self.with_features(S, body, base, voids, adds, p0, d, small, depth, sec, x)
            except Exception as e:
                dbg("step: reading as a turned part failed: %s" % e); continue
            fixed = self.raw_volume(node)
            dbg("step: depth", depth, "turned about", [round(x, 4) for x in d], "cuts", len(voids), "additions", len(adds), "fixed volume", round(fixed, 3))
            if best is None or fixed < best[0] - 1e-9: best = (fixed, node)
            if fixed <= 1e-9: break
        return best[1] if best else None

    def with_features(self, S, body, base, voids, adds, p0, d, small, depth, sec, x, skin=None):
        """The turned body with its cuts and additions put back as features."""
        def repeat(kids, orb):
            """What was read on the first piece of a ring, for the whole ring."""
            _, count, step = orb[0], orb[1], orb[2]
            if count == 1: return kids
            if all(k["op"] == "frustum" and abs(k["r0"] - k["r1"]) < 1e-9 and vlen(vcross(k["d"], d)) < 1e-6 for k in kids):
                # plain holes along the axis: as separate cylinders they end up as ONE sketch of circles
                return [turned_ir(k, p0, d, i * step) for i in range(count) for k in kids]
            return [{"op": "polar", "kids": kids, "axis": (p0, d), "count": count, "step": step}]
        add_rings, cut_rings = self.rings(adds, p0, d), self.rings(voids, p0, d)
        cuts, loose = [], []
        # What one cut leaves missing may be several pieces (the body can have something inside it that
        # the cut stops at), each of them a ring of its own: rings that repeat alike and lie at the same
        # places round the axis are read as ONE cut, all its pieces together.
        def place(q):
            rel = vsub(_v3(shape_com(q)), p0)
            w = vcross(d, x)
            return math.degrees(math.atan2(vdot(rel, w), vdot(rel, x)))
        grouped = []
        for orb in sorted(cut_rings, key=lambda o: -o[0].Volume):
            mate = None
            if orb[1] > 1:
                for g in grouped:
                    if g[1] != orb[1] or abs(abs(g[2]) - abs(orb[2])) > 1e-6: continue
                    turn = (place(orb[0]) - place(g[4][0][0]) + 0.5 * abs(orb[2])) % abs(orb[2]) - 0.5 * abs(orb[2])
                    if abs(turn) < 0.25 * abs(orb[2]): mate = g; break
            if mate is None:
                grouped.append([orb[0], orb[1], orb[2], list(orb[3]), [[q] for q in orb[3]]])
                continue
            for q in orb[3]:                             # each piece joins the group's piece nearest round the axis
                k = min(range(len(mate[4])), key=lambda k: abs((place(q) - place(mate[4][k][0]) + 180.0) % 360.0 - 180.0))
                mate[4][k].append(q)
            mate[3] = mate[3] + list(orb[3])
        cut_rings = [(g[4][0][0] if len(g[4][0]) == 1 else Part.makeCompound(g[4][0]), g[1], g[2],
                      [q[0] if len(q) == 1 else Part.makeCompound(q) for q in g[4]]) for g in grouped]
        for orb in sorted(cut_rings, key=lambda o: -o[0].Volume):
            alone = len(orb[0].Solids) == 1
            got = None if self.late() or not alone else (self.plain(orb[0]) or self.through_cut(orb[0], S, small))
            many = [got] if got else (None if self.late() else self.cutters(orb[0], S, small, (p0, d), skin or body))
            if many: cuts += repeat(many, orb)
            else: loose.append(orb)
        if loose and cuts:
            # A cutter runs on past the piece it was read from: the smaller pieces it left elsewhere in the
            # body (where a channel breaks through a wall a second time) are its work too.
            try:
                made = [p_ for k_ in cuts for p_ in self.pieces_of(k_)]
                def uncovered(q):
                    for p_ in made:
                        if q.isNull() or not q.Solids: return 0.0
                        q = q.cut(p_)
                    return q.Volume if not q.isNull() and q.Solids else 0.0
                loose = [orb for orb in loose if any(uncovered(q) > max(small, 1e-6 * q.Volume) for q in orb[3])]
            except Exception as e:
                dbg("step:   what the cutters cover could not be worked out: %s" % e)
        def assembled(plus, minus):
            node = {"op": "union", "kids": [base] + plus} if plus else base
            return {"op": "cut", "base": node, "tools": minus} if minus else node
        # 1. additions that are lengths of round bar or tube (a bead pressed into sheet metal): each straight
        #    or bent stretch and each ball end is a feature of its own, the bore of a tube a cut. The bar
        #    is put on whole, running into the body, so the pieces of the solid do not say whether this is
        #    right: the reading is worked out as a solid and held against the solid itself.
        if adds and not self.late():
            try:
                plus, bores, read = [], [], True
                for orb in add_rings:
                    tubes = self.round_parts(orb[0], p0, d)
                    if not tubes:
                        read = False; break
                    radii = sorted(tubes)
                    plus += repeat(tubes[radii[-1]], orb)
                    for r in radii[:-1]: bores += repeat(tubes[r], orb)
                if read:
                    minus = cuts + bores
                    core = self.solid_of({"op": "union", "kids": minus}) if minus else None
                    minus += self.unread([[p for p in orb[3]         # a piece no cut was read for: is it inside a bore?
                                           if core is None or p.cut(core).Volume > max(small, 1e-6 * p.Volume)] for orb in loose])
                    node = assembled(plus, minus)
                    whole = self.solid_of(node, body, base)
                    if same_solid(whole, S): return node
                    # A bar is put on whole, but the part may have only what of it stands clear on one side
                    # (a bead pressed up out of sheet has no lower half), and nothing past its own rim:
                    # what the reading has in the room under, over or outside the body is cut off there -
                    # in every such room the part itself has nothing in.
                    trims = [ir for ir, tool in self.margins(S, p0, d, sec, x, small) if whole.common(tool).Volume > small]
                    if trims:
                        # ...off the bars themselves, before they are joined to the body: taken off the
                        # finished part, the cut would have to follow the body's own surface all the way
                        # round, and a cut along a surface it shares does not come out the same twice.
                        bars = plus[0] if len(plus) == 1 else {"op": "union", "kids": plus}
                        node = assembled([{"op": "cut", "base": bars, "tools": trims}], minus)
                        if same_solid(self.solid_of(node, body, base), S): return node
                    dbg("step:   the additions are not lengths of bar or tube")
            except Exception as e:
                dbg("step:   reading the additions as bar or tube failed: %s" % e)
        # 2. each addition in its own right; what no reading is found for stays a fixed piece
        plus = [self.added(p, S, small, depth) for p in adds]
        return assembled(plus, cuts + self.unread([orb[3] for orb in loose]))

    @staticmethod
    def unread(rings):
        """Cut pieces no feature was read for, as fixed tools: one tool for each ring of them (the same
        piece again and again round the axis - those stand clear of each other). Pieces of ONE cutter
        that the body broke up lie against each other, and a tool made of such pieces is one a boolean
        cannot use: each ring is therefore cut on its own."""
        return [{"op": "shape", "shape": g[0] if len(g) == 1 else Part.makeCompound(g), "kind": "cut"} for g in rings if g]

    def rings(self, pieces, p0, d):
        """Pieces sorted into rings about the axis: [(first piece, how many, degrees from one to the
        next, all of them)]. A ring is the same piece again and again, evenly, the whole way round;
        every other piece is a ring of one."""
        u = TreeConverter.perp(d)
        w = vcross(d, u)
        def where(p):
            c = _v3(shape_com(p))
            rel = vsub(c, p0)
            return (math.degrees(math.atan2(vdot(rel, w), vdot(rel, u))) % 360.0, math.hypot(vdot(rel, u), vdot(rel, w)), vdot(rel, d))
        sorts = {}
        for p in pieces:
            a, r, t = where(p)
            # (not by their number of faces: the seam of a turned surface splits the one piece that lies across it)
            sorts.setdefault((round(p.Volume, 2), round(r, 2), round(t, 2)), []).append((a, p))
        out = []
        for members in sorts.values():
            members.sort(key=lambda m: m[0])
            n = len(members)
            step = 360.0 / n
            # the one to read: the plainest (not the one a seam runs through), nearest the first axis
            first = min(members, key=lambda m: (len(m[1].Faces), min(m[0], 360.0 - m[0])))
            even = n >= 2
            if even:
                for k in range(n):
                    if abs(((members[k][0] - members[0][0]) - k * step + 180.0) % 360.0 - 180.0) > 1e-3: even = False; break
            if even:
                # ...and it really is the first piece turned, not merely one as large
                i0 = members.index(first)
                for k in range(1, n):
                    turned = first[1].copy()
                    turned.rotate(V(*p0), V(*d), k * step)
                    if not same_solid(turned, members[(i0 + k) % n][1], 1e-6): even = False; break
            if even: out.append((first[1], n, step, [m[1] for m in members]))
            else: out += [(m[1], 1, 0.0, [m[1]]) for m in members]
        return out

    def round_parts(self, piece, p0, d):
        """The round bar a piece is made of, by radius: {r: [a reading of every stretch]} - a straight
        stretch is a cylinder, a bent one a circle turned part of the way round, a ball end a sphere.
        Surfaces turned about the part's own axis (p0, d) are its body's, not a bar's. {} if there is none."""
        runs, bends, balls = {}, {}, {}
        for f in piece.Faces:
            s = f.Surface
            tn = type(s).__name__
            if tn == "Cylinder":
                a = canon_dir(_v3(s.Axis))
                c = _v3(s.Center)
                foot = vsub(c, vmul(a, vdot(c, a)))               # where the axis passes nearest the origin
                if vlen(vcross(a, d)) < 1e-6 and vlen(vcross(vsub(foot, p0), d)) < 1e-5: continue
                u0, u1, v0, v1 = f.ParameterRange
                sign = 1.0 if vdot(_v3(s.Axis), a) > 0 else -1.0
                t = sorted((vdot(c, a) + sign * v0, vdot(c, a) + sign * v1))
                key = (round(s.Radius, 5), tuple(round(x, 5) for x in a), tuple(round(x, 4) for x in foot))
                if key in runs: runs[key][2], runs[key][3] = min(runs[key][2], t[0]), max(runs[key][3], t[1])
                else: runs[key] = [a, foot, t[0], t[1], s.Radius]
            elif tn == "Toroid":
                a, c = vnorm(_v3(s.Axis)), _v3(s.Center)
                if vlen(vcross(a, d)) < 1e-6 and vlen(vcross(vsub(c, p0), d)) < 1e-5: continue
                u0, u1, v0, v1 = f.ParameterRange
                x0 = vnorm(vsub(_v3(s.value(u0, 0.0)), c))        # from the middle of the bend to where the stretch starts
                key = (round(s.MinorRadius, 5), round(s.MajorRadius, 5), tuple(round(x, 4) for x in c), tuple(round(x, 5) for x in a), round(u0, 5))
                if key in bends: bends[key][3] = max(bends[key][3], u1 - u0)
                else: bends[key] = [a, c, x0, u1 - u0, s.MajorRadius, s.MinorRadius]
            elif tn == "Sphere":
                c = _v3(s.Center)
                balls[(round(s.Radius, 5), tuple(round(x, 4) for x in c))] = (c, s.Radius)
        out = {}
        for a, foot, t0, t1, r in runs.values():
            if t1 - t0 < 1e-6: continue
            u = TreeConverter.perp(a)
            out.setdefault(round(r, 5), []).append({"op": "frustum", "o": vadd(foot, vmul(a, t0)), "d": a, "h": t1 - t0, "r0": r, "r1": r, "u": u, "v": vcross(a, u)})
        for a, c, x0, sweep, R, r in bends.values():
            if sweep < 1e-6 or r >= R: continue
            out.setdefault(round(r, 5), []).append({"op": "revolve", "frame": (c, x0, a), "segs": [("C", (R, 0.0), r)], "base": c, "axis": a,
                                                    "angle": math.degrees(sweep), "kind": "bend"})
        if not out: return {}
        for (rr, _), (c, r) in balls.items():
            if rr not in out: continue                             # a ball end belongs to a bar of its radius
            out[rr].append({"op": "revolve", "frame": (c, [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]),
                            "segs": [("A", (0.0, 0.0), r, -math.pi / 2, math.pi / 2), ("L", (0.0, r), (0.0, -r))],
                            "base": c, "axis": [0.0, 0.0, 1.0], "angle": 360.0, "kind": "sphere"})
        return out

    def margins(self, S, p0, d, sec, x, small):
        """The empty rooms round a turned part, as cuts: [(feature, its solid)]. Seen in the slice `sec`
        (taken along x through the axis), the body's outline - carried on outwards from its rim at the
        rim's own thickness - divides the box round it into the room over the part, the room under it,
        and the band outside the rim. Only rooms the part has nothing in."""
        u = TreeConverter.perp(d)
        w = vcross(d, u)
        reach, lo, hi = 0.0, None, None
        for vx in S.Vertexes:
            rel = vsub(_v3(vx.Point), p0)
            reach = max(reach, math.hypot(vdot(rel, u), vdot(rel, w)))
            t = vdot(rel, d)
            lo, hi = (t if lo is None else min(lo, t)), (t if hi is None else max(hi, t))
        if lo is None or reach < 1e-6: return []
        pad = 0.25 * reach + 1.0
        at = [(vdot(vsub(_v3(vx.Point), p0), x), vdot(vsub(_v3(vx.Point), p0), d)) for vx in sec.Vertexes]
        rim = max(q[0] for q in at)
        edge = [q[1] for q in at if q[0] > rim - 1e-6]              # where the outline ends, outermost
        nrm = vcross(x, d)
        far = max(reach, rim) + pad
        box = self.cutting_plane(p0, x, d, nrm, 0.0, far, lo - pad, hi + pad)
        faces = []
        if max(edge) - min(edge) > 1e-6:
            band = self.cutting_plane(p0, x, d, nrm, rim, far, min(edge), max(edge))
            faces = [band] + list(box.cut([sec, band]).Faces)
        else:
            faces = list(box.cut(sec).Faces)
        rooms = []
        skin = 0.3 * (max(edge) - min(edge)) if max(edge) - min(edge) > 1e-6 else 0.01 * far
        for f in faces:
            if f.Area < 1e-9: continue
            tool = f.revolve(V(*p0), V(*d), 360.0)
            if tool.common(S).Volume > small: continue           # the part has something in this room
            # As a cut the room is taken a little way into the body. What it is used on (a bar, before the
            # bar is joined to the body) is then cut where the body will cover the cut - not along the
            # body's own surface, where two solids that only touch give the kernel trouble.
            shape = f
            try:
                into = f.makeOffset2D(skin, 2).common(sec)
                grown = f.fuse(into).removeSplitter()
                if len(grown.Faces) == 1 and grown.Faces[0].Area > f.Area: shape = grown.Faces[0]
            except Exception as e:
                dbg("step:   a trim is left at the body's surface: %s" % e)
            segs = []
            for wr in shape.Wires: segs += self.edges_to_segs(wr.Edges, p0, x, d)
            rooms.append(({"op": "revolve", "frame": (p0, u, d), "segs": segs, "base": p0, "axis": d, "angle": 360.0, "kind": "trim",
                           "intent": "revolve", "fit": True}, tool))
        return rooms

    def solid_of(self, n, body=None, body_of=None):
        """The solid a reading stands for, worked out directly with the kernel - to check a reading before
        any sketch is drawn for it. `body` is the solid of the feature `body_of`, where that is at hand."""
        op = n["op"]
        if op == "shape": return n["shape"]
        if op == "frustum":
            if abs(n["r0"] - n["r1"]) < 1e-9: return Part.makeCylinder(n["r0"], n["h"], V(*n["o"]), V(*n["d"]))
            return Part.makeCone(n["r0"], n["r1"], n["h"], V(*n["o"]), V(*n["d"]))
        if op in ("extrude", "revolve"):
            if n is body_of: return body                    # the turned body itself: its solid is at hand
            o, u, v = n["frame"]
            nrm = vcross(u, v)
            wires = []
            for loop in chain_loops(n["segs"]):
                edges = []
                for g, rev in loop:
                    if g[0] == "L": edges.append(Part.LineSegment(V(g[1][0], g[1][1], 0), V(g[2][0], g[2][1], 0)).toShape())
                    elif g[0] == "A": edges.append(Part.ArcOfCircle(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]), g[3], g[4]).toShape())
                    else: edges.append(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]).toShape())
                wires.append(Part.Wire(Part.__sortEdges__(edges)))
            face = Part.makeFace(wires, "Part::FaceMakerBullseye")
            face.Placement = App.Placement(App.Matrix(u[0], v[0], nrm[0], o[0], u[1], v[1], nrm[1], o[1], u[2], v[2], nrm[2], o[2], 0, 0, 0, 1))
            if op == "extrude": return face.extrude(V(*vmul(n["dir"], n["len"])))
            return face.revolve(V(*n["base"]), V(*n["axis"]), n["angle"])
        if op == "edge_blend": return n["ref"]
        if op == "common":
            parts = [self.solid_of(k, body, body_of) for k in n["kids"]]
            out = parts[0]
            for q in parts[1:]: out = out.common(q)
            return out
        if op == "loft":
            if n.get("pad") and n["sections"][0][1][0][0] == "W": return self.slice_prism(n)
            wires = [self.section_wire(frame, segs) for frame, segs in n["sections"]]
            if n.get("pad"): return Part.Face(wires[0]).extrude(V(*vmul(n["dir"], n["len"])))
            return Part.makeLoft(wires, True, bool(n["ruled"]))
        if op == "union":
            parts = [self.solid_of(k, body, body_of) for k in n["kids"]]
            if len(parts) > 2 and any(k.get("layer") for k in n["kids"]):
                out = parts[0]                              # (a stack of slices: two at a time - see TreeConverter's union)
                for q in parts[1:]: out = out.fuse(q)
                return out
            return parts[0] if len(parts) == 1 else parts[0].fuse(parts[1:])
        if op == "cut":
            out = self.solid_of(n["base"], body, body_of)
            plain = [k for k in n["tools"] if not (k.get("apart") or (k["op"] == "polar" and any(q.get("apart") for q in k["kids"])))]
            if plain: out = out.cut([self.solid_of(k, body, body_of) for k in plain])
            for k in n["tools"]:
                if any(k is q for q in plain): continue
                for piece in self.pieces_of(k, body, body_of): out = out.cut(piece)       # one at a time (see TreeConverter's cut)
            return out
        if op == "polar":
            p0, d = n["axis"]
            firsts = [self.solid_of(k, body, body_of) for k in n["kids"]]
            parts = []
            for i in range(int(n["count"])):
                for f in firsts:
                    c = f.copy()
                    if i: c.rotate(V(*p0), V(*d), i * n["step"])
                    parts.append(c)
            return parts[0] if len(parts) == 1 else parts[0].fuse(parts[1:])
        raise NotImplementedError("solid of '%s'" % op)

    # ---- e. free-form: no pad, pocket or turned profile says it, so it is read by its sections
    STATIONS = 9                   # sections a loft is drawn through (closer together towards its ends)
    SECTION_TOL = 1e-2             # how far a reading by sections may be from the piece it stands for (see apart)
    SECTION_FACES = 120            # a piece of more faces than this is not tried by its sections

    def completed(self, n, layers=False):
        """The reading with every piece that was left as fixed geometry read by its sections instead - and,
        with `layers`, by its layers where the sections do not say it either (a file must be parametric
        throughout; a script may keep the piece as it is)."""
        if n["op"] == "shape":
            got = None
            try: got = None if (self.assume_unread or n.get("no_sections")) else self.by_sections(n["shape"])
            except Exception as e: dbg("step: sections: %s" % e)
            if got is None and not n.get("no_holes"):
                # its sections do not say it: its round holes, at least, are features (by_holes) - and the
                # body they are cut from is what is read on (or, in a script, kept as it is)
                # (in time of its own: the sections may have used up the solid's, and this takes seconds)
                self.stop = min(self.stop_all, max(self.stop, time.time() + 45.0))
                try: got = self.by_holes(n["shape"])
                except Exception as e: dbg("step: holes: %s" % e)
                if got is not None:
                    # (the body under the holes: its holes are read, and its sections were tried a moment ago,
                    #  holes and all - a minute, on a real part, that is not spent twice)
                    got["base"]["no_holes"] = got["base"]["no_sections"] = True
                    got["base"] = self.completed(got["base"], layers)
            if got is None and layers:
                self.stop = min(self.stop_all, max(self.stop, time.time() + 90.0))
                try: got = self.by_layers(n["shape"])
                except Exception as e: dbg("step: layers: %s" % e)
            if got is None: return n
            got["instead_of"] = n
            return got
        for key in ("kids", "tools"):
            if key in n: n[key] = [self.completed(k, layers) for k in n[key]]
        for key in ("base", "child"):
            k = n.get(key)
            if isinstance(k, dict) and "op" in k: n[key] = self.completed(k, layers)
        return n

    # ---- f. the reading every solid has: its cross-sections, one above the other
    # 32 slices. Measured on three production mouldings (2026-10-12): 0.22 %, 0.56 % and 0.57 % from their STEP by
    # volume. More is not simply closer - at 40 the same parts came out 0.34 % and 0.61 % (a cut through free-form
    # faces is itself only good to a tenth of a millimetre, which on a 3 mm wall is the larger error) - and at 66
    # a PartDesign Pad no longer fuses onto the thin one below it ("Fusion with base feature failed") and the
    # conversion does not finish. Not a number to raise without running real parts through it.
    LAYERS = 32                    # slices across a part, where it has no flat levels of its own to go by
    LAYER_TOL = 3e-2               # how far a reading by layers may be from the piece it stands for (volume, centre)
    # Two slices that lie on each other must have outlines that are EXACTLY the same where they are the same,
    # and clearly apart where they are not. Outlines that nearly coincide - a thousandth of a millimetre apart
    # where a wall has draft, each a spline fitted on its own, so that the two cross each other again and
    # again - are what this kernel's joins fail on, without a word: of ten pads stacked half a micrometre
    # apart a body kept two; at 2 um it lost one; from 5 um on none (and with coarser fits, up to 20 um). A
    # cover of 36 slices lost two that way and was 4 % short. An overlap between the slices does not help:
    # it made the stack 35 % wrong. So an edge that lies within LAYER_SAME of the one below it is not drawn
    # again - it IS that edge (outline_as_cut) - and a new one is drawn only where the outline has moved by
    # more than that. It is small on purpose: about twice what a fit is off by, and well under what a wall
    # with draft moves from one slice to the next (26 um on a cover with 2.7 degrees) - at 23 um the slices
    # of that cover came out alternately snapped and not, each a quarter of a percent off its own outline.
    # What the kernel still cannot join after that is found out pad by pad (BodyBuilder.joined).
    LAYER_SAME = 0.005
    LEAN = math.sin(math.radians(8.0))     # a wall may lean this far from the axis and still run "along" it (draft)

    @classmethod
    def layer_count(cls, n):
        return (1 if n.get("layer") else 0) + sum(cls.layer_count(k) for k in cls.children(n))

    def layer_axes(self, S):
        """Directions to slice a solid along, best first: the one most of its surface runs along or lies
        square to - which is the direction a moulded or machined part was made in. Draft is allowed for."""
        infos = [(self.describe(f), f.Area) for f in S.Faces]
        weight = {}
        for info, area in infos:
            if info[0] in ("plane", "cyl", "cone") and info[1]:
                c = canon_dir(info[1])
                for i in range(3):
                    if abs(c[i]) > 1.0 - 1e-6: c = [1.0 if k == i else 0.0 for k in range(3)]
                key = tuple(round(x, 4) for x in c)
                weight[key] = weight.get(key, 0.0) + area
        cands = [list(k) for k, _ in sorted(weight.items(), key=lambda kv: -kv[1])[:16]]
        for c in ([0.0, 0.0, 1.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]):
            if not any(abs(vdot(c, o)) > 1.0 - 1e-6 for o in cands): cands.append(c)
        def score(d):
            got = 0.0
            for info, area in infos:
                k = info[0]
                if k == "plane":
                    a = abs(vdot(info[1], d))
                    if a > math.sqrt(1.0 - self.LEAN ** 2) or a < self.LEAN: got += area
                elif k in ("cyl", "cone") and vlen(vcross(info[1], d)) < self.LEAN: got += area
            return got
        ranked = []
        for d in sorted(cands, key=lambda d: -score(d)):
            # (the normals of drafted walls lean a few degrees off the direction they were drafted about:
            #  not directions of their own)
            if not any(abs(vdot(d, o)) > 0.94 for o in ranked): ranked.append(d)
        dbg("step:   layer axes:", [([round(x, 3) for x in d], round(score(d) / max(S.Area, 1e-9), 3)) for d in ranked[:4]])
        return ranked[:3]

    @staticmethod
    def same_outlines(A, B):
        """Do two sections show the same outlines - so that the layers they were taken in are one pad?"""
        if len(A) != len(B): return False
        free = list(B)
        for a in A:
            size = max(math.sqrt(a["area"]), 1e-9)
            near = [b for b in free if b["depth"] == a["depth"] and pdist(a["c"], b["c"]) <= 1e-5 * size
                    and abs(a["area"] - b["area"]) <= 1e-6 * a["area"] and abs(a["len"] - b["len"]) <= 1e-6 * a["len"]]
            if not near: return False
            free.remove(near[0])
        return True

    @staticmethod
    def outline_as_cut(l, tol, below=None, here=None, same=0.0):
        """An outline of a section as the cut shows it, in the plane's own coordinates: each edge as a line,
        an arc or a circle where it is one, and any other curve as a spline through points of it (within
        tol). -> [("L", p, q) | ("A", centre, r, a0, a1) | ("C", centre, r) | ("B", points)]

        A cut through free-form faces is closed only to within the tolerance of its corners - a tenth of
        a millimetre on a real part. So an edge is drawn between the corners themselves, not between the
        ends of its own curve: a line from one to the other, the arc through them, a spline that ends on
        them. The outline is then closed exactly, which a sketch has to be.

        `below`: the edges of the slice under this one, as they were drawn - [(end, end, middle, length,
        the edge, three points along it)]. A corner that lies within `same` of one of theirs is that
        corner, and an edge that then runs between the same two corners through the same points a quarter,
        half and three quarters of the way along is that edge: the SAME geometry, not another fit of nearly
        the same curve (see LAYER_SAME for what the kernel does with those). `here` collects this outline's
        edges the same way, for the slice above."""
        o, u, v = l["o"], l["u"], l["v"]
        def to2(q):
            r = [q.x - o[0], q.y - o[1], q.z - o[2]]
            return (vdot(r, u), vdot(r, v))
        known = [c for q in (below or []) for c in (q[0], q[1])] if same > 0 else []
        def settled(p):
            if not known: return p
            near = min(known, key=lambda c: pdist(c, p))
            return near if pdist(near, p) <= same else p
        out = []
        for e in l["wire"].OrderedEdges:
            if e.Length < 1e-7: continue
            c = e.Curve
            kind = type(c).__name__
            pa, pb = e.valueAt(e.FirstParameter), e.valueAt(e.LastParameter)
            corners = [vx.Point for vx in e.Vertexes]
            if len(corners) >= 2:
                qa = min(corners, key=lambda q: q.distanceToPoint(pa))
                qb = min(corners, key=lambda q: q.distanceToPoint(pb))
                if qa.distanceToPoint(qb) > 1e-9: pa, pb = qa, qb
            round_trip = pa.distanceToPoint(pb) < 1e-7                 # a curve that closes on itself: a circle, an oval
            a, b = settled(to2(pa)), settled(to2(pb))
            def along(part):
                # (by LENGTH along the edge, not by its parameter: two cuts of one face do not run through
                #  their curves at the same pace, and the middle "by parameter" of one is a third of the way
                #  along the other - which made the same edge look like another, to be drawn again 9 um away)
                try: return to2(e.valueAt(e.getParameterByLength(part * e.Length)))
                except Exception: return to2(e.valueAt(e.FirstParameter + part * (e.LastParameter - e.FirstParameter)))
            m = along(0.5)
            marks = (along(0.25), m, along(0.75))
            def lies_on(q):
                if abs(q[3] - e.Length) > 4.0 * same: return False
                if q[0] == a and q[1] == b and all(pdist(x, y) <= same for x, y in zip(q[5], marks)): return True
                return q[0] == b and q[1] == a and all(pdist(x, y) <= same for x, y in zip(q[5][::-1], marks))
            had = next((q for q in (below or []) if lies_on(q)), None) if same > 0 else None
            if had is not None:
                out.append(had[4])
                if here is not None: here.append(had)
                continue
            if a == b and not round_trip:
                if e.Length <= 4.0 * same: continue                    # shorter than what is told apart, between two corners that are one
                a, b = to2(pa), to2(pb)                                 # (a longer edge keeps its own ends)
            g = None
            if kind in ("Line", "LineSegment"):
                if pdist(a, b) > 1e-9: g = ("L", a, b)
            elif kind == "Circle":
                if round_trip and e.Length > math.pi * c.Radius: g = ("C", to2(c.Center), c.Radius)
                else:
                    # the circle through the two corners and the middle of the edge (its own, give or take the corners' tolerance)
                    dd = 2.0 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]))
                    if abs(dd) < 1e-12 * max(1.0, pdist(a, b)) ** 2:
                        if pdist(a, b) > 1e-9: g = ("L", a, b)
                    else:
                        sa, sm, sb = (q[0] * q[0] + q[1] * q[1] for q in (a, m, b))
                        cen = ((sa * (m[1] - b[1]) + sm * (b[1] - a[1]) + sb * (a[1] - m[1])) / dd,
                               (sa * (b[0] - m[0]) + sm * (a[0] - b[0]) + sb * (m[0] - a[0])) / dd)
                        r = pdist(a, cen)
                        a0, a1, am = (math.atan2(q[1] - cen[1], q[0] - cen[0]) for q in (a, b, m))
                        turn = lambda x, y: (y - x) % (2.0 * math.pi)
                        if turn(a0, am) < turn(a0, a1): g = ("A", cen, r, a0, a0 + turn(a0, a1))
                        else: g = ("A", cen, r, a1, a1 + turn(a1, a0))
            else:
                pts = [to2(q) for q in e.discretize(Deflection=tol)]
                if len(pts) > 33: pts = [pts[int(round(i * (len(pts) - 1) / 32.0))] for i in range(33)]
                if len(pts) >= 2:
                    pts[0], pts[-1] = a, b
                    if len(pts) == 2:
                        if pdist(a, b) > 1e-9: g = ("L", a, b)
                    else: g = ("B", pts)
            if g is None: continue
            out.append(g)
            if here is not None: here.append((a, b, m, e.Length, g, marks))
        return out

    @staticmethod
    def slice_face(frame, segs):
        """The face a slice's outlines bound (holes left open), in space - what its pad is extruded from."""
        o, u, v = frame
        n = vcross(u, v)
        wires = []
        for loop in segs[0][1]:
            edges = []
            for g in loop:
                if g[0] == "L": edges.append(Part.LineSegment(V(g[1][0], g[1][1], 0), V(g[2][0], g[2][1], 0)).toShape())
                elif g[0] == "A": edges.append(Part.ArcOfCircle(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]), g[3], g[4]).toShape())
                elif g[0] == "C": edges.append(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]).toShape())
                else:
                    c = Part.BSplineCurve()
                    c.interpolate(Points=[V(q[0], q[1], 0) for q in g[1]])
                    edges.append(c.toShape())
            wires.append(Part.Wire(Part.__sortEdges__(edges)))
        face = Part.makeFace(wires, "Part::FaceMakerBullseye")
        face.Placement = App.Placement(App.Matrix(u[0], v[0], n[0], o[0], u[1], v[1], n[1], o[1], u[2], v[2], n[2], o[2], 0, 0, 0, 1))
        return face

    @classmethod
    def slice_prism(cls, n):
        """The solid of one slice: its outlines extruded over its layer."""
        return cls.slice_face(*n["sections"][0]).extrude(V(*vmul(n["dir"], n["len"])))

    def layered(self, S, d, count=None):
        """The solid sliced along d and each slice extruded over its own layer. -> (the reading, how far it
        is from the solid), or (None, None) where the solid cannot be cut cleanly along this direction."""
        count = count or self.LAYERS
        u, v = TreeConverter.plane_axes(d)
        ts = [p.x * d[0] + p.y * d[1] + p.z * d[2] for p in S.tessellate(max(2e-4 * S.BoundBox.DiagonalLength, 1e-4))[0]]
        t0, t1 = min(ts), max(ts)
        span = t1 - t0
        if span < 1e-6: return None, None
        # the solid's own levels - its flat faces square to the axis - are where one layer ends and the next begins
        flats = sorted(set(round(vdot(_v3(f.CenterOfMass), d), 6) for f in S.Faces
                           if type(f.Surface).__name__ == "Plane" and abs(abs(vdot(_v3(f.Surface.Axis), d)) - 1.0) < 1e-9))
        cuts = [t0] + [z for z in flats if t0 + 1e-5 * span < z < t1 - 1e-5 * span] + [t1]
        if len(cuts) > 3 * count: cuts = [t0, t1]                       # (steps everywhere: evenly, then)
        layers = []
        for a, b in zip(cuts, cuts[1:]):
            k = max(1, int(math.ceil((b - a) / (span / count) - 1e-9)))
            layers += [(a + (b - a) * i / k, a + (b - a) * (i + 1) / k) for i in range(k)]
        got = []
        for a, b in layers:
            loops = None
            for at in (0.5, 0.4, 0.6, 0.27, 0.73):                      # the middle of the layer, or as near it as the solid can be cut
                if self.late(): raise RuntimeError("out of time")
                loops = self.section_loops(S, d, u, v, a + (b - a) * at)
                if loops: break
            got.append(loops)
        clean = [i for i, g in enumerate(got) if g]
        if len(clean) < 0.8 * len(got):
            dbg("step:   layers along %s: only %d of %d cut cleanly" % ([round(x, 4) for x in d], len(clean), len(got)))
            return None, None
        for i in range(len(got)):                                       # a layer that could not be cut takes its neighbour's outline
            if not got[i]: got[i] = got[min(clean, key=lambda j: abs(j - i))]
        groups = []
        for (a, b), loops in zip(layers, got):
            if groups and self.same_outlines(groups[-1][2], loops): groups[-1][1] = b
            else: groups.append([a, b, loops])
        # one pad a group: every outline of the level in its sketch, as the cut shows it - and where an
        # edge lies where the slice below has it, as that very edge (see LAYER_SAME)
        tol = max(2e-5 * S.BoundBox.DiagonalLength, 2e-3)
        same = max(2.0 * tol, self.LAYER_SAME)
        pads, below, last = [], None, None
        for a, b, loops in groups:
            here = []
            drawn = [g for g in (self.outline_as_cut(l, tol, below, here, same) for l in loops) if g]
            if not drawn: return None, None
            below = here
            edges = sorted(id(g) for loop in drawn for g in loop)
            if pads and edges == last:
                pads[-1]["len"] += b - a                   # the same outline as the slice below, edge for edge: one pad
                continue
            last = edges
            pads.append({"op": "loft", "pad": True, "layer": True, "ruled": True, "kind": "section", "dir": d, "len": b - a,
                         "sections": [((vmul(d, snap(a)), u, v), [("W", drawn)])]})
        node = pads[0] if len(pads) == 1 else {"op": "union", "kids": pads}
        sol = self.solid_of(node)
        if sol.isNull() or not sol.Solids or sol.Volume <= 0: return None, None
        # (the stack as it was joined here, for whoever builds these very slices next: joining 36 of them
        #  takes a minute, and TreeConverter's reference build would otherwise do it a second time)
        pads[0]["_stack"] = (tuple(id(k) for k in pads), sol)
        # the pads are prisms: the kernel's own volume of them is exact. The solid's is not, under free-form faces.
        diag = max(S.BoundBox.DiagonalLength, 1e-9)
        if fineness(S) > 2e-5:
            vb, cb, _ = mesh_measure(S, diag, 2e-4)
        else:
            vb, cb = S.Volume, shape_com(S)
        off = max(abs(sol.Volume - vb) / vb, shape_com(sol).distanceToPoint(cb) / (0.5 * diag))
        dbg("step:   layers along %s: %d layers in %d pads (%d sketches), apart by %.2e" % (
            [round(x, 4) for x in d], len(layers), len(pads), sketch_count(node), off))
        if os.environ.get("ARC_PARAM_DEBUG"):
            for k, (a, b, loops) in enumerate(groups):
                try:
                    net = sum(l["area"] * (1 if l["depth"] % 2 == 0 else -1) for l in loops)
                    dbg("step:     slice %d: %.4f .. %.4f, %d outlines, area %.2f, volume %.2f" % (k + 1, a, b, len(loops), net, net * (b - a)))
                except Exception as e: dbg("step:     slice %d: %s" % (k + 1, e))
        return node, off

    def by_layers(self, S):
        """A solid no feature and no loft says: sliced, and each slice extruded over its own layer (see the
        class comment). The direction that comes closest is taken; beyond LAYER_TOL the piece stays as it is."""
        if S.isNull() or len(S.Solids) != 1 or S.Volume <= 0: return None
        best = None
        for d in self.layer_axes(S):
            if self.late(): break
            try:
                node, off = self.layered(S, d)
            except Exception as e:
                dbg("step:   layers along %s: %s" % ([round(x, 4) for x in d], e)); continue
            if node is None: continue
            if best is None or off < best[0]: best = (off, node)
            if off <= 1e-2: break                      # (the direction the part was made in: no other will say it better)
        if best is None or best[0] > self.LAYER_TOL: return None
        return best[1]

    @classmethod
    def unsectioned(cls, n):
        """...and back again: those pieces as they were."""
        if "instead_of" in n: return n["instead_of"]
        for key in ("kids", "tools"):
            if key in n: n[key] = [cls.unsectioned(k) for k in n[key]]
        for key in ("base", "child"):
            k = n.get(key)
            if isinstance(k, dict) and "op" in k: n[key] = cls.unsectioned(k)
        return n

    def by_sections(self, S):
        """A solid that is none of the things above - a free-form one - is read by its sections: the
        outlines it has at a number of levels along an axis. Over each stretch where it keeps the same
        number of outlines, an outline that does not change is a Pad, and one that does is a Loft through
        sketches of it; a hole is the same, cut. An outline of lines and arcs is drawn as such, any other
        as one closed spline, so that the loft is one smooth face.

        First with a loft only between the two ends of each stretch: where the walls between them are flat
        or conical (a tapered or drafted part) that IS the solid, and it is taken as exact. Otherwise
        through every section, which comes close and no more: how close is measured here, and beyond
        SECTION_TOL the piece stays as it is."""
        if S.isNull() or len(S.Solids) != 1 or S.Volume <= 0: return None
        if len(S.Faces) > self.SECTION_FACES:
            # a machined part of hundreds of faces is not free-form: its outlines change at every step,
            # hole and boss, and a loft through them would say none of those
            dbg("step:   %d faces: not read by sections" % len(S.Faces)); return None
        best = None
        for d in self.section_axes(S):
            if self.late(): break
            try:
                plan = self.section_plan(S, d)
            except Exception as e:
                dbg("step:   sections along %s: %s" % ([round(x, 4) for x in d], e)); continue
            if not plan: continue
            for mode in ("exact", "smooth"):
                try:
                    node = self.section_features(plan, mode)
                    off = self.apart(self.solid_of(node), S, mode == "exact")
                except Exception as e:
                    dbg("step:   sections along %s, %s: %s" % ([round(x, 4) for x in d], mode, e)); continue
                dbg("step:   sections along %s, %s: %d stretches, %d sketches, apart by %.2e" % (
                    [round(x, 4) for x in d], mode, len(plan["runs"]), sketch_count(node), off))
                if mode == "exact" and off <= 1e-4: return node
                # (two sketches that say it to a part in a thousand are better than nine that say it a little closer)
                if (mode == "smooth" or off <= 1e-3) and (best is None or off < best[0]): best = (off, node)
                if best and best[0] <= 1e-3: break
            if best and best[0] <= 2e-3: break
        if best is None or best[0] > self.SECTION_TOL: return None
        def mark(n):
            if n["op"] == "loft" and not n.get("pad"): n["approx"] = True
            for k in self.children(n): mark(k)
        mark(best[1])
        return best[1]

    @staticmethod
    def apart(a, b, closely=False):
        """How far a reading by sections is from the piece it stands for, as one number: 1 % of the volume
        weighs as 2.5 % of the area, or as the centre of mass out by half a percent of the piece's size."""
        if a.isNull() or not a.Solids or a.Volume <= 0 or not a.isValid(): return float("inf")
        diag = max(b.BoundBox.DiagonalLength, 1e-9)
        def number(va, vb, sa, sb, ca, cb):
            return max(abs(va - vb) / vb, abs(sa - sb) / (2.5 * sb), ca.distanceToPoint(cb) / (0.5 * diag))
        off = number(a.Volume, b.Volume, a.Area, b.Area, shape_com(a), shape_com(b))
        free = fineness(a, b) > 2e-5
        if off <= 1e-4 or (off > 5e-2 and not free) or abs(a.Area - b.Area) > 0.2 * b.Area: return off
        # The kernel's volume of a solid under free-form faces can be whole percents out (its area is not).
        # Where its measures say "not the same", both solids are measured on a mesh instead, alike for
        # both - a coarse one, and a fine one only to tell whether they really are the same.
        for fine in ((2e-4,) if free else (2e-4, 2e-5)):
            ma, mb = mesh_measure(a, diag, fine), mesh_measure(b, diag, fine)
            off = number(ma[0], mb[0], ma[2], mb[2], ma[1], mb[1])
            if not closely or off > 2e-3: break
        return off

    @staticmethod
    def section_axes(S):
        """Directions to take sections along: the normal of the solid's largest flat faces (ends a loft
        can start and stop on), then its axes of inertia, the long way first, then X, Y, Z."""
        cands = []
        flats = sorted((f for f in S.Faces if type(f.Surface).__name__ == "Plane"), key=lambda f: -f.Area)
        for f in flats[:2]:
            if f.Area > 0.05 * S.Area: cands.append(_v3(f.Surface.Axis))
        try:
            pp = S.PrincipalProperties
            trio = sorted(zip(pp["Moments"], (pp["FirstAxisOfInertia"], pp["SecondAxisOfInertia"], pp["ThirdAxisOfInertia"])), key=lambda t: t[0])
            cands += [_v3(a) for _, a in trio]
        except Exception as e:
            dbg("step:   no axes of inertia: %s" % e)
        cands += [[0.0, 0.0, 1.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
        out = []
        for c in cands:
            if vlen(c) < 1e-9: continue
            c = canon_dir(c)
            for i in range(3):
                if abs(c[i]) > 1.0 - 1e-6: c = [1.0 if k == i else 0.0 for k in range(3)]
            if not any(abs(vdot(c, o)) > 1.0 - 1e-6 for o in out): out.append(c)
        return out[:3]

    @staticmethod
    def inside(p, poly):
        x, y = p
        hit = False
        for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
            if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0): hit = not hit
        return hit

    def section_loops(self, S, d, u, v, t):
        """The outlines of the solid at level t along d: [{wire, pts (in the plane, counter-clockwise),
        area, len, c (centre), depth (0 an outline, 1 a hole in it, 2 an island in that ...)}], or None
        where the solid cannot be cut cleanly."""
        try: wires = S.slice(V(*d), t)
        except Exception: return None
        o = vmul(d, t)
        out = []
        for w in wires:
            try:
                if not w.isClosed() or w.Length < 1e-7: return None
                raw = w.discretize(Number=181)
                face = Part.Face(w)
            except Exception:
                return None
            pts = [(vdot(r, u), vdot(r, v)) for r in ([p.x - o[0], p.y - o[1], p.z - o[2]] for p in raw)]
            if pdist(pts[0], pts[-1]) < 1e-7: pts.pop()
            if len(pts) < 8 or face.Area <= 0: return None
            if sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1])) < 0: pts.reverse()
            c = face.CenterOfMass
            rel = [c.x - o[0], c.y - o[1], c.z - o[2]]
            out.append({"wire": w, "pts": pts, "area": face.Area, "len": w.Length, "c": (vdot(rel, u), vdot(rel, v)), "o": o, "u": u, "v": v})
        for l in out:
            l["depth"] = sum(1 for m in out if m is not l and self.inside(l["pts"][0], m["pts"]))
        return out

    def section_plan(self, S, d):
        """The solid as stretches along d over which it keeps the same outlines, each outline followed
        from section to section: {d, u, v, runs: [(from, to, [track])]}, a track being {depth, loops,
        levels} - the level each section's sketch goes on."""
        u, v = TreeConverter.plane_axes(d)
        ts = [p.x * d[0] + p.y * d[1] + p.z * d[2] for p in S.tessellate(max(2e-4 * S.BoundBox.DiagonalLength, 1e-4))[0]]
        t0, t1 = min(ts), max(ts)
        span = t1 - t0
        if span < 1e-6: return None
        seen = {}
        def at(t):
            k = round(t, 9)
            if k not in seen:
                if self.late(): raise RuntimeError("out of time")
                seen[k] = self.section_loops(S, d, u, v, t)
            return seen[k]
        def sig(t):
            loops = at(t)
            return tuple(sorted(l["depth"] for l in loops)) if loops else None
        N = 24
        good = [(t, s) for t, s in ((t, sig(t)) for t in (t0 + span * (i + 0.5) / N for i in range(N))) if s]
        if len(good) < N - N // 4:
            dbg("step:   sections: only %d of %d levels cut cleanly" % (len(good), N)); return None
        def near(level, inward, h, want):
            # the outlines right at the end of a stretch: as close to it as the solid can still be cut
            for f in (1e-6, 1e-5, 1e-4, 1e-3):
                loops = at(level + inward * min(f * span, 0.05 * h))
                if loops and tuple(sorted(l["depth"] for l in loops)) == want: return loops
            return None
        def changes(a, sa, b, sb, depth):
            # the levels between a and b at which the outlines change in number, found by halving
            if sa == sb: return []
            if depth >= 20: return [0.5 * (a + b)]
            m = 0.5 * (a + b)
            sm = sig(m)
            if not sm: return [m]
            return changes(a, sa, m, sm, depth + 1) + changes(m, sm, b, sb, depth + 1)
        marks = [t0]
        for (a, sa), (b, sb) in zip(good, good[1:]): marks += changes(a, sa, b, sb, 0)
        marks.append(t1)
        # where the solid has a flat face square to the axis, that face IS the level (halving only comes close)
        flats = [vdot(_v3(f.CenterOfMass), d) for f in S.Faces
                 if type(f.Surface).__name__ == "Plane" and abs(abs(vdot(_v3(f.Surface.Axis), d)) - 1.0) < 1e-9]
        if flats:
            marks = [min(flats, key=lambda z: abs(z - m)) if min(abs(z - m) for z in flats) < 2e-3 * span else m for m in marks]
        if len(marks) > 10:
            dbg("step:   sections: the outlines change %d times along this axis" % (len(marks) - 2)); return None
        runs = []
        for a, b in zip(marks, marks[1:]):
            h = b - a
            if h < 2e-5 * span: continue
            want = sig(0.5 * (a + b))
            K = 3 if h < 0.04 * span else 5 if h < 0.15 * span else self.STATIONS
            stations = []
            for j in range(K):
                # the first and last sketch go on the ends of the stretch themselves
                if j == 0: level, loops = a, want and near(a, 1.0, h, want)
                elif j == K - 1: level, loops = b, want and near(b, -1.0, h, want)
                else:
                    level = a + h * (1.0 - math.cos(math.pi * j / (K - 1))) / 2.0
                    loops = want and at(level)
                    if loops and tuple(sorted(l["depth"] for l in loops)) != want: loops = None
                if not loops:
                    dbg("step:   sections: no clean outline at %.5f (stretch %.5f..%.5f)" % (level, a, b)); return None
                stations.append((level, loops))
            tracks = [{"depth": l["depth"], "loops": [l], "levels": [stations[0][0]]} for l in stations[0][1]]
            for level, loops in stations[1:]:
                free = list(loops)
                for tr in tracks:
                    same = [l for l in free if l["depth"] == tr["depth"]]
                    if not same: return None
                    l = min(same, key=lambda l: pdist(l["c"], tr["loops"][-1]["c"]))
                    free.remove(l)
                    tr["loops"].append(l); tr["levels"].append(level)
            runs.append((a, b, tracks))
        return {"d": d, "u": u, "v": v, "runs": runs} if runs else None

    def section_features(self, plan, mode):
        """The stretches of a section_plan as features: what is material is joined, a hole in it cut."""
        d, u, v = plan["d"], plan["u"], plan["v"]
        runs = []
        for a, b, tracks in plan["runs"]:
            node = None
            for depth in sorted(set(t["depth"] for t in tracks)):
                feats = [self.track_feature(t, d, u, v, mode) for t in tracks if t["depth"] == depth]
                if depth % 2 == 0:
                    kids = ([node] if node else []) + feats
                    node = kids[0] if len(kids) == 1 else {"op": "union", "kids": kids}
                elif node is None: raise RuntimeError("a hole with nothing round it")
                else: node = {"op": "cut", "base": node, "tools": feats}
            runs.append(node)
        return runs[0] if len(runs) == 1 else {"op": "union", "kids": runs}

    def track_feature(self, tr, d, u, v, mode):
        """One outline followed along d, as a feature: a Pad where it stays the same; else a Loft, between
        its two ends only ("exact") or through every section ("smooth")."""
        loops, levels = tr["loops"], tr["levels"]
        a, b = levels[0], levels[-1]
        size = max(math.sqrt(l["area"]) for l in loops)
        if "exact" not in tr:
            tr["exact"] = [self.loop_segs(l) for l in loops]
            first, start = loops[0], self.resample(loops[0]["pts"], loops[0]["c"], 16)
            def unchanged(l):
                if abs(l["area"] - first["area"]) > 1e-7 * first["area"] or abs(l["len"] - first["len"]) > 1e-7 * first["len"]: return False
                if pdist(l["c"], first["c"]) > 1e-6 * size: return False
                here = self.resample(l["pts"], l["c"], 16)            # (a twisted bar keeps its area, length and centre)
                return bool(start and here) and all(pdist(p, q) <= 2e-3 * size for p, q in zip(start, here))
            tr["same"] = all(unchanged(l) for l in loops[1:])
            tr["M"] = None
        exact = tr["exact"]
        def frame(i): return (vmul(d, snap(levels[i])), u, v)
        def spline(i):
            if tr["M"] is None: tr["M"] = self.spline_count(loops, size)
            return [("S", self.loop_points(loops[i], tr["M"]))]
        if tr["same"]:
            mid = len(loops) // 2
            if exact[mid]: return {"op": "extrude", "frame": frame(0), "segs": exact[mid], "dir": d, "len": b - a, "kind": "prism"}
            return {"op": "loft", "sections": [(frame(0), spline(mid))], "ruled": True, "pad": True, "dir": d, "len": b - a, "kind": "section"}
        picks = [0, len(loops) - 1] if mode == "exact" else list(range(len(loops)))
        alike = all(exact[i] for i in picks) and len(set(len(exact[i]) for i in picks)) == 1
        return {"op": "loft", "sections": [(frame(i), exact[i] if alike else spline(i)) for i in picks], "ruled": mode == "exact", "kind": "section"}

    def loop_segs(self, l):
        """The outline as lines, arcs and circles, if that is what it is made of (else None)."""
        try:
            segs = self.edges_to_segs(l["wire"].Edges, l["o"], l["u"], l["v"])
            return segs if segs and len(chain_loops(segs)) == 1 else None
        except Exception:
            return None

    @staticmethod
    def resample(pts, c, M):
        """M points evenly along a closed outline, beginning where it crosses the line from its centre
        out along +u (the furthest such crossing): the same place on every section of a loft, so that
        the loft does not twist."""
        n = len(pts)
        best = other = None
        for i in range(n):
            p, q = pts[i], pts[(i + 1) % n]
            if p[1] == q[1] or (p[1] - c[1]) * (q[1] - c[1]) > 0: continue
            x = p[0] + (c[1] - p[1]) / (q[1] - p[1]) * (q[0] - p[0])
            if x > c[0] and (best is None or x > best[0]): best = (x, i)
            if other is None or x > other[0]: other = (x, i)
        # (the centre of a thin curved strip, or of a C, lies outside it: every crossing is on one side.
        #  The furthest one is still the same place on every section.)
        if best is None: best = other
        if best is None: return None
        start = (best[0], c[1])
        ring = [start] + [pts[(best[1] + 1 + k) % n] for k in range(n)] + [start]
        lens = [0.0]
        for p, q in zip(ring, ring[1:]): lens.append(lens[-1] + pdist(p, q))
        out, j = [], 0
        for k in range(M):
            s = lens[-1] * k / M
            while j + 2 < len(lens) and lens[j + 1] < s: j += 1
            seg = lens[j + 1] - lens[j]
            f = (s - lens[j]) / seg if seg > 1e-15 else 0.0
            out.append((ring[j][0] + f * (ring[j + 1][0] - ring[j][0]), ring[j][1] + f * (ring[j + 1][1] - ring[j][1])))
        return out

    def loop_points(self, l, M):
        """M points of an outline for its spline: evenly round it from the common start, each on the
        outline itself."""
        key = "M%d" % M
        if key not in l:
            pts = self.resample(l["pts"], l["c"], M)
            if pts is None: raise RuntimeError("an outline with no start")
            o, u, v, w = l["o"], l["u"], l["v"], l["wire"]
            out = []
            for x, y in pts:
                p = V(o[0] + u[0] * x + v[0] * y, o[1] + u[1] * x + v[1] * y, o[2] + u[2] * x + v[2] * y)
                try: p = w.distToShape(Part.Vertex(p))[1][0][0]
                except Exception: pass
                r = [p.x - o[0], p.y - o[1], p.z - o[2]]
                out.append((vdot(r, u), vdot(r, v)))
            l[key] = out
        return l[key]

    def spline_count(self, loops, size):
        """How many points the spline of this outline takes to stay within a five-thousandth of its size
        of it (tried on the first, the middle and the last section)."""
        tol = max(2e-4 * size, 1e-4)
        for M in (12, 18, 24, 36, 48):
            fits = True
            for l in (loops[0], loops[len(loops) // 2], loops[-1]):
                c = Part.BSplineCurve()
                c.interpolate(Points=[V(p[0], p[1], 0) for p in self.loop_points(l, M)], PeriodicFlag=True)
                e = c.toShape()
                if any(e.distToShape(Part.Vertex(V(p[0], p[1], 0)))[0] > tol for p in l["pts"][::6]):
                    fits = False; break
            if fits: return M
        return 72

    @staticmethod
    def section_wire(frame, segs):
        """A section as a wire in space, for working a reading out before any sketch is drawn."""
        o, u, v = frame
        n = vcross(u, v)
        if segs[0][0] == "S":
            c = Part.BSplineCurve()
            c.interpolate(Points=[V(p[0], p[1], 0) for p in segs[0][1]], PeriodicFlag=True)
            w = Part.Wire([c.toShape()])
        else:
            edges = []
            for g in segs:
                if g[0] == "L": edges.append(Part.LineSegment(V(g[1][0], g[1][1], 0), V(g[2][0], g[2][1], 0)).toShape())
                elif g[0] == "A": edges.append(Part.ArcOfCircle(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]), g[3], g[4]).toShape())
                else: edges.append(Part.Circle(V(g[1][0], g[1][1], 0), V(0, 0, 1), g[2]).toShape())
            w = Part.Wire(Part.__sortEdges__(edges))
        w.Placement = App.Placement(App.Matrix(u[0], v[0], n[0], o[0], u[1], v[1], n[1], o[1], u[2], v[2], n[2], o[2], 0, 0, 0, 1))
        return w

    def core_of(self, voids, d, p0):
        """A turned part can have something turned INSIDE it that its cuts stop at: the valleys between the
        feet of a bottle are cut into its outside, and the floor behind them is whole all the way round.
        Read as one body with cuts, each cut would have to follow that floor - no cutter does. Read as it
        was made, it is simple: the body, the cuts right through, and the floor put back afterwards.

        The fields of the turned outline that no cut reaches anywhere round the axis are that inner
        part. -> (it as a feature, it as a solid), or None when there is no such part."""
        info = getattr(self, "_turned", None)
        if not info or len(info["fields"]) < 2 or not voids: return None
        u = info["u"]
        n = vcross(u, d)
        # where the cuts are, seen in the plane of the outline: every point of them, turned into that plane
        w = vcross(d, u)
        shadow = []
        for q in voids:
            pts = q.tessellate(max(0.02 * q.BoundBox.DiagonalLength, 1e-3))[0]
            mid = q.CenterOfMass
            for pt in pts[::max(1, len(pts) // 80)]:
                pt = pt + (mid - pt) * 0.3                              # a point INSIDE the cut: one on its surface may lie on the field next door
                try:
                    if not q.isInside(pt, 1e-7, False): continue
                except Exception:
                    continue
                rel = vsub(_v3(pt), p0)
                shadow.append(V(math.hypot(vdot(rel, u), vdot(rel, w)), vdot(rel, d), 0.0))
        whole, reached = [], []
        for f in info["fields"]:
            box = f.BoundBox
            hits = 0
            for pt in shadow:
                if pt.x < box.XMin or pt.x > box.XMax or pt.y < box.YMin or pt.y > box.YMax: continue
                try:
                    if f.isInside(pt, 1e-6, False): hits += 1
                except Exception:
                    hits += 1
                if hits >= 3: break
            (reached if hits >= 3 else whole).append(f)
        if not whole or not reached: return None
        profile = whole[0] if len(whole) == 1 else whole[0].fuse(whole[1:])
        try: profile = profile.removeSplitter()
        except Exception: pass
        segs = []
        for fc in profile.Faces:
            for wr in fc.Wires: segs += self.edges_to_segs(wr.Edges, [0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0])
        sec = profile.copy()
        sec.Placement = App.Placement(App.Matrix(u[0], d[0], n[0], p0[0], u[1], d[1], n[1], p0[1], u[2], d[2], n[2], p0[2], 0, 0, 0, 1))
        turned = [fc.revolve(V(*p0), V(*d), 360.0) for fc in sec.Faces]
        solid = turned[0] if len(turned) == 1 else turned[0].fuse(turned[1:])
        if solid.isNull() or not solid.Solids or not solid.isValid(): return None
        segs = without_cracks(segs)[0]                  # (the body's own outline has counted them)
        dbg("step:   %d of the outline's %d fields are whole all the way round: an inner part of volume %.3f, put back after the cuts" % (
            len(whole), len(info["fields"]), solid.Volume))
        ir = {"op": "revolve", "frame": (p0, u, d), "segs": segs, "base": p0, "axis": d, "angle": 360.0, "kind": "turned", "intent": "revolve",
              "fit": True}
        return (self.as_frustum(ir) or self.as_steps(ir) or ir), solid

    def pieces_of(self, n, body=None, body_of=None):
        """The solids of a feature that repeats, one by one, not joined."""
        if n["op"] != "polar": return [self.solid_of(n, body, body_of)]
        p0, d = n["axis"]
        out = []
        for i in range(int(n["count"])):
            for k in n["kids"]:
                c = self.solid_of(k, body, body_of).copy()
                if i: c.rotate(V(*p0), V(*d), i * n["step"])
                out.append(c)
        return out

    def turned_body(self, S, d, p0):
        self._turned = None
        """The turned body of a solid about the axis d through p0: (its solid, its profile as a feature,
        the profile as a face in a plane through the axis, the direction that plane runs out from the
        axis) - from the solid's own surfaces of revolution, or failing that from the outline that most
        slices through its axis have in common."""
        for way in (self.body_from_surfaces, self.body_from_slices):
            try:
                got = way(S, d, p0)
                if got: return got
            except Exception as e:
                dbg("step:   turned body: %s failed: %s" % (way.__name__, e))
        return None

    def body_from_slices(self, S, d, p0, slices=16):
        """The turned body as the outline several slices through the axis share - the fullest such one: a
        cut makes a slice smaller, and every slice through an addition is a different one."""
        u = TreeConverter.perp(d)
        w = vcross(d, u)
        bb = S.BoundBox
        size = bb.DiagonalLength * 2 + 10
        c = [bb.Center.x, bb.Center.y, bb.Center.z]
        pc = vadd(p0, vmul(d, vdot(vsub(c, p0), d)))        # the point of the axis level with the part
        seen = []
        for k in range(slices):
            a = 0.3711 + k * 2.39996323                     # golden-angle steps: no two slices meet a pattern alike
            x = vadd(vmul(u, math.cos(a)), vmul(w, math.sin(a)))
            try:
                sec = S.common(self.cutting_plane(pc, x, d, vcross(x, d), 0.0, size, -size, size))
            except Exception:
                continue
            if sec.Faces: seen.append((sec.Area, len(sec.Edges), x, sec))
        if len(seen) < 4: return None
        groups = []
        for sl in seen:
            for g in groups:
                if g[0][1] == sl[1] and abs(g[0][0] - sl[0]) <= 1e-6 * max(g[0][0], 1e-9):
                    g.append(sl); break
            else:
                groups.append([sl])
        shared = [g for g in groups if len(g) >= 3] or [g for g in groups if len(g) >= 2]
        if not shared: return None
        area, _, x, sec = max(shared, key=lambda g: g[0][0])[0]
        segs = []
        for fc in sec.Faces:
            for wr in fc.Wires: segs += self.edges_to_segs(wr.Edges, p0, x, d)
        turned = [fc.revolve(V(*p0), V(*d), 360.0) for fc in sec.Faces]
        body = turned[0] if len(turned) == 1 else turned[0].fuse(turned[1:])
        if body.isNull() or not body.Solids or not body.isValid(): return None
        dbg("step:   turned body: the outline %d of %d slices share, volume %.3f" % (len(max(shared, key=lambda g: g[0][0])), len(seen), body.Volume))
        ir = {"op": "revolve", "frame": (p0, u, d), "segs": segs, "base": p0, "axis": d, "angle": 360.0, "kind": "turned", "intent": "revolve",
              "fit": True}
        return body, (self.as_frustum(ir) or self.as_steps(ir) or ir), sec, x

    @staticmethod
    def run_on(edges):
        """A surface of revolution the solid shows only part of - a floor behind cuts, seen only where a
        cut lays it bare - runs on inside the solid all the same. Its line in the outline is run on, from
        an end that stops in mid-air, to the next line it meets: only then does it part what lies on its
        two sides."""
        out = list(edges)
        try:
            size = Part.makeCompound(edges).BoundBox.DiagonalLength + 1.0
            for i, e in enumerate(edges):
                if type(e.Curve).__name__ not in ("Line", "LineSegment") or len(e.Vertexes) != 2: continue
                others = Part.makeCompound(edges[:i] + edges[i + 1:])
                p, q = e.Vertexes[0].Point, e.Vertexes[-1].Point
                for end, back in ((q, p), (p, q)):
                    if others.distToShape(Part.Vertex(end))[0] < 1e-6: continue          # it ends on another line: nothing to do
                    way = end - back
                    way.normalize()
                    ray = Part.LineSegment(end + way * 1e-6, end + way * size).toShape()
                    dist, pairs, _ = ray.distToShape(others)
                    if dist > 1e-6 or not pairs: continue                                # nothing ahead of it
                    hit = min((pr[0] for pr in pairs), key=lambda pt: pt.distanceToPoint(end))
                    if hit.distanceToPoint(end) > 1e-6: out.append(Part.LineSegment(end, hit).toShape())
        except Exception as e:
            dbg("step:   lines not run on: %s" % e)
            return list(edges)
        if len(out) > len(edges): dbg("step:   turned body: %d lines run on to the next line" % (len(out) - len(edges)))
        return out

    def body_from_surfaces(self, S, d, p0, slices=14):
        """The turned body of a solid about the axis d through p0, drawn from its own surfaces.

        The outline is drawn from the solid's own surfaces of revolution: each such face gives the line
        or arc it has in a plane through the axis, however much a slot or a hole has taken out of it
        round the axis. Those lines divide the plane into fields, and a field belongs to the body if
        the solid has material in it anywhere round the axis - which a handful of slices through the
        axis are enough to tell, since a field is either wholly body or wholly not."""
        edges, u, w = self.outline_of(S, d, p0)
        if len(edges) < 3: return None
        return self.body_from_outline(S, d, p0, edges, u, slices)

    def outline_of(self, S, d, p0):
        """The lines and arcs that a solid's surfaces of revolution about the axis d through p0 have in a
        plane through that axis - as edges in the plane z = 0: x out from the axis, y along it."""
        u = TreeConverter.perp(d)
        w = vcross(d, u)
        def rt(p):
            rel = vsub(_v3(p), p0)
            return (math.hypot(vdot(rel, u), vdot(rel, w)), vdot(rel, d))
        lines, arcs = {}, []
        for f in S.Faces:
            i = self.describe(f)
            if i[0] == "other" or not self.fits_revolve(i, d, p0): continue
            pts = []
            for e in f.Edges:
                try: pts += [rt(q) for q in e.discretize(Number=9)]
                except Exception: pts += [rt(vx.Point) for vx in e.Vertexes]
            if len(pts) < 2: continue
            def on_axis(t):
                """Does the face reach the axis at the level t? (It has no edge there to say so.)"""
                try: return f.isInside(V(*vadd(p0, vmul(d, t))), 1e-6, True)
                except Exception: return False
            if i[0] == "plane" and on_axis(pts[0][1]): pts.append((0.0, pts[0][1]))
            if i[0] == "sphere":
                tc = rt(f.Surface.Center)[1]
                for pole in (tc - f.Surface.Radius, tc + f.Surface.Radius):
                    if on_axis(pole): pts.append((0.0, pole))
            if i[0] in ("plane", "cyl", "cone"):
                if i[0] == "plane": lo, hi = min(pts), max(pts)                               # level: runs along r
                else: lo, hi = min(pts, key=lambda q: q[1]), max(pts, key=lambda q: q[1])     # runs along the axis
                if pdist(lo, hi) < 1e-6: continue
                ln = pdist(lo, hi)
                dr, dt = (hi[0] - lo[0]) / ln, (hi[1] - lo[1]) / ln
                off = lo[0] * dt - lo[1] * dr                                                 # which line it lies on
                key = (round(dr, 6), round(dt, 6), round(off, 4))
                a0, a1 = lo[0] * dr + lo[1] * dt, hi[0] * dr + hi[1] * dt
                if key in lines: lines[key][2], lines[key][3] = min(lines[key][2], a0), max(lines[key][3], a1)
                else: lines[key] = [(dr, dt), off, a0, a1]
            else:
                sf = f.Surface
                c = rt(sf.Center)
                cen = (sf.MajorRadius, c[1]) if i[0] == "torus" else (0.0, c[1])
                rad = sf.MinorRadius if i[0] == "torus" else sf.Radius
                ang = sorted(math.atan2(q[1] - cen[1], q[0] - cen[0]) % (2 * math.pi) for q in pts)
                gaps = [(ang[(k + 1) % len(ang)] - ang[k]) % (2 * math.pi) for k in range(len(ang))]
                k = max(range(len(ang)), key=lambda k: gaps[k])                               # the arc is everything but the widest gap
                a0, a1 = ang[(k + 1) % len(ang)], ang[k]
                if a1 <= a0: a1 += 2 * math.pi
                if a1 - a0 > 1e-6: arcs.append((cen, rad, a0, a1))
        edges = []
        for (dr, dt), off, a0, a1 in lines.values():
            if a1 - a0 < 1e-6: continue
            nr, nt = dt, -dr                                                                  # the point of the line nearest the origin is off * (nr, nt)
            edges.append(Part.LineSegment(V(off * nr + a0 * dr, off * nt + a0 * dt, 0), V(off * nr + a1 * dr, off * nt + a1 * dt, 0)).toShape())
        for cen, rad, a0, a1 in arcs:
            edges.append(Part.ArcOfCircle(Part.Circle(V(cen[0], cen[1], 0), V(0, 0, 1), rad), a0, a1).toShape())
        return edges, u, w

    def body_from_outline(self, S, d, p0, edges, u, slices):
        w = vcross(d, u)
        edges = self.run_on(edges)
        box = Part.makeCompound(edges).BoundBox
        pad = 0.1 * box.DiagonalLength + 1.0
        sheet = Part.makePlane(box.XMax + pad, box.YLength + 2 * pad, V(0.0, box.YMin - pad, 0.0))
        fields = [f for f in sheet.generalFuse(edges, 1e-5)[0].Faces if f.Area > 1e-9]
        if len(fields) < 2:
            dbg("step:   turned body: %d lines and arcs do not close an outline" % len(edges)); return None
        # slices of the solid through its axis, laid into the same plane
        size = S.BoundBox.DiagonalLength * 2 + 10
        centre = [S.BoundBox.Center.x, S.BoundBox.Center.y, S.BoundBox.Center.z]
        pc = vadd(p0, vmul(d, vdot(vsub(centre, p0), d)))   # the point of the axis level with the part
        cuts = []
        for k in range(slices):
            a = 0.3711 + k * 2.39996323                     # golden-angle steps: no two slices meet a pattern alike
            x = vadd(vmul(u, math.cos(a)), vmul(w, math.sin(a)))
            n = vcross(x, d)
            try:
                sec = S.common(self.cutting_plane(pc, x, d, n, 0.0, size, -size, size))
                if not sec.Faces: continue
                sec.Placement = App.Placement(App.Matrix(x[0], d[0], n[0], p0[0], x[1], d[1], n[1], p0[1], x[2], d[2], n[2], p0[2], 0, 0, 0, 1)).inverse()
                cuts.append(sec)
            except Exception:
                continue
        if len(cuts) < 4:
            dbg("step:   turned body: only %d slices through the axis" % len(cuts)); return None
        def material(field):
            pts, tris = field.tessellate(max(0.02 * math.sqrt(field.Area), 1e-3))
            inner = sorted(tris, key=lambda t: -((pts[t[1]] - pts[t[0]]).cross(pts[t[2]] - pts[t[0]])).Length)[:8]
            for t in inner:
                c = (pts[t[0]] + pts[t[1]] + pts[t[2]]) * (1.0 / 3.0)
                for sec in cuts:
                    if any(fc.isInside(c, 1e-7, False) for fc in sec.Faces): return True
            return False
        mine = [f for f in fields if material(f)]
        self._turned = {"fields": mine, "u": u}
        if not mine or len(mine) == len(fields):
            dbg("step:   turned body: %d of %d fields hold material" % (len(mine), len(fields))); return None
        profile = mine[0] if len(mine) == 1 else mine[0].fuse(mine[1:])
        try: profile = profile.removeSplitter()
        except Exception: pass
        segs = []
        for fc in profile.Faces:
            for wr in fc.Wires: segs += self.edges_to_segs(wr.Edges, [0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0])
        n = vcross(u, d)
        sec = profile.copy()
        sec.Placement = App.Placement(App.Matrix(u[0], d[0], n[0], p0[0], u[1], d[1], n[1], p0[1], u[2], d[2], n[2], p0[2], 0, 0, 0, 1))
        turned = [fc.revolve(V(*p0), V(*d), 360.0) for fc in sec.Faces]
        body = turned[0] if len(turned) == 1 else turned[0].fuse(turned[1:])
        if body.isNull() or not body.Solids or not body.isValid():
            dbg("step:   turned body: the outline does not turn into a solid"); return None
        dbg("step:   turned body: %d lines and arcs, %d fields, %d of them body, volume %.3f" % (len(edges), len(fields), len(mine), body.Volume))
        segs, cracks, crack_area = without_cracks(segs)
        if cracks: dbg("step:   turned body: %d cracks in it (faces lying on each other, %.1f mm2 of them) are closed" % (cracks, crack_area))
        ir = {"op": "revolve", "frame": (p0, u, d), "segs": segs, "base": p0, "axis": d, "angle": 360.0, "kind": "turned", "intent": "revolve",
              "fit": True}
        if cracks: ir["cracks"] = (cracks, crack_area)
        return body, (self.as_frustum(ir) or self.as_steps(ir) or ir), sec, u

    def through_cut(self, piece, S, small):
        """A cut whose sides run straight along one direction but whose ends follow the surfaces it
        breaks through - a slot through a dome, a hole through a cone: its cross-section, extruded over
        its whole length. Kept only if that covers the cut and takes nothing else out of the solid
        (the extra length lies outside the part)."""
        pf = piece.Faces
        infos = [self.describe(f) for f in pf]
        bb = piece.BoundBox
        size = bb.DiagonalLength * 2 + 10
        c = [bb.Center.x, bb.Center.y, bb.Center.z]
        # The directions its sides can run along: the axis of a rounded side (a slot end, a hole wall),
        # or the line two flat sides have in common. The ends count for nothing here - they are patches
        # of the surfaces the cut breaks through, and may well be most of the piece.
        ways, flats = [], []
        for area, k in sorted(((f.Area, k) for k, f in enumerate(pf)), reverse=True):
            if infos[k][0] == "cyl": ways.append(canon_dir(infos[k][1]))
            elif infos[k][0] == "plane": flats.append(infos[k][1])
        for a in range(len(flats)):
            for b in range(a + 1, len(flats)):
                x = vcross(flats[a], flats[b])
                if vlen(x) > 1e-6: ways.append(canon_dir(x))
        ways += [d for share, kind, d, p0 in self.readings(pf, infos)[:3]]
        tried = []
        for d in ways:
            if len(tried) >= 4: break
            if any(vlen(vcross(d, q)) < 1e-6 for q in tried): continue
            tried.append(d)
            try:
                # how far the piece reaches along d: its tight box, turned so that d stands upright
                q = piece.copy()
                q.Placement = App.Placement(V(0, 0, 0), App.Rotation(V(*d), V(0, 0, 1)))
                box = q.optimalBoundingBox(False, False)
                t0, t1 = box.ZMin - 1e-4, box.ZMax + 1e-4
                u, v = TreeConverter.plane_axes(d)
                flat = vsub(c, vmul(d, vdot(c, d)))
                sec = None
                for f in (0.5, 0.3, 0.7):                       # the fullest of three cross-sections
                    tm = t0 + f * (t1 - t0)
                    s = piece.common(self.cutting_plane(vadd(flat, vmul(d, tm)), u, v, d, -size, size, -size, size))
                    if s.Faces and (sec is None or s.Area > sec[0].Area * (1 + 1e-9)): sec = (s, tm)
                if sec is None: continue
                sec, tm = sec
                dv = V(*d)
                prisms = [fc.translated(dv * (t0 - tm)).extrude(dv * (t1 - t0)) for fc in sec.Faces]
                tool = prisms[0] if len(prisms) == 1 else prisms[0].fuse(prisms[1:])
                slack = max(small, 1e-6 * tool.Volume)
                if piece.cut(tool).Volume > slack: continue     # the piece is not a straight cut this way
                if tool.common(S).Volume > slack: continue      # carried through, it would take more than the piece
                edges = sec.Edges
                if len(sec.Faces) == 1 and len(edges) == 1 and type(edges[0].Curve).__name__ == "Circle":
                    cc = _v3(edges[0].Curve.Center)
                    return {"op": "frustum", "o": vadd(cc, vmul(d, t0 - vdot(cc, d))), "d": d, "h": t1 - t0,
                            "r0": edges[0].Curve.Radius, "r1": edges[0].Curve.Radius, "u": u, "v": v}
                o = vmul(d, t0)
                segs = []
                for fc in sec.Faces:
                    for wr in fc.Wires: segs += self.edges_to_segs(wr.Edges, o, u, v)
                return {"op": "extrude", "frame": (o, u, v), "segs": segs, "dir": d, "len": t1 - t0, "kind": "prism", "fit": True}
            except Exception as e:
                dbg("step: through_cut failed:", e)
        return None

    def cutters(self, piece, S, small, axis=None, body=None):
        """A cut that no ONE straight cutter made: a slot let into a body and a tapered channel running out
        of it leave missing material that the body may even have broken into several pieces. It is taken
        apart cutter by cutter. A cutter is read from the cross-sections of what is missing, along a
        direction - where they stay the same, that section carried straight through (a Pad's worth);
        where they are polygons whose corners move evenly, the two ends of that movement joined by flat
        sides (a Loft between two sketches). It runs as far as it may: past the piece wherever nothing
        of the solid is in its way, so that it ends beyond the skin and not on it, and up to one of the
        piece's own end faces where something is.

        A cutter is taken only if it removes NOTHING of the solid itself, so what is read is exact:
        the cutters together are the piece, plus room the solid never had anything in.
        `piece` may be several solids (the fragments of one cut). -> [features], or None when the
        cutters do not account for all of it."""
        bb = piece.BoundBox
        size = bb.DiagonalLength * 2 + 10
        c = [bb.Center.x, bb.Center.y, bb.Center.z]
        infos = [self.describe(f) for f in piece.Faces]
        ways = []
        if axis is not None:                           # out from the axis of the part, through the piece
            p0, d = axis
            rel = vsub(_v3(shape_com(piece)), p0)
            out = vsub(rel, vmul(d, vdot(rel, d)))
            if vlen(out) > 1e-6: ways.append(canon_dir(out))
        flats = [i[1] for f, i in sorted(zip(piece.Faces, infos), key=lambda t: -t[0].Area) if i[0] == "plane"][:6]
        # ...or exactly along its own flat sides: the line two of them have in common, the normal of an end face
        for i in range(len(flats)):
            for j in range(i + 1, len(flats)):
                x = vcross(flats[i], flats[j])
                if vlen(x) > 1e-6: ways.append(canon_dir(x))
        if axis is not None: ways.append(canon_dir(axis[1]))
        dirs = []
        for w in ways:
            near_one = [q for q in dirs if vlen(vcross(w, q)) < 1e-3]
            if not near_one: dirs.append(w)
            elif axis is not None and near_one[0] is dirs[0] and vlen(vcross(w, dirs[0])) > 1e-12:
                dirs[0] = w                             # the cutter's own direction, to the last digit, for the one through its centre
        try:                                            # the solid near the piece: what a cutter is held against first
            near = S.common(Part.makeBox(bb.XLength + size / 4, bb.YLength + size / 4, bb.ZLength + size / 4,
                                         V(bb.XMin - size / 8, bb.YMin - size / 8, bb.ZMin - size / 8)))
        except Exception:
            near = S
        total = piece.Volume
        slack = max(small, 1e-6 * total)
        skin = None
        if body is not None:                            # the body's own surface near the piece: what clips the cutter's sections
            try: skin = Part.makeCompound([f for f in body.Faces if f.BoundBox.intersect(bb)])
            except Exception: skin = None
        left, found = piece, []
        for _ in range(6):
            if left.isNull() or not left.Solids or left.Volume <= slack: break
            options = []
            for a in dirs[:3]:
                if self.late(): return None
                try:
                    for tool, ir in self.cutter_candidates(left, a, near, slack, size, c, skin):
                        options.append((left.common(tool).Volume, tool, ir))
                except Exception as e:
                    dbg("step:   cutters along %s: %s" % ([round(x, 3) for x in a], e))
                if options and max(o[0] for o in options) > 0.98 * left.Volume: break
            best = None
            for gain, tool, ir in sorted(options, key=lambda o: -o[0]):
                if gain < max(0.02 * left.Volume, 2 * slack): break
                try:
                    # held against the WHOLE solid, not only what of it is near: a cutter run on far out must
                    # not come back into the part somewhere else
                    if tool.common(S).Volume <= slack:
                        best = (gain, tool, ir); break
                except Exception:
                    pass
            if best is None:
                dbg("step:   no cutter for %.3f of a cut of %.3f (%d tried)" % (left.Volume, total, len(options))); return None
            best[2]["apart"] = True
            found.append(best[2])
            left = left.cut(best[1])
            try: skin = Part.makeCompound((skin.Faces if skin is not None else []) + best[1].Faces)     # what it left is no edge of the next cutter
            except Exception: pass
        if not found or (not left.isNull() and left.Solids and left.Volume > slack): return None
        dbg("step:   a cut of %.3f made by %d cutters: %s" % (total, len(found), [f["op"] for f in found]))
        return found

    def cutter_candidates(self, rest, a, near, slack, size, c, skin=None):
        """Cutters that could have made (part of) `rest`, read from its cross-sections along a:
        [(the cutter as a solid, the cutter as a feature)] - each takes nothing out of the solid.

        A section of the missing material is the cutter's own outline only where the cutter is wholly
        inside the body; elsewhere the body's skin clips it, or breaks it in two. So the outline is drawn
        from the edges the CUTTER left (those not on `skin`, the body's own surface), taken in order
        round the section: where a stretch between two of them is missing, they are run on until they
        meet - or, if they never do, far out and across. What that adds lies where the body has nothing."""
        q = rest.copy()
        q.Placement = App.Placement(V(0, 0, 0), App.Rotation(V(*a), V(0, 0, 1)))
        box = q.optimalBoundingBox(False, False)
        t0, t1 = box.ZMin, box.ZMax
        span = t1 - t0
        if span < 1e-6: return []
        u, v = TreeConverter.plane_axes(a)
        flat = vsub(c, vmul(a, vdot(c, a)))
        far = 0.25 * size                               # (half the piece across, and a little: enough to be clear of the body)
        def outline(sec):
            """The cutter's outline in this section: (corners [(x, y)] in order round it, was it clipped,
            {corner: (a point of the cutter edge it is far out along, that edge's direction)}) - or None.

            Each face of the section is a piece of the cutter's inside, so its boundary - taken counter-
            clockwise - runs along the cutter's edges in the cutter's own order, with stretches of skin in
            between. Those runs of cutter edges are put in order round the section and joined up."""
            chains, whole = [], 0
            cx = cy = area = 0.0
            for face in sec.Faces:
                if len(face.Wires) != 1: return None
                seq = []
                for e in face.OuterWire.OrderedEdges:
                    # (a plane cuts a face lofted between two polygons in a line of several straight pieces,
                    # which the kernel hands back as ONE edge: it is taken piece by piece)
                    cv = e.Curve
                    stops = [e.FirstParameter, e.LastParameter]
                    if type(cv).__name__ == "BSplineCurve" and cv.Degree == 1:
                        stops[1:1] = [k for k in cv.getKnots() if e.FirstParameter + 1e-9 < k < e.LastParameter - 1e-9]
                    if e.Orientation != "Forward": stops.reverse()
                    for k0, k1 in zip(stops, stops[1:]):
                        p_, q_, m_ = e.valueAt(k0), e.valueAt(k1), e.valueAt(0.5 * (k0 + k1))
                        chord = p_.distanceToPoint(q_)
                        if chord < 1e-7: continue
                        on_skin = False
                        if skin is not None:
                            try: on_skin = skin.distToShape(Part.Vertex(m_))[0] < 1e-6
                            except Exception: on_skin = False
                        # (a section line is found to the kernel's tolerance, no finer)
                        if not on_skin and m_.distanceToPoint((p_ + q_) * 0.5) > 2e-5 * chord + 2e-6: return None   # a curved cutter: not read here
                        seq.append(((vdot(_v3(p_), u), vdot(_v3(p_), v)), (vdot(_v3(q_), u), vdot(_v3(q_), v)), not on_skin))
                if len(seq) < 3: return None
                twice = sum(p_[0] * q_[1] - q_[0] * p_[1] for p_, q_, _ in seq)
                if twice < 0: seq = [(q_, p_, t_) for p_, q_, t_ in reversed(seq)]
                m = len(seq)
                fa_ = abs(twice) / 2.0
                area += fa_
                cx += fa_ * sum(p_[0] for p_, _, _ in seq) / m; cy += fa_ * sum(p_[1] for p_, _, _ in seq) / m
                if all(t_ for _, _, t_ in seq):
                    whole += 1
                    chains.append([p_ for p_, _, _ in seq] + [seq[0][0]])
                    continue
                if not any(t_ for _, _, t_ in seq): continue
                first = next(i for i in range(m) if seq[i][2] and not seq[i - 1][2])
                run = None
                for k in range(m):
                    p_, q_, t_ = seq[(first + k) % m]
                    if t_:
                        if run is None: run = [p_]
                        run.append(q_)
                    elif run is not None:
                        chains.append(run); run = None
                if run is not None: chains.append(run)
            if not chains or area <= 0: return None
            if whole == 1 and len(chains) == 1: return chains[0][:-1], False, {}       # the cutter's whole outline, nothing clipped
            if whole: return None
            cx, cy = cx / area, cy / area
            def middle(ch): return (sum(q_[0] for q_ in ch) / len(ch), sum(q_[1] for q_ in ch) / len(ch))
            chains.sort(key=lambda ch: math.atan2(middle(ch)[1] - cy, middle(ch)[0] - cx))
            pts, fars = [], {}
            n = len(chains)
            for i in range(n):
                ch, nx = chains[i], chains[(i + 1) % n]
                pts += ch[1:-1]                                           # its own corners; its two ends are only where the skin cut it
                p_, q_ = ch[-1], nx[0]
                d1 = (ch[-1][0] - ch[-2][0], ch[-1][1] - ch[-2][1]); d2 = (nx[1][0] - nx[0][0], nx[1][1] - nx[0][1])
                l1, l2 = math.hypot(*d1), math.hypot(*d2)
                d1, d2 = (d1[0] / l1, d1[1] / l1), (d2[0] / l2, d2[1] / l2)
                den = d1[0] * d2[1] - d1[1] * d2[0]
                off = (q_[0] - p_[0]) * d1[1] - (q_[1] - p_[1]) * d1[0]           # how far the next edge starts off this one's line
                if abs(den) < 1e-6 and abs(off) < 1e-5 and d1[0] * d2[0] + d1[1] * d2[1] > 0:
                    continue                                              # ONE edge of the cutter, of which the body hid a stretch
                met = False
                if abs(den) > 1e-9:
                    # p + s * d1 = q - r * d2: both run on (s, r >= 0) to where they meet
                    s_ = ((q_[0] - p_[0]) * d2[1] - (q_[1] - p_[1]) * d2[0]) / den
                    r_ = (d1[0] * (q_[1] - p_[1]) - d1[1] * (q_[0] - p_[0])) / den
                    if s_ >= -1e-6 and r_ >= -1e-6:
                        pts.append((p_[0] + s_ * d1[0], p_[1] + s_ * d1[1])); met = True
                if not met:                                               # they never meet: far out, and across
                    fars[len(pts)] = (ch[-2], d1); pts.append((p_[0] + far * d1[0], p_[1] + far * d1[1]))
                    fars[len(pts)] = (nx[0], d2); pts.append((q_[0] - far * d2[0], q_[1] - far * d2[1]))
            if len(pts) < 3: return None
            return pts, True, fars
        seen = {}
        def at(t):
            k = round(t, 9)
            if k not in seen:
                sec = rest.common(self.cutting_plane(vadd(flat, vmul(a, t)), u, v, a, -size, size, -size, size))
                if not sec.Faces: seen[k] = (None, None, None, None)
                else:
                    poly, clipped, fars = outline(sec) or (None, False, None)
                    # what kind of outline: how many faces; its corners if it is a polygon of cutter edges, else its edges
                    seen[k] = (sec, (len(sec.Faces), len(poly) if poly else -len(sec.Edges), bool(clipped)), poly, fars)
            return seen[k]
        N = 64
        ts = [t0 + span * (i + 0.5) / N for i in range(N)]
        runs = []                                       # stretches of the piece over which its section is the same kind of outline
        for t in ts:
            kind = at(t)[1]
            if kind is None: continue
            if runs and runs[-1][2] == kind and t - runs[-1][1] < 1.5 * span / N: runs[-1][1] = t
            else: runs.append([t, t, kind])
        def reach(inside, outside, kind):
            # how far towards `outside` the outline stays of this kind (a stretch can be narrower than the stations are apart)
            for _ in range(7):
                m = 0.5 * (inside + outside)
                if at(m)[1] == kind: inside = m
                else: outside = m
            return inside
        for i, r in enumerate(runs):
            r[0] = reach(r[0], runs[i - 1][1] if i else t0, r[2])
            r[1] = reach(r[1], runs[i + 1][0] if i + 1 < len(runs) else t1, r[2])
        # the levels a cutter may end on: the ends of the piece, and its own flat faces across the direction
        ends = set([round(t0, 6), round(t1, 6)] + [round(vdot(i[2], a), 6) for i in (self.describe(f) for f in rest.Faces)
                                                   if i[0] == "plane" and abs(abs(vdot(i[1], a)) - 1.0) < 1e-6])
        # ...and where its outline changes kind: a cutter that ends INSIDE the body ends on a face the piece need
        # not have (the body may have something there). Its corners are still corners of the piece, and say
        # where that is to the last digit.
        corners = sorted(set(round(vdot(_v3(vx.Point), a), 6) for vx in rest.Vertexes))
        for r in runs:
            for x in (r[0], r[1]):
                near_ = min(corners, key=lambda k: abs(k - x))
                if abs(near_ - x) < 0.02 * span: ends.add(near_)
        ends = sorted(ends)
        margin = max(0.05 * span, 1.0)
        def clear(tool):
            try: return (not tool.isNull()) and tool.isValid() and tool.Volume > 0 and tool.common(near).Volume <= slack
            except Exception: return False
        def furthest(make, inside, sign):
            """How far the cutter may run from `inside` in the direction `sign`: beyond the piece, or to an end face."""
            limits = [t1 + margin] + [e for e in ends[::-1] if e > inside + 1e-6] if sign > 0 else [t0 - margin] + [e for e in ends if e < inside - 1e-6]
            for lim in limits:
                tool = make(min(inside, lim), max(inside, lim))
                if tool is not None and clear(tool): return lim
            return inside
        out = []
        dv = V(*a)
        dbg("step:     sections along %s, %.3f..%.3f: %s" % ([round(x, 3) for x in a], t0, t1, [(round(lo, 2), round(hi, 2)) + tuple(kind) for lo, hi, kind in runs]))
        for lo, hi, kind in sorted(runs, key=lambda r: r[0] - r[1]):
            if hi - lo < 1e-6 * span: continue
            ta, tb = lo + 0.2 * (hi - lo), lo + 0.8 * (hi - lo)
            (sa, ka, pa, fra), (sb, kb, pb, frb) = at(ta), at(tb)
            if sa is None or sb is None or ka != kind or kb != kind: continue
            if kind[0] == 1 and not kind[2]:
                fa, fb = sa.Faces[0], sb.Faces[0]
                if abs(fa.Area - fb.Area) <= 1e-7 * max(fa.Area, 1e-12) and \
                   fa.CenterOfMass.sub(dv * ta).distanceToPoint(fb.CenterOfMass.sub(dv * tb)) <= 1e-6 * max(math.sqrt(fa.Area), 1e-9):
                    # the same whole outline all along: carried straight through
                    def prism(x0, x1, face=fa, tm=ta):
                        try: return face.translated(dv * (x0 - tm)).extrude(dv * (x1 - x0))
                        except Exception: return None
                    x0, x1 = furthest(prism, ta, -1), furthest(prism, tb, +1)
                    tool = prism(x0, x1)
                    if tool is None or not clear(tool): continue
                    try:
                        segs = []
                        for wr in fa.Wires: segs += self.edges_to_segs(wr.Edges, vmul(a, ta), u, v)
                    except NotImplementedError:
                        continue
                    edges = fa.Edges
                    if len(edges) == 1 and type(edges[0].Curve).__name__ == "Circle":
                        cc = _v3(edges[0].Curve.Center)
                        ir = {"op": "frustum", "o": vadd(cc, vmul(a, x0 - vdot(cc, a))), "d": a, "h": x1 - x0,
                              "r0": edges[0].Curve.Radius, "r1": edges[0].Curve.Radius, "u": u, "v": v}
                    else:
                        ir = {"op": "extrude", "frame": (vmul(a, x0), u, v), "segs": segs, "dir": a, "len": x1 - x0, "kind": "prism"}
                    out.append((tool, ir))
                    continue
            if pa is None or pb is None or len(pa) != len(pb) or len(fra) != len(frb):
                continue
            # A polygon of cutter edges whose corners move: evenly along the direction? Then it is a taper
            # (or, if they do not move at all, a straight cutter that the skin clips all the way).
            n_ = len(pa)
            def lined_up(pts, fars, to):
                """The corners in the order of the first section's: the one nearest `to` first (a real corner, if there is one)."""
                real = [k for k in range(n_) if k not in fars] or list(range(n_))
                k = min(real, key=lambda k: pdist(pts[k], to))
                return pts[k:] + pts[:k], dict(((i - k) % n_, f) for i, f in fars.items())
            real_a = [k for k in range(n_) if k not in fra] or [0]
            pa, fra = lined_up(pa, fra, pa[real_a[0]])
            pb, frb = lined_up(pb, frb, pa[0])
            if sorted(fra) != sorted(frb):
                dbg("step:       %.2f..%.2f: the corners of the two sections do not correspond" % (lo, hi)); continue
            tm = 0.5 * (ta + tb)
            sm, km, pm, frm = at(tm)
            if km == kind and pm is not None and len(pm) == n_:
                pm, frm = lined_up(pm, frm, (0.5 * (pa[0][0] + pb[0][0]), 0.5 * (pa[0][1] + pb[0][1])))
            if km != kind or pm is None or len(pm) != n_ or sorted(frm) != sorted(fra):
                dbg("step:       %.2f..%.2f: no section half way to check the taper by" % (lo, hi)); continue
            scale = max(max(abs(q_[0]) + abs(q_[1]) for q_ in pa) * 0.1, 1e-3)
            tol = 1e-5 * scale + 1e-6
            worst = max([pdist(pm[i], (0.5 * (pa[i][0] + pb[i][0]), 0.5 * (pa[i][1] + pb[i][1]))) for i in range(n_) if i not in fra] or [0.0])
            if worst > tol:
                dbg("step:       %.2f..%.2f: the corners do not move evenly (%.2e off half way)" % (lo, hi, worst)); continue
            # A corner that is only "far out along a cutter edge" must be far out along the SAME straight line
            # of that face at both ends, or the side between them would not be the cutter's: the line from
            # the far point at the first section that also meets that edge in the section half way.
            pb = list(pb)
            for i in fra:
                (qm, dm), (qb, db) = frm[i], frb[i]
                den = 0.5 * (db[0] * dm[1] - db[1] * dm[0])
                if abs(den) < 1e-9:
                    # the edge keeps its direction: a flat side, and any line across it lies in it - the one
                    # straight across, so that an outline that does not change is the same at both ends
                    ld = math.hypot(*db) or 1.0
                    k_ = ((pa[i][0] - qb[0]) * db[0] + (pa[i][1] - qb[1]) * db[1]) / (ld * ld)
                    pb[i] = (qb[0] + k_ * db[0], qb[1] + k_ * db[1])
                    continue
                gx, gy = pa[i][0] + 0.5 * (qb[0] - pa[i][0]) - qm[0], pa[i][1] + 0.5 * (qb[1] - pa[i][1]) - qm[1]
                r_ = -(gx * dm[1] - gy * dm[0]) / den
                pb[i] = (qb[0] + r_ * db[0], qb[1] + r_ * db[1])
            def poly(t, pa=pa, pb=pb, ta=ta, tb=tb):
                f = (t - ta) / (tb - ta)
                return [(p_[0] + f * (r_[0] - p_[0]), p_[1] + f * (r_[1] - p_[1])) for p_, r_ in zip(pa, pb)]
            def taper(x0, x1, poly=poly):
                try:
                    wires = []
                    for t in (x0, x1):
                        pts = [V(*vadd(vmul(a, t), vadd(vmul(u, x), vmul(v, y)))) for x, y in poly(t)]
                        wires.append(Part.makePolygon(pts + [pts[0]]))
                    return Part.makeLoft(wires, True, True)
                except Exception:
                    return None
            x0, x1 = furthest(taper, ta, -1), furthest(taper, tb, +1)
            tool = taper(x0, x1)
            if tool is None or not clear(tool):
                try: why = "no solid" if tool is None else "valid %s, volume %.3f, takes %.5f of the solid" % (tool.isValid(), tool.Volume, tool.common(near).Volume)
                except Exception as e: why = str(e)
                dbg("step:       %.2f..%.2f: a taper from %.3f to %.3f is no cutter (%s)" % (lo, hi, x0, x1, why))
                dbg("step:         corners at %.3f: %s far %s" % (ta, [(round(q_[0], 2), round(q_[1], 2)) for q_ in pa], sorted(fra)))
                continue
            if all(pdist(p_, r_) < 1e-7 for p_, r_ in zip(pa, pb)):
                ir = {"op": "extrude", "frame": (vmul(a, x0), u, v), "segs": poly_to_segs(poly(x0)), "dir": a, "len": x1 - x0, "kind": "prism"}
            else:
                ir = {"op": "loft", "sections": [((vmul(a, x), u, v), poly_to_segs(poly(x))) for x in (x0, x1)], "ruled": True, "kind": "taper"}
            dbg("step:       %.2f..%.2f: a %s of %d corners from %.3f to %.3f" % (lo, hi, ir["op"], n_, x0, x1))
            out.append((tool, ir))
        # A tapered cutter all of whose sides show somewhere, but never all in one section (the body hides
        # the lower ones where the upper ones show): drawn from its FACES instead. A side lofted between two
        # straight edges is stored whole, however little of it the body left - its four corners are the
        # cutter's own; a flat side is its plane. In each of two sections every side is a line; taken in
        # order round the cutter, each meets the next in a corner.
        try:
            sides, caps, skipped = [], set(), 0
            cen = [0.0, 0.0]
            for f in rest.Faces:
                pts3, tris = f.tessellate(max(0.05 * math.sqrt(f.Area), 1e-3))
                if not tris: continue
                t3 = max(tris, key=lambda t: ((pts3[t[1]] - pts3[t[0]]).cross(pts3[t[2]] - pts3[t[0]])).Length)
                mid = (pts3[t3[0]] + pts3[t3[1]] + pts3[t3[2]]) * (1.0 / 3.0)
                sf = f.Surface
                try: mid = sf.value(*sf.parameter(mid))                 # (the middle of a mesh triangle is off a curved face: back onto it)
                except Exception: pass
                if skin is not None and skin.distToShape(Part.Vertex(mid))[0] < 1e-6:
                    skipped += 1; continue
                kind_ = type(sf).__name__
                m2 = (vdot(_v3(mid), u), vdot(_v3(mid), v))
                if kind_ == "Plane":
                    nrm = _v3(sf.Axis)
                    n2 = (vdot(nrm, u), vdot(nrm, v))
                    ln = math.hypot(*n2)
                    if ln < 1e-6:
                        caps.add(round(vdot(_v3(sf.Position), a), 6)); continue
                    # in the section at t the side is the line  n2 . (x, y) = c0 - ca * t
                    reach = [vdot(_v3(vx.Point), a) for vx in f.Vertexes]
                    sides.append(("flat", (n2[0] / ln, n2[1] / ln), vdot(nrm, _v3(sf.Position)) / ln, vdot(nrm, a) / ln, m2, (min(reach), max(reach))))
                elif kind_ == "BSplineSurface" and sf.UDegree == 1 and sf.VDegree == 1:
                    pl = sf.getPoles()
                    if len(pl) != 2 or len(pl[0]) != 2: raise NotImplementedError("a side of more than one patch")
                    q4 = [_v3(pl[0][0]), _v3(pl[0][1]), _v3(pl[1][0]), _v3(pl[1][1])]
                    lv = [vdot(q_, a) for q_ in q4]
                    if abs(lv[0] - lv[1]) < 1e-6 and abs(lv[2] - lv[3]) < 1e-6: e1, e2 = (q4[0], q4[1]), (q4[2], q4[3])
                    elif abs(lv[0] - lv[2]) < 1e-6 and abs(lv[1] - lv[3]) < 1e-6: e1, e2 = (q4[0], q4[2]), (q4[1], q4[3])
                    else: raise NotImplementedError("a side that is not lofted along this direction")
                    to2_ = lambda q_: (vdot(q_, u), vdot(q_, v))
                    sides.append(("loft", (vdot(e1[0], a), to2_(e1[0]), to2_(e1[1])), (vdot(e2[0], a), to2_(e2[0]), to2_(e2[1])), None, m2))
                else:
                    raise NotImplementedError("a %s side" % kind_)
                cen[0] += m2[0]; cen[1] += m2[1]
            lofted = [sd for sd in sides if sd[0] == "loft"]
            if lofted:
                # (a flat side that lies mostly off the taper's own length is another cutter's: the wall of a slot
                # the taper runs into, say)
                tA, tB = sorted((lofted[0][1][0], lofted[0][2][0]))
                def along(sd):
                    lo_, hi_ = sd[5]
                    # (a face with no length along the cutter is a sliver two facets of the body left: no side of anything)
                    return hi_ - lo_ > 0.01 * (tB - tA) and (min(hi_, tB) - max(lo_, tA)) > 0.5 * (hi_ - lo_)
                dbg("step:       sides of the cutter: %d lofted between %.3f and %.3f, %d flat of which %d lie along it; faces skipped as skin: %d" % (
                    len(lofted), tA, tB, len(sides) - len(lofted), sum(1 for sd in sides if sd[0] == "flat" and along(sd)), skipped))
                sides = [sd for sd in sides if sd[0] == "loft" or along(sd)]
                cen = [sum(sd[4][0] for sd in sides), sum(sd[4][1] for sd in sides)]
            if len(sides) >= 2 and lofted:
                cen = (cen[0] / len(sides), cen[1] / len(sides))
                def line(sd, t):
                    """The side in the section at t: (a point of it, its direction - not of unit length: it grows with the side)."""
                    if sd[0] == "flat":
                        n2, c0, ca, m2 = sd[1], sd[2], sd[3], sd[4]
                        k = c0 - ca * t - (n2[0] * m2[0] + n2[1] * m2[1])
                        return (m2[0] + k * n2[0], m2[1] + k * n2[1]), (-n2[1], n2[0])
                    (ta_, a0, a1), (tb_, b0, b1) = sd[1], sd[2]
                    f = (t - ta_) / (tb_ - ta_)
                    p0_ = (a0[0] + f * (b0[0] - a0[0]), a0[1] + f * (b0[1] - a0[1])); p1_ = (a1[0] + f * (b1[0] - a1[0]), a1[1] + f * (b1[1] - a1[1]))
                    return (0.5 * (p0_[0] + p1_[0]), 0.5 * (p0_[1] + p1_[1])), (p1_[0] - p0_[0], p1_[1] - p0_[1])
                # one line for each side (a side the body cut in two is still one), counter-clockwise, in order round the cutter
                uniq = []
                for sd in sides:
                    r0, d0 = line(sd, tA)
                    ld = math.hypot(*d0)
                    if ld < 1e-9: continue
                    same = False
                    for o in uniq:
                        ro, do = line(o[0], tA)
                        lo_ = math.hypot(*do)
                        if abs(d0[0] * do[1] - d0[1] * do[0]) < 1e-6 * ld * lo_ and abs((r0[0] - ro[0]) * do[1] - (r0[1] - ro[1]) * do[0]) < 1e-5 * lo_:
                            same = True; break
                    if not same: uniq.append([sd, 1.0])
                for o in uniq:
                    r0, d0 = line(o[0], tA)
                    if (r0[0] - cen[0]) * d0[1] - (r0[1] - cen[1]) * d0[0] < 0: o[1] = -1.0
                uniq.sort(key=lambda o: math.atan2(line(o[0], tA)[0][1] - cen[1], line(o[0], tA)[0][0] - cen[0]))
                def polygon(t):
                    pts, kinds = [], []
                    m = len(uniq)
                    for i in range(m):
                        (p_, d1), (q_, d2) = line(uniq[i][0], t), line(uniq[(i + 1) % m][0], t)
                        d1 = (d1[0] * uniq[i][1], d1[1] * uniq[i][1]); d2 = (d2[0] * uniq[(i + 1) % m][1], d2[1] * uniq[(i + 1) % m][1])
                        den = d1[0] * d2[1] - d1[1] * d2[0]
                        met = False
                        if abs(den) > 1e-9 * math.hypot(*d1) * math.hypot(*d2):
                            s_ = ((q_[0] - p_[0]) * d2[1] - (q_[1] - p_[1]) * d2[0]) / den
                            r_ = (d1[0] * (q_[1] - p_[1]) - d1[1] * (q_[0] - p_[0])) / den
                            if s_ >= -1e-6 and r_ >= -1e-6:
                                pts.append((p_[0] + s_ * d1[0], p_[1] + s_ * d1[1])); kinds.append("m"); met = True
                        if not met:
                            k1, k2 = far / math.hypot(*line(uniq[i][0], tA)[1]), far / math.hypot(*line(uniq[(i + 1) % m][0], tA)[1])
                            pts.append((p_[0] + k1 * d1[0], p_[1] + k1 * d1[1])); pts.append((q_[0] - k2 * d2[0], q_[1] - k2 * d2[1])); kinds += ["f", "f"]
                    return pts, kinds
                (pa, ka_), (pb, kb_) = polygon(tA), polygon(tB)
                if ka_ != kb_ or len(pa) < 3:
                    dbg("step:       from its %d sides: the two ends do not have the same corners (%s / %s)" % (len(uniq), "".join(ka_), "".join(kb_)))
                    dbg("step:         sides, in order: %s" % [(o[0][0], [round(c_, 2) for c_ in line(o[0], tA)[0]], [round(c_, 2) for c_ in line(o[0], tB)[0]]) for o in uniq])
                    dbg("step:         flat sides: %s" % [([round(c_, 3) for c_ in o[0][1]], round(o[0][2], 3), round(o[0][3], 4), [round(c_, 2) for c_ in o[0][5]]) for o in uniq if o[0][0] == "flat"])
                if ka_ == kb_ and len(pa) >= 3:
                    def poly(t, pa=pa, pb=pb):
                        f = (t - tA) / (tB - tA)
                        return [(p_[0] + f * (r_[0] - p_[0]), p_[1] + f * (r_[1] - p_[1])) for p_, r_ in zip(pa, pb)]
                    def taper(x0, x1, poly=poly):
                        try:
                            wires = []
                            for t in (x0, x1):
                                pts = [V(*vadd(vmul(a, t), vadd(vmul(u, x), vmul(v, y)))) for x, y in poly(t)]
                                wires.append(Part.makePolygon(pts + [pts[0]]))
                            return Part.makeLoft(wires, True, True)
                        except Exception:
                            return None
                    inside = min(max(0.5 * (t0 + t1), min(tA, tB) + 1e-3), max(tA, tB) - 1e-3)
                    ends = sorted(set(ends) | set([round(tA, 6), round(tB, 6)]) | caps)
                    x0, x1 = furthest(taper, inside, -1), furthest(taper, inside, +1)
                    tool = taper(x0, x1) if x1 - x0 > 1e-6 else None
                    if tool is not None and clear(tool):
                        ir = {"op": "loft", "sections": [((vmul(a, x), u, v), poly_to_segs(poly(x))) for x in (x0, x1)], "ruled": True, "kind": "taper"}
                        dbg("step:       from its %d sides: a loft of %d corners from %.3f to %.3f" % (len(uniq), len(pa), x0, x1))
                        out.append((tool, ir))
                    else:
                        dbg("step:       from its %d sides: no cutter (%s); corners %s" % (len(uniq), "no solid" if tool is None else "valid %s" % tool.isValid(),
                                                                                           [(round(q_[0], 2), round(q_[1], 2)) for q_ in pa]))
        except Exception as e:
            dbg("step:       not drawn from its sides: %s" % e)
        return out

    # ---- bodies that meet at a flat face: a shank on a block, a boss on a plate
    def by_split(self, S, infos, depth):
        """Cut the solid along the plane of one of its own flat faces and read each side on its own; the
        sides are fused back. This is how a part made of a turned body AND an extruded body is read - no
        single axis fits it, and neither body is a small feature of the other."""
        faces = S.Faces
        v0 = S.Volume
        small = max(1e-7 * v0, 1e-9)
        bb = S.BoundBox
        reach = bb.DiagonalLength * 2 + 10
        centre = [bb.Center.x, bb.Center.y, bb.Center.z]
        planes, seen = [], set()
        for area, k in sorted(((f.Area, k) for k, (f, i) in enumerate(zip(faces, infos)) if i[0] == "plane"), reverse=True):
            n = canon_dir(infos[k][1]); off = vdot(infos[k][2], n)
            key = (tuple(round(x, 5) for x in n), round(off, 4))
            if key not in seen:
                seen.add(key); planes.append((n, off))
        cuts = []
        for n, off in planes[:16]:
            if self.late(): break
            try:
                u, v = TreeConverter.plane_axes(n)
                at = vadd(vsub(centre, vmul(n, vdot(centre, n))), vmul(n, off))
                half = self.cutting_plane(at, u, v, n, -reach, reach, -reach, reach).extrude(V(*vmul(n, reach)))
                above = [q for q in S.common(half).Solids if q.Volume > small]
                below = [q for q in S.cut(half).Solids if q.Volume > small]
                if not above or not below or len(above) + len(below) > 6: continue
                va, vb = sum(q.Volume for q in above), sum(q.Volume for q in below)
                if min(va, vb) < 0.02 * v0 or abs(va + vb - v0) > 1e-5 * v0: continue
                pieces = above + below
                quick = [self.plain(q) for q in pieces]
                if all(quick):
                    dbg("step: depth", depth, "split at", [round(x, 3) for x in n], round(off, 3), "into", len(pieces), "plain bodies")
                    return {"op": "union", "kids": quick}
                cuts.append((sum(q.Volume for q, g in zip(pieces, quick) if not g), pieces, quick, n, off))
            except Exception as e:
                dbg("step: split failed:", e)
        # One level only, and only the single most promising cut: the sides that are not plain are read
        # by their features (no further cutting below), so the search stays small.
        if depth > 0 or not cuts: return None
        _, pieces, quick, n, off = min(cuts, key=lambda t: t[0])
        kids = []
        for q, g in zip(pieces, quick):
            if g is None and not self.late():
                qi = [self.describe(f) for f in q.Faces]
                g = self.by_blend(q, qi, self.MAX_DEPTH - 1, 2) or self.by_features(q, qi, self.MAX_DEPTH - 1)
            kids.append(g or {"op": "shape", "shape": q, "kind": "solid"})
        node = {"op": "union", "kids": kids}
        fixed = self.raw_volume(node)
        dbg("step: split at", [round(x, 3) for x in n], round(off, 3), "into", len(pieces), "bodies, fixed volume", round(fixed, 3))
        return node if fixed < 0.999 * v0 else None

    # ---- fillets and chamfers first: the sharp-edged body underneath, then one Fillet / Chamfer feature
    def by_blend(self, S, infos, depth, blends):
        """Rounded and bevelled edges are found by what they are - a round face that runs smoothly into
        both neighbours, a flat face that bisects them - taken off to get the sharp-edged body, and put
        back as ONE Fillet / Chamfer feature on that body's edges, each edge at its own size."""
        faces = S.Faces
        if not (6 < len(faces) <= 600): return None
        if any(i[0] == "other" for i in infos): return None      # free-form faces: taking blends off them can run away
        adj = {}
        for k, f in enumerate(faces):
            for e in f.Edges: adj.setdefault(e.hashCode(), []).append(k)
        def normal(k, p):
            u, v = faces[k].Surface.parameter(p)
            return faces[k].normalAt(u, v)
        def across(k, e):
            """(the face on the other side of the edge, angle between the two faces' normals there)"""
            other = [j for j in adj.get(e.hashCode(), []) if j != k]
            if len(other) != 1 or e.Length < 1e-7: return None
            p = e.valueAt(0.5 * (e.FirstParameter + e.LastParameter))
            return other[0], math.degrees(normal(k, p).getAngle(normal(other[0], p)))
        rounds, bevels = [], []
        for k, i in enumerate(infos):
            try:
                nb = [x for x in (across(k, e) for e in faces[k].Edges) if x]
                if i[0] in ("cyl", "torus", "sphere"):
                    smooth = sum(1 for _, ang in nb if ang < 2.0)
                    if (i[0] == "cyl" and smooth >= 2) or (i[0] != "cyl" and nb and smooth == len(nb)): rounds.append(k)
                elif i[0] == "plane":
                    # the two longest edges lead to two faces this one bisects
                    es = sorted(((e.Length, across(k, e)) for e in faces[k].Edges), key=lambda t: -t[0])
                    sides = [x for _, x in es if x][:2]
                    if len(sides) == 2 and sides[0][0] != sides[1][0] and abs(sides[0][1] - sides[1][1]) < 0.5 and 5.0 < sides[0][1] < 85.0:
                        n1, n2 = infos[sides[0][0]], infos[sides[1][0]]
                        # ...and it is the smaller face: a box face between two chamfers bisects THEM just as well
                        if n1[0] == "plane" and n2[0] == "plane" and faces[k].Area < min(faces[sides[0][0]].Area, faces[sides[1][0]].Area):
                            bevels.append(k)
            except Exception:
                continue
        if bevels:                                           # the three-way corners between bevels go with them
            bs = set(bevels)
            for k, i in enumerate(infos):
                if i[0] != "plane" or k in bs: continue
                nb = [x for x in (across(k, e) for e in faces[k].Edges) if x]
                # smaller than every bevel around it - the big face BETWEEN bevels is the body, not a corner
                if nb and all(j in bs for j, _ in nb) and faces[k].Area < min(faces[j].Area for j, _ in nb): bevels.append(k)
        dbg("step: blend faces: %d round, %d bevel of %d" % (len(rounds), len(bevels), len(faces)))
        for kind, idx in (("fillet", rounds), ("chamfer", bevels)):
            if not idx or len(idx) > len(faces) - 4: continue
            if len(idx) * len(faces) > self.TOO_MUCH:
                dbg("step:   %s: %d faces of %d is too much to take off in one go" % (kind, len(idx), len(faces))); continue
            try:
                body = S.defeaturing([faces[k] for k in idx])
                if body.isNull() or not body.isValid() or len(body.Solids) != 1: dbg("step:   %s: could not take the faces off" % kind); continue
                body = body.Solids[0]
                if len(body.Faces) >= len(faces): dbg("step:   %s: nothing came off" % kind); continue
                edges, sizes = [], []
                radii = sorted(set(round(infos[k][3], 6) for k in idx if infos[k][0] in ("cyl", "torus")))
                skin = Part.makeCompound(S.Shells)           # the surface: a rounded inside corner lies buried in the solid
                for e in body.Edges:
                    mid = e.valueAt(0.5 * (e.FirstParameter + e.LastParameter))
                    gap = skin.distToShape(Part.Vertex(mid))[0]
                    if gap <= 1e-6: continue
                    fs = body.ancestorsOfType(e, Part.Face)
                    if len(fs) != 2: continue
                    ns = []
                    for f in fs:
                        u, v = f.Surface.parameter(mid); ns.append(f.normalAt(u, v))
                    half = 0.5 * ns[0].getAngle(ns[1])                 # half the angle between the two normals
                    if half < 1e-3: continue
                    if kind == "chamfer": size = gap / math.sin(half)   # equal setback on both faces
                    else:
                        size = gap * math.cos(half) / (1.0 - math.cos(half)) if math.cos(half) < 1 - 1e-9 else 0.0
                        if radii: size = min(radii, key=lambda r: abs(r - size))
                    if size <= 1e-6: continue
                    if abs(size - round(size, 3)) < 2e-4: size = round(size, 3)      # 1.99997 is 2
                    edges.append(e); sizes.append(round(size, 6))
                dbg("step:   %s: body %d faces, %d edges to blend, sizes %s" % (kind, len(body.Faces), len(edges), sorted(set(sizes))[:6]))
                if not edges or len(edges) > 400: continue
                if len(set(sizes)) == 1:                         # one size: try it now, it is cheap
                    trial = body.makeFillet(sizes[0], edges) if kind == "fillet" else body.makeChamfer(sizes[0], edges)
                    if not same_solid(trial, S):
                        dbg("step:   %s: one %s of %.4g does not give the solid (volume %.3f vs %.3f)" % (kind, kind, sizes[0], trial.Volume, S.Volume)); continue
                child = self.recognise(body, depth, blends + 1)
                if child["op"] == "shape": continue
                dbg("step: %s on %d edges, sizes %s, over a body of %d faces" % (kind, len(edges), sorted(set(sizes)), len(body.Faces)))
                return {"op": "edge_blend", "kind": kind, "sizes": sizes, "edges": edges, "child": child, "ref": S,
                        "fallback": (lambda: (self.by_features(S, infos, depth) if depth < self.MAX_DEPTH else None) or {"op": "shape", "shape": S, "kind": "solid"})}
            except Exception as e:
                dbg("step: reading as a %s failed: %s" % (kind, e))
        return None

    def by_features(self, S, infos, depth):
        faces = S.Faces
        if len(faces) > 1500: return None
        v0 = S.Volume
        small = max(1e-7 * v0, 1e-9)
        cands = [(k, d, p0) for share, k, d, p0 in self.readings(faces, infos) if share >= 0.4][:4]
        best = None
        for cand in cands:
            if self.late(): break
            fits = self.fits(cand)
            plain_odd = [k for k, i in enumerate(infos) if not fits(i)]
            if not plain_odd: continue
            # The faces that do not fit, as they are. Only if they do not come off at all are they tried
            # together with the faces that belong to them (a boss comes off only with its flat end): the
            # wider set can also take a face the body needs, so it is the second choice, never an extra search.
            wider = self.with_caps(faces, plain_odd)
            body = odd = None
            for trial in ([plain_odd] if wider == plain_odd else [plain_odd, wider]):
                if len(trial) > 400 or len(trial) > len(faces) - 2 or len(trial) * len(faces) > self.TOO_MUCH: continue
                try:
                    got = S.defeaturing([faces[k] for k in trial])
                    if got.isNull() or not got.isValid() or len(got.Solids) != 1: continue
                    if len(got.Faces) == len(faces) and abs(got.Volume - v0) <= 1e-9 * v0: continue     # nothing came off
                    body, odd = got.Solids[0], trial
                    break
                except Exception as e:
                    dbg("step: taking %d faces off failed: %s" % (len(trial), e))
            if body is None: continue
            try:
                infos2 = [self.describe(f) for f in body.Faces]
                base = self.plain(body, infos2, cand)
                if base is None and len(body.Faces) < len(faces) and depth + 1 < self.MAX_DEPTH:
                    base = self.by_features(body, infos2, depth + 1)       # some features came off, more remain
                if base is None: continue
                voids = [p for p in body.cut(S).Solids if p.Volume > small]
                adds = [p for p in S.cut(body).Solids if p.Volume > small]
                if abs(body.Volume - sum(p.Volume for p in voids) + sum(p.Volume for p in adds) - v0) > 1e-5 * v0: continue
                node = self.put_back(S, body, base, voids, adds, [faces[k] for k in odd], [infos[k] for k in odd], small, depth)
            except Exception as e:
                dbg("step: reading by %s failed: %s" % (cand[0], e)); continue
            fixed = self.raw_volume(node)
            dbg("step: depth", depth, cand[0], [round(x, 4) for x in cand[1]], "features off:", len(odd), "voids", len(voids), "adds", len(adds), "fixed volume", round(fixed, 3))
            if best is None or fixed < best[0] - 1e-9: best = (fixed, node)
            if fixed <= 1e-9: break
        return best[1] if best else None

    def put_back(self, S, body, base, voids, adds, odd_faces, odd_infos, small, depth):
        """body + adds - voids, each piece as a feature."""
        node = base
        if adds:
            node = {"op": "union", "kids": [node] + [self.added(p, S, small, depth) for p in adds]}
        if not voids: return node
        # 1. the pieces that are a plain cut on their own, or become one when carried through a crossing void
        cuts, rest = [], []
        for p in voids:
            got = None if self.late() else (self.plain(p) or self.carried_through(p, S, small))
            if got: cuts.append((p, got))
            else: rest.append(p)
        if rest:
            # 2. the rest as one fillet / chamfer on the body's edges
            target = S if not cuts else S.fuse([p for p, _ in cuts])
            tools = self.cuts_over_faces(S, rest, odd_faces, odd_infos, small)
            blended = None if adds else self.as_blend(body, target, base, odd_infos)
            if blended:
                blended["fallback"] = {"op": "cut", "base": base, "tools": tools} if tools else base
                node = blended
            elif tools:
                node = {"op": "cut", "base": node, "tools": tools}
        if cuts: node = {"op": "cut", "base": node, "tools": [g for _, g in cuts]}
        return node

    def carried_through(self, piece, S, small):
        """A hole crossed by another hole is cut in two bitten pieces. Its own full cylinder (or plain
        prism) removes exactly the same material, because the extra it covers is already empty."""
        infos = [self.describe(f) for f in piece.Faces]
        for share, kind, d, p0 in self.readings(piece.Faces, infos)[:3]:
            if share < 0.4: break
            cand = (kind, d, p0)
            fits = self.fits(cand)
            plain_odd = [k for k, i in enumerate(infos) if not fits(i)]
            if not plain_odd: continue
            wider = self.with_caps(piece.Faces, plain_odd)
            try:
                for odd in ([plain_odd] if wider == plain_odd else [plain_odd, wider]):
                    whole = piece.defeaturing([piece.Faces[k] for k in odd])
                    if whole.isNull() or not whole.isValid() or len(whole.Solids) != 1: continue
                    whole = whole.Solids[0]
                    if whole.common(S).Volume > small or piece.cut(whole).Volume > small: continue
                    got = self.plain(whole, None, cand)
                    if got: return got
            except Exception as e:
                dbg("step: carried_through failed:", e)
        return None

    def added(self, piece, S, small, depth):
        """A boss: plain, or plain once carried into the body it stands on, else read in its own right."""
        got = self.plain(piece)
        if got: return got
        if self.late(): return {"op": "shape", "shape": piece, "kind": "solid"}
        infos = [self.describe(f) for f in piece.Faces]
        for share, kind, d, p0 in self.readings(piece.Faces, infos)[:3]:
            if share < 0.4: break
            cand = (kind, d, p0)
            fits = self.fits(cand)
            plain_odd = [k for k, i in enumerate(infos) if not fits(i)]
            if not plain_odd: continue
            wider = self.with_caps(piece.Faces, plain_odd)
            try:
                for odd in ([plain_odd] if wider == plain_odd else [plain_odd, wider]):
                    whole = piece.defeaturing([piece.Faces[k] for k in odd])
                    if whole.isNull() or not whole.isValid() or len(whole.Solids) != 1: continue
                    whole = whole.Solids[0]
                    if whole.cut(S).Volume > small or piece.cut(whole).Volume > small: continue
                    got = self.plain(whole, None, cand)
                    if got: return got
            except Exception as e:
                dbg("step: added failed:", e)
        got = self.turned_on(piece, S, small)
        if got: return got
        return self.recognise(piece, depth + 1)

    def turned_on(self, piece, S, small):
        """An addition turned about an axis of its own - a ridge round a neck, set at a slight angle to it.
        Only the part of its outline that stands clear of the body shows: lines that stop where the body's
        surface cuts them off. They are carried on into the body and joined there by a line along the
        ridge's own axis - how a ridge is drawn, its foot sunk into what it stands on. The ring that makes
        is kept only if it lies wholly in the solid and has the whole piece in it; then body and ring
        together are the solid, exactly."""
        infos = [self.describe(f) for f in piece.Faces]
        for share, kind, d, p0 in self.readings(piece.Faces, infos)[:3]:
            if kind != "revolve" or share < 0.4 or self.late(): continue
            try:
                edges, u, w = self.outline_of(piece, d, p0)
                segs = self.edges_to_segs(edges, [0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0])
                if len(segs) < 2 or any(sg[0] == "C" for sg in segs): continue
                ends = [seg_ends(sg) for sg in segs]
                loose = [(k, i) for k, e in enumerate(ends) for i in (0, 1)
                         if all(min(pdist(e[i], a), pdist(e[i], b)) > 1e-4 for j, (a, b) in enumerate(ends) if j != k)]
                if len(loose) != 2 or loose[0][0] == loose[1][0] or any(segs[k][0] != "L" for k, _ in loose): continue
                reach = [q[0] for e in ends for q in e]
                height = max(reach) - min(reach)                    # how far the ridge stands out
                if height < 1e-6: continue
                free = min(ends[k][i][0] for k, i in loose)
                tol = max(small, 1e-5 * piece.Volume)
                for dip in (0.25, 0.5, 1.0):
                    r_in = max(0.0, free - dip * height)
                    new, foot = list(segs), []
                    for k, i in loose:
                        e, b = ends[k][i], ends[k][1 - i]
                        ln = pdist(e, b)
                        way = ((e[0] - b[0]) / ln, (e[1] - b[1]) / ln)
                        if way[0] < -0.05:                          # the line runs inwards: carried on as it goes
                            q = (r_in, e[1] + way[1] * (e[0] - r_in) / -way[0])
                            new[k] = ("L", b, q)
                        else:                                       # it runs along the axis: straight in from its end
                            q = (r_in, e[1])
                            new.append(("L", e, q))
                        foot.append(q)
                    if pdist(foot[0], foot[1]) > 1e-7: new.append(("L", foot[0], foot[1]))
                    loops = chain_loops(new)
                    if len(loops) != 1 or len(loops[0]) != len(new): break
                    ir = {"op": "revolve", "frame": (p0, u, d), "segs": new, "base": p0, "axis": d, "angle": 360.0, "kind": "turned",
                          "intent": "revolve"}
                    ring = self.solid_of(ir)
                    if ring.isNull() or not ring.isValid() or ring.Volume <= 0: break
                    if ring.cut(S).Volume > tol: break              # it stands out of the solid somewhere: not this
                    if piece.cut(ring).Volume > tol: continue       # not all of the piece is in it yet: deeper
                    dbg("step:   an addition of %.3f turned about its own axis %s: an outline of %d lines, its foot %.3f into the body" % (
                        piece.Volume, [round(c, 4) for c in d], len(new), free - r_in))
                    return ir
            except Exception as e:
                dbg("step:   an addition turned about its own axis: %s" % e)
        return None

    # ---- a fillet / chamfer of one size on the body's edges
    def as_blend(self, body, target, base, odd_infos):
        kinds = set(i[0] for i in odd_infos)
        if "other" in kinds or "cone" in kinds: return None
        edges = []
        skin = Part.makeCompound(target.Shells)
        for e in body.Edges:
            try:
                mid = e.valueAt(0.5 * (e.FirstParameter + e.LastParameter))
                if skin.distToShape(Part.Vertex(mid))[0] > 1e-6: edges.append(e)
            except Exception:
                continue
        if not edges or len(edges) > 400: return None
        if "cyl" in kinds:
            sizes = sorted(set(round(i[3], 6) for i in odd_infos if i[0] == "cyl"))[:3]
            kind = "fillet"
        else:
            e = edges[0]
            mid = e.valueAt(0.5 * (e.FirstParameter + e.LastParameter))
            sizes = [round(skin.distToShape(Part.Vertex(mid))[0] * math.sqrt(2.0), 6)]
            kind = "chamfer"
        for size in sizes:
            try:
                trial = body.makeFillet(size, edges) if kind == "fillet" else body.makeChamfer(size, edges)
                if same_solid(trial, target):
                    dbg("step: one %s of %.4g on %d edges reproduces the solid" % (kind, size, len(edges)))
                    return {"op": "edge_blend", "kind": kind, "sizes": [size] * len(edges), "child": base, "edges": edges, "ref": target}
            except Exception as e:
                dbg("step: %s %.4g failed: %s" % (kind, size, e))
        return None

    # ---- cuts built from the odd faces themselves
    def cuts_over_faces(self, S, rest, odd_faces, odd_infos, small):
        """For what is left of the voids: one cut per face that bounds them. A flat face (a chamfer, a
        slanted cut) is a cut over its own outline; a rounded edge is a cut whose sketch carries the arc;
        a bore is its cylinder. A cut is used only if it removes nothing the solid keeps. What these do
        not cover stays as fixed geometry."""
        comp = Part.makeCompound(rest)
        made = []
        for f, i in list(zip(odd_faces, odd_infos))[:160]:
            if self.late(): break
            try:
                t = self.cut_over_plane(f, i, comp, small) if i[0] == "plane" else self.cut_along_round(f, i) if i[0] == "cyl" else None
                if t and t["shape"].common(S).Volume <= small and t["shape"].common(comp).Volume > small: made.append(t)
            except Exception as e:
                dbg("step: cut over a face failed:", e)
        out = [t["ir"] for t in made]
        left = comp.cut([t["shape"] for t in made]) if made else comp
        for p in left.Solids:
            if p.Volume > small: out.append({"op": "shape", "shape": p, "kind": "remainder"})
        return out

    def cut_over_plane(self, f, info, comp, small):
        u0, u1, v0, v1 = f.ParameterRange
        n = vnorm(_v3(f.normalAt(0.5 * (u0 + u1), 0.5 * (v0 + v1))))      # out of the solid
        reach = comp.BoundBox.DiagonalLength + 1.0
        column = f.extrude(V(*vmul(n, reach))).common(comp)
        if column.Volume <= small: return None
        pf = info[2]
        h = max(vdot(vsub(_v3(q.Point), pf), n) for q in column.Vertexes)
        if h <= 1e-6: return None
        h = snap(h)
        u, v = TreeConverter.plane_axes(n)
        o = vmul(n, vdot(pf, n))                             # the part origin, projected onto the face's plane
        segs = []
        for w in f.Wires: segs += self.edges_to_segs(w.Edges, o, u, v)
        if not self.sound(segs): return None
        return {"ir": {"op": "extrude", "frame": (o, u, v), "segs": segs, "dir": n, "len": h, "kind": "cut over a face"},
                "shape": f.extrude(V(*vmul(n, h)))}

    def cut_along_round(self, f, info):
        a, centre, r = canon_dir(info[1]), info[2], info[3]
        u0, u1, v0, v1 = f.ParameterRange
        um, vm = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
        pm = _v3(f.valueAt(um, vm))
        radial = vsub(vsub(pm, centre), vmul(a, vdot(vsub(pm, centre), a)))
        convex = vdot(_v3(f.normalAt(um, vm)), radial) > 0
        ts = sorted([vdot(_v3(f.valueAt(u0, v0)), a), vdot(_v3(f.valueAt(u0, v1)), a)])
        z0, z1 = snap(ts[0]), snap(ts[1])
        if z1 - z0 < 1e-6: return None
        u, v = TreeConverter.plane_axes(a)
        o = vmul(a, z0)
        def to2(p): return (vdot(vsub(p, o), u), vdot(vsub(p, o), v))
        def to3(q): return V(*vadd(o, vadd(vmul(u, q[0]), vmul(v, q[1]))))
        c2 = to2(vadd(centre, vmul(a, z0 - vdot(centre, a))))
        if not convex:
            # a bore: its cylinder over the length of the face
            base = vadd(o, vadd(vmul(u, c2[0]), vmul(v, c2[1])))
            return {"ir": {"op": "frustum", "o": base, "d": a, "h": z1 - z0, "r0": r, "r1": r, "u": u, "v": v},
                    "shape": Part.makeCylinder(r, z1 - z0, V(*base), V(*a))}
        span = u1 - u0
        if span <= 1e-6 or span >= math.pi - 1e-6: return None
        e0, e1 = to2(_v3(f.valueAt(u0, vm))), to2(_v3(f.valueAt(u1, vm)))
        m2 = to2(pm)
        bis = (m2[0] - c2[0], m2[1] - c2[1]); bl = math.hypot(bis[0], bis[1]) or 1.0
        k = r / math.cos(0.5 * span)
        corner = (c2[0] + bis[0] / bl * k, c2[1] + bis[1] / bl * k)          # where the two faces met before the round
        a0 = math.atan2(e0[1] - c2[1], e0[0] - c2[0]); a1 = math.atan2(e1[1] - c2[1], e1[0] - c2[0])
        if (a1 - a0) % (2 * math.pi) > math.pi: a0, a1, e0, e1 = a1, a0, e1, e0
        while a1 <= a0: a1 += 2 * math.pi
        segs = [("L", corner, e0), ("A", c2, r, a0, a1), ("L", e1, corner)]
        if not self.sound(segs): return None
        wire = Part.Wire([Part.LineSegment(to3(corner), to3(e0)).toShape(),
                          Part.Arc(to3(e0), to3((c2[0] + (m2[0] - c2[0]), c2[1] + (m2[1] - c2[1]))), to3(e1)).toShape(),
                          Part.LineSegment(to3(e1), to3(corner)).toShape()])
        return {"ir": {"op": "extrude", "frame": (o, u, v), "segs": segs, "dir": a, "len": z1 - z0, "kind": "cut along a rounded edge"},
                "shape": Part.Face(wire).extrude(V(*vmul(a, z1 - z0)))}


# ───────────────────────────────────────────── features -> the app's own model script (an imported STEP, made editable)
def _num(x):
    """A number as the script writes it: no noise digits, no "-0"."""
    s = ("%.6f" % x).rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


class DslWriter(object):
    """An imported STEP as a model the app can edit: the features read out of its solids, written as the
    app's own script (sketch / extrude / revolve / loft / cylinder, union / subtract, circularPattern),
    with the dimensions a user would change declared as parameters at its top:

      - how far a pad, a boss or a blind pocket runs along X, Y or Z;
      - where the straight sides of an outline lie (the length and width of a plate or of a pocket, the
        diameters and shoulder lengths of a turned profile), and the radius of its rounded corners;
      - the diameter of each size of round hole, and how many times a pattern repeats.

    A face a parameter puts somewhere is a LEVEL along X, Y or Z, and every other coordinate that lies on
    that level is written as the same expression - so what stands on a pad moves with its height, a hole
    through it stays a hole through it, a pocket that starts at its top face still does.

    A sketch is drawn by its corners (roundedPoly: corner points and the radius at each) wherever its
    arcs are corner rounds, so that the rounds are solved again when a side moves. Any other outline is
    drawn as it is, with plain numbers.

    A piece no feature was read for is written as what it is - fixed geometry, exactly as in the file:

        solid1 = box(41.2, 30, 12.5, "imported:3fa9c2d1e0b7a455")

    The three numbers are its size (all a reader that does not know the word sees: a block); the key names
    its geometry, which travels beside the script (`solids`: key -> STEP bytes) and is held by whoever
    builds it. So every part can be written, whole: what was read has parameters, the rest is still there.

    What the script has no word for at all - a fillet on chosen edges - is left out, and listed in
    `left_out`: the caller decides whether the script may stand in for the part."""
    MAX_PARAMS = 30
    MAX_LEVELS = 6                 # more sides than this along one direction of one sketch, and it is drawn as it is
    PLANES = {2: ("xy", 0, 1), 1: ("xz", 0, 2), 0: ("yz", 1, 2)}       # the axis a sketch is square to -> (plane, its x, its y as world axes)
    WORD = ("Length", "Width", "Height")

    def __init__(self, rec=None):
        self.rec = rec                      # works a reading out as a solid, where the writer needs one
        self.params, self.lines, self.left_out = [], [], []
        self.pieces = []                    # fixed geometry the script names: [(key, kind, volume, STEP bytes)]
        self.levels = ([], [], [])          # per world axis: [(coordinate, expression)]
        self.names, self.holes, self.discs = {}, {}, {}
        self.rounds = {}                    # id(an extrusion) -> [((s, t), r)]: corners of its sketch that a fillet rounds
        self.counts = {}                    # id(a pattern) -> the parameter its count is (a pattern written in parts has ONE count)
        self.radial = {}                    # direction of a turning axis -> [(radius, expression)]: one diameter, one parameter

    # ---- names, parameters, expressions
    def var(self, base):
        self.names[base] = self.names.get(base, 0) + 1
        return "%s%d" % (base, self.names[base])

    def say(self, text):
        self.lines.append(text)

    def styled(self, label):
        """A parameter's label under the job's standard (parameters.labels.<kind>), and its kind. The kind is
        what the label says before its value: "Hole diameter 8" is a hole_diameter."""
        m = re.match(r"^(.*?)(?:\s+(-?[0-9][0-9.]*))?$", label)
        base, value = (m.group(1), m.group(2)) if m else (label, None)
        kind = "_".join(base.strip().lower().split())
        template = std("parameters.labels." + kind)
        if not template: return label, kind
        n = 1 + sum(1 for q in self.params if q.get("kind") == kind)
        return " ".join(template.replace("{value}", value or "").replace("{n}", str(n)).split()), kind

    def param(self, label, value, prefix, whole=False):
        if len(self.params) >= int(std("parameters.max", self.MAX_PARAMS)) or value <= 0: return None
        label, kind = self.styled(label)
        used = set(p["label"] for p in self.params)
        full, k = label, 1
        while full in used:
            k += 1; full = "%s (%d)" % (label, k)
        if whole: lo, hi, step = 1, max(2 * int(value), int(value) + 4), 1
        else:
            step = 0.1 if value < 50 else 0.5 if value < 500 else 1
            lo = round(max(value * float(std("parameters.min_factor", 0.2)), step), 3)
            hi = round(value * float(std("parameters.max_factor", 3.0)), 3)
        name = self.var(prefix)
        self.params.append({"name": name, "label": full, "value": float(_num(value)), "min": lo, "max": hi, "step": step, "kind": kind})
        return name

    @staticmethod
    def _lit(e):
        try: return float(e)
        except ValueError: return None

    @classmethod
    def add(cls, a, b):
        x, y = cls._lit(a), cls._lit(b)
        if x is not None and y is not None: return _num(x + y)
        if y == 0: return a
        if x == 0: return b
        if y is not None and y < 0: return "%s - %s" % (a, _num(-y))
        return "%s + %s" % (a, "(%s)" % b if " " in b or b.startswith("-") else b)

    @classmethod
    def sub(cls, a, b):
        x, y = cls._lit(a), cls._lit(b)
        if x is not None and y is not None: return _num(x - y)
        if y == 0: return a
        if b == "-" + a and a.endswith(" / 2"): return a[:-4]         # from -w / 2 to w / 2 is w
        if a.startswith(b + " + "): return a[len(b) + 3:]             # from L to L + p is p
        if y is not None and y < 0: return "%s + %s" % (a, _num(-y))
        return "%s - %s" % (a, "(%s)" % b if " " in b or b.startswith("-") else b)

    # ---- levels: where a parameter puts a face
    def known(self, axis, value):
        return any(abs(val - value) < 1e-6 for val, _ in self.levels[axis])

    def lv(self, axis, value):
        for val, expr in self.levels[axis]:
            if abs(val - value) < 1e-6: return expr
        return _num(value)

    def put(self, axis, value, expr):
        if not self.known(axis, value): self.levels[axis].append((value, expr))

    def span(self, k, lo, hi, cutting):
        """A feature that runs from lo to hi along world axis k: (where it starts, how far it runs), as
        expressions. Between two known levels it simply spans them. Otherwise its length is a parameter,
        and the end that was not known becomes a level of its own."""
        klo, khi = self.known(k, lo), self.known(k, hi)
        if klo and khi: return self.lv(k, lo), self.sub(self.lv(k, hi), self.lv(k, lo))
        size = hi - lo
        p = self.param("%s %s" % ("Depth" if cutting else self.WORD[k], _num(round(size, 3))), size, "h")
        if p is None: return self.lv(k, lo), self.sub(self.lv(k, hi), self.lv(k, lo))
        if khi: self.put(k, lo, self.sub(self.lv(k, hi), p))        # it hangs from a known face
        else:
            self.put(k, lo, _num(lo))                               # it stands on its lower face, which stays where it is
            self.put(k, hi, self.add(self.lv(k, lo), p))
        return self.lv(k, lo), p

    def hole(self, r, hole=True):
        """The radius of a round hole (or of a round boss or disc), as half the parameter all of that
        diameter share."""
        key, table = round(2.0 * r, 4), (self.holes if hole else self.discs)
        if key not in table: table[key] = self.param("%s %s" % ("Hole diameter" if hole else "Diameter", _num(key)), 2.0 * r, "d")
        return "%s / 2" % table[key] if table[key] else _num(r)

    # ---- placing what was built at the origin
    @staticmethod
    def world_axis(d):
        for k in range(3):
            if abs(abs(d[k]) - 1.0) < 1e-9: return k, (1.0 if d[k] > 0 else -1.0)
        return None, 0.0

    def placed(self, var, x, y, z, o):
        """A shape built in its own frame (x, y, z its axes in the world, o its origin), put in place:
        turned about X, then Y, then Z, then moved."""
        R = [[x[r], y[r], z[r]] for r in range(3)]
        if abs(abs(R[2][0]) - 1.0) < 1e-9:
            b = -math.copysign(math.pi / 2.0, R[2][0]); a = math.atan2(-R[1][2], R[1][1]); g = 0.0
        else:
            b = -math.asin(R[2][0]); a = math.atan2(R[2][1], R[2][2]); g = math.atan2(R[1][0], R[0][0])
        ca, sa, cb, sb, cg, sg = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(g), math.sin(g)
        back = [[cb * cg, sa * sb * cg - ca * sg, ca * sb * cg + sa * sg], [cb * sg, sa * sb * sg + ca * cg, ca * sb * sg - sa * cg], [-sb, sa * cb, ca * cb]]
        if max(abs(back[r][c] - R[r][c]) for r in range(3) for c in range(3)) > 1e-7: raise NotImplementedError("a frame that is no rotation")
        for fn, ang in (("rotateX", a), ("rotateY", b), ("rotateZ", g)):
            if abs(ang) > 1e-9: self.say("%s = %s(%s, %s)" % (var, fn, var, _num(math.degrees(ang))))
        if max(abs(c) for c in o) > 1e-9: self.say("%s = translate(%s, %s, %s, %s)" % (var, var, _num(o[0]), _num(o[1]), _num(o[2])))
        return var

    def joined(self, got, fn):
        if not got: return None
        out = got[0]
        for g in got[1:]:
            nxt = self.var("body"); self.say("%s = %s(%s, %s)" % (nxt, fn, out, g)); out = nxt
        return out

    def mark(self):
        """Where the script stands, so that an attempt can be taken back whole."""
        return (len(self.lines), len(self.params), [list(l) for l in self.levels], dict(self.names), dict(self.holes), dict(self.discs), len(self.left_out),
                dict((k, list(v)) for k, v in self.radial.items()), len(self.pieces))

    def back(self, mark):
        del self.lines[mark[0]:]; del self.params[mark[1]:]
        self.levels = tuple(mark[2]); self.names = mark[3]; self.holes = mark[4]; self.discs = mark[5]
        del self.left_out[mark[6]:]
        self.radial = dict((k, list(v)) for k, v in mark[7].items())
        del self.pieces[mark[8]:]

    def gone(self, n):
        vol = None
        if n["op"] == "shape":
            try: vol = n["shape"].Volume
            except Exception: pass
        self.left_out.append((n.get("kind") or n["op"], vol))

    @property
    def solids(self):
        """The geometry of the fixed pieces the script names: key -> STEP bytes."""
        return dict((key, data) for key, _, _, data in self.pieces)

    def fixed(self, n):
        """A piece no feature was read for, as the fixed geometry it is: its STEP, named by what is in it."""
        shape = n["shape"]
        if shape.isNull() or not shape.Solids: raise ValueError("a fixed piece that is no solid")
        fd, path = tempfile.mkstemp(suffix=".step", prefix="arc-piece-")
        os.close(fd)
        try:
            shape.exportStep(path)
            data = open(path, "rb").read()
        finally:
            try: os.remove(path)
            except Exception: pass
        if len(data) < 200: raise ValueError("the piece could not be written out")
        # (named by its geometry, not by the file's own header: the same piece is the same key every time)
        body = data[data.find(b"DATA;"):] if b"DATA;" in data else data
        key = hashlib.sha1(body).hexdigest()[:16]
        bb = shape.BoundBox
        var = self.var("solid")
        self.say('%s = box(%s, "imported:%s")' % (var, ", ".join(_num(max(round(x, 3), 0.001)) for x in (bb.XLength, bb.YLength, bb.ZLength)), key))
        self.pieces.append((key, n.get("kind") or "solid", shape.Volume, data))
        return var

    # ---- the tree
    def emit(self, n, cutting=False):
        op = n["op"]
        mark = self.mark()
        try:
            if op == "shape": return self.fixed(n)
            if op == "extrude": return self.extrude(n, cutting)
            if op == "frustum": return self.frustum(n, cutting)
            if op == "revolve": return self.revolve(n)
            if op == "loft": return self.loft(n, cutting)
            if op == "polar": return self.polar(n, cutting)
            if op == "union": return self.joined([v for v in (self.emit(k, cutting) for k in n["kids"]) if v], "union")
            if op == "common":
                got = [self.emit(k, cutting) for k in n["kids"]]
                if all(got): return self.joined(got, "intersect")
                raise NotImplementedError("a common of pieces the script cannot say")
            if op == "cut":
                base = self.emit(n["base"], cutting)
                if base is None: return None
                for t in n["tools"]:
                    for one in self.one_by_one(t):
                        tool = self.emit(one, True)
                        if tool:
                            nxt = self.var("body"); self.say("%s = subtract(%s, %s)" % (nxt, base, tool)); base = nxt
                return base
            if op == "edge_blend":
                got = self.blend(n, cutting)
                if got: return got
            if op in ("blend", "edge_blend"):
                self.left_out.append((n.get("kind") or "fillet", None))      # a fillet on chosen edges: the body without it
                return self.emit(n["child"], cutting)
        except Exception as e:
            dbg("script: %s not written: %s" % (op, e))
            self.back(mark)
        self.gone(n)
        return None

    @staticmethod
    def one_by_one(t):
        """Cutters read out of one cut run through each other and far past the part: joined into one tool
        first, a kernel loses some of them (StepRecogniser.cutters). They are taken out one kind at a
        time - each kind repeated round the axis on its own, all with the one count."""
        if t["op"] == "polar" and len(t["kids"]) > 1 and any(k.get("apart") for k in t["kids"]):
            return [dict(t, kids=[k], same_count=id(t)) for k in t["kids"]]
        if t["op"] == "union" and any(k.get("apart") for k in t["kids"]): return list(t["kids"])
        return [t]

    def blend(self, n, cutting):
        """A fillet or chamfer the script can say: one size on EVERY edge of the body - fillet(body, r) -
        or a fillet on the upright corners of an extruded outline, which is the radius of those corners
        in its sketch. -> the body's name, or None (the caller then leaves the blend out)."""
        sizes = sorted(set(round(x, 6) for x in n["sizes"]))
        if len(sizes) != 1 or self.rec is None: return None
        size, fillet = sizes[0], n["kind"] == "fillet"
        mark = self.mark()
        # The body the blend is on, under whatever is cut out of it: a block filleted all round and then
        # drilled is said in that order, and its holes keep their sharp edges.
        under, tools = n["child"], []
        while under["op"] == "cut": under, tools = under["base"], list(under["tools"]) + tools
        try:
            body = self.rec.solid_of(under)
            if len([e for e in body.Edges if e.Length > 1e-7]) == len(n["edges"]):
                out = self.emit(under, cutting)
                if out:
                    p = self.param("%s %s" % ("Fillet radius" if fillet else "Chamfer", _num(size)), size, "r")
                    nxt = self.var("body")
                    self.say("%s = %s(%s, %s)" % (nxt, "fillet" if fillet else "chamfer", out, p or _num(size))); out = nxt
                    for t in tools:
                        tool = self.emit(t, True)
                        if tool:
                            nxt = self.var("body"); self.say("%s = subtract(%s, %s)" % (nxt, out, tool)); out = nxt
                    return out
                self.back(mark)
        except Exception as e:
            dbg("script: a %s on every edge: %s" % (n["kind"], e)); self.back(mark)
        if not fillet: return None
        # the edges of an extruded outline that stand along its direction: corners of its sketch
        ex = n["child"]
        while ex["op"] == "cut": ex = ex["base"]
        if ex["op"] != "extrude":
            dbg("script: the fillet is on a %s, not on an extruded outline" % ex["op"]); return None
        o, u, v = ex["frame"]
        d = vnorm(ex["dir"])
        at = []
        for e in n["edges"]:
            a, b = _v3(e.Vertexes[0].Point), _v3(e.Vertexes[-1].Point)
            if type(e.Curve).__name__ not in ("Line", "LineSegment") or vlen(vcross(vsub(b, a), d)) > 1e-6 * max(vlen(vsub(b, a)), 1e-9):
                dbg("script: the fillet is on an edge that does not stand along the extrusion (%s, %s -> %s)" % (
                    type(e.Curve).__name__, [round(x, 3) for x in a], [round(x, 3) for x in b])); return None
            rel = vsub(a, o)
            at.append(((vdot(rel, u), vdot(rel, v)), size))
        self.rounds[id(ex)] = at
        try:
            child = self.emit(n["child"], cutting)
            if child and not self.rounds.get(id(ex)): return child          # every one of them was a corner of the sketch
            dbg("script: %d filleted edges are not corners of the sketch" % len(self.rounds.get(id(ex)) or []))
        except Exception as e:
            dbg("script: a fillet as corner radii: %s" % e)
        self.rounds.pop(id(ex), None)
        self.back(mark)
        return None

    # ---- a sketch
    @staticmethod
    def items(loop, to2, flip):
        """A loop in the sketch's own coordinates, in the order it is travelled: ("L", from, to),
        ("A", centre, r, from, to, counter-clockwise?), ("C", centre, r), ("S", points)."""
        out = []
        for s, rev in loop:
            if s[0] == "S": out.append(("S", [to2(p) for p in s[1]]))
            elif s[0] == "C": out.append(("C", to2(s[1]), s[2]))
            elif s[0] == "L":
                p, q = to2(s[1]), to2(s[2])
                out.append(("L", q, p) if rev else ("L", p, q))
            else:
                c, r, a0, a1 = s[1], s[2], s[3], s[4]
                p = to2((c[0] + r * math.cos(a0), c[1] + r * math.sin(a0)))
                q = to2((c[0] + r * math.cos(a1), c[1] + r * math.sin(a1)))
                ccw = not flip                         # as drawn it runs counter-clockwise - unless the plane is seen from behind
                if rev: p, q, ccw = q, p, not ccw
                out.append(("A", to2(c), r, p, q, ccw))
        return out

    @staticmethod
    def corners(items):
        """A loop of lines whose arcs are all corner rounds, as its corners [(x, y, r)] - or None."""
        n = len(items)
        if n < 3 or any(it[0] not in ("L", "A") for it in items): return None
        out = []
        for idx, it in enumerate(items):
            if it[0] != "L": continue
            nxt = items[(idx + 1) % n]
            if nxt[0] == "L":
                out.append((it[2][0], it[2][1], 0.0)); continue
            after = items[(idx + 2) % n]
            if after[0] != "L" or after is it: return None
            c, r, p, q = nxt[1], nxt[2], nxt[3], nxt[4]
            d1 = (it[2][0] - it[1][0], it[2][1] - it[1][1]); d2 = (after[2][0] - after[1][0], after[2][1] - after[1][1])
            l1, l2 = math.hypot(*d1), math.hypot(*d2)
            # the round meets both lines along them, and turns less than half way round
            if abs(d1[0] * (p[0] - c[0]) + d1[1] * (p[1] - c[1])) > 1e-6 * l1 * r: return None
            if abs(d2[0] * (q[0] - c[0]) + d2[1] * (q[1] - c[1])) > 1e-6 * l2 * r: return None
            den = d1[0] * d2[1] - d1[1] * d2[0]
            if abs(den) < 1e-9 * l1 * l2: return None
            t = ((after[1][0] - it[1][0]) * d2[1] - (after[1][1] - it[1][1]) * d2[0]) / den
            out.append((it[1][0] + t * d1[0], it[1][1] + t * d1[1], r))
        return out if len(out) >= 3 and len(out) + sum(1 for it in items if it[0] == "A") == n else None

    def levelise(self, items, space, cutting):
        """Parameters for the straight sides of a sketch that run along its axes. `space` says what each
        sketch axis is: None (nothing), ("world", axis, offset) or ("radial", table)."""
        for which in (0, 1):
            sp = space[which]
            if sp is None: continue
            vals = []
            for it in items:
                if it[0] == "L" and abs(it[1][which] - it[2][which]) < 1e-9 and not any(abs(v - it[1][which]) < 1e-6 for v in vals):
                    vals.append(it[1][which])
            if not vals or len(vals) > self.MAX_LEVELS: continue
            if sp[0] == "radial":
                for v in sorted(vals, reverse=True):
                    if v > 1e-6 and not any(abs(v - x) < 1e-6 for x, _ in sp[1]):
                        p = self.param("Diameter %s" % _num(round(2.0 * v, 3)), 2.0 * v, "d")
                        if p: sp[1].append((v, "%s / 2" % p))
                continue
            axis, off = sp[1], sp[2]
            W = sorted(off + v for v in vals)
            fresh = [w for w in W if not self.known(axis, w)]
            word = self.WORD[axis]
            for w in sorted(fresh, reverse=True):          # a pair of sides either side of the origin: one size
                if w > 1e-6 and any(abs(x + w) < 1e-6 for x in fresh) and not self.known(axis, w):
                    p = self.param("%s %s" % (word, _num(round(2.0 * w, 3))), 2.0 * w, "w")
                    if p:
                        self.put(axis, w, "%s / 2" % p); self.put(axis, -w, "-%s / 2" % p)
            fresh = [w for w in W if not self.known(axis, w)]
            if not fresh: continue
            have = [w for w in W if self.known(axis, w)]
            anchor = min(have) if have else fresh.pop(0)   # the others are measured from a side that stays
            self.put(axis, anchor, _num(anchor))
            for w in fresh:
                dist = w - anchor
                p = self.param("%s %s" % (word, _num(round(abs(dist), 3))), abs(dist), "w")
                if p: self.put(axis, w, self.add(self.lv(axis, anchor), p) if dist > 0 else self.sub(self.lv(axis, anchor), p))

    def coord(self, space, which, value):
        sp = space[which]
        if sp is None: return _num(value)
        if sp[0] == "radial":
            for v, expr in sp[1]:
                if abs(v - value) < 1e-6: return expr
            return _num(value)
        w = sp[2] + value
        return self.sub(self.lv(sp[1], w), _num(sp[2])) if self.known(sp[1], w) else _num(value)

    def draw(self, sk, loop, to2, flip, space, hole=False, cutting=False, rounds=None, sized=False):
        """One closed loop into the sketch `sk`. `rounds`: corners (in the loop's own coordinates) that a
        fillet rounds, each taken off the list as it is found. `sized`: a circle's diameter is a parameter
        even in a sketch that is not square to the world's axes (a slanted hole read on its own)."""
        items = self.items(loop, to2, flip)
        X = lambda v: self.coord(space, 0, v)
        Y = lambda v: self.coord(space, 1, v)
        if len(items) == 1 and items[0][0] == "C":
            c, r = items[0][1], items[0][2]
            return self.say("%s.circle(%s, %s, %s)" % (sk, X(c[0]), Y(c[1]), self.hole(r, hole) if (space[0] is not None or sized) else _num(r)))
        if len(items) == 1 and items[0][0] == "S":
            pts = items[0][1] + items[0][1][:1]
            return self.say("%s.spline([%s])" % (sk, ", ".join("[%s, %s]" % (_num(p[0]), _num(p[1])) for p in pts)))
        cs = self.corners(items)
        if cs is not None and rounds:
            for (pt, r) in list(rounds):
                q = to2(pt)
                for i, c in enumerate(cs):
                    if c[2] <= 1e-9 and abs(c[0] - q[0]) < 1e-6 and abs(c[1] - q[1]) < 1e-6:
                        cs[i] = (c[0], c[1], r); rounds.remove((pt, r)); break
        if cs is not None:
            self.levelise(items, space, cutting)
            radii = sorted(set(round(c[2], 6) for c in cs if c[2] > 1e-9))
            rad = None
            if len(radii) == 1 and sum(1 for c in cs if c[2] > 1e-9) >= 2:
                rad = self.param("Corner radius %s" % _num(radii[0]), radii[0], "r")
            if all(c[2] <= 1e-9 for c in cs):
                return self.say("%s.polygon([%s])" % (sk, ", ".join("[%s, %s]" % (X(c[0]), Y(c[1])) for c in cs)))
            return self.say("%s.roundedPoly([%s])" % (sk, ", ".join(
                "[%s, %s%s]" % (X(c[0]), Y(c[1]), ", %s" % (rad or _num(c[2])) if c[2] > 1e-9 else "") for c in cs)))
        for it in items:
            if it[0] == "L":
                self.say("%s.line(%s, %s, %s, %s)" % (sk, _num(it[1][0]), _num(it[1][1]), _num(it[2][0]), _num(it[2][1])))
            elif it[0] == "A":
                c, r, p, q, ccw = it[1], it[2], it[3], it[4], it[5]
                if not ccw: p, q = q, p
                a1 = math.degrees(math.atan2(p[1] - c[1], p[0] - c[0])); a2 = math.degrees(math.atan2(q[1] - c[1], q[0] - c[0]))
                while a2 <= a1 + 1e-9: a2 += 360.0
                self.say("%s.arc(%s, %s, %s, %s, %s)" % (sk, _num(c[0]), _num(c[1]), _num(r), _num(a1), _num(a2)))
            else:
                raise NotImplementedError("a %s inside an outline" % it[0])

    @staticmethod
    def depths(loops):
        """How deep each loop of a sketch lies inside the others: 0 an outline, 1 a hole in it, 2 an island."""
        polys = []
        for loop in loops:
            pts = []
            for s, rev in loop:
                if s[0] == "C": pts += [(s[1][0] + s[2] * math.cos(i * math.pi / 8), s[1][1] + s[2] * math.sin(i * math.pi / 8)) for i in range(16)]
                elif s[0] == "S": pts += list(s[1])
                elif s[0] == "L": pts.append(s[2] if rev else s[1])
                else:
                    a0, a1 = (s[4], s[3]) if rev else (s[3], s[4])
                    pts += [(s[1][0] + s[2] * math.cos(a0 + (a1 - a0) * i / 8.0), s[1][1] + s[2] * math.sin(a0 + (a1 - a0) * i / 8.0)) for i in range(8)]
            polys.append(pts)
        return [sum(1 for j, q in enumerate(polys) if j != i and StepRecogniser.inside(p[0], q)) for i, p in enumerate(polys)]

    def nested(self, shapes):
        """Extrusions of the loops of one sketch [(depth, name)] as one shape: outlines joined, holes cut."""
        out = None
        for depth in sorted(set(d for d, _ in shapes)):
            for _, v in (s for s in shapes if s[0] == depth):
                if out is None: out = v
                else:
                    nxt = self.var("body"); self.say("%s = %s(%s, %s)" % (nxt, "subtract" if depth % 2 else "union", out, v)); out = nxt
        return out

    # ---- features
    def prism(self, loops, frame, length, cutting, base, rounds=None, as_is=False):
        """The loops of a sketch in `frame`, extruded `length` along its normal. `as_is`: where it starts
        and how far it runs are plain numbers (a hole in a body that is kept as it is)."""
        o, u, v = frame
        nrm = vcross(u, v)
        k, sgn = self.world_axis(nrm)
        depths = self.depths(loops)
        shapes = []
        if k is None:
            for loop, dp in zip(loops, depths):
                sk = self.var("sk"); self.say('%s = sketch("xy")' % sk)
                self.draw(sk, loop, lambda p: p, False, (None, None), hole=bool(cutting) != bool(dp % 2), rounds=rounds, sized=as_is)
                body = self.var(base); self.say("%s = extrude(%s, %s)" % (body, sk, _num(length)))
                shapes.append((dp, body))
            return self.placed(self.nested(shapes), u, v, nrm, o)
        plane, i, j = self.PLANES[k]
        lo, hi = sorted((o[k], o[k] + sgn * length))
        flip = (u[i] * v[j] - u[j] * v[i]) < 0
        to2 = lambda p: (o[i] + p[0] * u[i] + p[1] * v[i], o[j] + p[0] * u[j] + p[1] * v[j])
        start, depth = (_num(lo), _num(hi - lo)) if as_is else self.span(k, lo, hi, cutting)
        space = (("world", i, 0.0), ("world", j, 0.0))
        for loop, dp in zip(loops, depths):
            sk = self.var("sk"); self.say('%s = sketch("%s", %s)' % (sk, plane, start))
            self.draw(sk, loop, to2, flip, space, hole=bool(cutting) != bool(dp % 2), cutting=cutting, rounds=rounds)
            body = self.var(base); self.say("%s = extrude(%s, %s)" % (body, sk, depth))
            shapes.append((dp, body))
        return self.nested(shapes)

    def extrude(self, n, cutting):
        segs = TreeConverter.refit(n["segs"]) if n.get("fit") else n["segs"]
        o, u, v = n["frame"]
        if vdot(vcross(u, v), n["dir"]) < 0: o = vadd(o, vmul(n["dir"], n["len"]))      # the same slab, from its other face
        return self.prism(chain_loops(segs), (o, u, v), n["len"], cutting, "cut" if cutting else "pad", rounds=self.rounds.get(id(n)),
                          as_is=bool(n.get("as_is")))

    def frustum(self, n, cutting):
        o, d, h, r0, r1 = n["o"], vnorm(n["d"]), n["h"], n["r0"], n["r1"]
        k, sgn = self.world_axis(d)
        if k is not None and sgn < 0: o, r0, r1 = vadd(o, vmul(d, h)), r1, r0                # the same piece, from its other end
        round_ = abs(r0 - r1) < 1e-9
        body = self.var("cut" if cutting else "cyl")
        if k is None:
            rad = self.hole(r0, bool(cutting)) if round_ and n.get("as_is") else _num(r0)
            self.say("%s = cylinder(%s)" % (body, ", ".join([_num(h), rad] if round_ else [_num(h), _num(r0), _num(r1)])))
            x = TreeConverter.perp(d)
            return self.placed(body, x, vcross(d, x), d, o)
        if n.get("as_is"):
            # a hole in a body that is kept as it is: where it is and how far it runs are that body's business
            start, depth = _num(o[k]), _num(h)
        else:
            start, depth = self.span(k, o[k], o[k] + h, cutting)
        rad = self.hole(r0, bool(cutting)) if round_ else _num(r0)
        self.say("%s = cylinder(%s)" % (body, ", ".join([depth, rad] if round_ else [depth, rad, _num(r1)])))
        if k == 0: self.say("%s = rotateY(%s, 90)" % (body, body))
        if k == 1: self.say("%s = rotateX(%s, -90)" % (body, body))
        at = [start if a == k else self.lv(a, o[a]) for a in range(3)]
        if any(c != "0" for c in at): self.say("%s = translate(%s, %s)" % (body, body, ", ".join(at)))
        return body

    def revolve(self, n):
        if abs(n.get("angle", 360.0) - 360.0) > 1e-9: raise NotImplementedError("a part turn")
        segs = TreeConverter.refit(n["segs"]) if n.get("fit") else n["segs"]
        p0, u, c = n["frame"]
        k, sgn = self.world_axis(c)
        on_z = k == 2 and abs(p0[0]) < 1e-9 and abs(p0[1]) < 1e-9
        # the profile is drawn in the XZ plane (x out from the axis, z along it) and turned about Z
        # (the diameters of everything turned about one direction are kept together: the body, what is put
        # back inside it, a neck on top, three ridges alike - a diameter they share is ONE parameter)
        table = self.radial.setdefault(tuple(round(x, 5) for x in canon_dir(c)), [])
        if on_z: to2, space = (lambda p: (p[0], p0[2] + sgn * p[1])), (("radial", table), ("world", 2, 0.0))
        elif k is not None: to2, space = (lambda p: (p[0], sgn * p[1])), (("radial", table), ("world", k, p0[k]))
        else: to2, space = (lambda p: (p[0], p[1])), (("radial", table), None)
        flip = k is not None and sgn < 0
        got = []
        for loop in chain_loops(segs):
            sk = self.var("sk"); self.say('%s = sketch("xz")' % sk)
            self.draw(sk, loop, to2, flip, space)
            body = self.var("rev"); self.say("%s = revolve(%s)" % (body, sk))
            got.append(body)
        body = self.joined(got, "union")
        if on_z: return body
        if k is None:
            x = vnorm(vsub(u, vmul(c, vdot(u, c))))
            return self.placed(body, x, vcross(c, x), c, p0)
        if k == 0: self.say("%s = rotateY(%s, 90)" % (body, body))
        if k == 1: self.say("%s = rotateX(%s, -90)" % (body, body))
        if max(abs(x) for x in p0) > 1e-9: self.say("%s = translate(%s, %s, %s, %s)" % (body, body, _num(p0[0]), _num(p0[1]), _num(p0[2])))
        return body

    def loft(self, n, cutting):
        secs = n["sections"]
        o0, u, v = secs[0][0]
        nrm = vcross(u, v)
        loop_of = lambda segs: [(segs[0], False)] if segs[0][0] in ("S", "C") else chain_loops(segs)[0]
        if n.get("pad"):
            o = vadd(o0, vmul(n["dir"], n["len"])) if vdot(nrm, n["dir"]) < 0 else o0
            return self.prism([loop_of(secs[0][1])], (o, u, v), n["len"], cutting, "cut" if cutting else "pad")
        k, sgn = self.world_axis(nrm)
        sks = []
        for (o, _, _), segs in secs:
            sk = self.var("sk")
            if k is None:
                rel = vsub(o, o0)
                self.say('%s = sketch("xy", %s)' % (sk, _num(vdot(rel, nrm))))
                self.draw(sk, loop_of(segs), (lambda p, a=vdot(rel, u), b=vdot(rel, v): (a + p[0], b + p[1])), False, (None, None))
            else:
                plane, i, j = self.PLANES[k]
                self.say('%s = sketch("%s", %s)' % (sk, plane, _num(o[k])))
                self.draw(sk, loop_of(segs), (lambda p, o=o: (o[i] + p[0] * u[i] + p[1] * v[i], o[j] + p[0] * u[j] + p[1] * v[j])),
                          (u[i] * v[j] - u[j] * v[i]) < 0, (None, None))
            sks.append(sk)
        body = self.var("cut" if cutting else "loft")
        self.say("%s = loft(%s)" % (body, ", ".join(sks)))
        return body if k is not None else self.placed(body, u, v, nrm, o0)

    def polar(self, n, cutting):
        p0, d = n["axis"]
        k, sgn = self.world_axis(vnorm(d))
        if k is None: raise NotImplementedError("a pattern about a slanted axis")
        one = self.joined([v for v in (self.emit(x, cutting) for x in n["kids"]) if v], "union")
        if one is None: return None
        count = int(n["count"])
        off = [0.0 if a == k else p0[a] for a in range(3)]              # the axis, as far as it is off the world's
        moved = max(abs(x) for x in off) > 1e-9
        # circularPattern turns about Z through the origin: the piece is taken there, repeated and brought back
        out = self.var("ring")
        self.say("%s = %s" % (out, one))
        if moved: self.say("%s = translate(%s, %s, %s, %s)" % (out, out, _num(-off[0]), _num(-off[1]), _num(-off[2])))
        if k == 0: self.say("%s = rotateY(%s, -90)" % (out, out))
        if k == 1: self.say("%s = rotateX(%s, 90)" % (out, out))
        if abs(abs(n["step"]) * count - 360.0) < 1e-6:
            key = n.get("same_count")
            cnt = self.counts.get(key) if key is not None else None
            if cnt is None or not any(q["name"] == cnt for q in self.params):
                cnt = self.param("Count %d" % count, count, "n", whole=True) or str(count)
                if key is not None: self.counts[key] = cnt
            self.say("%s = circularPattern(%s, %s)" % (out, out, cnt))
        else:                                                           # part of a ring: each copy in its place
            first = out
            for i in range(1, count):
                c = self.var("copy"); self.say("%s = rotateZ(%s, %s)" % (c, first, _num(sgn * n["step"] * i)))
                nxt = self.var("ring"); self.say("%s = union(%s, %s)" % (nxt, out, c)); out = nxt
        if k == 0: self.say("%s = rotateY(%s, 90)" % (out, out))
        if k == 1: self.say("%s = rotateX(%s, -90)" % (out, out))
        if moved: self.say("%s = translate(%s, %s, %s, %s)" % (out, out, _num(off[0]), _num(off[1]), _num(off[2])))
        return out

    # ---- the whole script
    def write(self, title, readings):
        """The script for the solids' readings, or None when not one of them can be said."""
        top = self.joined([v for v in (self.emit(ir) for ir in readings) if v], "union")
        if top is None: return None
        if not self.params:
            # nothing in it is a plain dimension (a free-form part): its overall size, at least
            p = self.param("Size percent", 100.0, "size")
            if p:
                nxt = self.var("body"); self.say("%s = scale(%s, %s / 100)" % (nxt, top, p)); top = nxt
        head = ["// %s: read from the STEP file. Its dimensions are the parameters below." % " ".join(str(title).split())]
        if self.pieces:
            n = len(self.pieces)
            head.append("// %s not read as features: kept exactly as in the file - the box(..., \"imported:...\") line%s. Leave %s as %s." % (
                "1 piece was" if n == 1 else "%d pieces were" % n, "" if n == 1 else "s", "it" if n == 1 else "them", "it is" if n == 1 else "they are"))
        head += ['%s = Param.number("%s", %s, %s, %s, %s)' % (p["name"], p["label"], _num(p["value"]), _num(p["min"]), _num(p["max"]), _num(p["step"]))
                 for p in self.params]
        return "\n".join(head + self.lines + [top]) + "\n"


# ───────────────────────────────────────────── document, verification, save
def new_stats():
    return {"sketches": 0, "fully_constrained": 0, "under_constrained": [], "constraints": 0, "dimensions": 0,
            "coincident": 0, "tangent": 0, "horizontal": 0, "vertical": 0, "on_axis": 0, "symmetric": 0, "equal": 0,
            "extrusions": 0, "revolutions": 0, "lofts": 0, "smooth_lofts": 0, "sweeps_as_revolutions": 0, "helices": 0, "booleans": 0,
            "blends": 0, "blends_left_out": 0, "arcs_recovered": 0,
            # free-form pieces of a STEP solid: lofts through their sections, the sections as closed splines
            "section_lofts": 0, "spline_sketches": 0, "layers": 0,
            # cracks inside a solid (faces lying on each other) that its turned outline was drawn without;
            # their area as measured on the solid (hidden_area)
            "cracks_closed": 0, "crack_area": 0.0,
            # values in the file's parameter table (a standard's "parameter_table")
            "table_values": 0,
            "raw_leaves": 0, "raw_kinds": [],
            "merged_coaxial": 0, "holes": 0, "patterned_circles": 0, "merged_profiles": 0,
            "named_dimensions": 0, "marks_in_virtual_space": 0, "labels_placed": 0, "label_overlaps": 0,
            "step_solids": 0, "step_solids_parametric": 0, "step_fixed_volume": 0.0,
            # the PartDesign features the file is written with (the counts above are the model's features)
            "bodies": 0, "helper_bodies": 0, "pads": 0, "pockets": 0, "pd_revolutions": 0, "grooves": 0, "pd_lofts": 0,
            "pd_helices": 0, "pd_fillets": 0, "pd_chamfers": 0, "pd_booleans": 0, "pd_patterns": 0, "base_features": 0,
            "part_workbench_bodies": 0,
            # one rounded body minus another, written as a Part Cut of the two bodies (BodyBuilder.part_cut)
            "part_cuts": 0,
            # blends whose sizes meet at a corner, each written as ONE Part Fillet / Chamfer: [kind, size, size ...]
            "mixed_blends": []}


STD_KINDS = {"PartDesign::Pad": "pad", "PartDesign::Pocket": "pocket", "PartDesign::Revolution": "revolution", "PartDesign::Groove": "groove",
             "PartDesign::AdditiveLoft": "loft", "PartDesign::SubtractiveLoft": "cut_loft", "PartDesign::AdditiveHelix": "helix",
             "PartDesign::SubtractiveHelix": "helix", "PartDesign::PolarPattern": "pattern", "PartDesign::Fillet": "fillet",
             "PartDesign::Chamfer": "chamfer", "PartDesign::Boolean": "boolean"}


def _filled(template, **values):
    out = template
    for k, v in values.items(): out = out.replace("{%s}" % k, str(v))
    return out


def _sketches_of(f):
    """The sketches a feature is drawn from, in order (a loft has several)."""
    out = []
    for prop in ("Profile", "Sections"):
        v = getattr(f, prop, None)
        if v is None: continue
        items = v if prop == "Sections" else [v]
        for it in items:
            o = it[0] if isinstance(it, (tuple, list)) else it
            if o is not None and getattr(o, "TypeId", "") == "Sketcher::SketchObject" and all(o.Name != q.Name for q in out): out.append(o)
    return out


def standard_names(doc, part, names):
    """Labels as the standard has them (rules "names"): every body, feature and sketch by its kind.
    {n} the running number of that kind in the file, {body} its body, {part} the part, and for a sketch
    {feature} the feature it drives and {k} its number among that feature's sketches. -> how many were named"""
    count, renamed = {}, 0
    def nth(kind):
        count[kind] = count.get(kind, 0) + 1
        return count[kind]
    bodies = [o for o in doc.Objects if o.TypeId == "PartDesign::Body"]
    home = {}
    for b in bodies:
        for m in b.Group: home[m.Name] = b
    if names.get("body"):
        for b in bodies:
            b.Label = _filled(names["body"], n=nth("body"), part=part, body=b.Label); renamed += 1
    driven = {}                                             # a sketch's name -> (its feature, which of its sketches, of how many)
    for o in doc.Objects:
        kind = STD_KINDS.get(o.TypeId)
        if not kind: continue
        template = names.get(kind) or (names.get("loft") if kind == "cut_loft" else None)
        if template:
            b = home.get(o.Name)
            o.Label = _filled(template, n=nth(kind), part=part, body=b.Label if b else part); renamed += 1
        sks = _sketches_of(o)
        for k, sk in enumerate(sks, 1): driven.setdefault(sk.Name, (o, k, len(sks)))
    if names.get("sketch"):
        for o in doc.Objects:
            if o.TypeId != "Sketcher::SketchObject": continue
            f = driven.get(o.Name)
            b = home.get(o.Name)
            label = _filled(names["sketch"], n=nth("sketch"), feature=f[0].Label if f else o.Label, k=f[1] if f else 1,
                            part=part, body=b.Label if b else part)
            if f and f[2] > 1 and "{k}" not in names["sketch"] and "{n}" not in names["sketch"]: label += "_%d" % f[1]
            o.Label = label; renamed += 1
    return renamed


def parameter_table(doc, tops, spec):
    """A spreadsheet of the part's key dimensions that its features take their values from (rules
    "parameter_table"): the length of every pad and pocket, the count of every pattern, the size of every
    fillet and chamfer, the diameter of every dimensioned circle. Each value has an alias, each feature an
    expression naming it - change a cell and the model follows.
    The part must come out of it the same: if it does not, the table is taken out again.
    -> (how many values, None) or (0, why not)"""
    include = set(spec.get("include") or ["lengths", "counts", "blends", "diameters"])
    used, rows = set(), []
    def alias(text):
        a = "".join(ch if (ch.isalnum() and ord(ch) < 128) else "_" for ch in text)
        a = re.sub(r"_+", "_", a).strip("_") or "P"
        if not a[0].isalpha(): a = "P_" + a
        if re.match(r"^[A-Za-z]{1,3}[0-9]+$", a): a += "_"            # (A1, AB12: those are cells)
        base, k = a, 1
        while a.lower() in used:
            k += 1; a = "%s_%d" % (base, k)
        used.add(a.lower())
        return a
    for o in doc.Objects:
        t = o.TypeId
        try:
            if "lengths" in include and t in ("PartDesign::Pad", "PartDesign::Pocket") and str(o.Type) == "Length":
                rows.append((alias(o.Label + "_Length"), "%s mm" % _num(o.Length.Value), "Length of %s" % o.Label, o, "Length"))
            elif "counts" in include and t == "PartDesign::PolarPattern":
                rows.append((alias(o.Label + "_Count"), str(int(o.Occurrences)), "Occurrences of %s" % o.Label, o, "Occurrences"))
            elif "blends" in include and t == "PartDesign::Fillet":
                rows.append((alias(o.Label + "_Radius"), "%s mm" % _num(o.Radius.Value), "Radius of %s" % o.Label, o, "Radius"))
            elif "blends" in include and t == "PartDesign::Chamfer":
                rows.append((alias(o.Label + "_Size"), "%s mm" % _num(o.Size.Value), "Size of %s" % o.Label, o, "Size"))
            elif "diameters" in include and t == "Sketcher::SketchObject":
                k = 0
                for i, c in enumerate(o.Constraints):
                    if c.Type != "Diameter" or not c.Driving: continue
                    k += 1
                    rows.append((alias("%s_Dia%d" % (o.Label, k)), "%s mm" % _num(c.Value), "Diameter %d in %s" % (k, o.Label), o, "Constraints[%d]" % i))
        except Exception as e:
            dbg("standard: no table row for %s: %s" % (o.Name, e))
    if not rows: return 0, "nothing in this part is a pad length, pattern count, blend size or dimensioned circle"
    before = [t.Shape.Volume for t in tops]
    sheet, bound = None, []
    try:
        import Spreadsheet                                             # (registers the sheet type in the command-line kernel)
        sheet = doc.addObject("Spreadsheet::Sheet", spec.get("name") or "Parameters")
        for col, head in (("A", "Parameter"), ("B", "Value"), ("C", "Drives")): sheet.set("%s1" % col, head)
        for r, (al, val, what, o, prop) in enumerate(rows, start=2):
            sheet.set("A%d" % r, al); sheet.set("B%d" % r, val); sheet.setAlias("B%d" % r, al); sheet.set("C%d" % r, what)
        doc.recompute()
        for al, val, what, o, prop in rows:
            o.setExpression(prop, "%s.%s" % (sheet.Name, al)); bound.append((o, prop))
        doc.recompute()
        bad = [o.Name for o in doc.Objects if "Invalid" in o.State]
        after = [t.Shape.Volume for t in tops]
        if bad or any(t.Shape.isNull() for t in tops) or any(abs(a - b) > 1e-6 * max(abs(b), 1e-9) for a, b in zip(after, before)):
            raise RuntimeError("the part did not come out the same with its values taken from the table (%s)" % (", ".join(bad[:3]) or "volume changed"))
        return len(rows), None
    except Exception as e:
        for o, prop in bound:
            try: o.setExpression(prop, None)
            except Exception: pass
        if sheet is not None:
            try: doc.removeObject(sheet.Name)
            except Exception: pass
        doc.recompute()
        return 0, str(e)


def apply_standards(doc, tops, job, stats, report):
    """The finished document, written to the job's modelling standard: document properties, names, the
    parameter table - and what of the standard's requirements the file does not meet. The geometry has been
    checked against the model before this; nothing here changes it (the parameter table proves that of itself)."""
    spec = job.get("standards") or {}
    if not spec: return
    rules = spec.get("rules") or {}
    applied, violations, notes = [], [], []
    d = rules.get("document") or {}
    try:
        if d.get("company"): doc.Company = d["company"]
        if d.get("author"): doc.CreatedBy = d["author"]; doc.LastModifiedBy = d["author"]
        if d.get("comment"): doc.Comment = d["comment"]
        if d.get("license"): doc.License = d["license"]
        if any(d.get(k) for k in ("company", "author", "comment", "license")): applied.append("document properties")
    except Exception as e:
        notes.append("document properties not written: %s" % e)
    if rules.get("names"):
        try:
            n = standard_names(doc, job.get("name") or "Part", rules["names"])
            if n: applied.append("%d name%s" % (n, "" if n == 1 else "s"))
        except Exception as e:
            notes.append("names not applied: %s" % e)
    table = rules.get("parameter_table")
    if table is not None and table is not False:
        n, why = parameter_table(doc, tops, table if isinstance(table, dict) else {})
        if n: applied.append('parameter table "%s": %d value%s' % ((table.get("name") if isinstance(table, dict) else None) or "Parameters", n, "" if n == 1 else "s"))
        else: notes.append("no parameter table: %s" % why)
        stats["table_values"] = n
    if (rules.get("sketches") or {}).get("arcs_for_facets") is False: applied.append("outlines kept as drawn")
    need = rules.get("require") or {}
    if need.get("fully_constrained_sketches") and stats.get("sketches", 0) > stats.get("fully_constrained", 0):
        k = stats["sketches"] - stats["fully_constrained"]
        violations.append("%d of %d sketches %s not fully constrained" % (k, stats["sketches"], "is" if k == 1 else "are"))
    if need.get("no_fixed_geometry") and stats.get("raw_leaves", 0) > 0:
        k = stats["raw_leaves"]
        violations.append("%d piece%s kept as fixed geometry" % (k, "" if k == 1 else "s"))
    most, vd = need.get("max_volume_deviation_pct"), report.get("volume_deviation_pct")
    if most is not None and vd is not None and vd > most:
        violations.append("volume %.3f%% from the model, the standard allows %s%%" % (vd, _num(most)))
    report["standards"] = {"name": spec.get("name"), "version": spec.get("version"), "applied": applied, "violations": violations,
                           "notes": notes, "met": not violations}


def shown(doc, tops):
    """Names of the objects to show: the finished bodies, and inside each PartDesign body its last
    feature (a body shows whichever of its features is visible)."""
    out = set(t.Name for t in tops)
    for o in doc.Objects:
        if o.TypeId == "PartDesign::Body" and o.Tip is not None: out.add(o.Tip.Name)
    return out


def paint(obj, rgb, colors):
    """One colour for a body: the body, its features, and the tool bodies its Booleans use."""
    colors[obj.Name] = rgb
    for under in ("Base", "Tool", "Source"):                 # a Part Cut / Fillet / Refine over bodies
        if obj.TypeId in ("Part::Cut", "Part::Fillet", "Part::Chamfer", "Part::Refine") and getattr(obj, under, None) is not None:
            paint(getattr(obj, under), rgb, colors)
    if obj.TypeId != "PartDesign::Body": return
    for o in obj.Group:
        if not o.isDerivedFrom("PartDesign::Feature"): continue
        colors[o.Name] = rgb
        if o.TypeId == "PartDesign::Boolean":
            for tool in o.Group: paint(tool, rgb, colors)


def gui_document(objs, hidden, colors=None):
    """View settings for the file: only the finished bodies are shown, each in the colour it has in ARC."""
    rows = []
    hid = set(hidden)
    colors = colors or {}
    for o in objs:
        props = ['        <Property name="Visibility" type="App::PropertyBool" status="1"><Bool value="%s"/></Property>' % ("false" if o.Name in hid else "true")]
        rgb = colors.get(o.Name)
        if rgb:
            packed = (rgb[0] << 24) | (rgb[1] << 16) | (rgb[2] << 8) | 255
            props.append('        <Property name="ShapeColor" type="App::PropertyColor"><PropertyColor value="%d"/></Property>' % packed)
        rows.append('    <ViewProvider name="%s" expanded="0" treeRank="-1">\n      <Properties Count="%d" TransientCount="0">\n%s\n'
                    '      </Properties>\n    </ViewProvider>' % (o.Name, len(props), "\n".join(props)))
    cam = ('  <Camera settings="OrthographicCamera {&#10;  viewportMapping ADJUST_CAMERA&#10;  position 0 -300 150&#10;'
           '  orientation 0.9 0.3 0.3  0.5&#10;  nearDistance 1&#10;  farDistance 10000&#10;  aspectRatio 1&#10;'
           '  focalDistance 300&#10;  height 300&#10;&#10;}&#10;"/>\n')
    return ("<?xml version='1.0' encoding='utf-8'?>\n<Document SchemaVersion=\"1\">\n  <ViewProviderData Count=\"%d\">\n%s\n"
            "  </ViewProviderData>\n%s</Document>" % (len(objs), "\n".join(rows), cam))


def find_color(body):
    """The body's colour as (r, g, b): its own, else the first color() found walking down its tree."""
    def parse(h):
        h = (h or "").lstrip("#")
        if len(h) == 3: h = "".join(c * 2 for c in h)
        try: return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)) if len(h) >= 6 else None
        except ValueError: return None
    got = parse(body.get("color"))
    node, guard = body.get("node"), 0
    while got is None and isinstance(node, dict) and guard < 64:
        guard += 1
        if node.get("type") == "color": got = parse(node.get("hex"))
        node = node.get("child") or node.get("a")
    return got


def safe_name(s, fallback):
    out = "".join(ch if ch.isalnum() else "_" for ch in (s or ""))
    out = out.strip("_") or fallback
    if out[0].isdigit(): out = "B_" + out
    return out[:40]


SIMPLER_FROM = 12          # sketches a body's own tree must need before its finished solid is read as well


def sketch_count(n):
    """How many sketches a tree of features takes."""
    if n["op"] in ("extrude", "revolve", "frustum", "helix"): return 1
    if n["op"] == "loft": return len(n.get("sections", []))
    return sum(sketch_count(k) for k in StepRecogniser.children(n))


def simpler_from_solid(doc, stats, solid, name, tree_sketches):
    """A model built in very many small steps - a dome as two stacks of thirty frusta, each slot a union
    of boxes and cylinders - is a handful of features when its finished solid is read instead: one turned
    profile with true arcs, one slot and a PolarPattern. The reading is used only if it is sketch-driven
    throughout, is the model's solid (StepRecogniser checks that), and takes well under the sketches the
    tree would. Only the quick readings are tried (a plain extrusion or turned profile, or a turned part
    read by slices): a model that is not one of these keeps its tree and loses no time here.
    -> the finished body, or None (nothing is left behind)."""
    rec = StepRecogniser(doc, stats, True)
    rec.slices_only = True
    snap = rec.tc.snapshot()
    before = dict((k, stats[k]) for k in ("sketches", "raw_leaves", "part_workbench_bodies"))
    try:
        top = rec.convert(solid, name, budget=60.0)
    except Exception as e:
        dbg("simpler: reading the solid failed: %s" % e)
        rec.tc.rollback(snap)
        return None
    made = stats["sketches"] - before["sketches"]
    if stats["raw_leaves"] > before["raw_leaves"] or stats["part_workbench_bodies"] > before["part_workbench_bodies"] \
       or made == 0 or made > 0.6 * tree_sketches:
        dbg("simpler: the solid reads as %d sketches (%d fixed pieces) against the tree's %d: the tree is kept" % (
            made, stats["raw_leaves"] - before["raw_leaves"], tree_sketches))
        rec.tc.rollback(snap)
        return None
    dbg("simpler: %d sketches read from the solid replace the tree's %d" % (made, tree_sketches))
    return top


def broken(doc, tops):
    """Did the features fail to make the bodies - one did not compute, or a body has no solid?"""
    if any("Invalid" in o.State for o in doc.Objects): return True
    return any(t.Shape.isNull() or not t.Shape.Solids or t.Shape.Volume <= 0 for t in tops)


def from_step(doc, ref, stats, job, partdesign, report):
    """Every solid of a STEP file as features read back out of it (StepRecogniser). -> the finished bodies"""
    rec = StepRecogniser(doc, stats, partdesign)
    rec.progress = job.get("progress")
    rec.assume_unread = bool(job.get("assume_unread"))
    solids = ref.Solids
    if not solids: raise RuntimeError("the STEP file contains no solid")
    stats["step_solids"] = len(solids)
    # job["skip"]: solids an earlier run of this job never came back from (the caller watches
    # job["progress"] and starts again without them). They are kept exactly as they are.
    skip = set(job.get("skip") or [])
    tops = []
    for i, s in enumerate(solids):
        nm = "Solid%03d" % (i + 1) if len(solids) > 1 else "Part"
        phase("reading", solid=i, of=len(solids), faces=len(s.Faces))
        if i in skip:
            # its features cannot be read in time; its sections can (slices only: nothing there hangs)
            kept = stats["raw_leaves"]
            tops.append(rec.convert(s, nm, sections_only=True))
            if stats["raw_leaves"] > kept: warn("a solid took the CAD kernel too long to read and was kept as fixed geometry")
            continue
        tops.append(rec.convert(s, nm))
    total = sum(s.Volume for s in solids)
    report["parametric_volume_pct"] = max(0.0, min(100.0, round(100.0 * (1.0 - stats["step_fixed_volume"] / total), 3))) if total > 0 else None
    return tops


def script_from_step(doc, ref, stats, job, report):
    """An imported STEP as a script the app can edit (DslWriter): the script itself, its parameters, what
    it had to leave out, and whether the features it was written from are the part."""
    rec = StepRecogniser(doc, stats, True)
    rec.progress = job.get("progress")
    rec.assume_unread = bool(job.get("assume_unread"))
    solids = ref.Solids
    if not solids: raise RuntimeError("the STEP file contains no solid")
    readings, checked, plains, redrawn = [], [], [], False
    for i, s in enumerate(solids):
        phase("reading", solid=i, of=len(solids), faces=len(s.Faces))
        try:
            if i in set(job.get("skip") or []): raise RuntimeError("took the kernel too long")
            ir, same, plain = rec.read(s)
        except Exception as e:
            dbg("script: a solid was not read: %s" % e)
            ir, same, plain = {"op": "shape", "shape": s, "kind": "solid"}, True, None        # (kept as it is: it IS the solid)
        readings.append(ir); checked.append(same)
        plains.append(plain or ir); redrawn = redrawn or plain is not None
    w = DslWriter(rec)
    text = w.write(job.get("name") or "Part", readings)
    if text is None:
        # Not one reading could be written: the solids as they are, then. A part is always handed over.
        dbg("script: no reading could be written - every solid as fixed geometry")
        w = DslWriter(rec)
        text = w.write(job.get("name") or "Part", [{"op": "shape", "shape": s, "kind": "solid"} for s in solids])
        checked, redrawn = [True] * len(solids), False
    pieces = dict(w.solids)
    # Where facets were rebuilt as true arcs the script is written a second time with every outline as it
    # is in the file: the app's own kernel cannot always cut through the rounded surfaces the arcs turn
    # into, and whoever takes the script builds it before trusting it (and has this one to fall back on).
    if redrawn and text:
        try:
            w2 = DslWriter(rec)
            text2 = w2.write(job.get("name") or "Part", plains)
            if text2 and text2 != text and not w2.left_out:
                report["script_as_drawn"] = text2
                pieces.update(w2.solids)
        except Exception as e:
            dbg("script: not written with the outlines as drawn: %s" % e)
    total = sum(s.Volume for s in solids)
    lost = sum(v for _, v in w.left_out if v)
    kept = sum(v for _, _, v, _ in w.pieces)
    # (the size as it is, not the kernel's quick box: that one runs wide of curved faces by millimetres)
    try: bb = ref.optimalBoundingBox(False, False)
    except Exception: bb = ref.BoundBox
    report["script"] = text
    report["script_params"] = [{"label": q["label"], "value": q["value"]} for q in w.params]
    spec = job.get("standards") or {}
    if spec:
        said = ["parameter labels"] if std("parameters.labels") else []
        if std("sketches.arcs_for_facets", True) is False: said.append("outlines kept as drawn")
        report["standards"] = {"name": spec.get("name"), "version": spec.get("version"), "applied": said, "violations": [], "notes": [], "met": True}
    report["script_left_out"] = [{"what": what, "volume_mm3": round(v, 3) if v else None} for what, v in w.left_out]
    report["script_volume_pct"] = round(100.0 * max(0.0, 1.0 - lost / total), 3) if total > 0 else None
    # what the script holds as fixed geometry: its pieces (their geometry beside the script), and how much
    # of the part is NOT that - the share its parameters reach
    report["script_solids"] = dict((key, base64.b64encode(data).decode("ascii")) for key, data in pieces.items())
    report["script_fixed"] = [{"key": key, "what": kind, "volume_mm3": round(v, 3)} for key, kind, v, _ in w.pieces]
    report["script_parametric_pct"] = round(100.0 * max(0.0, 1.0 - min(kept, total) / total), 3) if total > 0 else None
    # The part kept whole - every solid as it is in the file, its size the one parameter - for whoever finds
    # that their kernel does not rebuild the part from the features above: a part is ALWAYS handed over.
    if any(ir["op"] != "shape" for ir in readings):
        try:
            w3 = DslWriter(rec)
            text3 = w3.write(job.get("name") or "Part", [{"op": "shape", "shape": sd, "kind": "solid"} for sd in solids])
            if text3:
                report["script_kept"] = {"script": text3,
                                         "fixed": [{"key": key, "what": kind, "volume_mm3": round(v, 3)} for key, kind, v, _ in w3.pieces],
                                         "params": [{"label": q["label"], "value": q["value"]} for q in w3.params]}
                report["script_solids"].update((key, base64.b64encode(data).decode("ascii")) for key, data in w3.solids.items())
        except Exception as e:
            dbg("script: the part kept whole was not written: %s" % e)
    report["script_checked"] = bool(text) and all(c is True for c in checked)
    report["script_complete"] = report["script_checked"] and not w.left_out
    report["reference_volume_mm3"] = round(total, 3)
    report["reference_bbox_mm"] = [round(bb.XLength, 4), round(bb.YLength, 4), round(bb.ZLength, 4)]
    report["source"] = "STEP feature recognition"
    report["ok"] = text is not None
    if text is None: report["error"] = "no feature of this part could be written as an editable model"


class _Finished(Exception):
    """The job asked for less than a document."""


def stop_with_parent():
    """ARC_PARAM_PARENT=<pid>: the process that asked for this conversion. Once it is gone - the server was
    restarted, the request dropped - nobody is waiting for the result, and the kernel stops there instead
    of working on unseen, beside the next conversion, for minutes."""
    pid = os.environ.get("ARC_PARAM_PARENT")
    if not pid: return
    try:
        import ctypes, threading
        k32 = ctypes.WinDLL("kernel32")
        k32.OpenProcess.restype = ctypes.c_void_p
        k32.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        h = k32.OpenProcess(0x00100000, False, int(pid))            # SYNCHRONIZE: enough to wait for its end
        if not h: return
        def watch():
            k32.WaitForSingleObject(h, 0xFFFFFFFF)
            os._exit(3)
        t = threading.Thread(target=watch)
        t.daemon = True
        t.start()
    except Exception:
        pass                                                         # (not Windows, or not allowed: runs as before)


def main():
    stop_with_parent()
    job = json.load(open(os.environ["ARC_PARAM_JOB"], "r", encoding="utf-8"))
    alive(job.get("progress"))
    STD.clear()
    STD.update((job.get("standards") or {}).get("rules") or {})
    report = {"ok": False, "name": job.get("name"), "kernel": "BNC CAD / FreeCAD %s" % ".".join(App.Version()[:3])}
    try:
        doc = App.newDocument("ARC")
        doc.Label = job.get("name") or "ARC model"
        stats = new_stats()
        tops = []
        colors = {}
        ref = None
        # "partdesign" (the default): each body is a PartDesign Body of Pad / Pocket / Revolution ...
        # "part": the same sketches under Part-workbench Extrude / Fuse / Cut features
        partdesign = str(job.get("format") or "partdesign").lower() != "part"
        report["format"] = "PartDesign" if partdesign else "Part"
        if job.get("step") and os.path.exists(job["step"]):
            ref = Part.read(job["step"])
        if job.get("bodies"):
            conv = TreeConverter(doc, job.get("raws") or {}, stats, partdesign)
            used = set()
            for i, b in enumerate(job["bodies"]):
                nm = safe_name(b.get("name"), "Body%d" % (i + 1))
                while nm in used: nm += "_"
                used.add(nm)
                # with one body, the model's STEP is that body: something a body can be held against
                alone = len(job["bodies"]) == 1 and ref is not None and len(ref.Solids) == 1
                tree = conv.plan(b["node"])
                top = None
                if partdesign and alone and sketch_count(tree) >= SIMPLER_FROM:
                    top = simpler_from_solid(doc, stats, ref.Solids[0], nm, sketch_count(tree))
                    if top is not None: report["read_from_solid"] = sketch_count(tree)
                if top is None: top = conv.finish(tree, nm, truth=ref if len(job["bodies"]) == 1 else None)
                tops.append(top)
                hx = find_color(b)
                if hx: paint(tops[-1], hx, colors)
            report["source"] = "ARC model, features read from its solid" if report.get("read_from_solid") else "ARC feature tree"
            doc.recompute()
            if ref is not None and ref.Solids and (broken(doc, tops) or stats["raw_leaves"] > 0):
                # The tree does not compute in this kernel (a boolean of free-form pieces that the model's
                # own kernel got through, say). The model itself is sound: its features are read from its solid.
                # The same where the tree computes but leaves pieces as fixed geometry (an operation this
                # converter has no feature for): a parametric file is parametric throughout, so the solid is read.
                fixed_only = not broken(doc, tops)
                kinds = sorted(set(stats.get("raw_kinds") or []))
                del WARN[:]                                    # what was said about the tree's features no longer applies
                if fixed_only:
                    warn("the model's feature tree has %d piece%s this CAD kernel has no feature for (%s); its features were read from the model's solid instead" % (
                        stats["raw_leaves"], "" if stats["raw_leaves"] == 1 else "s", ", ".join(kinds) or "fixed geometry"))
                else:
                    warn("the model's feature tree does not compute in this CAD kernel; its features were read from the model's solid instead")
                App.closeDocument(doc.Name)
                doc = App.newDocument("ARC")
                doc.Label = job.get("name") or "ARC model"
                stats = new_stats()
                colors = {}
                tops = from_step(doc, ref, stats, job, partdesign, report)
                hx = find_color(job["bodies"][0])
                if hx:
                    for t in tops: paint(t, hx, colors)
                report["source"] = ("STEP feature recognition (the feature tree leaves fixed geometry in this kernel)" if fixed_only
                                    else "STEP feature recognition (the feature tree does not compute in this kernel)")
        else:
            if ref is None: raise RuntimeError("no STEP and no feature tree supplied")
            if job.get("only") == "script":
                # the app wants to edit the part, not a file of it: its features as the app's own script
                script_from_step(doc, ref, stats, job, report)
                raise _Finished()
            tops = from_step(doc, ref, stats, job, partdesign, report)
            report["source"] = "STEP feature recognition"
        phase("building")
        doc.recompute()
        dbg("features built; checking the result against the model")
        phase("checking")
        # ---- verification
        bad = [o.Name for o in doc.Objects if "Invalid" in o.State
               or (hasattr(o, "Shape") and o.TypeId.split("::")[0] in ("Part", "PartDesign") and o.Shape.isNull())]
        if bad:
            warn("features that failed to compute: %s" % ", ".join(bad[:8]))
            det = []
            for nm in bad[:6]:
                o = doc.getObject(nm)
                try: det.append("%s [%s]: %s" % (nm, o.TypeId, o.getStatusString()))
                except Exception: pass
            report["failed_features"] = det
        shapes = [t.Shape for t in tops if not t.Shape.isNull()]
        vol = sum(s.Volume for s in shapes)
        report["volume_mm3"] = round(vol, 3)
        report["valid"] = all(s.isValid() for s in shapes) and not bad
        def tight_box(shape):
            # BoundBox is only a loose box for revolved arcs and lofts; the optimal one is exact
            try: return shape.optimalBoundingBox(False, False)
            except Exception: return shape.BoundBox
        comp = Part.makeCompound(shapes) if shapes else None
        if comp is not None:
            bb = tight_box(comp)
            report["bbox_mm"] = [round(bb.XLength, 4), round(bb.YLength, 4), round(bb.ZLength, 4)]
        if ref is not None:
            rv = ref.Volume
            if comp is not None and rv > 0 and abs(vol - rv) > 1e-4 * rv:
                # Not the same to the last digit: before that is reported as a difference, the kernel's two
                # integrals are held against a mesh of each solid. Where they disagree with it (the volume of
                # a solid whose faces carry many cut-outs can come out a part in a thousand off), the mesh
                # volumes of both are compared instead - one measure for both sides.
                try:
                    fine = fineness(comp, ref)
                    dg = max(ref.BoundBox.DiagonalLength, 1e-6)
                    mres, mref = mesh_measure(comp, dg, fine)[0], mesh_measure(ref, dg, fine)[0]
                    if fine > 2e-5 or abs(vol - mres) > 3e-4 * mres or abs(rv - mref) > 3e-4 * mref:
                        vol, rv = mres, mref
                        report["volume_mm3"] = round(vol, 3)
                        report["volume_measure"] = "mesh"
                except Exception as e:
                    warn("volume check on a mesh skipped: %s" % e)
            report["reference_volume_mm3"] = round(rv, 3)
            report["volume_deviation_pct"] = round(100.0 * abs(vol - rv) / rv, 5) if rv > 0 else None
            rb = tight_box(ref)
            report["reference_bbox_mm"] = [round(rb.XLength, 4), round(rb.YLength, 4), round(rb.ZLength, 4)]
            try:
                # (cracks closed: the model's surface counts their faces, twice over, and the result has none of them)
                hidden = stats.get("crack_area") or 0.0
                if hidden: report["hidden_crack_area_mm2"] = round(hidden, 1)
                report["area_deviation_pct"] = round(100.0 * abs(comp.Area + hidden - ref.Area) / ref.Area, 5) if ref.Area > 0 else None
                def com(shape):
                    acc, tot = V(0, 0, 0), 0.0
                    for sd in shape.Solids:
                        acc = acc + sd.CenterOfMass * sd.Volume; tot += sd.Volume
                    return acc * (1.0 / tot) if tot > 0 else acc
                report["centre_of_mass_shift_mm"] = round(com(comp).distanceToPoint(com(ref)), 6)
                cb = bb
                report["bbox_max_diff_mm"] = round(max(abs(cb.XMin - rb.XMin), abs(cb.XMax - rb.XMax), abs(cb.YMin - rb.YMin),
                                                       abs(cb.YMax - rb.YMax), abs(cb.ZMin - rb.ZMin), abs(cb.ZMax - rb.ZMax)), 6)
            except Exception as e:
                warn("shape comparison skipped: %s" % e)
        stats["all_fully_constrained"] = stats["sketches"] > 0 and stats["fully_constrained"] == stats["sketches"]
        # ---- verdict: does the parametric model reproduce the model it was made from, and if not, why
        report["computed"] = bool(shapes) and len(shapes) == len(tops) and not bad
        if ref is not None:
            try: report["reference_valid"] = bool(ref.isValid())
            except Exception: report["reference_valid"] = None
            if report["reference_valid"] is False:
                warn("the model's own geometry is not a valid solid (a profile crosses itself, or a blend was forced through); "
                     "the export follows the design, so the two cannot agree exactly")
        vd, ad = report.get("volume_deviation_pct"), report.get("area_deviation_pct")
        # Each deliberate difference explains only as much deviation as it can cause (% of volume):
        # anything beyond that is reported as a difference, never waved through.
        why, allowed = [], 0.0
        def because(n, one, many, cap):
            if n: why.append("%d %s" % (n, one if n == 1 else many)); return cap
            return 0.0
        allowed = max(
            because(stats.get("arcs_recovered"), "faceted curve rebuilt as a true arc", "faceted curves rebuilt as true arcs", 0.5),
            because(stats.get("sweeps_as_revolutions"), "circular sweep rebuilt as an exact revolution", "circular sweeps rebuilt as exact revolutions", 0.1),
            because(stats.get("smooth_lofts"), "smooth loft through 3+ sections, which the two kernels interpolate slightly differently",
                    "smooth lofts through 3+ sections, which the two kernels interpolate slightly differently", 0.1),
            because(stats.get("section_lofts"), "free-form surface rebuilt as a loft through section sketches",
                    "free-form surfaces rebuilt as lofts through section sketches", 100.0 * StepRecogniser.SECTION_TOL),
            because(stats.get("layers"), "pad that is a slice of a shape no feature says (leaning or curved walls come out as steps)",
                    "pads that are slices of a shape no feature says (leaning or curved walls come out as steps)", 100.0 * StepRecogniser.LAYER_TOL),
            because(stats.get("blends"), "fillet/chamfer rebuilt as a feature by this kernel", "fillets/chamfers rebuilt as features by this kernel", 0.1),
            because(stats.get("helices"), "helix rebuilt as a swept Helix feature", "helices rebuilt as swept Helix features", 0.1),
            because(stats.get("blends_left_out"), "blend left out", "blends left out", 2.0))
        # (what is true of the result without being a difference in the part)
        notes = []
        if stats.get("cracks_closed"):
            n = stats["cracks_closed"]
            notes.append("%d hidden crack%s inside the model closed: faces lying on each other with no material between them, "
                         "%.0f mm2 of surface the part does not have" % (n, "" if n == 1 else "s", stats.get("crack_area") or 0.0))
        for kind, *sizes in stats.get("mixed_blends") or []:
            said = " / ".join(("R%g" if kind == "Fillet" else "%g") % z for z in sizes)
            notes.append("The %s %s is one Part %s with each edge at its own size (sizes that meet at a corner are one operation, "
                         "and a PartDesign %s has one size)" % (said, kind.lower(), kind, kind))
        if stats.get("slices_rejoined"):
            n = stats["slices_rejoined"]
            notes.append("%d of the slice pads reach%s 0.002 mm (or a little more) below %s own plane: as drawn, flat on the slice below, "
                         "this CAD kernel's join left %s out of the body" % (n, "es" if n == 1 else "", "its" if n == 1 else "their", "it" if n == 1 else "them"))
        if stats.get("part_cuts"):
            notes.append("The part is its body minus a cut-out body, joined by a Part Cut (a PartDesign Boolean of two free-form "
                         "bodies does not finish in this CAD kernel)")
        report["notes"] = notes
        if report.get("reference_valid") is False:
            why.append("the model itself is not a valid solid"); allowed = max(allowed, 2.0)
        if not report["computed"]: report["match"] = "failed"
        elif vd is None: report["match"] = "unverified"
        # (a loft through sections is never called a match, however close it comes: the report says what it is)
        elif vd <= 0.01 and (ad is None or ad <= 0.05) and not stats.get("section_lofts") and not stats.get("layers"): report["match"] = "exact"
        elif why and vd <= allowed and (ad is None or ad <= max(0.5, 10 * allowed)): report["match"] = "explained"
        else: report["match"] = "differs"
        report["match_reasons"] = why if report["match"] != "exact" else []
        apply_standards(doc, tops, job, stats, report)
        report["stats"] = stats
        report["objects"] = len(doc.Objects)
        phase("writing")
        doc.saveAs(job["out"])
        with zipfile.ZipFile(job["out"], "a", zipfile.ZIP_DEFLATED) as z:
            if "GuiDocument.xml" not in z.namelist():
                show = shown(doc, tops)
                z.writestr("GuiDocument.xml", gui_document(doc.Objects, [o.Name for o in doc.Objects if o.Name not in show], colors))
        report["ok"] = True
    except _Finished:
        pass
    except Exception as e:
        report["error"] = "%s: %s" % (type(e).__name__, e)
        report["trace"] = traceback.format_exc()[-1800:]
    report["warnings"] = WARN
    report["seconds"] = round(time.time() - T0, 1)
    json.dump(report, open(job["report"], "w", encoding="utf-8"), indent=1)


main()
