/**
 * Engineering design intent inference — Feature Graph edition.
 *
 * INTERNAL MODULE — not exported from index.ts barrel.
 *
 * Architecture (all internal, zero public-API change):
 *
 *   inferProductCategory()    keyword + objectType → ProductCategory
 *   FEATURE_LIBRARY           42 engineering features with dependency edges
 *   CATEGORY_SPECS            12 compact per-category feature selections + mfg params
 *   inferConstraints()        prompt + category → ConstraintSet
 *   selectFeatures()          ConstraintSet + CategorySpec → FeatureId[] with dep expansion
 *   topoSort()                Kahn's algorithm; structural value as tiebreaker
 *   assembleDesignIntent()    ordered plan → DesignIntent struct
 *   inferDesignIntent()       public entry point (signature unchanged)
 *
 * The Feature Graph replaces 11 hardcoded per-category tables with a reusable
 * feature library.  Each feature declares prerequisites; the planner resolves
 * dependencies, sorts topologically, and generates a dynamic engineering brief —
 * same DesignIntent type, richer content, no duplication.
 */

import type { ComponentSpec, DesignIntent, ProductCategory } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Keyword patterns — checked against prompt text (unchanged from prior impl)
// ─────────────────────────────────────────────────────────────────────────────

const KW_POWER_TOOL = /\b(drill|grinder|sander|jigsaw|circular.saw|reciprocating|router|impact.driver|nail.gun|heat.gun|angle.grinder|power.tool|die.grinder|orbital|belt.sander|rotary.tool|dremel|planer|jointer|screwdriver|glue.gun)\b/i;
const KW_CONSUMER_ELECTRONICS = /\b(phone|smartphone|tablet|camera|remote|controller|earbuds|headphones|speaker|smartwatch|charger|mouse|keyboard|monitor|console|gamepad|dslr|mirrorless|webcam|radio|amplifier|synthesizer)\b/i;
const KW_VEHICLE_COMPONENT = /\b(bumper|fender|fairing|shroud|spoiler|intake|exhaust|caliper|rotor|knuckle|strut|subframe|hub.carrier|steering.rack|suspension|differential|skid.plate|roll.cage|side.skirt|diffuser)\b/i;
const KW_INDUSTRIAL_MACHINE = /\b(conveyor|lathe|press|pump|compressor|industrial.machine|mill|factory|production|welding.machine|injection.mold|extruder|centrifuge|agitator|reactor|separator|crusher)\b/i;
const KW_STRUCTURAL_BRACKET = /\b(bracket|adapter.plate|clamp|fixture|jig|mount.plate|riser|standoff|gusset|connector.plate|splice|clevis|yoke|hanger|cradle|saddle.clamp)\b/i;
const KW_SHEET_METAL = /\b(rack|chassis|cabinet|electrical.box|junction.box|server.chassis|sheet.metal|control.panel|distribution.board|din.rail|switchboard|enclosure.panel)\b/i;
const KW_PLASTIC_HOUSING = /\b(housing|casing|case|handset|shell|grip|cover|lid|cap|container|enclosure|nozzle|funnel|hopper|dispenser|adapter|connector.body)\b/i;
const KW_ADDITIVE = /\b(3d.print|fdm|sla|printed.part|additive|pla.part|abs.print|resin.print|prototype.print|filament)\b/i;
const KW_BICYCLE = /\b(bicycle|bike|cycle|mtb|bmx)\b/i;

// Direct objectType → category mapping (highest precedence)
const OBJECT_TYPE_TO_CATEGORY: Readonly<Partial<Record<string, ProductCategory>>> = {
  gear:          "mechanical_transmission",
  bearing:       "mechanical_transmission",
  pulley:        "mechanical_transmission",
  bicycle:       "bicycle",
  robot_arm:     "robot_arm",
  laptop:        "consumer_electronics",
  generic_tool:  "power_tool",
  aircraft_stub: "vehicle_component",
};

// ─────────────────────────────────────────────────────────────────────────────
// Category inference (unchanged)
// ─────────────────────────────────────────────────────────────────────────────

function inferProductCategory(prompt: string, objectType: string): ProductCategory {
  const directMatch = OBJECT_TYPE_TO_CATEGORY[objectType];
  if (directMatch !== undefined) return directMatch;

  if (KW_BICYCLE.test(prompt))              return "bicycle";
  if (KW_POWER_TOOL.test(prompt))           return "power_tool";
  if (KW_VEHICLE_COMPONENT.test(prompt))    return "vehicle_component";
  if (KW_INDUSTRIAL_MACHINE.test(prompt))   return "industrial_machine";
  if (KW_CONSUMER_ELECTRONICS.test(prompt)) return "consumer_electronics";
  if (KW_ADDITIVE.test(prompt))             return "additive_custom";
  if (KW_SHEET_METAL.test(prompt))          return "sheet_metal_enclosure";
  if (KW_STRUCTURAL_BRACKET.test(prompt))   return "structural_bracket";
  if (KW_PLASTIC_HOUSING.test(prompt))      return "plastic_consumer_housing";

  return "generic";
}

// ─────────────────────────────────────────────────────────────────────────────
// Feature Graph — internal types
// ─────────────────────────────────────────────────────────────────────────────

type FeatureId = string;

interface ManufacturingSpec {
  process:               DesignIntent["manufacturingProcess"];
  material:              DesignIntent["materialFamily"];
  wallThicknessMm:       number;
  draftAngleDeg:         number;
  minFilletRadiusMm:     number;
  primaryFilletRadiusMm: number;
  assemblyMethod:        DesignIntent["assemblyMethod"];
  fasteningStrategy:     DesignIntent["fasteningStrategy"];
  symmetryPlane:         DesignIntent["symmetryPlane"];
  minPartCount:          number;
  ergonomicNote:         string;
  manufacturingNote:     string;
}

interface FeatureDefinition {
  id:              FeatureId;
  displayName:     string;
  purpose:         string;
  prerequisites:   ReadonlyArray<FeatureId>;
  structuralValue: "critical" | "high" | "medium" | "low" | "aesthetic";
  /** Returns a one-line CadQuery instruction injected into the engineering brief. */
  promptInstruction: (mfg: ManufacturingSpec) => string;
}

interface ConstraintSet {
  hasMotor:           boolean;
  hasBattery:         boolean;
  hasPCB:             boolean;
  hasScreen:          boolean;
  hasSpeaker:         boolean;
  hasCamera:          boolean;
  hasRotatingShaft:   boolean;
  isHandheld:         boolean;
  needsCooling:       boolean;
  needsServiceAccess: boolean;
}

