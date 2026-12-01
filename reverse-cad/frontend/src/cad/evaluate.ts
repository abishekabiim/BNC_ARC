import * as THREE from "three";
import type { CadNode, OffsetCarry, OffsetWhere, SketchDef } from "./dsl";
import type { CadKernel, MeshResult, MultiBodyMeshResult } from "./kernel/types";
import type { MultiBodyResult } from "./executor";

/**
 * IR -> renderable mesh, driven entirely through the CadKernel abstraction.
 *
 * When the IR tree contains `color` nodes (via the DSL's color() function),
 * evaluate() builds a THREE.Group with one colored mesh per colored section and
 * returns it as `colorGroup`. The caller can use colorGroup for rendering and
 * the plain `mesh` for topology/selection hit-testing.
 */

// ── Color helpers ─────────────────────────────────────────────────────────────

/**
 * Pick PBR metalness/roughness from a part's colour so the render reads as a
 * real material without per-part hints:
 *   • low-saturation mid/light greys (#7a8a9a, #8a909a) → brushed metal
 *   • very dark (#0a0a0a screens, #1a1a1a tyres/black plastic) → glossy
 *   • saturated colours (blue frame, green PCB) → matte plastic
 */
interface PbrProps {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  /** Self-illuminating (displays, LEDs): emissive in the part's own color. */
  selfLit?: boolean;
  /**
   * See-through surfaces (vehicle glazing, lenses, mirrors). `opacity` drives
   * plain alpha blending, which every renderer honours; `transmission`/`ior` add
   * physical refraction on top where supported. Without these a windscreen
   * renders as an opaque grey panel and hides the whole interior.
   */
  opacity?: number;
  transmission?: number;
  ior?: number;
  /**
   * Volumetric thickness + attenuation for transmissive surfaces. `transmission`
   * on its own gives a thin-film look with no tint through the glass; three.js
   * only shades the interior volume once `thickness` is non-zero.
   */
  thickness?: number;
  attenuationColor?: string;
  attenuationDistance?: number;
  /** Lamp lenses read as "lit" from a faint emissive core, no light source needed. */
  emissiveHex?: string;
  emissiveIntensity?: number;
}

/**
 * Reference automotive paint colours (BMW Individual), linear-space hex.
 * isleOfManGreen #1b4d3e · frozenBlack #141416 · alpineWhite #dedee0
 * marinaBayBlue #0e4f8a · toronoRed #7a0f14
 */

function pbrFromHex(hex: string): PbrProps {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // Brushed / cast metal — high metalness + strong environment reflection so it
  // reads as real machined metal, not a flat grey box.
  if (hsl.s < 0.18 && hsl.l > 0.28)
    return { metalness: 0.95, roughness: 0.3, clearcoat: 0.0, clearcoatRoughness: 0.1, envMapIntensity: 1.45 };
  // Very dark — glossy plastic / glass / rubber with a wet clearcoat sheen.
  if (hsl.l < 0.12)
    return { metalness: 0.45, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.18, envMapIntensity: 1.25 };
  // Saturated colour — automotive-paint look: matte-ish base + glossy clearcoat.
  return { metalness: 0.15, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 1.1 };
}

/**
 * What a part IS beats what colour it happens to be. Colour-only inference
 * (pbrFromHex) turns a white-painted frame into chrome and a black rubber
 * tyre into wet-look plastic — a part's color() label often names the real
 * material outright (tire, frame, saddle, spokes…), so use it when present.
 * Semantic, keyword-based matching — same approach as App.tsx's getPartColor.
 */
