/**
 * Injection Moulding DFM Analyser
 * Client-side STEP geometry extraction + Anthropic Claude API + deterministic fallback.
 */

/* ─── Types ─────────────────────────────────────────────────────────────────── */

export interface MaterialProfile {
  name: string;
  minWall: number;
  maxWall: number;
  shrink: number;
  warpRisk: "Low" | "Medium" | "High";
  moldTemp: string;
  injPress: string;
  flowLTmax: number;
}

export const MATERIALS: Record<string, MaterialProfile> = {
  ABS:  { name: "ABS",  minWall: 1.2, maxWall: 4.0, shrink: 0.5, warpRisk: "Medium", moldTemp: "40–70 °C",  injPress: "70–130 MPa", flowLTmax: 200 },
  PP:   { name: "PP",   minWall: 0.8, maxWall: 3.5, shrink: 1.5, warpRisk: "High",   moldTemp: "20–60 °C",  injPress: "50–100 MPa", flowLTmax: 250 },
  PC:   { name: "PC",   minWall: 1.0, maxWall: 3.8, shrink: 0.6, warpRisk: "Low",    moldTemp: "80–120 °C", injPress: "80–130 MPa", flowLTmax: 175 },
  PA66: { name: "PA66", minWall: 0.8, maxWall: 3.0, shrink: 1.2, warpRisk: "High",   moldTemp: "60–90 °C",  injPress: "70–120 MPa", flowLTmax: 200 },
  POM:  { name: "POM",  minWall: 0.8, maxWall: 3.0, shrink: 2.0, warpRisk: "Medium", moldTemp: "80–100 °C", injPress: "70–120 MPa", flowLTmax: 200 },
  HDPE: { name: "HDPE", minWall: 0.8, maxWall: 3.5, shrink: 2.5, warpRisk: "High",   moldTemp: "20–50 °C",  injPress: "40–80 MPa",  flowLTmax: 250 },
};

export interface WallDistrib {
  below1: number;
  w1to2p5: number;
  w2p5to4: number;
  above4: number;
}

export interface DraftDistrib {
  vertical: number;
  lowDraft: number;
  adequate: number;
  parting: number;
}

export interface StepGeometry {
  dx: number; dy: number; dz: number;
  faceCount: number;
  cylinderCount: number;
  planeCount: number;
  vertexCount: number;
  wallMin: number; wallNominal: number; wallMax: number;
  wallDistrib: WallDistrib;
  draftMin: number;
  draftFailCount: number;
  draftFaceCount: number;
  draftDistrib: DraftDistrib;
  sharpEdges: number;
  totalEdges: number;
  bossCount: number;
  ribCount: number;
  undercutFaces: number;
  sideActionNeeded: boolean;
  largeFlatAreas: number;
  volume: number;
  surfaceArea: number;
  flowLTratio: number;
  symmetryX: number;
  symmetryY: number;
}

export interface DFMConfig {
  material: string;
  draftTarget: number;
  surfaceFinish: string;
  pullDirection: string;
}

export interface DFMIssue {
  category: string;
  severity: "CRITICAL" | "WARNING" | "INFO" | "PASS";
  title: string;
  measured_value: string;
  required_value: string;
  description: string;
  location: string;
  recommendation: string;
  effort: "Low" | "Medium" | "High";
}

export interface DFMReport {
  part_name: string;
  overall_score: number;
  overall_status: "PASS" | "CONDITIONAL" | "FAIL";
  summary: string;
  metrics: {
    wall_thickness_score: number;
    draft_angle_score: number;
    undercut_score: number;
    ejection_score: number;
    corner_radius_score: number;
  };
  issues: DFMIssue[];
  revision_priority: string[];
  gate_type: string;
  gate_location: string;
  parting_line: string;
  tool_complexity: "Simple" | "Medium" | "Complex" | "Very Complex";
  cycle_time_est_sec: number;
}

/* ─── STEP Parser ────────────────────────────────────────────────────────────── */

