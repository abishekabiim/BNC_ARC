/**
 * Reference-image downloader for the BNC ARC reference library.
 *
 * Pulls freely-licensed (Creative Commons / public domain) product photos from
 * Wikimedia Commons into backend/assets/references/{category}/. These images are
 * auto-matched by prompt keyword and fed to the AI during generation to improve
 * geometric/visual accuracy.
 *
 * The TAXONOMY below is the single source of truth for categories. On every run
 * the script (re)writes assets/references/categories.json — the keyword→folder
 * map that reference-library.ts loads at runtime. Keep keywords here, not there.
 *
 * Run:  node scripts/download-references.mjs                 (all categories)
 *       node scripts/download-references.mjs gear bearing    (only those)
 *       node scripts/download-references.mjs --target 30     (override per-category count)
 *
 * Re-running skips categories that already have >= TARGET_PER_CATEGORY images, so
 * it is safe to stop and resume.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, "..", "assets", "references");

const USER_AGENT = "BNC-ARC-ReferenceLibrary/1.0 (CAD reference fetch; contact: nithishkumar.s@bncmotors.in)";
const THUMB_WIDTH = 900;          // downscale — keeps files small, plenty for vision
const SEARCH_LIMIT = 50;          // candidates fetched per query page
const SEARCH_PAGES = 3;           // pages per query (SEARCH_LIMIT * SEARCH_PAGES candidates/query)

let TARGET_PER_CATEGORY = 10;     // images to keep per category (override with --target)

// ─────────────────────────────────────────────────────────────────────────────
// TAXONOMY — { folder: { kw: [match keywords], q: [Commons search queries] } }
// kw  → used by reference-library.ts to match a prompt to this category
// q   → used here to find good photos (defaults to kw if omitted)
// Keywords may be single words or phrases; the matcher handles both.
// ─────────────────────────────────────────────────────────────────────────────
const TAXONOMY = {
  // ── Power transmission / gears ─────────────────────────────────────────────
  "gear":            { kw: ["gear", "cogwheel", "cog", "toothed wheel"], q: ["spur gear", "metal gear wheel"] },
  "spur-gear":       { kw: ["spur gear", "straight gear"], q: ["spur gear", "involute gear"] },
  "bevel-gear":      { kw: ["bevel gear", "miter gear"], q: ["bevel gear", "miter gear"] },
  "helical-gear":    { kw: ["helical gear"], q: ["helical gear"] },
  "worm-gear":       { kw: ["worm gear", "worm drive"], q: ["worm gear", "worm drive"] },
  "rack-pinion":     { kw: ["rack and pinion", "gear rack"], q: ["gear rack and pinion"] },
  "sprocket":        { kw: ["sprocket", "chain wheel"], q: ["sprocket", "chain sprocket"] },
  "pulley":          { kw: ["pulley", "sheave", "belt drive"], q: ["pulley wheel", "v-belt pulley"] },
  "timing-belt":     { kw: ["timing belt", "toothed belt"], q: ["timing belt"] },
  "chain-drive":     { kw: ["roller chain", "drive chain"], q: ["roller chain"] },
  "coupling":        { kw: ["coupling", "shaft coupling"], q: ["shaft coupling", "flexible coupling"] },
  "flywheel":        { kw: ["flywheel"], q: ["flywheel"] },
  "cam":             { kw: ["cam", "camshaft lobe"], q: ["mechanical cam"] },
  "camshaft":        { kw: ["camshaft"], q: ["camshaft"] },
  "crankshaft":      { kw: ["crankshaft"], q: ["crankshaft"] },
  "gearbox":         { kw: ["gearbox", "transmission"], q: ["gearbox", "transmission gearbox"] },

  // ── Bearings & motion ──────────────────────────────────────────────────────
  "bearing":         { kw: ["bearing", "ball bearing", "roller bearing"], q: ["ball bearing", "deep groove bearing"] },
  "linear-bearing":  { kw: ["linear bearing", "linear rail"], q: ["linear bearing", "linear guide rail"] },
  "bushing":         { kw: ["bushing", "bush", "sleeve bearing"], q: ["bronze bushing", "sleeve bearing"] },
  "shaft":           { kw: ["shaft", "axle", "spindle"], q: ["steel shaft", "drive shaft"] },
  "lead-screw":      { kw: ["lead screw", "ball screw", "acme screw"], q: ["lead screw", "ball screw"] },

  // ── Fasteners & hardware ───────────────────────────────────────────────────
  "bolt":            { kw: ["bolt", "hex bolt"], q: ["hex bolt", "machine bolt"] },
  "screw":           { kw: ["screw", "machine screw", "wood screw"], q: ["screw fastener", "wood screw"] },
  "nut":             { kw: ["nut", "hex nut"], q: ["hex nut", "lock nut"] },
  "washer":          { kw: ["washer", "shim"], q: ["metal washer", "flat washer"] },
  "rivet":           { kw: ["rivet"], q: ["rivet", "pop rivet"] },
  "anchor-bolt":     { kw: ["anchor bolt", "wall anchor"], q: ["anchor bolt"] },
  "threaded-rod":    { kw: ["threaded rod", "stud"], q: ["threaded rod"] },
  "spring":          { kw: ["spring", "coil spring", "compression spring"], q: ["coil spring", "compression spring"] },
  "torsion-spring":  { kw: ["torsion spring"], q: ["torsion spring"] },
  "circlip":         { kw: ["circlip", "snap ring", "retaining ring"], q: ["retaining ring circlip"] },
  "dowel-pin":       { kw: ["dowel pin", "cotter pin", "split pin"], q: ["dowel pin", "cotter pin"] },
  "hinge":           { kw: ["hinge", "door hinge"], q: ["door hinge", "metal hinge"] },
  "latch":           { kw: ["latch", "catch"], q: ["door latch", "toggle latch"] },
  "lock":            { kw: ["lock", "padlock", "deadbolt"], q: ["padlock", "door lock"] },
  "hook":            { kw: ["hook", "carabiner"], q: ["carabiner", "metal hook"] },
  "buckle":          { kw: ["buckle", "clasp"], q: ["belt buckle", "buckle"] },
  "clamp":           { kw: ["clamp", "c-clamp", "hose clamp"], q: ["c-clamp", "hose clamp"] },
  "bracket":         { kw: ["bracket", "mount", "l bracket", "angle bracket"], q: ["angle bracket", "L bracket steel"] },
  "clevis":          { kw: ["clevis", "lug", "mounting lug"], q: ["clevis mount", "mounting lug"] },
  "standoff":        { kw: ["standoff", "spacer"], q: ["pcb standoff", "hex spacer"] },

  // ── Seals & fluid ──────────────────────────────────────────────────────────
  "gasket":          { kw: ["gasket"], q: ["gasket seal"] },
  "o-ring":          { kw: ["o-ring", "oring", "rubber seal"], q: ["o-ring seal"] },
  "valve":           { kw: ["valve", "ball valve", "gate valve"], q: ["ball valve", "industrial valve"] },
  "pump":            { kw: ["pump", "water pump", "centrifugal pump"], q: ["centrifugal pump", "water pump"] },
  "nozzle":          { kw: ["nozzle", "spray nozzle"], q: ["spray nozzle", "jet nozzle"] },
  "manifold":        { kw: ["manifold", "intake manifold"], q: ["intake manifold"] },
  "impeller":        { kw: ["impeller"], q: ["pump impeller"] },
  "compressor":      { kw: ["compressor", "air compressor"], q: ["air compressor"] },
  "regulator":       { kw: ["pressure regulator", "gas regulator"], q: ["pressure regulator"] },

  // ── Tools (hand) ───────────────────────────────────────────────────────────
  "wrench":          { kw: ["wrench", "spanner"], q: ["combination wrench", "open end wrench"] },
  "socket-wrench":   { kw: ["socket wrench", "ratchet", "socket set"], q: ["socket wrench ratchet"] },
  "screwdriver":     { kw: ["screwdriver"], q: ["screwdriver", "phillips screwdriver"] },
  "hammer":          { kw: ["hammer", "mallet"], q: ["claw hammer", "ball peen hammer"] },
  "pliers":          { kw: ["pliers", "nippers"], q: ["pliers", "needle nose pliers"] },
  "vise":            { kw: ["vise", "bench vice"], q: ["bench vise"] },
  "chisel":          { kw: ["chisel"], q: ["wood chisel"] },
  "file-tool":       { kw: ["file tool", "metal file", "rasp"], q: ["metal file tool"] },
  "tape-measure":    { kw: ["tape measure", "measuring tape"], q: ["tape measure"] },
  "caliper":         { kw: ["caliper", "vernier caliper", "micrometer"], q: ["vernier caliper", "micrometer"] },
  "level-tool":      { kw: ["spirit level", "bubble level"], q: ["spirit level tool"] },
  "allen-key":       { kw: ["allen key", "hex key"], q: ["hex key allen wrench"] },
  "saw-hand":        { kw: ["hand saw", "hacksaw"], q: ["hand saw", "hacksaw"] },

  // ── Tools (power) ──────────────────────────────────────────────────────────
  "drill":           { kw: ["drill", "power drill", "cordless drill"], q: ["cordless drill", "power drill"] },
  "drill-bit":       { kw: ["drill bit", "twist drill"], q: ["twist drill bit"] },
  "angle-grinder":   { kw: ["angle grinder", "grinder"], q: ["angle grinder"] },
  "circular-saw":    { kw: ["circular saw", "power saw"], q: ["circular saw"] },
  "jigsaw":          { kw: ["jigsaw"], q: ["jigsaw power tool"] },
  "router-tool":     { kw: ["wood router", "router tool"], q: ["wood router tool"] },
  "soldering-iron":  { kw: ["soldering iron"], q: ["soldering iron"] },
  "lathe":           { kw: ["lathe", "metal lathe"], q: ["metal lathe machine"] },
  "milling-machine": { kw: ["milling machine", "cnc mill"], q: ["milling machine"] },
  "3d-printer":      { kw: ["3d printer", "fdm printer"], q: ["3d printer fdm"] },

  // ── Electronics & computing ────────────────────────────────────────────────
  "phone":           { kw: ["phone", "smartphone", "mobile", "iphone", "android"], q: ["smartphone product", "smartphone front"] },
  "laptop":          { kw: ["laptop", "notebook", "macbook"], q: ["laptop computer open", "notebook computer"] },
  "tablet":          { kw: ["tablet", "ipad"], q: ["tablet computer", "ipad"] },
  "mouse":           { kw: ["mouse", "computer mouse", "gaming mouse"], q: ["computer mouse", "optical mouse"] },
  "keyboard":        { kw: ["keyboard", "mechanical keyboard"], q: ["computer keyboard", "mechanical keyboard"] },
  "monitor":         { kw: ["monitor", "display screen", "lcd monitor"], q: ["computer monitor"] },
  "router":          { kw: ["router", "wifi router", "modem"], q: ["wifi router"] },
  "speaker":         { kw: ["speaker", "loudspeaker", "bluetooth speaker"], q: ["loudspeaker", "bluetooth speaker"] },
  "headphones":      { kw: ["headphones", "headset", "earphones"], q: ["headphones", "over-ear headphones"] },
  "earbuds":         { kw: ["earbuds", "earbud"], q: ["wireless earbuds"] },
  "camera":          { kw: ["camera", "dslr", "digital camera"], q: ["dslr camera", "digital camera"] },
  "webcam":          { kw: ["webcam"], q: ["webcam"] },
  "drone":           { kw: ["drone", "quadcopter", "uav", "fpv", "multirotor"], q: ["quadcopter drone", "FPV drone"] },
  "circuit-board":   { kw: ["circuit board", "pcb", "motherboard"], q: ["printed circuit board", "motherboard"] },
  "microcontroller": { kw: ["microcontroller", "arduino", "raspberry pi"], q: ["arduino board", "raspberry pi"] },
  "connector":       { kw: ["connector", "usb connector", "plug"], q: ["electrical connector", "usb connector"] },
  "battery":         { kw: ["battery", "cell battery"], q: ["battery cell", "lithium battery pack"] },
  "heatsink":        { kw: ["heatsink", "heat sink"], q: ["cpu heatsink"] },
  "cooling-fan":     { kw: ["cooling fan", "pc fan"], q: ["computer cooling fan"] },
  "power-supply":    { kw: ["power supply", "psu", "adapter"], q: ["power supply unit", "power adapter"] },
  "led":             { kw: ["led", "light emitting diode"], q: ["led light component"] },
  "transformer":     { kw: ["transformer", "electrical transformer"], q: ["electrical transformer"] },
  "motor-electric":  { kw: ["electric motor", "dc motor", "servo motor"], q: ["electric motor", "dc motor"] },
  "actuator":        { kw: ["actuator", "linear actuator"], q: ["linear actuator"] },
  "relay":           { kw: ["relay"], q: ["electrical relay"] },
  "switch":          { kw: ["switch", "toggle switch", "push button"], q: ["toggle switch", "push button switch"] },
  "antenna":         { kw: ["antenna"], q: ["antenna"] },
  "game-controller": { kw: ["game controller", "gamepad", "joystick"], q: ["game controller gamepad"] },
  "smartwatch":      { kw: ["smartwatch", "wristwatch", "watch"], q: ["smartwatch", "wristwatch"] },
  "remote-control":  { kw: ["remote control", "tv remote"], q: ["tv remote control"] },
  "calculator":      { kw: ["calculator"], q: ["calculator device"] },
  "printer":         { kw: ["printer", "inkjet printer"], q: ["inkjet printer", "office printer"] },
  "projector":       { kw: ["projector"], q: ["video projector"] },

  // ── Vehicles & automotive ──────────────────────────────────────────────────
  "car":             { kw: ["car", "automobile", "sedan", "coupe", "hatchback"], q: ["sedan car side view", "hatchback car"] },
  "suv":             { kw: ["suv", "crossover"], q: ["suv vehicle"] },
  "truck":           { kw: ["truck", "lorry", "pickup truck"], q: ["pickup truck", "delivery truck"] },
  "bus":             { kw: ["bus", "coach"], q: ["city bus"] },
  "van":             { kw: ["van", "minivan"], q: ["delivery van"] },
  "motorcycle":      { kw: ["motorcycle", "motorbike"], q: ["motorcycle side view"] },
  "scooter":         { kw: ["scooter", "moped", "electric scooter"], q: ["electric scooter", "moped"] },
  "bicycle":         { kw: ["bicycle", "bike", "cycle"], q: ["bicycle side view"] },
  "tractor":         { kw: ["tractor"], q: ["farm tractor"] },
  "forklift":        { kw: ["forklift"], q: ["forklift truck"] },
  "train":           { kw: ["train", "locomotive", "railway"], q: ["locomotive train"] },
  "tire":            { kw: ["tire", "tyre", "wheel"], q: ["car tire", "rubber tyre"] },
  "wheel-rim":       { kw: ["rim", "alloy wheel", "hubcap"], q: ["alloy wheel rim"] },
  "brake-disc":      { kw: ["brake disc", "brake rotor", "disc brake"], q: ["brake disc rotor"] },
  "engine":          { kw: ["engine", "motor", "powertrain", "piston"], q: ["car engine block", "internal combustion engine"] },
  "piston":          { kw: ["piston"], q: ["engine piston"] },
  "exhaust":         { kw: ["exhaust", "muffler", "tailpipe"], q: ["exhaust muffler"] },
  "radiator":        { kw: ["radiator", "intercooler"], q: ["car radiator"] },
  "turbocharger":    { kw: ["turbocharger", "turbo"], q: ["turbocharger"] },
  "steering-wheel":  { kw: ["steering wheel"], q: ["steering wheel"] },
  "shock-absorber":  { kw: ["shock absorber", "suspension strut", "damper"], q: ["shock absorber suspension"] },
  "fuel-tank":       { kw: ["fuel tank", "gas tank"], q: ["fuel tank"] },

  // ── Aerospace ──────────────────────────────────────────────────────────────
  "airplane":        { kw: ["airplane", "aircraft", "plane", "jet"], q: ["airliner aircraft", "jet airplane"] },
  "helicopter":      { kw: ["helicopter", "chopper"], q: ["helicopter"] },
  "rocket":          { kw: ["rocket", "missile"], q: ["space rocket"] },
  "satellite":       { kw: ["satellite", "cubesat"], q: ["satellite spacecraft"] },
  "jet-engine":      { kw: ["jet engine", "turbofan", "turbine engine"], q: ["jet engine turbofan"] },
  "propeller":       { kw: ["propeller", "prop"], q: ["aircraft propeller"] },
  "turbine":         { kw: ["turbine", "wind turbine"], q: ["wind turbine", "gas turbine"] },

  // ── Furniture ──────────────────────────────────────────────────────────────
  "chair":           { kw: ["chair", "seat", "office chair", "stool"], q: ["office chair", "wooden chair"] },
  "table":           { kw: ["table", "desk", "workbench"], q: ["wooden table", "office desk"] },
  "sofa":            { kw: ["sofa", "couch"], q: ["sofa couch"] },
  "bed":             { kw: ["bed", "bed frame"], q: ["bed frame furniture"] },
  "shelf":           { kw: ["shelf", "bookshelf", "bookcase"], q: ["bookshelf", "shelving unit"] },
  "cabinet":         { kw: ["cabinet", "cupboard", "wardrobe"], q: ["storage cabinet", "wardrobe"] },
  "drawer":          { kw: ["drawer", "chest of drawers"], q: ["chest of drawers"] },
  "bench":           { kw: ["bench"], q: ["park bench", "wooden bench"] },
  "lamp":            { kw: ["lamp", "desk lamp", "floor lamp"], q: ["desk lamp", "table lamp"] },
  "stool-bar":       { kw: ["bar stool"], q: ["bar stool"] },

  // ── Kitchenware & household ────────────────────────────────────────────────
  "mug":             { kw: ["mug", "coffee mug", "teacup", "cup"], q: ["coffee mug", "ceramic mug"] },
  "bottle":          { kw: ["bottle", "flask", "jug", "water bottle"], q: ["water bottle", "glass bottle"] },
  "plate":           { kw: ["plate", "dish"], q: ["dinner plate"] },
  "bowl":            { kw: ["bowl"], q: ["bowl tableware"] },
  "fork":            { kw: ["fork", "cutlery"], q: ["fork cutlery"] },
  "spoon":           { kw: ["spoon"], q: ["spoon cutlery"] },
  "knife":           { kw: ["knife", "kitchen knife"], q: ["kitchen knife"] },
  "pot":             { kw: ["pot", "cooking pot", "saucepan"], q: ["cooking pot", "saucepan"] },
  "pan":             { kw: ["pan", "frying pan", "skillet"], q: ["frying pan"] },
  "kettle":          { kw: ["kettle", "teapot"], q: ["electric kettle", "teapot"] },
  "jar":             { kw: ["jar", "mason jar"], q: ["glass jar"] },
  "vase":            { kw: ["vase"], q: ["flower vase"] },
  "bucket":          { kw: ["bucket", "pail"], q: ["bucket pail"] },
  "basket":          { kw: ["basket"], q: ["wicker basket"] },
  "tray":            { kw: ["tray"], q: ["serving tray"] },
  "container":       { kw: ["container", "storage box", "bin"], q: ["plastic storage container"] },
  "scissors":        { kw: ["scissors", "shears"], q: ["scissors"] },
  "clock":           { kw: ["clock", "wall clock", "alarm clock"], q: ["wall clock", "alarm clock"] },
  "fan-household":   { kw: ["fan", "ceiling fan", "table fan"], q: ["table fan", "ceiling fan"] },
  "toothbrush":      { kw: ["toothbrush"], q: ["toothbrush"] },
  "umbrella":        { kw: ["umbrella"], q: ["umbrella"] },
  "candle-holder":   { kw: ["candle holder", "candlestick"], q: ["candlestick holder"] },

  // ── Appliances ─────────────────────────────────────────────────────────────
  "refrigerator":    { kw: ["refrigerator", "fridge"], q: ["refrigerator", "fridge appliance"] },
  "washing-machine": { kw: ["washing machine", "washer dryer"], q: ["washing machine"] },
  "microwave":       { kw: ["microwave", "microwave oven"], q: ["microwave oven"] },
  "oven":            { kw: ["oven", "stove", "cooker"], q: ["kitchen oven stove"] },
  "toaster":         { kw: ["toaster"], q: ["toaster"] },
  "blender":         { kw: ["blender", "mixer grinder"], q: ["kitchen blender"] },
  "vacuum-cleaner":  { kw: ["vacuum cleaner", "vacuum"], q: ["vacuum cleaner"] },
  "air-conditioner": { kw: ["air conditioner", "ac unit"], q: ["air conditioner split"] },
  "heater":          { kw: ["heater", "space heater"], q: ["space heater"] },
  "iron":            { kw: ["clothes iron", "flat iron"], q: ["clothes iron appliance"] },
  "dishwasher":      { kw: ["dishwasher"], q: ["dishwasher appliance"] },
  "coffee-machine":  { kw: ["coffee machine", "espresso machine"], q: ["espresso coffee machine"] },

  // ── Plumbing & fittings ────────────────────────────────────────────────────
  "pipe":            { kw: ["pipe", "tube", "tubing"], q: ["metal pipe", "pvc pipe"] },
  "pipe-elbow":      { kw: ["pipe elbow", "pipe fitting"], q: ["pipe elbow fitting"] },
  "faucet":          { kw: ["faucet", "tap", "spigot"], q: ["water faucet tap"] },
  "showerhead":      { kw: ["showerhead", "shower head"], q: ["shower head"] },
  "sink":            { kw: ["sink", "wash basin"], q: ["kitchen sink"] },
  "drain":           { kw: ["drain", "drainage"], q: ["floor drain"] },
  "hose":            { kw: ["hose", "garden hose"], q: ["garden hose"] },

  // ── Building / architecture ────────────────────────────────────────────────
  "door":            { kw: ["door", "doorway"], q: ["wooden door"] },
  "window":          { kw: ["window", "casement"], q: ["window frame"] },
  "stairs":          { kw: ["stairs", "staircase", "steps"], q: ["staircase"] },
  "railing":         { kw: ["railing", "handrail", "balustrade"], q: ["stair railing"] },
  "column":          { kw: ["column", "pillar"], q: ["architectural column"] },
  "beam":            { kw: ["beam", "i-beam", "girder"], q: ["steel i-beam"] },
  "brick":           { kw: ["brick", "block"], q: ["brick"] },
  "roof-truss":      { kw: ["roof truss", "truss"], q: ["roof truss"] },
  "fence":           { kw: ["fence", "fencing"], q: ["metal fence"] },
  "ladder":          { kw: ["ladder"], q: ["step ladder"] },

  // ── Sports & recreation ────────────────────────────────────────────────────
  "dumbbell":        { kw: ["dumbbell", "barbell", "weights"], q: ["dumbbell weight", "barbell"] },
  "helmet":          { kw: ["helmet", "hard hat"], q: ["safety helmet", "bicycle helmet"] },
  "racket":          { kw: ["racket", "racquet", "tennis racket"], q: ["tennis racket"] },
  "skateboard":      { kw: ["skateboard"], q: ["skateboard"] },
  "ball-sports":     { kw: ["ball", "football", "basketball", "soccer ball"], q: ["soccer ball", "basketball"] },
  "golf-club":       { kw: ["golf club"], q: ["golf club"] },
  "bicycle-frame":   { kw: ["bicycle frame", "bike frame"], q: ["bicycle frame"] },

  // ── Medical / lab ──────────────────────────────────────────────────────────
  "syringe":         { kw: ["syringe", "needle"], q: ["medical syringe"] },
  "beaker":          { kw: ["beaker", "lab flask", "erlenmeyer"], q: ["laboratory beaker", "erlenmeyer flask"] },
  "microscope":      { kw: ["microscope"], q: ["optical microscope"] },
  "stethoscope":     { kw: ["stethoscope"], q: ["stethoscope"] },
  "wheelchair":      { kw: ["wheelchair"], q: ["wheelchair"] },
  "prosthetic":      { kw: ["prosthetic", "prosthesis"], q: ["prosthetic limb"] },

  // ── Optics ─────────────────────────────────────────────────────────────────
  "lens":            { kw: ["lens", "optical lens", "camera lens"], q: ["camera lens", "optical lens"] },
  "telescope":       { kw: ["telescope"], q: ["telescope"] },
  "binoculars":      { kw: ["binoculars"], q: ["binoculars"] },
  "glasses":         { kw: ["glasses", "eyeglasses", "spectacles"], q: ["eyeglasses spectacles"] },
  "mirror":          { kw: ["mirror"], q: ["mirror"] },

  // ── Musical instruments ────────────────────────────────────────────────────
  "guitar":          { kw: ["guitar"], q: ["acoustic guitar", "electric guitar"] },
  "piano":           { kw: ["piano", "keyboard piano"], q: ["grand piano"] },
  "violin":          { kw: ["violin"], q: ["violin"] },
  "drum":            { kw: ["drum", "drum kit"], q: ["drum kit"] },
  "trumpet":         { kw: ["trumpet"], q: ["trumpet"] },

  // ── Robotics ───────────────────────────────────────────────────────────────
  "robot-arm":       { kw: ["robot arm", "robotic arm", "manipulator"], q: ["industrial robot arm"] },
  "robot":           { kw: ["robot", "humanoid robot"], q: ["humanoid robot"] },
  "gripper":         { kw: ["gripper", "robot gripper", "end effector"], q: ["robot gripper"] },
  "servo":           { kw: ["servo", "servomotor"], q: ["servo motor"] },

  // ── Misc mechanical / industrial ───────────────────────────────────────────
  "flange":          { kw: ["flange", "pipe flange"], q: ["pipe flange"] },
  "conveyor":        { kw: ["conveyor", "conveyor belt"], q: ["conveyor belt"] },
  "winch":           { kw: ["winch"], q: ["winch"] },
  "crane":           { kw: ["crane", "hoist"], q: ["construction crane"] },
  "gear-pump":       { kw: ["gear pump", "hydraulic pump"], q: ["gear pump hydraulic"] },
  "heat-exchanger":  { kw: ["heat exchanger"], q: ["heat exchanger"] },
  "solar-panel":     { kw: ["solar panel", "photovoltaic"], q: ["solar panel"] },
  "wind-vane":       { kw: ["wind vane", "weathervane"], q: ["weathervane"] },
  "carabiner-tool":  { kw: ["shackle", "d-ring"], q: ["steel shackle"] },
  "trolley":         { kw: ["trolley", "cart", "hand truck"], q: ["hand truck trolley"] },
  "toolbox":         { kw: ["toolbox", "tool chest"], q: ["metal toolbox"] },
  "tripod":          { kw: ["tripod"], q: ["camera tripod"] },
  "drone-propeller": { kw: ["drone propeller", "rotor blade"], q: ["drone propeller blade"] },
  "fan-blade":       { kw: ["fan blade", "blade"], q: ["industrial fan blade"] },
  "bearing-housing": { kw: ["bearing housing", "pillow block"], q: ["pillow block bearing"] },
};

// Merge optional bulk-generated categories (taxonomy-extra.json) on top of the
// curated inline base. This lets the library scale to hundreds of categories
// without bloating this file; inline entries always win on name conflicts.
try {
  const extraPath = path.join(__dirname, "taxonomy-extra.json");
  if (fs.existsSync(extraPath)) {
    const extra = JSON.parse(fs.readFileSync(extraPath, "utf8"));
    let added = 0;
    for (const [folder, def] of Object.entries(extra)) {
      if (!TAXONOMY[folder] && def && Array.isArray(def.kw) && def.kw.length) {
        TAXONOMY[folder] = { kw: def.kw, q: Array.isArray(def.q) && def.q.length ? def.q : def.kw.slice(0, 2) };
        added++;
      }
    }
    console.log(`Merged ${added} categories from taxonomy-extra.json`);
  }
} catch (e) {
  console.warn("Could not load taxonomy-extra.json:", e.message);
}

const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png"]);

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function apiGet(params) {
  const url = "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({ format: "json", origin: "*", ...params }).toString();
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

/** Search Commons for File: pages matching a query, bitmap only, with paging. */
async function searchFiles(query) {
  const titles = [];
  for (let page = 0; page < SEARCH_PAGES; page++) {
    try {
      const data = await apiGet({
        action: "query",
        list: "search",
        srsearch: `${query} filetype:bitmap`,
        srnamespace: "6",
        srlimit: String(SEARCH_LIMIT),
        sroffset: String(page * SEARCH_LIMIT),
      });
      const hits = (data?.query?.search ?? []).map((s) => s.title);
      titles.push(...hits);
      if (hits.length < SEARCH_LIMIT) break; // no more results
      await sleep(250);
    } catch {
      break;
    }
  }
  return titles;
}