function pbrFromLabel(label: string): PbrProps | null {
  const n = label.toLowerCase();
  // Self-lit surfaces — displays, LEDs, lamps: glossy glass + gentle glow.
  if (/display|lcd|led\b|lamp|bulb|light\b/.test(n))
    return { metalness: 0.0, roughness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 1.2, selfLit: true };
  // Mirror faces — a true mirror reflects rather than transmits: full metalness,
  // almost no roughness. Checked before glass so "mirrorGlass" reads as a mirror.
  if (/mirror/.test(n))
    return { metalness: 1.0, roughness: 0.02, clearcoat: 0.4, clearcoatRoughness: 0.04, envMapIntensity: 2.0, opacity: 0.72 };
  // Lamp lenses — clear cover over an emissive core, so they read as switched on.
  if (/lens|lamp|headlight|taillight|indicator/.test(n))
    return {
      metalness: 0.0, roughness: 0.06, clearcoat: 0.9, clearcoatRoughness: 0.06,
      envMapIntensity: 1.4, opacity: 0.55, transmission: 0.85, ior: 1.49,
      thickness: 0.2, emissiveHex: "#fff4e0", emissiveIntensity: 0.3,
    };
  // Glazing — real transmission with a volumetric green-grey tint, as automotive
  // glass has. thickness/attenuation are what stop it looking like cling film.
  if (/glass|window|glazing|windscreen|windshield|canopy/.test(n))
    return {
      metalness: 0.0, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.04,
      envMapIntensity: 1.4, opacity: 0.30, transmission: 0.92, ior: 1.52,
      thickness: 0.45, attenuationColor: "#92a8a2", attenuationDistance: 0.6,
    };
  // Gloss-black trim ("Shadowline"). Modern performance trim is rarely chrome.
  if (/shadowline|glossblack|trimblack/.test(n))
    return { metalness: 0.0, roughness: 0.09, clearcoat: 0.8, clearcoatRoughness: 0.06, envMapIntensity: 1.1 };
  // Ceramic / porcelain — smooth glaze.
  if (/ceramic|porcelain|mug|cup|plate\b|vase/.test(n))
    return { metalness: 0.0, roughness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 1.0 };
  // Food, tested BEFORE board — a pizza sitting in a carton is labelled
  // "cartonPizzaCrust", which matches /carton/ and was being shaded as
  // cardboard. The same pizza therefore changed material the instant it was
  // boxed.
  //
  // One shared food branch made every ingredient the same matte substance, so a
  // pepper ring, a chicken chunk and the crust all read as the same painted
  // plastic. They are genuinely different surfaces, so they get separate
  // branches — ordered wettest to driest.
  //
  // Fresh vegetables are the glossiest thing on a pizza: pepper and onion carry
  // a waxy cuticle that gives a tight specular highlight over a fairly smooth
  // body. This is the difference that makes a capsicum ring read as capsicum.
  if (/capsicum|pepper|onion|olive|tomatoslice|basil/.test(n))
    return { metalness: 0.0, roughness: 0.3, clearcoat: 0.85, clearcoatRoughness: 0.14, envMapIntensity: 0.9 };
  // Melted cheese and sauce — wet, but scattering rather than polished: a broad
  // soft sheen, not the tight highlight of a waxed skin.
  if (/cheese|sauce|mozzarella/.test(n))
    return { metalness: 0.0, roughness: 0.44, clearcoat: 0.5, clearcoatRoughness: 0.4, envMapIntensity: 0.75 };
  // Cooked meat — a browned surface is dry and slightly fibrous. Any clearcoat
  // at all turns a chicken chunk into a glazed bead.
  if (/chicken|patty|pepperoni|sausage|bacon/.test(n))
    return { metalness: 0.0, roughness: 0.72, clearcoat: 0.1, clearcoatRoughness: 0.6, envMapIntensity: 0.45 };
  // Baked crust and raw dough — the most diffuse surface on the machine. Raw
  // dough is floured and takes no highlight whatsoever. Deliberately NOT keyed
  // on /base\b/: "ovenBaseCabinet" would land here and shade a steel plinth as
  // pastry. Every dough part is already labelled with dough or crust.
  if (/dough|crust|bread|bun\b/.test(n))
    return { metalness: 0.0, roughness: 0.85, clearcoat: 0.0, clearcoatRoughness: 0.5, envMapIntensity: 0.3 };
  // Anything else labelled as food, unchanged from the old shared branch.
  if (/pizza|topping/.test(n))
    return { metalness: 0.0, roughness: 0.55, clearcoat: 0.18, clearcoatRoughness: 0.45, envMapIntensity: 0.6 };
  // Sugarcane stalk — a fibrous rod under a waxy cuticle. Neither the dough
  // branch (bone dry, no highlight at all) nor the vegetable one (a tight wet
  // specular) is right: cane is matte in the body with a soft broad sheen on the
  // skin. Keyed on a word boundary so "caneGuide", a steel part, is not food.
  if (/sugarcane|cane\b|stalk|bamboo/.test(n))
    return { metalness: 0.0, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.5 };
  // Crushed bagasse — the driest surface on the machine: shredded, juiced-out
  // fibre that scatters in every direction and takes no highlight whatsoever.
  // NOT keyed on bare /bagasse/, or the stainless `bagasseChute` it lands on
  // would be shaded as the fibre sitting in it.
  if (/millbagasse|husk|straw\b/.test(n))
    return { metalness: 0.0, roughness: 0.95, clearcoat: 0.0, clearcoatRoughness: 0.6, envMapIntensity: 0.2 };
  // Cane juice — a real liquid: it transmits, and the volume tints what shows
  // through it. Opaque green paint is the giveaway of a fake fluid. Deliberately
  // specific rather than /juice/, which would turn the stainless `juicePipe` and
  // `juiceFunnel` carrying it into glass.
  if (/milljuice|milllevel|syrup/.test(n))
    return {
      metalness: 0.0, roughness: 0.06, clearcoat: 0.5, clearcoatRoughness: 0.1,
      envMapIntensity: 1.1, opacity: 0.72, transmission: 0.6, ior: 1.36,
      thickness: 0.5, attenuationColor: "#7f9426", attenuationDistance: 0.35,
    };
  // Wood, and paper/board which behaves the same way — warm matte, faint sheen.
  if (/wood|timber|plank|desk|tabletop|carton|cardboard|paper/.test(n))
    return { metalness: 0.0, roughness: 0.7, clearcoat: 0.1, clearcoatRoughness: 0.4, envMapIntensity: 0.5 };
  // Rubber — tyres are far darker and rougher than people expect, and must
  // barely reflect the environment or they read as wet plastic.
  if (/tire|tyre|rubber|grip\b|seal\b|wiper/.test(n))
    return { metalness: 0.0, roughness: 0.92, clearcoat: 0.0, clearcoatRoughness: 0.5, envMapIntensity: 0.25 };
  // ---- industrial machine metals -----------------------------------------
  // A commercial machine is NOT one metal. Structure is painted steel, skins
  // are brushed stainless, hardware is polished, brackets are galvanised. With
  // everything on one brushed-stainless branch the whole machine reads as a
  // single injection-moulded toy, which is exactly what it looked like.
  //
  // Washdown epoxy -- the 2K white epoxy used on food-grade robots and motors
  // (FANUC M-20iB/25C, Kollmorgen AKM washdown). It is PAINT, not bare alloy:
  // metalness must be 0 or the arm reads as raw cast aluminium, and a food-safe
  // robot is deliberately white so contamination shows.
  if (/epoxywhite|washdown/.test(n))
    return { metalness: 0.0, roughness: 0.33, clearcoat: 0.45, clearcoatRoughness: 0.22, envMapIntensity: 0.8 };
  // Painted machine frame -- RAL7016-style anthracite structure. NOT metallic:
  // industrial enamel is a pigment coat, so metalness 1.0 turns it into raw
  // gunmetal and loses the flat, slightly chalky look of a sprayed frame.
  if (/paintedframe|machineframe|ral7016|plinth|gantrypaint/.test(n))
    return { metalness: 0.0, roughness: 0.52, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.55 };
  // Polished stainless -- handrails, door furniture, pull handles. Sharper and
  // brighter than a rolled panel, but still short of a chrome mirror.
  if (/polishedstainless|polishedsteel|handrail|pullhandle/.test(n))
    return { metalness: 1.0, roughness: 0.11, clearcoat: 0.0, clearcoatRoughness: 0.05, envMapIntensity: 2.1 };
  // Galvanised / zinc-plated -- hinges, brackets, clamps, fixings. Duller and
  // slightly cooler than stainless, with the spangled matte of a plated part.
  if (/galvanis|galvaniz|zincplate|hingesteel|bracketsteel/.test(n))
    return { metalness: 1.0, roughness: 0.46, clearcoat: 0.0, clearcoatRoughness: 0.2, envMapIntensity: 1.15 };
  // Cast / anodised aluminium -- robot links, gearbox and motor housings. Cast
  // alloy is much rougher than sheet and barely reflects the room.
  if (/castalu|anodis|anodiz|gearcase|motorcase|armhousing/.test(n))
    return { metalness: 0.88, roughness: 0.44, clearcoat: 0.0, clearcoatRoughness: 0.2, envMapIntensity: 0.95 };
  // Tinted polycarbonate machine guard -- transmits, but obviously plastic and
  // far softer than glazing.
  if (/polycarb|machineguard|guardpanel/.test(n))
    return {
      metalness: 0.0, roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.12,
      envMapIntensity: 1.0, opacity: 0.42, transmission: 0.78, ior: 1.585,
      thickness: 0.3, attenuationColor: "#8d9196", attenuationDistance: 0.5,
    };
  // Bright satin work surface -- worktops, decks, counters, shelves, tables.
  // A food-prep surface is dressed brighter than a cabinet skin, but it is NOT
  // polished: dropping to the 0.11 polished branch turns a 2 m deck into a
  // mirror. 0.22 sits between the two and is what reads as a real worktop.
  if (/worktop|deck|counter|shelf|tabletop|deliverytable/.test(n))
    return { metalness: 1.0, roughness: 0.22, clearcoat: 0.0, clearcoatRoughness: 0.08, envMapIntensity: 1.7 };
  // Ducting and baffles above a hood are galvanised or plain alloy, not the
  // brushed sheet of the canopy itself -- duller, cooler, far less reflective.
  if (/duct|plenum|baffle/.test(n))
    return { metalness: 1.0, roughness: 0.5, clearcoat: 0.0, clearcoatRoughness: 0.2, envMapIntensity: 1.0 };
  // Brushed stainless — commercial kitchen and industrial equipment. Fully
  // metallic like paint, but no clearcoat and rougher: rolled sheet has a satin
  // directional finish, so clearcoat makes it read as a painted white good and
  // near-zero roughness makes it a chrome mirror ball. Checked before the paint
  // branch so "cabinetDoor"/"hoodPanel" on a steel machine aren't car paint.
  if (/stainless|inox|steel|brushed|panel|cabinet|counter|worktop|chute|hopper|splashback|griddle/.test(n))
    // Roughness raised 0.28 -> 0.34 and env 1.7 -> 1.45: at the brighter values a
    // large flat panel reads as polished chrome. Satin rolled sheet is duller,
    // and this branch still covers most of the machine skin, so it sets the tone.
    return { metalness: 1.0, roughness: 0.34, clearcoat: 0.0, clearcoatRoughness: 0.12, envMapIntensity: 1.45 };
  // Metallic automotive paint — a FULLY metallic base carrying the colour and
  // flake, with a clearcoat on top for the sharp highlight that runs down the
  // car's shoulder. metalness 0.1 + clearcoat gives satin plastic, not paint.
  if (/frame|fork|stay|chainstay|seatstay|stripe|sticker|decal|tank|fairing|body|hood|bonnet|door|roof|fender|quarter|tailgate|bumper/.test(n))
    return { metalness: 1.0, roughness: 0.32, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.4 };
  // Brushed dark alloy. Pure chrome (roughness ~0) reads as a mirror ball and
  // looks fake immediately — mid roughness is what sells cast/machined metal.
  if (/wheel|spoke|rim|chainring|rotor|spindle|ring|hub\b|axle|gear|sprocket|bolt|nut\b|screw|washer|bearing|shaft|chain\b|caliper|exhaust|brake/.test(n))
    return { metalness: 1.0, roughness: 0.38, clearcoat: 0.0, clearcoatRoughness: 0.1, envMapIntensity: 1.4 };
  // Leather / padded vinyl — soft sheen, never metallic.
  if (/saddle|seat\b|cushion|leather|upholster|fabric/.test(n))
    return { metalness: 0.0, roughness: 0.65, clearcoat: 0.15, clearcoatRoughness: 0.4, envMapIntensity: 0.6 };
  // Matte plastic / anodized parts — housings, keyboards, fenders, pedals.
  if (/cockpit|handlebar|bar\b|pedal|crank|kickstand|derailleur|caliper|fender|mudguard|motor|flap|lever|housing|keyboard|mouse|tower|case\b|button|plastic|stand\b/.test(n))
    return { metalness: 0.2, roughness: 0.8, clearcoat: 0.05, clearcoatRoughness: 0.4, envMapIntensity: 0.7 };
  return null;
}

