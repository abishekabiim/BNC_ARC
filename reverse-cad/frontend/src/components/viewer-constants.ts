export type BgColor = "white" | "grey" | "black";

/** Viewport background presets — the Nemi grounds: content white, warm label grey, hero black. */
export const BG_HEX: Record<BgColor, string> = {
  white: "#FFFFFF",
  grey:  "#8A8A85",
  black: "#000000",
};

/**
 * How the model is drawn — the display styles of a CAD program:
 *   edges      shaded faces with the part's edges drawn over them
 *   solid      shaded faces only
 *   wireframe  no faces
 *   overlay    shaded faces with the triangles they are drawn with (a look at the mesh, not a CAD style)
 */
export type RenderMode = "edges" | "solid" | "wireframe" | "overlay";

/** The styles offered as "Display", in the order a CAD program lists them. */
export const DISPLAY_STYLES: ReadonlyArray<{ mode: RenderMode; name: string; desc: string }> = [
  { mode: "edges",     name: "Shaded with edges", desc: "Faces · every edge of the part" },
  { mode: "solid",     name: "Shaded",            desc: "Faces only · no edges" },
  { mode: "wireframe", name: "Wireframe",         desc: "No faces · the mesh lines" },
];

const DISPLAY_STORAGE_KEY = "bnc-viewport-display";

/** The style last chosen (it is kept, like the background); shaded when none was. */
export function loadDisplayStyle(): RenderMode {
  try {
    const saved = localStorage.getItem(DISPLAY_STORAGE_KEY);
    if (saved === "edges" || saved === "solid" || saved === "wireframe" || saved === "overlay") return saved;
  } catch { /* ignore */ }
  return "solid";
}

export function saveDisplayStyle(mode: RenderMode): void {
  try { localStorage.setItem(DISPLAY_STORAGE_KEY, mode); } catch { /* ignore */ }
}