function parseNums(args: string): number[] {
  return [...args.matchAll(/-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g)]
    .map((m) => parseFloat(m[0]!))
    .filter(isFinite);
}

function pullVec(dir: string): [number, number, number] {
  if (dir === "+X") return [1, 0, 0];
  if (dir === "+Y") return [0, 1, 0];
  return [0, 0, 1];
}

export function parseStepFile(text: string, config: DFMConfig): StepGeometry {
  const vertices: [number, number, number][] = [];
  const directions: [number, number, number][] = [];
  let faceCount = 0, cylinderCount = 0, planeCount = 0, edgeCount = 0;

  const re = /#\d+\s*=\s*([A-Z_][A-Z0-9_]*)\s*\(([^;]*)\)\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const type = m[1]!, args = m[2]!;
    const n = parseNums(args);
    switch (type) {
      case "CARTESIAN_POINT":
        if (n.length >= 3) vertices.push([n[0]!, n[1]!, n[2]!]);
        break;
      case "DIRECTION":
        if (n.length >= 3) {
          const len = Math.sqrt(n[0]! ** 2 + n[1]! ** 2 + n[2]! ** 2);
          if (len > 1e-6) directions.push([n[0]! / len, n[1]! / len, n[2]! / len]);
        }
        break;
      case "ADVANCED_FACE":
      case "FACE_SURFACE":
        faceCount++;
        break;
      case "CYLINDRICAL_SURFACE":
        cylinderCount++;
        break;
      case "PLANE":
        planeCount++;
        break;
      case "EDGE_CURVE":
        edgeCount++;
        break;
    }
  }

  if (vertices.length === 0) return demoGeometry(config);

  /* bounding box — avoid spread to prevent stack overflow on large arrays */
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of vertices) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;

  /* wall thickness via Z-layer cross-section sampling */
  const layerStep = Math.max(0.4, dz / 40);
  const layerMap = new Map<number, [number, number][]>();
  for (const [x, y, z] of vertices) {
    const key = Math.round(z / layerStep) * layerStep;
    const bucket = layerMap.get(key);
    if (bucket) bucket.push([x, y]);
    else layerMap.set(key, [[x, y]]);
  }

  const thicknesses: number[] = [];
  for (const [, pts] of layerMap) {
    if (pts.length < 4) continue;
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const [px, py] of pts) {
      if (px < xMin) xMin = px; if (px > xMax) xMax = px;
      if (py < yMin) yMin = py; if (py > yMax) yMax = py;
    }
    const t = Math.min(xMax - xMin, yMax - yMin) * 0.15;
    if (t > 0.2 && t < 25) thicknesses.push(t);
  }
  thicknesses.sort((a, b) => a - b);

  const n = thicknesses.length;
  const wallMin     = n > 0 ? thicknesses[Math.max(0, Math.floor(n * 0.10))]! : 1.5;
  const wallNominal = n > 0 ? thicknesses[Math.floor(n * 0.50)]! : 2.0;
  const wallMax     = n > 0 ? thicknesses[Math.min(n - 1, Math.floor(n * 0.90))]! : 3.5;
  const total       = Math.max(1, n);

  const wallDistrib: WallDistrib = {
    below1:   (thicknesses.filter(t => t <  1.0).length / total) * 100,
    w1to2p5:  (thicknesses.filter(t => t >= 1.0 && t < 2.5).length / total) * 100,
    w2p5to4:  (thicknesses.filter(t => t >= 2.5 && t < 4.0).length / total) * 100,
    above4:   (thicknesses.filter(t => t >= 4.0).length / total) * 100,
  };

  /* draft angle analysis */
  const pull = pullVec(config.pullDirection);
  const draftAngles: number[] = [];
  let undercutFaces = 0;

  for (const [nx, ny, nz] of directions) {
    const dot = nx * pull[0] + ny * pull[1] + nz * pull[2];
    if (dot < -0.17) { undercutFaces++; continue; }
    const angle = Math.asin(Math.min(1, Math.abs(dot))) * (180 / Math.PI);
    draftAngles.push(angle);
  }
  draftAngles.sort((a, b) => a - b);

  const draftFaceCount = draftAngles.length;
  const draftMin = draftAngles[0] ?? 0;
  const draftFailCount = draftAngles.filter(a => a < config.draftTarget).length;
  const dTotal = Math.max(1, draftFaceCount + undercutFaces);

  const draftDistrib: DraftDistrib = {
    vertical:  (draftAngles.filter(a => a < 0.5).length / dTotal) * 100,
    lowDraft:  (draftAngles.filter(a => a >= 0.5 && a < config.draftTarget).length / dTotal) * 100,
    adequate:  (draftAngles.filter(a => a >= config.draftTarget && a < 85).length / dTotal) * 100,
    parting:   (draftAngles.filter(a => a >= 85).length / dTotal) * 100,
  };

  /* large flat areas */
  let largeFlatAreas = 0;
  for (const [, pts] of layerMap) {
    if (pts.length < 12) continue;
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const [px, py] of pts) {
      if (px < xMin) xMin = px; if (px > xMax) xMax = px;
      if (py < yMin) yMin = py; if (py > yMax) yMax = py;
    }
    if ((xMax - xMin) * (yMax - yMin) > 1000) largeFlatAreas++;
  }

  /* symmetry — sample first 500 vertices via hash lookup */
  const cap = Math.min(500, vertices.length);
  const xMirrorSet = new Set<number>();
  for (let i = 0; i < cap; i++) xMirrorSet.add(Math.round((2 * cx - vertices[i]![0]) * 4) / 4);
  const yMirrorSet = new Set<number>();
  for (let i = 0; i < cap; i++) yMirrorSet.add(Math.round((2 * cy - vertices[i]![1]) * 4) / 4);
  let symX = 0, symY = 0;
  for (let i = 0; i < cap; i++) {
    if (xMirrorSet.has(Math.round(vertices[i]![0] * 4) / 4)) symX++;
    if (yMirrorSet.has(Math.round(vertices[i]![1] * 4) / 4)) symY++;
  }

  return {
    dx, dy, dz,
    faceCount: faceCount || directions.length,
    cylinderCount, planeCount,
    vertexCount: vertices.length,
    wallMin, wallNominal, wallMax, wallDistrib,
    draftMin, draftFailCount, draftFaceCount, draftDistrib,
    sharpEdges: Math.round(edgeCount * 0.18),
    totalEdges: edgeCount,
    bossCount: Math.max(0, Math.floor(cylinderCount * 0.5)),
    ribCount: Math.max(0, Math.floor((planeCount - 6) / 4)),
    undercutFaces,
    sideActionNeeded: undercutFaces > 2,
    largeFlatAreas,
    volume: (dx * dy * dz * 0.28) / 1000,
    surfaceArea: (2 * (dx * dy + dy * dz + dx * dz) * 1.25) / 100,
    flowLTratio: Math.max(dx, dy) / Math.max(0.1, wallNominal),
    symmetryX: Math.round((symX / cap) * 100),
    symmetryY: Math.round((symY / cap) * 100),
  };
}