export function makeMaterial(hex: string, label?: string): THREE.MeshPhysicalMaterial {
  const p = (label ? pbrFromLabel(label) : null) ?? pbrFromHex(hex);
  const seeThrough = p.opacity !== undefined && p.opacity < 1;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    metalness: p.metalness,
    roughness: p.roughness,
    clearcoat: p.clearcoat,
    clearcoatRoughness: p.clearcoatRoughness,
    envMapIntensity: p.envMapIntensity,
    // Displays/LEDs glow softly in their own color instead of only
    // reflecting scene light.
    emissive: p.emissiveHex
      ? new THREE.Color(p.emissiveHex)
      : p.selfLit ? new THREE.Color(hex) : new THREE.Color(0x000000),
    // 1.5, not 0.45: the viewer's bloom pass only picks up pixels brighter than
    // 1.15, which is above what a lit white diffuse surface reaches. At 0.45 a
    // display sat BELOW its own surroundings and never glowed; at 1.5 it clears
    // the threshold cleanly while everything non-emissive stays out of it.
    emissiveIntensity: p.emissiveIntensity ?? (p.selfLit ? 1.5 : 0),
    side: THREE.DoubleSide,
    transparent: seeThrough,
    opacity: p.opacity ?? 1,
    transmission: p.transmission ?? 0,
    ior: p.ior ?? 1.5,
    thickness: p.thickness ?? 0,
    attenuationColor: new THREE.Color(p.attenuationColor ?? "#ffffff"),
    attenuationDistance: p.attenuationDistance ?? Infinity,
    // Glazing is a thin double-sided shell: writing depth would let the near
    // face occlude the far face and whatever sits behind it, so the "glass"
    // would still read as solid. Skip depth writes and let it blend.
    depthWrite: !seeThrough,
  });
}

/**
 * Walk a CadNode tree and collect `{hex, node}` for each direct color-annotated
 * branch in a union chain.
 *
 * Returns null when no colors are present (→ plain gray rendering).
 * Returns [{hex, node}] for a single colored whole model.
 * Returns multiple entries for a union of differently-colored parts.
 */
export function extractColoredParts(node: CadNode): Array<{ hex: string; label?: string; node: CadNode }> | null {
  // Direct color wrapper around anything
  if (node.type === "color") {
    // If the child is itself a union of color nodes, prefer the inner colors
    const inner = extractUnionColors(node.child);
    return inner ?? [{ hex: node.hex, label: node.label, node: node.child }];
  }
  // Union whose both branches are colored
  return extractUnionColors(node);
}

/**
 * Re-wrap a node in the same single-child transform as `original`. Used when we
 * descend through a transform to find colored parts: each extracted part must
 * carry the transform so it renders in its correct transformed position.
 */