interface CategorySpec {
  required:        ReadonlyArray<FeatureId>;
  conditional:     ReadonlyArray<{ featureId: FeatureId; when: (c: ConstraintSet) => boolean }>;
  mfg:             ManufacturingSpec;
  internalModuleFn: (c: ConstraintSet) => ReadonlyArray<string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Feature IDs — named constants prevent string-typo bugs
// ─────────────────────────────────────────────────────────────────────────────

// Core
const F_OUTER_FORM   = "outer_form";
const F_SHELL        = "shell";
const F_SOLID        = "primary_solid";
const F_FRAME        = "frame_structure";
// Injection-moulded plastic
const F_BOSS         = "boss";
const F_RIB          = "rib";
const F_SNAP_FIT     = "snap_fit";
const F_LABEL        = "label_recess";
// Handheld / powered
const F_GRIP         = "grip_profile";
const F_MOTOR_BORE   = "motor_bore";
const F_BATTERY_BAY  = "battery_bay";
const F_PCB_MOUNT    = "pcb_mount";
const F_VENT         = "cooling_vent";
const F_PORT         = "port_cutout";
const F_TRIGGER      = "trigger_cutout";
// Consumer electronics
const F_SCREEN       = "screen_opening";
const F_SPEAKER      = "speaker_grille";
const F_CAMERA       = "camera_cutout";
// Industrial / welded
const F_BRACE        = "cross_brace";
const F_BEARING_SEAT = "bearing_seat";
const F_MOTOR_MOUNT  = "motor_mount";
const F_FEET         = "leveling_feet";
const F_ACCESS       = "access_panel";
const F_CABLE        = "cable_channel";
// CNC machined
const F_BORE         = "precision_bore";
const F_POCKET       = "lightening_pocket";
const F_DATUM        = "datum_face";
const F_MTG_HOLE     = "mounting_hole";
const F_TAPPED       = "tapped_hole";
const F_CHAMFER      = "edge_chamfer";
// Bicycle
const F_HOLLOW_TUBE  = "hollow_tube";
const F_WHEEL        = "wheel_assembly";
const F_FORK         = "fork_assembly";
// Robot arm
const F_JOINT        = "joint_disc";
const F_LINK         = "hollow_link";
const F_JAW          = "gripper_jaw";
// Mechanical transmission
const F_HUB_BORE     = "hub_bore";
const F_GEAR_PROFILE = "gear_profile";
// Sheet metal
const F_FLANGE       = "sheet_flange";
const F_PUNCHED_VENT = "punched_vent";
// Additive
const F_HEAT_SET     = "heat_set_boss";

// ─────────────────────────────────────────────────────────────────────────────
// Feature Library — 42 reusable definitions with dependency edges
// ─────────────────────────────────────────────────────────────────────────────

const FEATURE_LIBRARY = new Map<FeatureId, FeatureDefinition>([

  // ── Core ──────────────────────────────────────────────────────────────────

  [F_OUTER_FORM, {
    id: F_OUTER_FORM, displayName: "Outer Form",
    purpose: "Primary closed exterior solid — foundation for all features",
    prerequisites: [], structuralValue: "critical",
    promptInstruction: () =>
      "outer form — model the complete closed exterior first as one sculpted solid; include all visible contours, seams, and silhouette curves before any cuts or shells",
  }],

  [F_SHELL, {
    id: F_SHELL, displayName: "Shell (hollow walls)",
    purpose: "Creates uniform wall thickness via .shell(-t)",
    prerequisites: [F_OUTER_FORM], structuralValue: "critical",
    promptInstruction: (m) =>
      `shell — apply .shell(-${m.wallThicknessMm}) immediately after outer form for uniform ${m.wallThicknessMm}mm walls; this step MUST precede any internal features or pockets`,
  }],

  [F_SOLID, {
    id: F_SOLID, displayName: "Primary Solid",
    purpose: "Load-bearing solid body — base for all machining operations",
    prerequisites: [], structuralValue: "critical",
    promptInstruction: (m) =>
      `primary solid — full ${m.material === "aluminum" ? "aluminum 6061-T6" : "4140 steel"} load-bearing solid; build the complete form before any pocket, bore, or hole operations`,
  }],

  [F_FRAME, {
    id: F_FRAME, displayName: "Frame Structure",
    purpose: "Welded tube skeleton forming the structural base",
    prerequisites: [], structuralValue: "critical",
    promptInstruction: (m) =>
      `structural frame — welded ${m.material === "steel" ? "steel" : "aluminum"} tube skeleton: 60×40mm × 3mm wall RHS sections; rectangular base perimeter with upright columns and cross-member grid`,
  }],

  // ── Injection-moulded plastic ─────────────────────────────────────────────

  [F_BOSS, {
    id: F_BOSS, displayName: "Screw Bosses",
    purpose: "Mounting bosses for self-tapping screws or heat-set inserts",
    prerequisites: [F_SHELL], structuralValue: "high",
    promptInstruction: (m) =>
      `screw bosses — M3 bosses at clamshell split face: OD=6mm, pilot=2.7mm, height=12mm; base fillet = ${m.minFilletRadiusMm}mm; boss OD must be ≥ 2× pilot diameter`,
  }],

  [F_RIB, {
    id: F_RIB, displayName: "Internal Ribs",
    purpose: "Structural ribs on inner walls to resist flex",
    prerequisites: [F_SHELL], structuralValue: "high",
    promptInstruction: (m) =>
      `internal ribs — on handle/wall inner faces: height=${Math.round(m.wallThicknessMm * 7)}mm, thickness=${(m.wallThicknessMm * 0.6).toFixed(1)}mm, pitch=20mm; fillet at rib base r=${m.minFilletRadiusMm}mm`,
  }],

  [F_SNAP_FIT, {
    id: F_SNAP_FIT, displayName: "Snap Fit Closure",
    purpose: "Cantilever snap hooks for tool-free assembly",
    prerequisites: [F_SHELL], structuralValue: "medium",
    promptInstruction: () =>
      "snap fit closure — cantilever hooks on lid perimeter: length=12mm, deflection=1mm, hook height=0.8mm; 1mm undercut retention lip runs all the way around the seam",
  }],

  [F_LABEL, {
    id: F_LABEL, displayName: "Label Recess",
    purpose: "Sunken area for adhesive product label",
    prerequisites: [F_OUTER_FORM], structuralValue: "aesthetic",
    promptInstruction: () =>
      "label recess — 0.3mm sunken rectangle on top face for adhesive label; 1mm border wall around recess; chamfer recess edges 0.3mm × 45°",
  }],

  // ── Handheld / powered ────────────────────────────────────────────────────

  [F_GRIP, {
    id: F_GRIP, displayName: "Grip Profile",
    purpose: "Ergonomic handle shaping for one-handed operation",
    prerequisites: [F_SHELL], structuralValue: "high",
    promptInstruction: () =>
      "grip section — handle diameter 38–42mm, length ≥ 120mm; must be visibly narrower than motor body; slight waist taper 3–5mm toward middle for secure hold",
  }],

  [F_MOTOR_BORE, {
    id: F_MOTOR_BORE, displayName: "Motor Bore",
    purpose: "Cylindrical cavity in nose to house motor",
    prerequisites: [F_SHELL, F_GRIP], structuralValue: "critical",
    promptInstruction: () =>
      "motor bore — cylindrical cavity in nose: r=28–32mm, depth=70–90mm, coaxial with tool axis; flat shoulder at cavity base; motor axis aligned with tool-output axis",
  }],

  [F_BATTERY_BAY, {
    id: F_BATTERY_BAY, displayName: "Battery Bay",
    purpose: "Rectangular pocket for battery cell(s)",
    prerequisites: [F_SHELL], structuralValue: "critical",
    promptInstruction: () =>
      "battery bay — rectangular pocket in handle base: 19mm × 67mm for standard 18650; or pouch cell pocket sized to product; base-access slide-out or hinged door geometry",
  }],

  [F_PCB_MOUNT, {
    id: F_PCB_MOUNT, displayName: "PCB Floor Platform",
    purpose: "Mounting platform + standoff bosses for electronics board",
    prerequisites: [F_OUTER_FORM], structuralValue: "high",
    promptInstruction: () =>
      "PCB floor platform — flat shelf 3mm above shell base with 4 corner standoff bosses: OD=4mm, h=4mm, pilot=2.5mm; spacing matches PCB footprint ± 0.5mm",
  }],

  [F_VENT, {
    id: F_VENT, displayName: "Cooling Vents",
    purpose: "Louvered or slotted openings for thermal management",
    prerequisites: [F_OUTER_FORM], structuralValue: "medium",
    promptInstruction: () =>
      "cooling vents — 6–8 louvered slots on motor/battery housing: 4mm × 28mm per slot, 10–12mm pitch; locate over highest-heat component; chamfer vent entry edges",
  }],

  [F_PORT, {
    id: F_PORT, displayName: "Port Cutouts",
    purpose: "Openings for USB, audio, HDMI, and other connectors",
    prerequisites: [F_OUTER_FORM], structuralValue: "medium",
    promptInstruction: () =>
      "port cutouts — USB-C 9mm × 4mm, 3.5mm audio hole, HDMI 16mm × 5mm where applicable; chamfer inward edges 0.5mm × 45° for insertion ease; recess each port 0.5mm from face",
  }],

  [F_TRIGGER, {
    id: F_TRIGGER, displayName: "Trigger Cutout",
    purpose: "Slot in grip for trigger mechanism access",
    prerequisites: [F_GRIP], structuralValue: "medium",
    promptInstruction: () =>
      "trigger cutout — slot on grip front face: 35mm × 12mm with 3mm corner fillet; positioned 65–80mm from handle base centred on grip front",
  }],

  // ── Consumer electronics ──────────────────────────────────────────────────

  [F_SCREEN, {
    id: F_SCREEN, displayName: "Screen Opening",
    purpose: "Display cutout in front face",
    prerequisites: [F_OUTER_FORM], structuralValue: "high",
    promptInstruction: () =>
      "screen/display opening — rectangular cutout with 2mm corner radius; 0.8mm chamfered inward lip; sunken 0.3mm below front face to retain glass panel",
  }],

  [F_SPEAKER, {
    id: F_SPEAKER, displayName: "Speaker Grille",
    purpose: "Array of small holes over speaker cavity",
    prerequisites: [F_OUTER_FORM], structuralValue: "low",
    promptInstruction: () =>
      "speaker grille — array of 1.2mm dia holes on speaker face, 3mm grid pitch; grille area ≥ 20mm × 10mm; recess grille 0.3mm below face surface",
  }],

  [F_CAMERA, {
    id: F_CAMERA, displayName: "Camera Cutout",
    purpose: "Opening for camera module on rear face",
    prerequisites: [F_OUTER_FORM], structuralValue: "low",
    promptInstruction: () =>
      "camera cutout — circular r=8–15mm on rear face; or rectangular 16mm × 12mm for wide module; chamfered edge; sunken lens island 0.5mm inside",
  }],

  // ── Industrial / welded ───────────────────────────────────────────────────

  [F_BRACE, {
    id: F_BRACE, displayName: "Cross Bracing",
    purpose: "Diagonal bracing between uprights for torsional rigidity",
    prerequisites: [F_FRAME], structuralValue: "high",
    promptInstruction: () =>
      "cross bracing — diagonal tube members between uprights at mid-height: same section as uprights; 45° angle or X-pattern; gusset fillet at each connection",
  }],

  [F_BEARING_SEAT, {
    id: F_BEARING_SEAT, displayName: "Bearing Seat Housings",
    purpose: "Precision cylindrical housings welded to frame for shaft support",
    prerequisites: [F_FRAME], structuralValue: "critical",
    promptInstruction: () =>
      "bearing seat housings — cylindrical housings at shaft locations: bore to H7 tolerance; housing height = 1.2× bearing width; reinforced gusset plate at housing base",
  }],

  [F_MOTOR_MOUNT, {
    id: F_MOTOR_MOUNT, displayName: "Motor Mount Plate",
    purpose: "Motor flange mounting plate with shaft clearance and belt tensioner slots",
    prerequisites: [F_FRAME], structuralValue: "high",
    promptInstruction: () =>
      "motor mount plate — 10mm plate with 4-bolt NEMA/IEC pattern and shaft clearance bore; slotted holes 14mm × 25mm on two sides for belt/chain tensioning adjustment",
  }],

  [F_FEET, {
    id: F_FEET, displayName: "Leveling Feet",
    purpose: "Adjustable leveling pads at frame corners",
    prerequisites: [F_FRAME], structuralValue: "medium",
    promptInstruction: () =>
      "leveling feet — 4 corner pads with M12 leveling bolt: 80mm pad diameter, hex locknut recess 20mm above pad; feet extend 50mm below frame rail base",
  }],

  [F_ACCESS, {
    id: F_ACCESS, displayName: "Access Panels",
    purpose: "Removable service panels for maintenance access",
    prerequisites: [F_FRAME], structuralValue: "medium",
    promptInstruction: () =>
      "access panels — removable plate on 1–2 sides: quarter-turn fastener pattern at 300mm spacing; panel flush with frame face; min 400mm × 300mm clear opening for service",
  }],

  [F_CABLE, {
    id: F_CABLE, displayName: "Cable Channel",
    purpose: "Cable routing conduit or grommet entry",
    prerequisites: [F_FRAME], structuralValue: "low",
    promptInstruction: () =>
      "cable routing — conduit stub-out or grommet slot at frame base: 50mm min bend radius clearance; split-grommet at every panel penetration; route away from rotating components",
  }],

  // ── CNC machined ─────────────────────────────────────────────────────────

  [F_BORE, {
    id: F_BORE, displayName: "Precision Bores",
    purpose: "H7 precision bores for bearings machined into a solid body",
    prerequisites: [F_SOLID], structuralValue: "critical",
    promptInstruction: () =>
      "precision bores — H7 bore at each rotating-component location: housing cylinder height = 1.2× bearing width; bore +0.015/0.000mm; chamfer bore entry 0.5mm × 45°",
  }],

  [F_POCKET, {
    id: F_POCKET, displayName: "Lightening Pockets",
    purpose: "Material removal from non-load faces for weight and cost reduction",
    prerequisites: [F_SOLID], structuralValue: "medium",
    promptInstruction: (m) =>
      `lightening pockets — material removal from non-load faces: ≥ ${Math.max(3, Math.round(m.minFilletRadiusMm * 2))}mm wall remaining; machined ribs between pockets at load-path cross-sections; pocket depth ≤ 3× width`,
  }],

  [F_DATUM, {
    id: F_DATUM, displayName: "Datum Faces",
    purpose: "Machined reference surfaces for assembly location",
    prerequisites: [F_SOLID], structuralValue: "high",
    promptInstruction: () =>
      "datum faces — flat machined reference surfaces Ra 3.2 on primary mating faces; min 30mm × 30mm area; all other dimensions referenced from these faces",
  }],

  [F_MTG_HOLE, {
    id: F_MTG_HOLE, displayName: "Mounting Holes",
    purpose: "Clearance holes for structural fasteners",
    prerequisites: [F_SOLID], structuralValue: "high",
    promptInstruction: () =>
      "mounting holes — M6 clearance 6.5mm, M8 clearance 8.5mm, M10 clearance 10.5mm; countersunk 90° where flush bolt heads required; min edge distance 2.5× bolt diameter",
  }],

  [F_TAPPED, {
    id: F_TAPPED, displayName: "Tapped Holes",
    purpose: "Threaded holes for attached hardware",
    prerequisites: [F_SOLID], structuralValue: "medium",
    promptInstruction: () =>
      "tapped holes — M6×1.0 or M8×1.25 threads; minimum engagement = 1.5× diameter; through-holes preferred; blind: depth ≥ engagement + 3-thread relief at bottom",
  }],

  [F_CHAMFER, {
    id: F_CHAMFER, displayName: "Edge Chamfers",
    purpose: "0.5mm × 45° chamfers on all machined outer edges",
    prerequisites: [F_SOLID], structuralValue: "aesthetic",
    promptInstruction: () =>
      "edge chamfers — 0.5mm × 45° chamfer on ALL outer machined edges with _sc(); prevents burrs and aids assembly; no raw unrounded edges on any machined face",
  }],

  // ── Bicycle ───────────────────────────────────────────────────────────────

  [F_HOLLOW_TUBE, {
    id: F_HOLLOW_TUBE, displayName: "Hollow Frame Tubes",
    purpose: "Hollow structural tubes via tube_xz()",
    prerequisites: [], structuralValue: "critical",
    promptInstruction: () =>
      "hollow frame tubes — use tube_xz() for ALL frame members: main triangle (down + seat + top tube) and rear triangle (chainstays + seatstays); EVERY tube hollow via boolean inner-cylinder subtraction",
  }],

  [F_WHEEL, {
    id: F_WHEEL, displayName: "Wheel Assemblies",
    purpose: "Complete front and rear wheels with tyre, rim, hub, spokes",
    prerequisites: [], structuralValue: "critical",
    promptInstruction: () =>
      "wheels — use make_wheel() for both front and rear; tyre profile + rim + hub + spokes all geometrically distinct; front at fork axle, rear at dropout axle",
  }],

  [F_FORK, {
    id: F_FORK, displayName: "Fork Assembly",
    purpose: "Bicycle fork from front axle to head tube",
    prerequisites: [F_WHEEL], structuralValue: "high",
    promptInstruction: () =>
      "fork — two symmetric hollow blades from front axle to head tube: r=18–22mm per blade; forward rake ≤ 6°; fork crown arch at top of blades; blades hollow via tube_xz",
  }],

  // ── Robot arm ─────────────────────────────────────────────────────────────

  [F_JOINT, {
    id: F_JOINT, displayName: "Joint Discs",
    purpose: "Wide rotation joint housings — radius must be ≥ 1.6× adjacent link",
    prerequisites: [], structuralValue: "critical",
    promptInstruction: () =>
      "joint discs — every joint: r = 1.6× adjacent link outer radius; height = 0.45× radius (disc, not cylinder); CRITICAL: joints must be visibly wider than links at every level",
  }],

  [F_LINK, {
    id: F_LINK, displayName: "Hollow Link Segments",
    purpose: "Hollow cylindrical arm links between joints",
    prerequisites: [F_JOINT], structuralValue: "high",
    promptInstruction: () =>
      "hollow links — upper arm: outer_r=40mm inner_r=32mm; forearm: outer_r=35mm inner_r=28mm; height = 6–8× outer_r; cable bore runs through center",
  }],

  [F_JAW, {
    id: F_JAW, displayName: "Gripper Jaws",
    purpose: "L-shaped end-effector fingers symmetric about tool axis",
    prerequisites: [F_JOINT, F_LINK], structuralValue: "high",
    promptInstruction: () =>
      "gripper jaws — L-shaped extrudes symmetric about tool axis: thickness=15mm, length=60mm, tip width=20mm; r=8mm fillet at jaw tips; jaw_left and jaw_right mirror each other",
  }],

  // ── Mechanical transmission ───────────────────────────────────────────────

  [F_HUB_BORE, {
    id: F_HUB_BORE, displayName: "Hub Bore + Keyway",
    purpose: "Precision shaft bore with standard keyway",
    prerequisites: [F_SOLID], structuralValue: "critical",
    promptInstruction: () =>
      "hub bore + keyway — H7 precision bore for shaft: +0.018/0.000mm; keyway width = bore_d × 0.25, depth = width × 0.5; key extends full hub length; chamfer bore entry",
  }],

  [F_GEAR_PROFILE, {
    id: F_GEAR_PROFILE, displayName: "Gear / Groove Profile",
    purpose: "Tooth or groove profile — always procedurally generated",
    prerequisites: [F_HUB_BORE], structuralValue: "critical",
    promptInstruction: () =>
      "tooth/groove profile — use procedural generator output; do NOT hand-sketch teeth; face chamfer 0.5mm × 45° on both faces; lightening holes at pitch circle for D > 150mm",
  }],

  // ── Sheet metal ───────────────────────────────────────────────────────────

  [F_FLANGE, {
    id: F_FLANGE, displayName: "Formed Flanges",
    purpose: "Bent edge flanges for panel rigidity",
    prerequisites: [F_OUTER_FORM], structuralValue: "high",
    promptInstruction: (m) =>
      `formed flanges — bent edge flanges for rigidity: width ≥ 10mm; bend radius = ${(m.wallThicknessMm * 1.5).toFixed(1)}mm; all flanges same ${m.wallThicknessMm}mm thickness as shell`,
  }],

  [F_PUNCHED_VENT, {
    id: F_PUNCHED_VENT, displayName: "Punched Ventilation Slots",
    purpose: "Punched slots on side panels for airflow",
    prerequisites: [F_OUTER_FORM], structuralValue: "low",
    promptInstruction: (m) =>
      `punched ventilation slots — 4mm × 20mm slots on side panels: spacing ${Math.round(m.wallThicknessMm * 4)}mm; min bridge width 1.5mm between adjacent slots`,
  }],

  // ── Additive manufacturing ────────────────────────────────────────────────

  [F_HEAT_SET, {
    id: F_HEAT_SET, displayName: "Heat-Set Insert Bosses",
    purpose: "Hexagonal pockets for brass heat-set inserts",
    prerequisites: [], structuralValue: "high",
    promptInstruction: () =>
      "heat-set insert bosses — hexagonal pocket for M3 brass inserts: 4.3mm OD pocket, 6mm depth; boss OD ≥ 8mm; base fillet r=1mm; print boss with vertical axis for best layer adhesion",
  }],

]);

// ─────────────────────────────────────────────────────────────────────────────
// Constraint inference
// ─────────────────────────────────────────────────────────────────────────────

const KW_MOTOR   = /\b(motor|engine|spindle|brushless|coreless|servo|actuator|gear.motor)\b/i;
const KW_BATTERY = /\b(battery|cell|18650|lithium|li.ion|rechargeable|cordless|wireless|lipo)\b/i;
const KW_PCB     = /\b(pcb|circuit|electronics?|controller|microcontroller|arduino|raspberry|sensor)\b/i;
const KW_SCREEN  = /\b(screen|display|lcd|oled|monitor|touchscreen)\b/i;
const KW_SPEAKER = /\b(speaker|audio|sound|loudspeaker|tweeter)\b/i;
const KW_CAMERA  = /\b(camera|webcam|lens|optical|photo|video|imaging)\b/i;
const KW_SHAFT   = /\b(shaft|axle|spindle|rotating|rotation|rotary)\b/i;
const KW_HELD    = /\b(handheld|hand.held|portable|grip|held|carry|pistol|wield)\b/i;
const KW_COOLING = /\b(cooling|thermal|heat|temperature|dissipat|ventilat|fan|radiator)\b/i;
const KW_SERVICE = /\b(service|maintenance|repair|access|replace|serviceable|panel)\b/i;

const CATEGORY_CONSTRAINT_DEFAULTS: Readonly<Record<ProductCategory, Partial<ConstraintSet>>> = {
  power_tool:               { hasMotor: true, hasBattery: true, hasPCB: true, isHandheld: true, needsCooling: true },
  consumer_electronics:     { hasPCB: true, hasBattery: true, isHandheld: true, hasScreen: true },
  plastic_consumer_housing: { isHandheld: true },
  industrial_machine:       { hasMotor: true, hasRotatingShaft: true, needsCooling: true, needsServiceAccess: true },
  vehicle_component:        { hasRotatingShaft: true },
  bicycle:                  { hasRotatingShaft: true },
  robot_arm:                { hasMotor: true, hasRotatingShaft: true },
  mechanical_transmission:  { hasRotatingShaft: true },
  structural_bracket:       {},
  sheet_metal_enclosure:    { hasPCB: true, needsServiceAccess: true },
  additive_custom:          {},
  generic:                  {},
};

function inferConstraints(prompt: string, category: ProductCategory): ConstraintSet {
  const d = CATEGORY_CONSTRAINT_DEFAULTS[category];
  return {
    hasMotor:           d.hasMotor           ?? KW_MOTOR.test(prompt),
    hasBattery:         d.hasBattery         ?? KW_BATTERY.test(prompt),
    hasPCB:             d.hasPCB             ?? KW_PCB.test(prompt),
    hasScreen:          d.hasScreen          ?? KW_SCREEN.test(prompt),
    hasSpeaker:         d.hasSpeaker         ?? KW_SPEAKER.test(prompt),
    hasCamera:          d.hasCamera          ?? KW_CAMERA.test(prompt),
    hasRotatingShaft:   d.hasRotatingShaft   ?? KW_SHAFT.test(prompt),
    isHandheld:         d.isHandheld         ?? KW_HELD.test(prompt),
    needsCooling:       d.needsCooling       ?? KW_COOLING.test(prompt),
    needsServiceAccess: d.needsServiceAccess ?? KW_SERVICE.test(prompt),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Category Specs — compact definitions; feature knowledge lives in FEATURE_LIBRARY
// ─────────────────────────────────────────────────────────────────────────────

const CATEGORY_SPECS: Readonly<Record<ProductCategory, CategorySpec>> = {

  power_tool: {
    required: [F_OUTER_FORM, F_SHELL, F_GRIP, F_MOTOR_BORE, F_BATTERY_BAY, F_BOSS, F_RIB, F_VENT, F_TRIGGER],
    conditional: [
      { featureId: F_PCB_MOUNT, when: (c) => c.hasPCB },
      { featureId: F_LABEL,     when: ()  => true      },
    ],
    mfg: {
      process: "injection_molded", material: "thermoplastic",
      wallThicknessMm: 2.5, draftAngleDeg: 1.5, minFilletRadiusMm: 0.5, primaryFilletRadiusMm: 8,
      assemblyMethod: "clamshell", fasteningStrategy: "self_tapping_screws", symmetryPlane: "XZ",
      minPartCount: 6,
      ergonomicNote: "Grip: 38–42mm diameter, 120mm length. Trigger: 65–80mm from handle base. Balance: 60% mass in motor body, 40% in handle.",
      manufacturingNote: "Clamshell split on XZ plane (Y=0). Draft 1.5° on all vertical faces. Rib height ≤ 3× wall=7.5mm. Boss OD = 2× pilot diameter.",
    },
    internalModuleFn: (c) => [
      "motor: r=30mm bore, depth=80mm in nose, coaxial with tool axis",
      ...(c.hasBattery ? ["battery: 18650 cell in handle base, base-access removable door"]    : []),
      ...(c.hasPCB     ? ["PCB: 60×35mm board behind motor bore, on 4 standoff bosses"]        : []),
      "trigger: pivoting lever in grip-front slot, 65–80mm from handle base",
    ],
  },

  consumer_electronics: {
    required: [F_OUTER_FORM, F_SHELL, F_SCREEN, F_PCB_MOUNT, F_BATTERY_BAY, F_SNAP_FIT, F_PORT],
    conditional: [
      { featureId: F_SPEAKER, when: (c) => c.hasSpeaker },
      { featureId: F_CAMERA,  when: (c) => c.hasCamera  },
      { featureId: F_LABEL,   when: ()  => true          },
    ],
    mfg: {
      process: "injection_molded", material: "thermoplastic",
      wallThicknessMm: 1.5, draftAngleDeg: 1.0, minFilletRadiusMm: 0.3, primaryFilletRadiusMm: 4,
      assemblyMethod: "clamshell", fasteningStrategy: "snap_fits", symmetryPlane: "XZ",
      minPartCount: 4,
      ergonomicNote: "Phone: 72mm W × 155mm H × 8mm D. Tablet: 190mm × 260mm × 7mm. Speaker grill area ≥ 20mm × 10mm.",
      manufacturingNote: "Draft 1° on all faces. Wall 1.5mm. Snap fit: cantilever 12mm, deflection 1mm, hook 0.8mm. No undercuts on cosmetic A-face.",
    },
    internalModuleFn: (c) => [
      "PCB main: mounted on 4 standoff bosses 3mm above base floor",
      ...(c.hasBattery ? ["battery: pouch or 18650 below PCB floor platform"]  : []),
      "display: recessed 0.3mm below front face opening",
      ...(c.hasCamera  ? ["camera module: r=10mm rear cutout, flash beside it"] : []),
    ],
  },

  plastic_consumer_housing: {
    required: [F_OUTER_FORM, F_SHELL, F_RIB, F_BOSS, F_SNAP_FIT, F_PORT, F_LABEL],
    conditional: [
      { featureId: F_PCB_MOUNT, when: (c) => c.hasPCB },
    ],
    mfg: {
      process: "injection_molded", material: "thermoplastic",
      wallThicknessMm: 2.0, draftAngleDeg: 1.5, minFilletRadiusMm: 0.5, primaryFilletRadiusMm: 6,
      assemblyMethod: "clamshell", fasteningStrategy: "snap_fits", symmetryPlane: "XZ",
      minPartCount: 2,
      ergonomicNote: "External corners: R6mm minimum. No sharp edges on user-contact surfaces. Boss pitch ≤ 80mm for lid retention.",
      manufacturingNote: "All vertical faces: 1.5° draft. Rib height ≤ 3× wall=6mm. Boss OD ≥ 2× pilot. Parting line on XZ plane.",
    },
    internalModuleFn: (c) => [
      ...(c.hasPCB ? ["PCB board: mounted on 4 corner standoff bosses"] : []),
    ],
  },

  industrial_machine: {
    required: [F_FRAME, F_BRACE, F_BEARING_SEAT, F_MOTOR_MOUNT, F_FEET, F_ACCESS, F_CABLE],
    conditional: [
      { featureId: F_VENT, when: (c) => c.needsCooling },
    ],
    mfg: {
      process: "welded", material: "steel",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 3, primaryFilletRadiusMm: 10,
      assemblyMethod: "welded_assembly", fasteningStrategy: "bolted", symmetryPlane: "XZ",
      minPartCount: 6,
      ergonomicNote: "Working surface height: 850–950mm. Access panels at ≤ 1500mm. E-stop accessible from both sides of machine.",
      manufacturingNote: "Tube wall 3–5mm. Weld fillet leg = 0.7× thinner member. Bearing fits H7/p6. All structural threads M8+.",
    },
    internalModuleFn: (c) => [
      ...(c.hasMotor         ? ["drive motor: flange-mounted on motor mount plate"]               : []),
      ...(c.hasRotatingShaft ? ["shaft + bearings: seated in H7 bore housings on frame"]          : []),
      "belt or chain drive: tensioned between motor and driven shaft",
      "control box: sheet metal enclosure mounted on frame side",
    ],
  },

  vehicle_component: {
    required: [F_SOLID, F_BORE, F_MTG_HOLE, F_POCKET, F_TAPPED, F_DATUM, F_CHAMFER],
    conditional: [],
    mfg: {
      process: "cnc_machined", material: "aluminum",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 1, primaryFilletRadiusMm: 3,
      assemblyMethod: "multi_body_bolted", fasteningStrategy: "bolted", symmetryPlane: "XZ",
      minPartCount: 1,
      ergonomicNote: "Torque wrench clearance: 25mm around each bolt head. Datum face flatness: ≤ 0.05mm / 200mm.",
      manufacturingNote: "Aluminum 6061-T6. Min inside corner r=3mm (end mill). Pocket depth ≤ 3× width. Surface finish Ra 3.2 on mating faces.",
    },
    internalModuleFn: () => [],
  },

  bicycle: {
    required: [F_HOLLOW_TUBE, F_WHEEL, F_FORK],
    conditional: [],
    mfg: {
      process: "welded", material: "aluminum",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 2, primaryFilletRadiusMm: 4,
      assemblyMethod: "welded_assembly", fasteningStrategy: "bolted", symmetryPlane: "XZ",
      minPartCount: 6,
      ergonomicNote: "Standover height: frame_size × 0.67. Top tube effective length: 570–620mm (medium). BB drop: 60–80mm below axle center.",
      manufacturingNote: "Tube wall 2–3mm. Mitered joints at BB and head tube. Use tube_xz(x1,z1,x2,z2) for every frame member. Tubes hollow via boolean inner cut.",
    },
    internalModuleFn: () => [
      "head tube: short thick cylinder OD ≥ 44mm at frame front; visibly larger than other tubes",
      "bottom bracket shell: r=35mm h=70mm cylindrical housing at triangle junction",
      "crank arms: symmetric pair at BB shell, flat paddle profile, length 170mm",
      "saddle: ellipse(135,70).extrude with top-edge fillet; tilted slightly nose-up 5°",
      "handlebar: cylinder perpendicular to X axis; flat bar 560mm or riser bar 680mm",
    ],
  },

  robot_arm: {
    required: [F_JOINT, F_LINK, F_JAW],
    conditional: [],
    mfg: {
      process: "cnc_machined", material: "aluminum",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 1, primaryFilletRadiusMm: 3,
      assemblyMethod: "multi_body_bolted", fasteningStrategy: "bolted", symmetryPlane: "YZ",
      minPartCount: 8,
      ergonomicNote: "Joint disc aspect: height = 0.45× radius. Link aspect: height = 7× outer radius. Color: joints=dark, links=medium-blue, jaws=orange.",
      manufacturingNote: "Links hollow to reduce inertia. Joints solid for rigidity. 4× M5 bolt ring at each joint at r=25mm. Cable bore through link center.",
    },
    internalModuleFn: () => [
      "servo motor at each joint (internal bore through joint disc center)",
      "cable harness through link center bores (inner_r=32mm minimum clearance)",
      "position encoder flange at each joint outer face",
    ],
  },

  mechanical_transmission: {
    required: [F_SOLID, F_HUB_BORE, F_GEAR_PROFILE, F_CHAMFER],
    conditional: [
      { featureId: F_POCKET, when: () => true },
    ],
    mfg: {
      process: "cnc_machined", material: "steel",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 0.5, primaryFilletRadiusMm: 1,
      assemblyMethod: "press_fit", fasteningStrategy: "press_fit", symmetryPlane: "XY",
      minPartCount: 2,
      ergonomicNote: "No ergonomic requirements. Functional accuracy is the primary metric.",
      manufacturingNote: "Steel 4140 for load-bearing. Bore tolerance H7. Keyway: JS9 fit. Surface finish Ra 1.6 on bore and tooth flanks.",
    },
    internalModuleFn: () => [],
  },

  structural_bracket: {
    required: [F_SOLID, F_DATUM, F_MTG_HOLE, F_POCKET, F_TAPPED, F_CHAMFER],
    conditional: [],
    mfg: {
      process: "cnc_machined", material: "aluminum",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 0.5, primaryFilletRadiusMm: 2,
      assemblyMethod: "multi_body_bolted", fasteningStrategy: "bolted", symmetryPlane: "none",
      minPartCount: 1,
      ergonomicNote: "Wrench clearance: 25mm around each bolt head. No sharp edges where installer hands make contact.",
      manufacturingNote: "Aluminum 6061-T6. Min inside corner r=3mm. Pocket depth ≤ 3× width. Surface finish Ra 3.2 on mating faces.",
    },
    internalModuleFn: () => [],
  },

  sheet_metal_enclosure: {
    required: [F_OUTER_FORM, F_FLANGE, F_PORT, F_PUNCHED_VENT, F_CABLE],
    conditional: [
      { featureId: F_PCB_MOUNT, when: (c) => c.hasPCB            },
      { featureId: F_ACCESS,    when: (c) => c.needsServiceAccess },
    ],
    mfg: {
      process: "sheet_metal", material: "steel",
      wallThicknessMm: 1.5, draftAngleDeg: 0, minFilletRadiusMm: 2, primaryFilletRadiusMm: 4,
      assemblyMethod: "multi_body_bolted", fasteningStrategy: "bolted", symmetryPlane: "XZ",
      minPartCount: 3,
      ergonomicNote: "Max handle span: 400mm for one-person lift. Rack: 1U = 44.45mm height. Handle recess depth: 25–30mm.",
      manufacturingNote: "Sheet: 1.5mm CRCA steel. Bend radius: 2.25mm. Flange width ≥ 6mm. Punched hole dia ≥ 2.25mm.",
    },
    internalModuleFn: (c) => [
      ...(c.hasPCB ? ["PCB tray: internal shelf at mid-height, board on 4mm standoff bosses"] : []),
      "power supply bay: rear-left quadrant, bolted to base plate",
      "cable management bar: rear panel top, 50mm below ceiling",
    ],
  },

  additive_custom: {
    required: [F_OUTER_FORM, F_SHELL, F_HEAT_SET],
    conditional: [],
    mfg: {
      process: "additive", material: "thermoplastic",
      wallThicknessMm: 2.0, draftAngleDeg: 0, minFilletRadiusMm: 1, primaryFilletRadiusMm: 3,
      assemblyMethod: "multi_body_bolted", fasteningStrategy: "heat_set_inserts", symmetryPlane: "none",
      minPartCount: 1,
      ergonomicNote: "Orient primary force axis parallel to print Z for best layer bonding. Max unsupported bridge span: 50mm.",
      manufacturingNote: "FDM: min 2 perimeters × 0.4mm nozzle = 1.6mm wall. No overhangs > 45° without support. Add 0.2mm to clearance holes for shrinkage.",
    },
    internalModuleFn: () => [],
  },

  generic: {
    required: [], conditional: [],
    mfg: {
      process: "unknown", material: "unknown",
      wallThicknessMm: 0, draftAngleDeg: 0, minFilletRadiusMm: 1, primaryFilletRadiusMm: 4,
      assemblyMethod: "unknown", fasteningStrategy: "none", symmetryPlane: "none",
      minPartCount: 2,
      ergonomicNote: "",
      manufacturingNote: "Every visible part must be geometrically distinct — no solid bounding boxes passed off as complex shapes.",
    },
    internalModuleFn: () => [],
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Feature selection — required + conditional + transitive prerequisite closure
// ─────────────────────────────────────────────────────────────────────────────

function selectFeatures(spec: CategorySpec, constraints: ConstraintSet): FeatureId[] {
  const selected = new Set<FeatureId>(spec.required);

  for (const { featureId, when } of spec.conditional) {
    if (when(constraints)) selected.add(featureId);
  }

  // Transitive closure: pull in any prerequisites not already selected
  const queue = [...selected];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const feat = FEATURE_LIBRARY.get(id);
    if (!feat) continue;
    for (const prereq of feat.prerequisites) {
      if (!selected.has(prereq)) {
        selected.add(prereq);
        queue.push(prereq);
      }
    }
  }

  return [...selected];
}

// ─────────────────────────────────────────────────────────────────────────────
// Topological sort — Kahn's algorithm; structural value as priority tiebreaker
// ─────────────────────────────────────────────────────────────────────────────

const STRUCT_PRIORITY: Readonly<Record<string, number>> = {
  critical: 0, high: 1, medium: 2, low: 3, aesthetic: 4,
};

function structPrio(id: FeatureId): number {
  return STRUCT_PRIORITY[FEATURE_LIBRARY.get(id)?.structuralValue ?? "aesthetic"] ?? 4;
}

function topoSort(ids: FeatureId[]): FeatureId[] {
  const idSet    = new Set(ids);
  const inDeg    = new Map<FeatureId, number>();
  const fwdEdges = new Map<FeatureId, FeatureId[]>();

  for (const id of ids) { inDeg.set(id, 0); fwdEdges.set(id, []); }

  for (const id of ids) {
    const feat = FEATURE_LIBRARY.get(id);
    if (!feat) continue;
    for (const prereq of feat.prerequisites) {
      if (!idSet.has(prereq)) continue;
      inDeg.set(id, (inDeg.get(id) ?? 0) + 1);
      fwdEdges.get(prereq)!.push(id);
    }
  }

  // Initial queue: zero-in-degree nodes sorted by structural priority (critical first)
  const queue: FeatureId[] = ids
    .filter(id => (inDeg.get(id) ?? 0) === 0)
    .sort((a, b) => structPrio(a) - structPrio(b));

  const result:    FeatureId[] = [];
  const resultSet: Set<FeatureId> = new Set();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    result.push(cur);
    resultSet.add(cur);

    for (const dep of fwdEdges.get(cur) ?? []) {
      const newDeg = (inDeg.get(dep) ?? 1) - 1;
      inDeg.set(dep, newDeg);
      if (newDeg === 0) {
        // Insert maintaining ascending structural priority order
        const insertAt = queue.findIndex(q => structPrio(q) > structPrio(dep));
        if (insertAt === -1) queue.push(dep);
        else queue.splice(insertAt, 0, dep);
      }
    }
  }

  // Append any remaining (cycle guard — should not occur with a well-formed library)
  for (const id of ids) {
    if (!resultSet.has(id)) result.push(id);
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// DesignIntent assembly — maps sorted feature plan → DesignIntent struct
// ─────────────────────────────────────────────────────────────────────────────

const GENERIC_REQUIRED_FEATURES: ReadonlyArray<string> = [
  "realistic geometry — every component uses the correct primitive (tube≠box, wheel≠disk)",
  "multi-part model — produce distinct PARTS dict entries for each component",
  "correct proportions — dimensions must match real-world equivalents from PRODUCT KNOWLEDGE",
  "edge treatment — apply _sf or _sc to all hard corners; no raw unrounded edges on any face",
];

function assembleDesignIntent(
  category:        ProductCategory,
  constraints:     ConstraintSet,
  spec:            CategorySpec,
  orderedFeatures: FeatureId[],
): DesignIntent {
  const { mfg } = spec;

  // requiredFeatures: promptInstruction per sorted feature
  const requiredFeatures: string[] = orderedFeatures
    .map(id => FEATURE_LIBRARY.get(id)?.promptInstruction(mfg) ?? null)
    .filter((s): s is string => s !== null);

  // Always append fillet as the final step for shaped products
  if (mfg.primaryFilletRadiusMm > 0 || mfg.wallThicknessMm > 0) {
    requiredFeatures.push(
      `apply fillets — _sf(shape, ${mfg.primaryFilletRadiusMm}) on all external ergonomic edges; _sc for 0.5mm chamfers on functional slot and port edges`,
    );
  }

  // featureBuildOrder: displayNames of sorted features
  const featureBuildOrder: string[] = orderedFeatures
    .map(id => FEATURE_LIBRARY.get(id)?.displayName ?? id);

  if (mfg.primaryFilletRadiusMm > 0) {
    featureBuildOrder.push("Fillets & Chamfers");
  }

  return {
    productCategory:        category,
    manufacturingProcess:   mfg.process,
    materialFamily:         mfg.material,
    wallThicknessMm:        mfg.wallThicknessMm,
    draftAngleDeg:          mfg.draftAngleDeg,
    minFilletRadiusMm:      mfg.minFilletRadiusMm,
    primaryFilletRadiusMm:  mfg.primaryFilletRadiusMm,
    requiredFeatures:       requiredFeatures.length > 0 ? requiredFeatures : GENERIC_REQUIRED_FEATURES,
    internalModules:        spec.internalModuleFn(constraints),
    assemblyMethod:         mfg.assemblyMethod,
    fasteningStrategy:      mfg.fasteningStrategy,
    symmetryPlane:          mfg.symmetryPlane,
    featureBuildOrder:      featureBuildOrder.length > 0
                              ? featureBuildOrder
                              : ["primary_form", "secondary_forms", "details", "edge_treatment"],
    minPartCount:           mfg.minPartCount,
    ergonomicNote:          mfg.ergonomicNote,
    manufacturingNote:      mfg.manufacturingNote,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Public entry point — signature and return type unchanged
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Infer engineering design intent from the user prompt, decomposition objectType,
 * and component list.  Pure function — no async I/O, no LLM calls.
 *
 * Pipeline:
 *   1. inferProductCategory   keyword + objectType → ProductCategory
 *   2. inferConstraints       prompt + category → ConstraintSet
 *   3. selectFeatures         CategorySpec + ConstraintSet → FeatureId[] (with dep expansion)
 *   4. topoSort               dependency-resolved ordered feature plan
 *   5. assembleDesignIntent   ordered plan → DesignIntent struct
 *
 * Called by decompose() after validateManifest returns a non-null result.
 * The returned DesignIntent is attached to DecompositionResult.engineeringIntent.
 */
export function inferDesignIntent(
  prompt:      string,
  objectType:  string,
  _components: ReadonlyArray<ComponentSpec>,
): DesignIntent {
  const category         = inferProductCategory(prompt, objectType);
  const spec             = CATEGORY_SPECS[category];
  const constraints      = inferConstraints(prompt, category);
  const selectedFeatures = selectFeatures(spec, constraints);
  const orderedFeatures  = topoSort(selectedFeatures);
  return assembleDesignIntent(category, constraints, spec, orderedFeatures);
}