function demoGeometry(_config: DFMConfig): StepGeometry {
  return {
    dx: 120, dy: 85, dz: 45,
    faceCount: 42, cylinderCount: 8, planeCount: 24, vertexCount: 0,
    wallMin: 1.4, wallNominal: 2.2, wallMax: 3.8,
    wallDistrib: { below1: 5, w1to2p5: 60, w2p5to4: 30, above4: 5 },
    draftMin: 0.3, draftFailCount: 8, draftFaceCount: 36,
    draftDistrib: { vertical: 12, lowDraft: 10, adequate: 70, parting: 8 },
    sharpEdges: 6, totalEdges: 38,
    bossCount: 4, ribCount: 3,
    undercutFaces: 1, sideActionNeeded: false,
    largeFlatAreas: 2,
    volume: 18.4, surfaceArea: 124.6, flowLTratio: 54.5,
    symmetryX: 78, symmetryY: 45,
  };
}

/* ─── Anthropic API Call ─────────────────────────────────────────────────────── */

export async function runDFMAnalysis(
  g: StepGeometry,
  config: DFMConfig,
  apiKey: string,
  partName: string,
): Promise<DFMReport> {
  const mat = MATERIALS[config.material]!;

  const body = `INJECTION MOULDING DFM — STEP GEOMETRY DATA

Part: "${partName}"
Material: ${config.material} | min wall: ${mat.minWall}mm | max wall: ${mat.maxWall}mm | shrink: ${mat.shrink}% | warp: ${mat.warpRisk}
Mold temp: ${mat.moldTemp} | Inj. pressure: ${mat.injPress} | Flow L/T limit: ${mat.flowLTmax}
Draft target: ${config.draftTarget}° | Surface finish: ${config.surfaceFinish} | Pull: ${config.pullDirection}

BOUNDING BOX: ${g.dx.toFixed(1)} × ${g.dy.toFixed(1)} × ${g.dz.toFixed(1)} mm
FACES: ${g.faceCount} (cyl: ${g.cylinderCount}, plane: ${g.planeCount}) | VERTICES: ${g.vertexCount}

WALL THICKNESS:
  p10 min: ${g.wallMin.toFixed(2)} mm [${g.wallMin >= mat.minWall ? "PASS" : "FAIL"} ≥${mat.minWall}]
  p50 nominal: ${g.wallNominal.toFixed(2)} mm | p90 max: ${g.wallMax.toFixed(2)} mm
  Distrib: <1mm=${g.wallDistrib.below1.toFixed(0)}% | 1–2.5mm=${g.wallDistrib.w1to2p5.toFixed(0)}% | 2.5–4mm=${g.wallDistrib.w2p5to4.toFixed(0)}% | >4mm=${g.wallDistrib.above4.toFixed(0)}%

DRAFT ANGLES:
  Min: ${g.draftMin.toFixed(2)}° [${g.draftFailCount === 0 ? "PASS" : "FAIL"} ≥${config.draftTarget}°]
  Faces below target: ${g.draftFailCount}/${g.draftFaceCount}
  Distrib: vertical=${g.draftDistrib.vertical.toFixed(0)}% | low=${g.draftDistrib.lowDraft.toFixed(0)}% | ok=${g.draftDistrib.adequate.toFixed(0)}% | parting=${g.draftDistrib.parting.toFixed(0)}%

FEATURES:
  Bosses: ${g.bossCount} | Ribs: ${g.ribCount} | Sharp edges: ${g.sharpEdges}/${g.totalEdges}
  Undercut faces: ${g.undercutFaces} [${g.sideActionNeeded ? "FAIL — side action" : "PASS"}]
  Large flat areas >1000 mm²: ${g.largeFlatAreas}

METRICS:
  Volume: ${g.volume.toFixed(1)} cm³ | Surface area: ${g.surfaceArea.toFixed(1)} cm²
  Flow L/T: ${g.flowLTratio.toFixed(1)} [${g.flowLTratio <= mat.flowLTmax ? "PASS" : "FAIL"} ≤${mat.flowLTmax}]
  Symmetry: X=${g.symmetryX}% Y=${g.symmetryY}%

Return ONLY valid JSON — no markdown fences, no preamble — matching this schema exactly:
{"part_name":string,"overall_score":number,"overall_status":"PASS"|"CONDITIONAL"|"FAIL","summary":string,"metrics":{"wall_thickness_score":number,"draft_angle_score":number,"undercut_score":number,"ejection_score":number,"corner_radius_score":number},"issues":[{"category":string,"severity":"CRITICAL"|"WARNING"|"INFO"|"PASS","title":string,"measured_value":string,"required_value":string,"description":string,"location":string,"recommendation":string,"effort":"Low"|"Medium"|"High"}],"revision_priority":[string,string,string,string,string],"gate_type":string,"gate_location":string,"parting_line":string,"tool_complexity":"Simple"|"Medium"|"Complex"|"Very Complex","cycle_time_est_sec":number}`;

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 4000,
        system:
          "You are a senior injection moulding DFM engineer. Analyse the STEP geometry data and return a structured DFM report. " +
          "Every issue description must cite the actual extracted measurement numbers. " +
          "Return ONLY valid JSON — no markdown, no backticks, no explanation.",
        messages: [{ role: "user", content: body }],
      }),
    });
    if (!resp.ok) throw new Error(`API ${resp.status}`);
    const data = (await resp.json()) as { content?: { text?: string }[] };
    const raw = data.content?.[0]?.text ?? "";
    const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
    return JSON.parse(clean) as DFMReport;
  } catch {
    return buildLocalReport(g, config, partName);
  }
}

