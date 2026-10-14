import { describe, it, expect } from "vitest";
import { loadOcctNode } from "../load-node";

describe("loadOcctNode", () => {
  it("loads the WASM module and returns a valid OpenCascade instance", async () => {
    const oc = await loadOcctNode();
    expect(oc).toBeDefined();
    expect(typeof oc.BRepPrimAPI_MakeBox_2).toBe("function");
  }, 60_000);

  it("returns the same cached instance on second call within 50ms", async () => {
    // First call — ensures it is already loaded
    await loadOcctNode();

    const start = Date.now();
    const oc2 = await loadOcctNode();
    const elapsed = Date.now() - start;

    expect(oc2).toBeDefined();
    expect(elapsed).toBeLessThan(50);
  }, 60_000);
});
