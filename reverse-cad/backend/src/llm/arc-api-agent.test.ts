/**
 * The API engine transport: which runner is chosen, and the one security
 * boundary the agent owns (file paths come from model output).
 *
 * The agent loop itself is not exercised here — it would need a live model.
 * What IS worth pinning down without one: a deployment that has only a key
 * must choose the API runner and report itself active, and a path from the
 * model must never reach outside the project.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { safePath } from "./arc-api-agent";
import { resolveEngineTransport } from "../mcp-worker";

describe("resolveEngineTransport", () => {
  it("uses the API when there is a key but no binary — the deployed case", () => {
    expect(resolveEngineTransport({ ANTHROPIC_API_KEY: "sk-ant-x" } as NodeJS.ProcessEnv, null)).toBe("api");
  });

  it("uses the CLI when a binary is installed, key or not — every existing machine", () => {
    expect(resolveEngineTransport({} as NodeJS.ProcessEnv, "C:/claude.exe")).toBe("cli");
    expect(resolveEngineTransport({ ANTHROPIC_API_KEY: "sk-ant-x" } as NodeJS.ProcessEnv, "C:/claude.exe")).toBe("cli");
  });

  it("uses the CLI when there is neither, so the reason reported is the missing binary", () => {
    expect(resolveEngineTransport({} as NodeJS.ProcessEnv, null)).toBe("cli");
  });

  it("obeys an explicit ARC_ENGINE_TRANSPORT either way", () => {
    expect(resolveEngineTransport({ ARC_ENGINE_TRANSPORT: "api" } as NodeJS.ProcessEnv, "C:/claude.exe")).toBe("api");
    expect(resolveEngineTransport(
      { ARC_ENGINE_TRANSPORT: "cli", ANTHROPIC_API_KEY: "sk-ant-x" } as NodeJS.ProcessEnv, null,
    )).toBe("cli");
  });

  it("ignores case and stray whitespace, and falls back on nonsense", () => {
    expect(resolveEngineTransport({ ARC_ENGINE_TRANSPORT: " API " } as NodeJS.ProcessEnv, "C:/claude.exe")).toBe("api");
    expect(resolveEngineTransport({ ARC_ENGINE_TRANSPORT: "banana" } as NodeJS.ProcessEnv, "C:/claude.exe")).toBe("cli");
  });
});

describe("safePath — model-supplied paths stay in the project", () => {
  let root = "";

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "arc-safepath-"));
    fs.mkdirSync(path.join(root, "assets", "references"), { recursive: true });
  });
  afterEach(() => {
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
  });

  it("allows a path inside the root", () => {
    const p = safePath(root, "assets/references/part/model.dsl");
    expect(p.startsWith(fs.realpathSync(root))).toBe(true);
  });

  it("rejects a parent-directory escape", () => {
    expect(() => safePath(root, "../outside.txt")).toThrow(/escapes the project root/);
    expect(() => safePath(root, "assets/../../outside.txt")).toThrow(/escapes the project root/);
  });

  it("rejects an absolute path", () => {
    const absolute = process.platform === "win32" ? "C:/Windows/System32/drivers/etc/hosts" : "/etc/passwd";
    expect(() => safePath(root, absolute)).toThrow(/escapes the project root/);
  });

  it("allows a path that merely CONTAINS .. in a name", () => {
    // "..foo" is a normal file name, not a traversal — the check must not be
    // a substring match on "..".
    expect(() => safePath(root, "assets/..foo.txt")).not.toThrow();
  });

  it("canonicalises the root, so a symlinked root does not read as an escape", () => {
    // Where symlinks cannot be created (Windows without the privilege), the
    // guarantee still holds via the resolved-root comparison above.
    const link = path.join(os.tmpdir(), `arc-link-${Date.now()}`);
    try {
      fs.symlinkSync(root, link, "junction");
    } catch {
      return; // no privilege — nothing to assert here
    }
    try {
      expect(() => safePath(link, "assets/references/x.dsl")).not.toThrow();
    } finally {
      try { fs.unlinkSync(link); } catch { /* best effort */ }
    }
  });
});
