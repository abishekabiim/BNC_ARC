import type { CadKernel } from "./types";
import { ThreeJsKernel } from "./three-kernel";
import { OpenCascadeKernel } from "./opencascade-kernel";

export type KernelName = "three" | "opencascade";

/**
 * Kernel factory. Swap the active geometry engine here (or via the `name` arg)
 * without touching the rest of the application.
 */
export function createKernel(name: KernelName = "three"): CadKernel {
  switch (name) {
    case "three":
      return new ThreeJsKernel();
    case "opencascade":
      return new OpenCascadeKernel();
    default:
      throw new Error(`Unknown kernel: ${name}`);
  }
}

export type { CadKernel, MeshResult, RotationAxis } from "./types";
export { ThreeJsKernel } from "./three-kernel";
export { OpenCascadeKernel } from "./opencascade-kernel";