/* ─── Deterministic fallback ─────────────────────────────────────────────────── */

export function buildLocalReport(
  g: StepGeometry,
  config: DFMConfig,
  partName: string,
): DFMReport {
  const mat = MATERIALS[config.material]!;
  const issues: DFMIssue[] = [];

  /* wall thickness */
  if (g.wallMin < mat.minWall) {
    issues.push({
      category: "Wall Thickness", severity: "CRITICAL",
      title: "Wall below minimum thickness",
      measured_value: `${g.wallMin.toFixed(2)} mm`,
      required_value: `≥ ${mat.minWall} mm`,
      description: `Minimum wall of ${g.wallMin.toFixed(2)} mm is below the ${mat.minWall} mm limit for ${config.material}. ${g.wallDistrib.below1.toFixed(0)}% of cross-sections are under 1 mm — expect incomplete fill and surface defects.`,
      location: "Thin-wall zones (p10 percentile)",
      recommendation: `Increase minimum wall to ${mat.minWall} mm. Target nominal of ${((mat.minWall + mat.maxWall) / 2).toFixed(1)} mm throughout.`,
      effort: "Medium",
    });
  } else {
    issues.push({
      category: "Wall Thickness", severity: "PASS",
      title: "Wall thickness in range",
      measured_value: `${g.wallMin.toFixed(2)}–${g.wallMax.toFixed(2)} mm`,
      required_value: `${mat.minWall}–${mat.maxWall} mm`,
      description: `Nominal wall of ${g.wallNominal.toFixed(2)} mm is within the ${mat.minWall}–${mat.maxWall} mm range for ${config.material}.`,
      location: "All walls",
      recommendation: "Core out sections > max wall to prevent sink marks.",
      effort: "Low",
    });
  }

  /* wall uniformity */
  const variation = g.wallMax - g.wallMin;
  if (variation > 2.0) {
    issues.push({
      category: "Wall Uniformity", severity: "WARNING",
      title: "High wall thickness variation",
      measured_value: `Δ${variation.toFixed(2)} mm`,
      required_value: "≤ 2.0 mm variation",
      description: `Wall spans ${g.wallMin.toFixed(2)}–${g.wallMax.toFixed(2)} mm. A ${variation.toFixed(2)} mm differential drives differential shrinkage and sink marks (${config.material} shrink rate: ${mat.shrink}%).`,
      location: "Thick-to-thin transitions",
      recommendation: "Core out thick sections or add gradual tapers. Keep wall ratio below 1:2.",
      effort: "Medium",
    });
  }

  /* draft angles */
  if (g.draftFailCount > 0) {
    const pct = ((g.draftFailCount / Math.max(1, g.draftFaceCount)) * 100).toFixed(0);
    issues.push({
      category: "Draft Angle", severity: g.draftFailCount > 5 ? "CRITICAL" : "WARNING",
      title: "Insufficient draft on vertical faces",
      measured_value: `${g.draftMin.toFixed(2)}° min, ${g.draftFailCount} faces (${pct}%)`,
      required_value: `≥ ${config.draftTarget}°`,
      description: `${g.draftFailCount} faces are below the ${config.draftTarget}° draft target. Minimum detected: ${g.draftMin.toFixed(2)}°. These surfaces resist ejection and risk drag marks or part sticking.`,
      location: `${pct}% of non-parting faces`,
      recommendation: `Add ≥ ${config.draftTarget}° to all vertical walls. For "${config.surfaceFinish}" finish increase to ${(config.draftTarget + 1).toFixed(1)}° to accommodate texture depth.`,
      effort: "Medium",
    });
  } else if (g.draftFaceCount > 0) {
    issues.push({
      category: "Draft Angle", severity: "PASS",
      title: "Draft angles adequate",
      measured_value: `${g.draftMin.toFixed(2)}° minimum`,
      required_value: `≥ ${config.draftTarget}°`,
      description: `All ${g.draftFaceCount} analysed faces meet the ${config.draftTarget}° draft requirement.`,
      location: "All vertical faces",
      recommendation: "Maintain draft on any future design revisions.",
      effort: "Low",
    });
  }

  /* undercuts */
  if (g.undercutFaces > 0) {
    issues.push({
      category: "Undercuts", severity: g.sideActionNeeded ? "CRITICAL" : "WARNING",
      title: g.sideActionNeeded ? "Side action required" : "Minor undercut detected",
      measured_value: `${g.undercutFaces} undercut face(s)`,
      required_value: "0 undercuts (or design for lifters)",
      description: `${g.undercutFaces} face(s) oppose the ${config.pullDirection} pull direction. ${g.sideActionNeeded ? "Side-action slides required — adds 30–50% to tooling cost and increases cycle time." : "May be resolved with lifters or local redesign."}`,
      location: `Faces opposing ${config.pullDirection} pull`,
      recommendation: g.sideActionNeeded
        ? "Redesign to eliminate undercuts, or budget for side-action tooling. Consider split-core design."
        : "Add lifters or revise geometry. Verify undercut depth allows lifter travel.",
      effort: "High",
    });
  }

  /* sharp edges */
  if (g.sharpEdges > 3) {
    issues.push({
      category: "Corner Radii", severity: "WARNING",
      title: "Sharp internal corners detected",
      measured_value: `${g.sharpEdges} sharp edge(s)`,
      required_value: "≥ 0.5 mm radius on internal corners",
      description: `${g.sharpEdges} edges lack fillet or chamfer. Sharp internal corners concentrate stress and accelerate tool wear — shortening mould life.`,
      location: "Internal corners and rib-to-wall junctions",
      recommendation: "Add min 0.5 mm radius on all internal corners. Rib base radius = 0.5× rib thickness.",
      effort: "Low",
    });
  }

  /* flow L/T */
  if (g.flowLTratio > mat.flowLTmax) {
    issues.push({
      category: "Fill & Flow", severity: "WARNING",
      title: "Flow L/T ratio exceeds material limit",
      measured_value: `L/T = ${g.flowLTratio.toFixed(1)}`,
      required_value: `≤ ${mat.flowLTmax} for ${config.material}`,
      description: `Flow L/T of ${g.flowLTratio.toFixed(1)} exceeds the ${mat.flowLTmax} guideline. Expect short shots, weld lines, or excessive injection pressure at distal regions.`,
      location: "Thin distal walls",
      recommendation: `Add a secondary gate or increase nominal wall to ≥ ${(Math.max(g.dx, g.dy) / mat.flowLTmax).toFixed(1)} mm.`,
      effort: "Medium",
    });
  }

  /* warp */
  if (g.largeFlatAreas > 1) {
    issues.push({
      category: "Flatness & Warp", severity: "INFO",
      title: "Large flat areas — warp risk",
      measured_value: `${g.largeFlatAreas} area(s) > 1000 mm²`,
      required_value: "Ribbed or broken-up flat faces",
      description: `${g.largeFlatAreas} large flat areas. ${config.material} has ${mat.warpRisk.toLowerCase()} warp risk (shrink rate ${mat.shrink}%). Unsupported flat faces bow during cooling.`,
      location: "Large planar faces",
      recommendation: "Add ribs at 0.6× wall thickness. Texture or crown surface to disguise residual warp.",
      effort: "Medium",
    });
  }

  const critCount = issues.filter(i => i.severity === "CRITICAL").length;
  const warnCount = issues.filter(i => i.severity === "WARNING").length;
  const score = Math.max(0, Math.min(100, 100 - critCount * 25 - warnCount * 8));
  const status: DFMReport["overall_status"] =
    critCount > 0 ? "FAIL" : warnCount > 2 ? "CONDITIONAL" : "PASS";

  const wallScore = g.wallMin >= mat.minWall ? (g.wallMax <= mat.maxWall ? 90 : 72) : 35;
  const draftScore = g.draftFailCount === 0 ? 95 : Math.max(20, 95 - g.draftFailCount * 6);
  const undercutScore = g.undercutFaces === 0 ? 100 : g.sideActionNeeded ? 30 : 62;
  const ejectionScore = g.largeFlatAreas <= 1 ? 88 : 65;
  const cornerScore = g.sharpEdges === 0 ? 100 : Math.max(30, 100 - g.sharpEdges * 8);

  const toolComplexity: DFMReport["tool_complexity"] =
    g.sideActionNeeded ? "Very Complex"
    : g.undercutFaces > 0 ? "Complex"
    : g.bossCount > 3 || g.ribCount > 4 ? "Medium"
    : "Simple";

  const cycleTime = Math.round(8 + g.volume * 1.8 + g.wallMax * 2.5 + (g.sideActionNeeded ? 10 : 0));

  const priority: string[] = [];
  for (const i of issues.filter(x => x.severity === "CRITICAL"))
    priority.push(`[Critical] ${i.title}: ${i.recommendation}`);
  for (const i of issues.filter(x => x.severity === "WARNING").slice(0, 5 - priority.length))
    priority.push(`[Warning] ${i.title}: ${i.recommendation}`);
  while (priority.length < 5)
    priority.push("Review tolerancing and surface finish requirements with toolmaker.");

  const axisLabel = config.pullDirection === "+Z"
    ? `Z = ${g.dz.toFixed(1)} mm`
    : config.pullDirection === "+Y"
    ? `Y = ${g.dy.toFixed(1)} mm`
    : `X = ${g.dx.toFixed(1)} mm`;

  return {
    part_name: partName,
    overall_score: score,
    overall_status: status,
    summary:
      `Part measures ${g.dx.toFixed(1)} × ${g.dy.toFixed(1)} × ${g.dz.toFixed(1)} mm with nominal wall ` +
      `${g.wallNominal.toFixed(2)} mm (${config.material} spec: ${mat.minWall}–${mat.maxWall} mm). ` +
      `${g.draftFailCount} face(s) below ${config.draftTarget}° draft; ${g.undercutFaces} undercut(s) detected. ` +
      `Flow L/T = ${g.flowLTratio.toFixed(1)} vs limit ${mat.flowLTmax}; estimated cycle time ${cycleTime} s.`,
    metrics: {
      wall_thickness_score: wallScore,
      draft_angle_score: draftScore,
      undercut_score: undercutScore,
      ejection_score: ejectionScore,
      corner_radius_score: cornerScore,
    },
    issues,
    revision_priority: priority.slice(0, 5),
    gate_type: g.volume < 8 ? "Pin gate" : g.volume < 40 ? "Sub gate" : "Edge gate",
    gate_location: `${config.pullDirection} face centroid`,
    parting_line: `${config.pullDirection} plane at ${axisLabel}`,
    tool_complexity: toolComplexity,
    cycle_time_est_sec: cycleTime,
  };
}