function rewrap(child: CadNode, original: CadNode): CadNode {
  switch (original.type) {
    case "translate":
      return { type: "translate", x: original.x, y: original.y, z: original.z, child };
    case "scale":
      return { type: "scale", factor: original.factor, child };
    case "rotate":
      return { type: "rotate", axis: original.axis, deg: original.deg, child };
    case "fillet":
      return { type: "fillet", radius: original.radius, refs: original.refs, within: original.within, also: original.also, breakAll: original.breakAll, child };
    case "chamfer":
      return { type: "chamfer", distance: original.distance, refs: original.refs, within: original.within, child };
    case "linearPattern":
      return { type: "linearPattern", count: original.count, dx: original.dx, dy: original.dy, dz: original.dz, child };
    case "circularPattern":
      return { type: "circularPattern", count: original.count, totalAngle: original.totalAngle, child };
    case "mirror":
      return { type: "mirror", plane: original.plane, child };
    case "shell":
      return { type: "shell", thickness: original.thickness, child };
    case "draft":
      return { type: "draft", angle: original.angle, direction: original.direction, neutral: original.neutral, child };
    case "offset":
      return { type: "offset", distance: original.distance, where: original.where, at: original.at, carry: original.carry, child };
    default:
      return child;
  }
}

const TRANSFORM_TYPES = new Set([
  "translate", "scale", "rotate", "fillet", "chamfer", "linearPattern", "circularPattern", "mirror", "shell", "draft", "offset",
]);

function extractUnionColors(node: CadNode): Array<{ hex: string; label?: string; node: CadNode }> | null {
  if (node.type === "color") {
    // A color may wrap a union/transform of inner colored parts — prefer those.
    const inner = extractUnionColors(node.child);
    return inner ?? [{ hex: node.hex, label: node.label, node: node.child }];
  }
  if (node.type === "union") {
    const left  = extractUnionColors(node.a);
    const right = extractUnionColors(node.b);
    // Require BOTH sides to resolve to colored parts. If only one side were kept,
    // the uncolored side would vanish (the full merged solid renders invisibly in
    // the multi-color path) — falling back to all-gray is the safer choice.
    if (left && right) return [...left, ...right];
    return null;
  }
  // Descend through single-child transforms and re-apply the transform to each
  // extracted part so colored sub-assemblies (e.g. a rotated+translated wheel)
  // are still detected instead of poisoning the whole tree with null.
  if (TRANSFORM_TYPES.has(node.type) && "child" in node) {
    const inner = extractUnionColors((node as { child: CadNode }).child);
    if (inner) return inner.map((p) => ({ hex: p.hex, label: p.label, node: rewrap(p.node, node) }));
  }
  return null;
}

// ── Core tree builder ─────────────────────────────────────────────────────────

/**
 * Shared-subtree cache, keyed on CadNode identity.
 *
 * A multi-part model re-references the same sub-tree constantly: every colored
 * part derived from the car body (`subtract(body, …)`, `intersect(body, …)`)
 * walks the whole body chain again. Without memoisation an expensive body — a
 * 16-station loft plus ~18 booleans — is rebuilt once per referencing part,
 * which took a lofted car from ~35s to ~3min and made it unusable in-browser.
 *
 * Safe because a CadNode tree is immutable for the lifetime of one evaluate()
 * and every entry is built by the same kernel instance. Scoped per evaluate()
 * call via withBuildCache() so handles never outlive their kernel.
 *
 * ---------------------------------------------------------------------------
 * DO NOT make this cache outlive a single evaluate() call.
 *
 * It was tried, to make parameter drags live (measured 23 s -> 0 ms for the
 * parts a changed param does not touch). It cannot be done safely at this
 * layer, and the attempt broke the renderer three times:
 *
 *   OcctOps.track() pushes EVERY created object onto its garbage list --
 *   including the solids build() returns -- so dispose() frees exactly what a
 *   persistent cache is holding. A later hit then returns a dead handle,
 *   toMesh() yields a geometry with no position attribute, and the worker
 *   throws "Cannot read properties of undefined (reading 'array')". Because the
 *   throw escapes the message handler, ONE dead handle blanks the whole model.
 *
 * Guarding the purge sites is not enough: disposal is reachable from the render
 * worker, the converter worker and six export paths, and each one that forgets
 * to invalidate reintroduces the bug silently. Making it safe needs kernel
 * OWNERSHIP to change -- shapes the cache holds must not be tracked as garbage
 * -- which is a kernel refactor, not a cache tweak.
 *
 * Until then: per-call Map, fresh every evaluate(). Slow but correct.
 */
let buildCache: Map<CadNode, unknown> | null = null;

/** Run `fn` with shared-subtree memoisation enabled. Re-entrant safe. */
export function withBuildCache<T>(fn: () => T): T {
  const outer = buildCache;
  buildCache = new Map();
  try { return fn(); }
  finally { buildCache = outer; }
}

/** Drop the current cache. Called by purgeKernel() so it can never go stale. */
export function resetBuildCache(): void {
  buildCache = null;
}

export function build<H>(node: CadNode, k: CadKernel<H>): H {
  const cache = buildCache;
  if (cache) {
    const hit = cache.get(node);
    if (hit !== undefined) return hit as H;
    const built = buildNode(node, k);
    // buildCache may have been swapped by a nested withBuildCache(); re-check.
    if (buildCache === cache) cache.set(node, built);
    return built;
  }
  return buildNode(node, k);
}

