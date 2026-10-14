import type { ParamValues } from "./params";

/**
 * The script with the PARAMS panel's current values written in as the defaults of its
 * `Param.number("label", default, …)` lines.
 *
 * A script that leaves the app — to be checked against a drawing, say — has to describe
 * the model as it stands on screen, sliders included, not as it was when it arrived.
 */
export function bakeParamValues(code: string, values: ParamValues): string {
  return code.replace(
    /(Param\.number\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*)(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g,
    (whole: string, head: string, label: string) => {
      const v = values[label];
      return typeof v === "number" && Number.isFinite(v) ? `${head}${String(v)}` : whole;
    },
  );
}

/** Does the script say a model at all (anything but comments and blank lines)? */
export function hasModelLines(code: string): boolean {
  return code.split(/\r?\n/).some((l) => {
    const t = l.trim();
    return t.length > 0 && !t.startsWith("//") && !t.startsWith("#");
  });
}