/** Get a downscaled thumbnail URL + metadata for a batch of File: titles. */
async function imageInfo(titles) {
  if (titles.length === 0) return [];
  const data = await apiGet({
    action: "query",
    titles: titles.join("|"),
    prop: "imageinfo",
    iiprop: "url|size|mime",
    iiurlwidth: String(THUMB_WIDTH),
  });
  const pages = data?.query?.pages ?? {};
  return Object.values(pages)
    .map((p) => {
      const ii = p?.imageinfo?.[0];
      if (!ii) return null;
      return { title: p.title, thumburl: ii.thumburl, width: ii.width, height: ii.height, mime: ii.mime };
    })
    .filter(Boolean);
}

/** Heuristic: keep real photos, reject icons/diagrams/logos/maps. */
function isGoodPhoto(info) {
  if (!info.thumburl) return false;
  if (!["image/jpeg", "image/png"].includes(info.mime)) return false;
  if (info.width < 300 || info.height < 230) return false;
  const ar = info.width / info.height;
  if (ar < 0.33 || ar > 3.4) return false;
  const t = info.title.toLowerCase();
  if (/(icon|logo|chart|\bmap\b|flag|seal|coat of arms|\.svg|patent)/.test(t)) return false;
  return true;
}

function extFromUrl(url, mime) {
  if (mime === "image/png") return ".png";
  const m = url.toLowerCase().match(/\.(jpe?g|png)(?:\/|$|\?)/);
  if (m) return m[1] === "png" ? ".png" : ".jpg";
  return ".jpg";
}