function buildNode<H>(node: CadNode, k: CadKernel<H>): H {
  switch (node.type) {
    case "box":
      return k.box(node.w, node.d, node.h);
    case "imported":
      if (!k.importedSolid) throw new Error("Active kernel cannot build geometry kept from an imported file.");
      return k.importedSolid(node.key);
    case "cylinder":
      return k.cylinder(node.h, node.rBottom, node.rTop);
    case "sphere":
      return k.sphere(node.r);
    case "helix":
      if (!k.helix) throw new Error("Active kernel does not support helix().");
      return k.helix(node.coilDia, node.pitch, node.turns, node.wireDia);
    case "color":
      // Color is purely visual metadata — recurse into the wrapped shape.
      return build(node.child, k);
    case "union":
      return k.union(build(node.a, k), build(node.b, k));
    case "subtract":
      return k.subtract(build(node.a, k), build(node.b, k));
    case "translate":
      return k.translate(build(node.child, k), node.x, node.y, node.z);
    case "scale":
      return kernelScale(k, build(node.child, k), node.factor);
    case "rotate":
      return k.rotate(build(node.child, k), node.axis, node.deg);
    case "fillet":
      if (node.breakAll) {
        if (!k.breakEdges) throw new Error('Active kernel does not support fillet(shape, r, "break").');
        return k.breakEdges(build(node.child, k), node.radius);
      }
      return kernelFillet(
        k, build(node.child, k), node.radius, node.refs,
        node.within ? build(node.within, k) : undefined,
        node.also?.map((a) => ({ radius: a.radius, within: build(a.within, k) })),
      );
    case "chamfer":
      return kernelChamfer(k, build(node.child, k), node.distance, node.refs, node.within ? build(node.within, k) : undefined);
    case "extrude":
      return kernelExtrude(k, node.sketch, node.depth);
    case "revolve":
      return kernelRevolve(k, node.sketch, node.angle, node.axis);
    case "loft":
      return kernelLoft(k, node.sketches, node.guides);
    case "shell":
      return kernelShell(k, build(node.child, k), node.thickness);
    case "intersect":
      return kernelIntersect(k, build(node.a, k), build(node.b, k));
    case "hole":
      return buildHole(k, node);
    case "draft":
      return kernelDraft(k, build(node.child, k), node.angle, node.direction, node.neutral);
    case "offset":
      return node.where === undefined
        ? kernelOffset(k, build(node.child, k), node.distance)
        : kernelOffsetAt(k, build(node.child, k), node.distance, node.where, node.at ?? 0, node.carry);
    case "rib":
      return kernelRib(k, node.sketch, node.thickness, node.height, node.draftAngle);
    case "thread":
      return kernelThread(k, node.majorDiameter, node.pitch, node.length, node.threadType, node.leadChamfer, node.runout);
    case "surfaceLoft":
      return kernelSurfaceLoft(k, node.sketches);
    case "boundarySurface":
      return kernelBoundarySurface(k, node.boundaries, node.continuity);
    case "boss":
      return buildBoss(k, node);
    case "slot":
      return buildSlot(k, node);
    case "arcSlot":
      return buildArcSlot(k, node);
    case "pocket":
      return buildPocket(k, node);
    case "counterbore":
      return buildCounterbore(k, node);
    case "countersink":
      return buildCountersink(k, node);
    case "sweep":
      return kernelSweep(k, node.profile, node.path);
    case "linearPattern":
      return kernelLinearPattern(k, build(node.child, k), node.count, node.dx, node.dy, node.dz);
    case "circularPattern":
      return kernelCircularPattern(k, build(node.child, k), node.count, node.totalAngle);
    case "mirror":
      return kernelMirror(k, build(node.child, k), node.plane);
    default:
      throw new Error(`Unknown node type: ${(node as { type: string }).type}`);
  }
}

function kernelScale<H>(k: CadKernel<H>, solid: H, factor: number): H {
  if (!k.scale) throw new Error("Active kernel does not support scale().");
  return k.scale(solid, factor);
}

function kernelFillet<H>(
  k:      CadKernel<H>,
  solid:  H,
  radius: number,
  refs?:  import("./topology/types").TopoName[],
  within?: H,
  also?:  Array<{ radius: number; within: H }>,
): H {
  if (refs && refs.length > 0) {
    if (!k.filletEdges) throw new Error("Active kernel does not support filletEdges().");
    return k.filletEdges(solid, refs, radius);
  }
  if (within !== undefined) {
    if (!k.filletWithin) throw new Error("Active kernel does not support fillet(shape, radius, region).");
    return k.filletWithin(solid, within, radius, also);
  }
  if (!k.fillet) throw new Error("Active kernel does not support fillet().");
  return k.fillet(solid, radius);
}

function kernelChamfer<H>(
  k:        CadKernel<H>,
  solid:    H,
  distance: number,
  refs?:    import("./topology/types").TopoName[],
  within?:  H,
): H {
  if (refs && refs.length > 0) {
    if (!k.chamferEdges) throw new Error("Active kernel does not support chamferEdges().");
    return k.chamferEdges(solid, refs, distance);
  }
  if (within !== undefined) {
    if (!k.chamferWithin) throw new Error("Active kernel does not support chamfer(shape, distance, region).");
    return k.chamferWithin(solid, within, distance);
  }
  if (!k.chamfer) throw new Error("Active kernel does not support chamfer().");
  return k.chamfer(solid, distance);
}

function kernelExtrude<H>(k: CadKernel<H>, sketch: SketchDef, depth: number): H {
  if (!k.extrude) throw new Error("Active kernel does not support extrude().");
  return k.extrude(sketch, depth);
}

function kernelRevolve<H>(k: CadKernel<H>, sketch: SketchDef, angle: number, axis: "x" | "y" | "z"): H {
  if (!k.revolve) throw new Error("Active kernel does not support revolve().");
  return k.revolve(sketch, angle, axis);
}

function kernelLoft<H>(k: CadKernel<H>, sketches: SketchDef[], guides?: SketchDef[]): H {
  if (!k.loft) throw new Error("Active kernel does not support loft().");
  return guides?.length ? k.loft(sketches, guides) : k.loft(sketches);
}

function kernelShell<H>(k: CadKernel<H>, solid: H, thickness: number): H {
  if (!k.shell) throw new Error("Active kernel does not support shell().");
  return k.shell(solid, thickness);
}

function kernelIntersect<H>(k: CadKernel<H>, a: H, b: H): H {
  if (!k.intersect) throw new Error("Active kernel does not support intersect().");
  return k.intersect(a, b);
}

function buildHole<H>(k: CadKernel<H>, node: import("./dsl").CadNode & { type: "hole" }): H {
  // Expand hole as: subtract(child, translate(cylinder(depth+overshoot, r), x, y, z))
  const r = node.diameter / 2;
  const overshoot = node.through ? 10 : 0;
  const toolHeight = node.depth + overshoot;
  const toolZ = node.through ? node.z - overshoot / 2 : node.z;
  const tool = k.translate(k.cylinder(toolHeight, r, r), node.x, node.y, toolZ);
  return k.subtract(build(node.child, k), tool);
}

function kernelDraft<H>(k: CadKernel<H>, solid: H, angle: number, direction: "x" | "y" | "z", neutral?: number): H {
  if (!k.draft) throw new Error("Active kernel does not support draft().");
  return k.draft(solid, angle, direction, neutral);
}

function kernelOffset<H>(k: CadKernel<H>, solid: H, distance: number): H {
  if (!k.offset) throw new Error("Active kernel does not support offset().");
  return k.offset(solid, distance);
}

