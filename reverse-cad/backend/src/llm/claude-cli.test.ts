import { describe, it, expect, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { buildCliEnv, flattenMessages, extractSources, resetCliBinCache } from "./claude-cli";
import { useCliTransport } from "./index";

describe("buildCliEnv", () => {
  it("deletes ANTHROPIC_API_KEY — the whole point of this transport", () => {
    const env = buildCliEnv({ PATH: "x", ANTHROPIC_API_KEY: "sk-ant-secret" });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.PATH).toBe("x");
  });

  it("strips the nesting guards so a backend started from Claude Code can still spawn it", () => {
    const env = buildCliEnv({
      CLAUDECODE: "1",
      CLAUDE_CODE_ENTRYPOINT: "cli",
      CLAUDE_CODE_SSE_PORT: "1234",
      CLAUDE_CODE_CHILD_SESSION: "1",
    });
    expect(env.CLAUDECODE).toBeUndefined();
    expect(env.CLAUDE_CODE_ENTRYPOINT).toBeUndefined();
    expect(env.CLAUDE_CODE_SSE_PORT).toBeUndefined();
    expect(env.CLAUDE_CODE_CHILD_SESSION).toBeUndefined();
  });

  it("keeps the OAuth token, which is what authenticates a headless server", () => {
    expect(buildCliEnv({ CLAUDE_CODE_OAUTH_TOKEN: "tok" }).CLAUDE_CODE_OAUTH_TOKEN).toBe("tok");
  });
});

describe("flattenMessages", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cli-test-"));

  it("passes a single text turn through without a role label", () => {
    const { prompt, imageCount } = flattenMessages([{ role: "user", content: "make a bracket" }], dir);
    expect(prompt).toBe("make a bracket");
    expect(imageCount).toBe(0);
  });

  it("labels roles once there is a real exchange", () => {
    const { prompt } = flattenMessages(
      [
        { role: "user", content: "first" },
        { role: "assistant", content: "reply" },
        { role: "user", content: "fix it" },
      ],
      dir,
    );
    expect(prompt).toContain("User: first");
    expect(prompt).toContain("Assistant: reply");
    expect(prompt).toContain("User: fix it");
  });

  it("writes an inline image to disk and names the path, since the CLI has no image input", () => {
    const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    const { prompt, imageCount } = flattenMessages(
      [
        {
          role: "user",
          content: [
            { type: "text", text: "what is this" },
            { type: "image", source: { type: "base64", media_type: "image/png", data: png } },
          ],
        },
      ],
      dir,
    );

    expect(imageCount).toBe(1);
    const match = prompt.match(/Read this file to see it: (.+\.png)/);
    expect(match).not.toBeNull();
    const file = match![1]!;
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(file).toString("hex")).toBe("89504e470d0a1a0a");
    // The model must be told to Read before answering, or it answers blind.
    expect(prompt).toContain("Use the Read tool");
    expect(prompt).toContain("what is this");
  });

  it("gives each image its own file and uses the right extension", () => {
    const data = Buffer.from("ffd8ff", "hex").toString("base64");
    const { prompt, imageCount } = flattenMessages(
      [
        {
          role: "user",
          content: [
            { type: "text", text: "two views" },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
          ],
        },
      ],
      dir,
    );
    expect(imageCount).toBe(2);
    const files = (prompt.match(/Read this file to see it: (.+\.jpg)/g) ?? []).length;
    expect(files).toBe(2);
    expect(prompt).toContain("2 images");
  });
});

describe("extractSources", () => {
  it("reduces cited URLs to deduplicated hostnames", () => {
    const text = "See https://www.wikipedia.org/wiki/Gear and https://wikipedia.org/x and https://mcmaster.com/a";
    expect(extractSources(text)).toEqual(["wikipedia.org", "mcmaster.com"]);
  });

  it("returns nothing when no sources were cited", () => {
    expect(extractSources("a plain answer with no links")).toEqual([]);
  });

  it("caps at three so the UI note stays short", () => {
    const text = ["a.com", "b.com", "c.com", "d.com"].map((h) => `https://${h}/p`).join(" ");
    expect(extractSources(text)).toHaveLength(3);
  });

  it("ignores text that merely looks url-ish", () => {
    expect(extractSources("not a link: http:// or www.foo")).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Transport selection: which credential wins, and when.
//
// The intended behaviour is "whatever is configured decides, with no surprises":
//   local  — no API key in .env  → the CLI, on the subscription
//   hosted — an API key supplied → that key
// Pinning LLM_TRANSPORT overrides both.
// ─────────────────────────────────────────────────────────────────────────────
describe("useCliTransport", () => {
  const saved = { ...process.env };

  /** A path that exists, so resolveClaudeBin reports a usable binary. */
  const REAL_FILE = process.execPath;
  const MISSING = path.join(os.tmpdir(), "definitely-not-a-claude-binary.exe");

  function env(vars: Record<string, string | undefined>) {
    for (const k of ["ANTHROPIC_API_KEY", "LLM_TRANSPORT", "ARC_CLAUDE_BIN"]) delete process.env[k];
    for (const [k, v] of Object.entries(vars)) if (v !== undefined) process.env[k] = v;
    resetCliBinCache();
  }

  afterEach(() => {
    for (const k of ["ANTHROPIC_API_KEY", "LLM_TRANSPORT", "ARC_CLAUDE_BIN"]) delete process.env[k];
    Object.assign(process.env, saved);
    resetCliBinCache();
  });

  it("no key + a CLI present → the CLI (the local default)", () => {
    env({ ARC_CLAUDE_BIN: REAL_FILE });
    expect(useCliTransport()).toBe(true);
  });

  it("an API key supplied → that key, even with a CLI present (the hosted case)", () => {
    env({ ARC_CLAUDE_BIN: REAL_FILE, ANTHROPIC_API_KEY: "sk-ant-live" });
    expect(useCliTransport()).toBe(false);
  });

  it("no key and no CLI → not the CLI, so the keyless local engine is reached", () => {
    env({ ARC_CLAUDE_BIN: MISSING });
    expect(useCliTransport()).toBe(false);
  });

  it("LLM_TRANSPORT=cli wins over a key that is present", () => {
    env({ ARC_CLAUDE_BIN: REAL_FILE, ANTHROPIC_API_KEY: "sk-ant-live", LLM_TRANSPORT: "cli" });
    expect(useCliTransport()).toBe(true);
  });

  it("LLM_TRANSPORT=api wins even with no key at all", () => {
    env({ ARC_CLAUDE_BIN: REAL_FILE, LLM_TRANSPORT: "api" });
    expect(useCliTransport()).toBe(false);
  });
});
