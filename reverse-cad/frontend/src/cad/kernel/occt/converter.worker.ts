/**
 * Web Worker for STL → STEP conversion.
 *
 * Runs in a separate thread so OCCT's synchronous WASM operations never block
 * the main UI thread — even for large files (69 MB+).
 *
 * The OCCT instance is cached after first load so subsequent conversions skip
 * the 2–3 s WASM initialisation cost.
 */

import type { OpenCascadeInstance } from "opencascade.js";
import ocFullJS from "opencascade.js/dist/opencascade.full.js";
import ocWasmUrl from "opencascade.js/dist/opencascade.full.wasm?url";
import { OcctOps } from "./ops";

type OcctFactory = new (cfg: {
  locateFile: (p: string) => string;
}) => Promise<OpenCascadeInstance>;

let ocPromise: Promise<OpenCascadeInstance> | null = null;

function getOc(): Promise<OpenCascadeInstance> {
  if (!ocPromise) {
    const F = ocFullJS as unknown as OcctFactory;
    ocPromise = new F({
      locateFile: (p: string) => (p.endsWith(".wasm") ? ocWasmUrl : p),
    }) as unknown as Promise<OpenCascadeInstance>;
  }
  return ocPromise;
}

export type WorkerMsg =
  | { type: "warmup" }
  | { type: "convert"; id: number; buf: ArrayBuffer };

export type WorkerReply =
  | { type: "ready" }
  | { type: "done";  id: number; step: ArrayBuffer; faceted: boolean }
  | { type: "error"; id: number; message: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const send = (data: WorkerReply): void => (self as any).postMessage(data);

self.onmessage = async (e: MessageEvent<WorkerMsg>) => {
  const msg = e.data;

  if (msg.type === "warmup") {
    await getOc();
    send({ type: "ready" });
    return;
  }

  if (msg.type === "convert") {
    const { id, buf } = msg;
    try {
      const oc  = await getOc();
      const ops = new OcctOps(oc);
      try {
        const step    = ops.fromStlToStep(new Uint8Array(buf));
        const faceted = ops.lastConversionFaceted;
        // Slice to own buffer in case step is a view into a larger buffer
        const own = step.buffer.slice(step.byteOffset, step.byteOffset + step.byteLength) as ArrayBuffer;
        send({ type: "done", id, step: own, faceted });
      } finally {
        ops.dispose();
      }
    } catch (err) {
      send({ type: "error", id, message: (err as Error).message ?? "Conversion failed" });
    }
  }
};