async function downloadImage(url, destPath) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 5000) throw new Error("file too small");
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

function existingCount(folder) {
  try {
    return fs.readdirSync(folder).filter((f) => ALLOWED_EXT.has(path.extname(f).toLowerCase())).length;
  } catch { return 0; }
}

/** Write the keyword→folder map that reference-library.ts loads at runtime. */
function writeCategoriesJson() {
  const map = {};
  for (const [folder, def] of Object.entries(TAXONOMY)) {
    map[folder] = def.kw;
  }
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.writeFileSync(path.join(ASSETS_DIR, "categories.json"), JSON.stringify(map, null, 2));
  console.log(`Wrote categories.json (${Object.keys(map).length} categories)\n`);
}

async function processCategory(category, def) {
  // Images live in {category}/image/ (CAD models live in {category}/cad/).
  const folder = path.join(ASSETS_DIR, category, "image");
  fs.mkdirSync(folder, { recursive: true });

  const have = existingCount(folder);
  if (have >= TARGET_PER_CATEGORY) {
    console.log(`  ${category}: have ${have} — skip`);
    return have;
  }

  // Explicit queries first, then keyword-derived fallbacks to broaden the pool
  // for under-filled categories (each keyword is also a reasonable search term).
  const queries = [...new Set([...(def.q ?? []), ...def.kw])].slice(0, 5);
  const titles = [];
  for (const q of queries) {
    titles.push(...await searchFiles(q));
    // Stop early once we clearly have enough candidates to fill the target.
    if (new Set(titles).size > TARGET_PER_CATEGORY * 6) break;
    await sleep(200);
  }
  const uniqueTitles = [...new Set(titles)];

  const infos = [];
  for (let i = 0; i < uniqueTitles.length; i += 20) {
    try {
      infos.push(...await imageInfo(uniqueTitles.slice(i, i + 20)));
      await sleep(200);
    } catch { /* skip batch */ }
  }

  const candidates = infos.filter(isGoodPhoto);

  let saved = have;
  let n = have;
  for (const info of candidates) {
    if (saved >= TARGET_PER_CATEGORY) break;
    const ext = extFromUrl(info.thumburl, info.mime);
    const dest = path.join(folder, `${category}-${n + 1}${ext}`);
    try {
      const bytes = await downloadImage(info.thumburl, dest);
      saved++; n++;
      if (saved % 5 === 0 || saved === TARGET_PER_CATEGORY) {
        console.log(`  ${category}: ${saved}/${TARGET_PER_CATEGORY} (latest ${(bytes / 1024).toFixed(0)} KB)`);
      }
      await sleep(150);
    } catch { /* skip image */ }
  }

  console.log(`  ${category}: done — ${saved} images`);
  return saved;
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const targetIdx = rawArgs.indexOf("--target");
  if (targetIdx !== -1 && rawArgs[targetIdx + 1]) {
    TARGET_PER_CATEGORY = Number(rawArgs[targetIdx + 1]) || TARGET_PER_CATEGORY;
    rawArgs.splice(targetIdx, 2);
  }
  // Dump the full merged taxonomy (folder → {kw, q}) and exit — used by the
  // verifier so it has the search queries for every category in one place.
  if (rawArgs.includes("--dump-taxonomy")) {
    fs.writeFileSync(path.join(__dirname, "taxonomy-full.json"), JSON.stringify(TAXONOMY, null, 2));
    console.log(`Wrote taxonomy-full.json (${Object.keys(TAXONOMY).length} categories)`);
    return;
  }
  const only = rawArgs;

  // Always refresh the keyword map first so the matcher stays in sync.
  writeCategoriesJson();

  const entries = Object.entries(TAXONOMY).filter(([c]) => only.length === 0 || only.includes(c));
  const totalTarget = entries.length * TARGET_PER_CATEGORY;
  console.log(`Downloading up to ${TARGET_PER_CATEGORY}/category across ${entries.length} categories ` +
    `(target ~${totalTarget} images) → ${ASSETS_DIR}\n`);

  let grandTotal = 0;
  let idx = 0;
  for (const [category, def] of entries) {
    idx++;
    console.log(`▶ [${idx}/${entries.length}] ${category}`);
    try {
      grandTotal += await processCategory(category, def);
    } catch (e) {
      console.warn(`  ${category}: failed — ${e.message}`);
    }
  }
  console.log(`\nDone. ${grandTotal} images total across ${entries.length} categories.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
