/**
 * OCCT/WASM handle arena.
 *
 * opencascade.js objects wrap C++ heap allocations that are NOT garbage
 * collected by V8. Every `new oc.Foo_*()` and most return values that you own
 * must be `.delete()`-ed or the WASM heap grows until the process dies.
 *
 * An OcctScope tracks handles and frees them in LIFO order. Pattern:
 *
 *   const scope = new OcctScope();
 *   try {
 *     const box = scope.track(new oc.Bnd_Box_1());
 *     ...
 *   } finally {
 *     scope.dispose();
 *   }
 *
 * Or the helper `withScope(fn)`.
 */
export interface Deletable {
  delete(): void;
}

export class OcctScope {
  private handles: Deletable[] = [];
  private disposed = false;

  /** Register a handle for cleanup and return it (typed passthrough). */
  track<T extends Deletable>(handle: T): T {
    if (this.disposed) {
      throw new Error("OcctScope.track called after dispose()");
    }
    this.handles.push(handle);
    return handle;
  }

  /** Free everything, LIFO. Safe to call multiple times. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = this.handles.length - 1; i >= 0; i--) {
      try {
        this.handles[i]!.delete();
      } catch {
        // A double-free or already-invalid handle must not abort cleanup of the rest.
      }
    }
    this.handles.length = 0;
  }
}

export function withScope<T>(fn: (scope: OcctScope) => T): T {
  const scope = new OcctScope();
  try {
    return fn(scope);
  } finally {
    scope.dispose();
  }
}
