export type BgColor = "white" | "grey" | "black";

/** Viewport background presets — chosen so dark and light models both stay visible. */
export const BG_HEX: Record<BgColor, string> = {
  white: "#ffffff",
  grey:  "#8a8f98",
  black: "#000000",
};