/** A direct edit of the solid as it stands: flat faces moved, the part stretched, round faces resized. */
function kernelOffsetAt<H>(k: CadKernel<H>, solid: H, distance: number, where: OffsetWhere, at: number, carry?: OffsetCarry): H {
  if (!k.offsetAt) throw new Error("Active kernel does not support offset(part, distance, where, at) - a direct edit of the solid.");
  return k.offsetAt(solid, distance, where, at, carry);
}

function kernelRib<H>(k: CadKernel<H>, sketch: import("./dsl").SketchDef, thickness: number, height: number, draftAngle?: number): H {
  if (!k.rib) throw new Error("Active kernel does not support rib().");
  return k.rib(sketch, thickness, height, draftAngle);
}

function kernelThread<H>(k: CadKernel<H>, majorDiameter: number, pitch: number, length: number, threadType: "external" | "internal", leadChamfer?: boolean, runout?: boolean): H {
  if (!k.thread) throw new Error("Active kernel does not support thread().");
  return k.thread(majorDiameter, pitch, length, threadType, leadChamfer, runout);
}

function kernelSurfaceLoft<H>(k: CadKernel<H>, sketches: SketchDef[]): H {
  if (!k.surfaceLoft) throw new Error("Active kernel does not support surfaceLoft().");
  return k.surfaceLoft(sketches);
}

function kernelBoundarySurface<H>(k: CadKernel<H>, boundaries: SketchDef[], continuity?: "G0" | "G1"): H {
  if (!k.boundarySurface) throw new Error("Active kernel does not support boundarySurface().");
  return k.boundarySurface(boundaries, continuity);
}

// ── P4 inline builders — expand into existing primitives (no new kernel methods) ──

type BossNode         = import("./dsl").CadNode & { type: "boss" };
type SlotNode         = import("./dsl").CadNode & { type: "slot" };
type ArcSlotNode      = import("./dsl").CadNode & { type: "arcSlot" };
type PocketNode       = import("./dsl").CadNode & { type: "pocket" };
type CounterboreNode  = import("./dsl").CadNode & { type: "counterbore" };
type CountersinkNode  = import("./dsl").CadNode & { type: "countersink" };

function buildBoss<H>(k: CadKernel<H>, node: BossNode): H {
  const outerR = node.outerDiameter / 2;
  const innerR = node.innerDiameter / 2;
  const draftTan = node.draftAngle ? Math.tan(node.draftAngle * Math.PI / 180) : 0;
  const rTop = draftTan > 0 ? Math.max(innerR + 0.5, outerR - node.height * draftTan) : outerR;
  const outer = k.cylinder(node.height, outerR, rTop);
  const bore  = k.cylinder(node.height, innerR, innerR);
  let result  = k.subtract(outer, bore);
  if (node.filletRadius && node.filletRadius > 0 && k.fillet) {
    try { result = k.fillet(result, node.filletRadius); } catch { /* keep without fillet */ }
  }
  return result;
}

function buildSlot<H>(k: CadKernel<H>, node: SlotNode): H {
  const { x1, y1, x2, y2, width, depth, through, z } = node;
  const r          = width / 2;
  const overshoot  = through ? 10 : 0;
  const h          = depth + overshoot;
  const toolZ      = through ? z - overshoot / 2 : z;
  const dx         = x2 - x1;
  const dy         = y2 - y1;
  const L          = Math.sqrt(dx * dx + dy * dy);
  const angleDeg   = Math.atan2(dy, dx) * 180 / Math.PI;
  const mx         = (x1 + x2) / 2;
  const my         = (y1 + y2) / 2;

  // Build capsule in local coords: two end caps + rectangle body along X-axis
  const rect  = k.translate(k.box(Math.max(L, 1e-3), width, h), -L / 2, -r, 0);
  const capA  = k.translate(k.cylinder(h, r, r), -L / 2, 0, 0);
  const capB  = k.translate(k.cylinder(h, r, r),  L / 2, 0, 0);
  let tool    = k.union(k.union(rect, capA), capB);

  tool = k.rotate(tool, "z", angleDeg);
  tool = k.translate(tool, mx, my, toolZ);
  return k.subtract(build(node.child, k), tool);
}

function buildArcSlot<H>(k: CadKernel<H>, node: ArcSlotNode): H {
  const { cx, cy, r, a1, a2, width, depth, through, z } = node;
  const rw        = width / 2;
  const overshoot = through ? 10 : 0;
  const h         = depth + overshoot;
  const toolZ     = through ? z - overshoot / 2 : z;
  const spanDeg   = Math.abs(a2 - a1);
  const N         = Math.max(4, Math.ceil(spanDeg / 10));
  const step      = (a2 - a1) / N;
  const toRad     = Math.PI / 180;

  let tool: H | null = null;
  for (let i = 0; i < N; i++) {
    const ang1 = (a1 + i * step) * toRad;
    const ang2 = (a1 + (i + 1) * step) * toRad;
    const px1  = cx + r * Math.cos(ang1);
    const py1  = cy + r * Math.sin(ang1);
    const px2  = cx + r * Math.cos(ang2);
    const py2  = cy + r * Math.sin(ang2);
    const segL = Math.sqrt((px2 - px1) ** 2 + (py2 - py1) ** 2);
    const midX = (px1 + px2) / 2;
    const midY = (py1 + py2) / 2;
    const ang  = Math.atan2(py2 - py1, px2 - px1) * 180 / Math.PI;

    const cyl = k.translate(k.cylinder(h, rw, rw), px1, py1, toolZ);
    const box = k.translate(
      k.rotate(k.translate(k.box(Math.max(segL, 1e-3), width, h), -segL / 2, -rw, 0), "z", ang),
      midX, midY, toolZ,
    );
    const seg = k.union(cyl, box);
    tool = tool ? k.union(tool, seg) : seg;
  }
  // Final end cap
  const lastAng = a2 * toRad;
  const lastCyl = k.translate(k.cylinder(h, rw, rw), cx + r * Math.cos(lastAng), cy + r * Math.sin(lastAng), toolZ);
  tool = tool ? k.union(tool, lastCyl) : lastCyl;

  return k.subtract(build(node.child, k), tool!);
}

function buildPocket<H>(k: CadKernel<H>, node: PocketNode): H {
  const overshoot = node.through ? 10 : 0;
  const toolDepth = node.depth + overshoot;
  const toolZ     = node.through ? node.z - overshoot / 2 : node.z;
  if (!k.extrude) throw new Error("Active kernel does not support pocket() — extrude required.");
  const extruded = k.extrude(node.sketch, toolDepth);
  const tool     = k.translate(extruded, 0, 0, toolZ);
  return k.subtract(build(node.child, k), tool);
}

