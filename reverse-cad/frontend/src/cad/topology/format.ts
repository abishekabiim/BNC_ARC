import type { Vec3, BBox } from "./types";

const LOCALE = "en-US";

export function fmtMm(v: number, dp = 2): string {
  return `${v.toLocaleString(LOCALE, { minimumFractionDigits: dp, maximumFractionDigits: dp })} mm`;
}

export function fmtMm2(v: number): string {
  return `${v.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mm²`;
}

export function fmtMm3(v: number): string {
  return `${v.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mm³`;
}

export function fmtVec3(v: Vec3, dp = 3): string {
  const f = (n: number) =>
    n.toLocaleString(LOCALE, { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return `(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`;
}

export function fmtDeg(rad: number, dp = 2): string {
  const deg = (rad * 180) / Math.PI;
  return `${deg.toLocaleString(LOCALE, { minimumFractionDigits: dp, maximumFractionDigits: dp })}°`;
}

export function fmtBBoxRows(b: BBox): [string, string, string] {
  const f = (n: number) =>
    n.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return [
    `X  ${f(b.xMin)} – ${f(b.xMax)}  (${f(b.xMax - b.xMin)} mm)`,
    `Y  ${f(b.yMin)} – ${f(b.yMax)}  (${f(b.yMax - b.yMin)} mm)`,
    `Z  ${f(b.zMin)} – ${f(b.zMax)}  (${f(b.zMax - b.zMin)} mm)`,
  ];
}

export function fmtCount(n: number, singular: string, plural?: string): string {
  return `${n.toLocaleString(LOCALE)} ${n === 1 ? singular : (plural ?? singular + "s")}`;
}
