/**
 * The kind of object being made (top bar ▸ Type), as a CAD program asks it before a new file:
 *
 *   part      Part design — one solid built from features: pads, pockets, revolves, fillets, holes.
 *   sheet     Sheet metal — one thickness, bent; unfolds to a flat pattern (DXF). A formed part
 *             (embossed, drawn, stamped) is still sheet metal but cannot be unfolded. No fillets.
 *   assembly  Assembly — separate parts, each a body of its own, placed where they sit; a parts list.
 *
 * The type travels with every request to the engines (how to model the object), decides which
 * exports the Export menu offers, and is set from the model on screen when that model plainly is
 * sheet metal or an assembly.
 */
import type { ExportFormat } from "../components/ExportMenu";
import type { SheetInfo } from "../cad/dsl";

export type ModelType = "part" | "sheet" | "assembly";

export const MODEL_TYPES: ReadonlyArray<{ type: ModelType; name: string; desc: string }> = [
  { type: "part",     name: "Part design", desc: "One solid · pad, pocket, fillet" },
  { type: "sheet",    name: "Sheet metal", desc: "One thickness · bends · DXF" },
  { type: "assembly", name: "Assembly",    desc: "Separate parts · parts list" },
];

/** What the Export menu offers for each type, in the order it lists them. */
export const EXPORTS_BY_TYPE: Readonly<Record<ModelType, ReadonlyArray<ExportFormat>>> = {
  part:     ["step", "stl", "parametric", "stp", "drawing"],
  sheet:    ["step", "stl", "parametric", "stp", "drawing", "dxf"],
  assembly: ["step", "stl", "parametric", "stp", "drawing"],
};

export const modelTypeName = (t: ModelType): string => MODEL_TYPES.find((m) => m.type === t)!.name;

/** The type a built model plainly is: sheet metal when it has sheet parts, an assembly when it is bodies; else null. */
export function typeOfModel(run: { sheets: SheetInfo[]; multiBody: unknown | null } | null): ModelType | null {
  if (!run) return null;
  if (run.multiBody) return "assembly";
  if (run.sheets.length > 0) return "sheet";
  return null;
}

const STORAGE_KEY = "bnc-arc-model-type";

/** The type chosen last (it is kept, like the display style); part design when none was. */
export function loadModelType(): ModelType {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "part" || saved === "sheet" || saved === "assembly") return saved;
  } catch { /* ignore */ }
  return "part";
}

export function saveModelType(t: ModelType): void {
  try { localStorage.setItem(STORAGE_KEY, t); } catch { /* ignore */ }
}

/**
 * What an AI engine is told, ahead of the user's words, about the kind of object to make. (The ARC
 * engine gets the type as a field of its request and its own, longer rules — mcp-worker.ts.)
 */
export function typeInstruction(t: ModelType): string {
  if (t === "sheet") {
    return "MODEL TYPE: SHEET METAL. Build it with sheet(thickness, bendRadius, kFactor): a bent part as " +
      "sm.profile([[x, z], ...], width) — the corners of one face, every corner a bend — or a tray as sm.base() + " +
      "sm.flange(); holes, slots and cut-outs with sm.hole / sm.slot / sm.cutout; the model is sm.solid(). One " +
      "thickness everywhere. NO fillet() or chamfer() at all: the bends carry the radius and the edges stay as cut. " +
      "It must unfold — unless it has formed features (sm.emboss, sm.louver), which make it a formed part with no flat pattern.";
  }
  if (t === "assembly") {
    return "MODEL TYPE: ASSEMBLY. Build every component as its own part and return " +
      "assembly(body(\"Part name\", shape, \"#colour\"), ...): never union parts together; place each where it sits " +
      "in the assembled product; give identical parts the same name (that is how the parts list counts them).";
  }
  return "MODEL TYPE: PART DESIGN. One solid part built from features (extrude, revolve, holes, pockets, fillets).";
}