function buildCounterbore<H>(k: CadKernel<H>, node: CounterboreNode): H {
  const { x, y, z, diameter, cbDiameter, cbDepth, depth } = node;
  const r   = diameter / 2;
  const cbR = cbDiameter / 2;
  const cb  = k.translate(k.cylinder(cbDepth,       cbR, cbR), x, y, z - cbDepth);
  const bore = k.translate(k.cylinder(depth + 10,   r,   r  ), x, y, z - cbDepth - depth - 10);
  const tool = k.union(cb, bore);
  return k.subtract(build(node.child, k), tool);
}

function buildCountersink<H>(k: CadKernel<H>, node: CountersinkNode): H {
  const { x, y, z, diameter, csAngle, depth } = node;
  const r           = diameter / 2;
  const halfAngle   = (csAngle / 2) * Math.PI / 180;
  const csDepth     = r / Math.tan(halfAngle);
  // Cone: r=0 at z=0 (bottom), r=r at z=csDepth (top), translated so top is at z
  const cone  = k.translate(k.cylinder(csDepth, 0, r), x, y, z - csDepth);
  const bore  = k.translate(k.cylinder(depth + 10, r, r), x, y, z - csDepth - depth - 10);
  const tool  = k.union(cone, bore);
  return k.subtract(build(node.child, k), tool);
}

function kernelSweep<H>(k: CadKernel<H>, profile: SketchDef, path: SketchDef): H {
  if (!k.sweep) throw new Error("Active kernel does not support sweep().");
  return k.sweep(profile, path);
}

function kernelLinearPattern<H>(k: CadKernel<H>, solid: H, count: number, dx: number, dy: number, dz: number): H {
  if (!k.linearPattern) throw new Error("Active kernel does not support linearPattern().");
  return k.linearPattern(solid, count, dx, dy, dz);
}

function kernelCircularPattern<H>(k: CadKernel<H>, solid: H, count: number, totalAngle: number): H {
  if (!k.circularPattern) throw new Error("Active kernel does not support circularPattern().");
  return k.circularPattern(solid, count, totalAngle);
}

function kernelMirror<H>(k: CadKernel<H>, solid: H, plane: "xy" | "xz" | "yz"): H {
  if (!k.mirror) throw new Error("Active kernel does not support mirror().");
  return k.mirror(solid, plane);
}

// ── Multi-body evaluator ──────────────────────────────────────────────────────

/**
 * Above this many parts the invisible merged solid (picking only) is not built:
 * the N-way union is roughly quadratic in part count (see evaluate()).
 */
export const MERGE_PART_LIMIT = 48;

/**
 * Build and tessellate a multi-body result.
 *
 * Each body is built independently from its CadNode subtree, tessellated into
 * its own Three.js mesh, and optionally colored. A merged union shape is built
 * last for raycasting / topology picking — it is invisible in the scene.
 * Above MERGE_PART_LIMIT bodies (or with skipSelectionMesh) the merge is
 * skipped, as on the coloured-part path: the HM-254 general arrangement
 * (183 bodies, 2026-11-02) built every body in seconds and then sat at 0% for
 * over 20 minutes in this union.
 *
 * This is the entry point when runScript() returns multiBody !== null.
 */
export function buildMultiBody<H>(
  multiBody: MultiBodyResult,
  kernel:    CadKernel<H>,
  opts:      EvaluateOptions = {},
): MultiBodyMeshResult {
  const resultBodies: MultiBodyMeshResult["bodies"] = [];
  let totalTris = 0;
  const n = multiBody.bodies.length;
  const merge = !opts.skipSelectionMesh && n <= MERGE_PART_LIMIT;
  const progressTotal = n * 2 + (merge ? 1 : 0);
  let progressDone = 0;
  const step = () => opts.onProgress?.(++progressDone, progressTotal);
  opts.onProgress?.(0, progressTotal);

  // Build + tessellate each body independently
  const solidHandles: (H | null)[] = [];
  for (let i = 0; i < n; i++) {
    const entry = multiBody.bodies[i]!;
    try {
      const solid = build(entry.node, kernel);
      solidHandles.push(solid);
      step();
      const meshResult = kernel.toMesh(solid);
      step();
      if (entry.color) {
        meshResult.mesh.material = makeMaterial(entry.color, entry.name);
      }
      meshResult.mesh.userData = {
        bodyIndex: i,
        bodyName:  entry.name,
        bodyColor: entry.color ?? null,
      };
      resultBodies.push({ name: entry.name, color: entry.color, mesh: meshResult });
      totalTris += meshResult.triangleCount;
    } catch (e) {
      console.warn(
        `buildMultiBody: body "${entry.name}" (index ${i}) failed to build: ${(e as Error).message}`,
      );
      solidHandles.push(null);
    }
  }

  // Build merged union for topology picking
  let mergedSolid: H | null = null;
  if (merge) {
    step();
    const validHandles = solidHandles.filter((h): h is H => h !== null);
    mergedSolid = validHandles[0] ?? null;
    for (let i = 1; i < validHandles.length; i++) {
      if (mergedSolid) mergedSolid = kernel.union(mergedSolid, validHandles[i]!);
    }
  }

  let merged: MeshResult;
  if (mergedSolid) {
    try {
      merged = kernel.toMesh(mergedSolid);
    } catch {
      merged = emptyMeshResult();
    }
  } else {
    merged = emptyMeshResult();
  }

  // Make merged mesh invisible — it exists only for hit-testing
  merged.mesh.material = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity:     0,
    depthWrite:  false,
  });

  purgeKernel(kernel);

  return { bodies: resultBodies, merged, totalTriangleCount: totalTris };
}

function emptyMeshResult(): MeshResult {
  return {
    mesh:          new THREE.Mesh(),
    triangleCount: 0,
    topologyMap: {
      meshId:            -1,
      faces:             [],
      edges:             [],
      vertices:          [],
      bodies:            [],
      faceIndexBuffer:   new Uint32Array(),
      edgeSegmentBuffer: new Uint32Array(),
    },
  };
}

// ── Public evaluator ──────────────────────────────────────────────────────────

/**
 * Free accumulated OCCT geometry in kernels that expose purge().
 *
 * This frees EVERY shape the build cache is holding, so the cache has to go
 * with it. Persisting cached handles past a purge hands back freed shapes, and
 * the symptom is a mesh with no position attribute -- "Cannot read properties
 * of undefined (reading 'array')" out of the worker, not a crash at the
 * kernel boundary where you would look for it.
 */
