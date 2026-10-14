import { describe, it, expect, beforeAll } from "vitest";
import { loadOcctNode } from "../load-node";
import { OcctNodeOps } from "../occt-node-ops";
import { shapeToSTEP } from "../exporters/step";
import { shapeToSTL } from "../exporters/stl";
import { shapeToFCStd } from "../exporters/fcstd";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let testShape: any;
let ops: OcctNodeOps;

beforeAll(async () => {
  oc = await loadOcctNode();
  ops = new OcctNodeOps(oc);
  testShape = ops.box(50, 40, 30);
}, 60_000);

describe("shapeToSTEP", () => {
  it("returns a buffer starting with ISO-10303-21", () => {
    const buf = shapeToSTEP(ops, testShape);
    expect(buf.length).toBeGreaterThan(100);
    expect(buf.toString("utf8", 0, 12)).toBe("ISO-10303-21");
  });
});

describe("shapeToSTL", () => {
  it("returns a buffer with length > 84 (non-empty binary STL)", () => {
    const buf = shapeToSTL(ops, testShape);
    // Binary STL: 80-byte header + 4-byte triangle count = 84 minimum
    expect(buf.length).toBeGreaterThan(84);
  });
});

describe("shapeToFCStd", () => {
  it("returns a buffer starting with ZIP magic bytes PK\\x03\\x04", () => {
    const buf = shapeToFCStd(ops, testShape);
    expect(buf[0]).toBe(0x50); // 'P'
    expect(buf[1]).toBe(0x4b); // 'K'
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
  });

  it("FCStd contains <Camera string in GuiDocument.xml", () => {
    const buf = shapeToFCStd(ops, testShape);
    const content = buf.toString("utf8");
    expect(content).toContain("<Camera");
  });
});