function purgeKernel<H>(kernel: CadKernel<H>): void {
  (kernel as { purge?: () => void }).purge?.();
  resetBuildCache();
}

/**
 * `skipSelectionMesh` — omit the invisible merged solid built for raycasting /
 * topology picking. That merge is an N-way boolean union over every coloured
 * part and costs MORE than building all the parts put together (measured on a
 * 18-part car: 3.3s to build every part, 6.9s once the merge is included), yet
 * nothing it produces is ever seen — the mesh is set to opacity 0.
 *
 * During a live parameter drag that work is pure latency, so the caller can
 * skip it and keep the previous selection mesh. Do a normal evaluate() once the
 * drag settles to restore exact hit-testing.
 */
export interface EvaluateOptions {
  skipSelectionMesh?: boolean;
  /**
   * Called as each coloured part is built and again as each is tessellated.
   * A 71-part model takes minutes in OCCT, and without this the UI can only say
   * "Building geometry…" for the whole of it — indistinguishable from a hang,
   * and from a model that is genuinely missing parts.
   */
  onProgress?: (done: number, total: number) => void;
}

export function evaluate<H>(node: CadNode, kernel: CadKernel<H>, opts: EvaluateOptions = {}): MeshResult {
  const parts = extractColoredParts(node);

  // ── Multi-color: union of differently-colored branches ────────────────
  if (parts && parts.length > 1) {
    // Purge at the HEAD of the build, not the tail. The previous generation's
    // shapes have to survive until here, because the build cache reuses them:
    // the regen engine hands unchanged steps back their original CadNodes, so a
    // parameter change only needs to rebuild the handful of parts that actually
    // depend on it. Purging at the tail freed those shapes and made every
    // slider tick a full 23 s rebuild.
    //
    // Only ONE generation is ever retained: this frees the last one before
    // building the next. Skipped on the drag fast path, where keeping the
    // previous generation alive is the entire point.
    purgeKernel(kernel);
    // Build all colored-part solids first — no toMesh yet so OCCT objects stay
    // alive and can be reused to build the full merged solid without rebuilding
    // any primitives from scratch.
    // Memoise shared sub-trees across parts: every part derived from the body
    // would otherwise rebuild the entire body chain from scratch.
    // Two passes over the parts (solid, then mesh), so the bar counts both.
    const progressTotal = parts.length * 2 + 1;
    let progressDone = 0;
    const step = () => opts.onProgress?.(++progressDone, progressTotal);
    opts.onProgress?.(0, progressTotal);
    const solidHandles: (H | null)[] = withBuildCache(() => parts.map(({ node: partNode, label }, i) => {
      step();
      try { return build(partNode, kernel); }
      catch (e) {
        // Surface which part failed instead of silently dropping it — a missing
        // body that leaves only small sub-parts visible is otherwise baffling.
        console.warn(
          `evaluate: colored part ${i + 1}${label ? ` ("${label}")` : ""} failed to build and was skipped: ${(e as Error).message}`,
        );
        return null;
      }
    }));

    // Tessellate each part into a colored Three.js mesh
    const group = new THREE.Group();
    let totalTris = 0;
    for (let i = 0; i < parts.length; i++) {
      step();
      const solid = solidHandles[i];
      if (!solid) continue;
      try {
        const result = kernel.toMesh(solid);
        result.mesh.material = makeMaterial(parts[i]!.hex, parts[i]!.label);
        result.mesh.userData = { partIndex: i, partHex: parts[i]!.hex, partName: parts[i]!.label ?? `Part ${i + 1}` };
        group.add(result.mesh);
        totalTris += result.triangleCount;
      } catch {
        // Skip a failed colored part rather than killing the whole render.
      }
    }

    // Build the full merged solid by unioning the existing handles — no
    // primitive rebuild.  Keep it transparent for raycasting / topology.
    // Skipped during live parameter drags: this N-way union outweighs building
    // every part, and the result is invisible (see EvaluateOptions).
    // The N-way union is roughly quadratic in part count, so beyond a certain
    // assembly size it stops being "slower" and becomes "never finishes":
    //
    //     18 parts   parts 3.3s   with merge 6.9s
    //    146 parts   parts  11s   with merge  >10 MINUTES (abandoned)
    //
    // A model that never finishes renders as an empty viewport, which is what a
    // 146-part car did. Above the threshold the merge is dropped automatically:
    // the coloured parts are what is actually displayed and what carries part
    // names, so the model, the parts tree and every cdoorN interaction keep
    // working. What is lost is exact edge/face topology picking on very large
    // assemblies — a fair trade against not rendering at all.
    let selectionMesh: MeshResult | null = null;
    if (!opts.skipSelectionMesh && parts.length <= MERGE_PART_LIMIT) {
      step();
      const validHandles = solidHandles.filter((h): h is H => h !== null);
      let fullSolid: H | null = validHandles[0] ?? null;
      for (let i = 1; i < validHandles.length; i++) {
        if (fullSolid) fullSolid = kernel.union(fullSolid, validHandles[i]!);
      }
      if (fullSolid) {
        try { selectionMesh = kernel.toMesh(fullSolid); } catch { /* leave null */ }
      }
    }

    // NOT purged here -- see the purge at the head of this branch. Freeing at
    // the end of every evaluate() destroyed the build cache, which forced all
    // 216 parts to rebuild on every slider tick.

    if (!selectionMesh) {
      return { mesh: new THREE.Mesh(), colorGroup: group, triangleCount: totalTris, topologyMap: { meshId: -1, faces: [], edges: [], vertices: [], bodies: [], faceIndexBuffer: new Uint32Array(), edgeSegmentBuffer: new Uint32Array() } };
    }

    selectionMesh.mesh.material = new THREE.MeshPhongMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    return {
      mesh: selectionMesh.mesh,
      colorGroup: group,
      triangleCount: totalTris,
      topologyMap: selectionMesh.topologyMap,
    };
  }

  // ── Single-color: whole model wrapped in one color() call ─────────────
  if (parts && parts.length === 1 && parts[0]) {
    const result = kernel.toMesh(build(parts[0].node, kernel));
    result.mesh.material = makeMaterial(parts[0].hex, parts[0].label);
    purgeKernel(kernel);
    return result;
  }

  // ── No color: default gray rendering ─────────────────────────────────
  const result = kernel.toMesh(build(node, kernel));
  purgeKernel(kernel);
  return result;
}
