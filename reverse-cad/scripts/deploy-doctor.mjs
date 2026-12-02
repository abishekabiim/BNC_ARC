/**
 * ANVIL DRAW 3D — deployment doctor.
 *
 * Run this ON THE LIVE SERVER, from the repo root:
 *
 *     node reverse-cad/scripts/deploy-doctor.mjs
 *
 * It checks every known way this deployment fails and prints a verdict for
 * each. It makes NO model calls, so nothing is billed, and it NEVER prints a
 * key or token — only whether one is set.
 *
 * Optional: point it at the public URL as well, to test what a visitor gets
 * through your proxy rather than only localhost:
 *
 *     node reverse-cad/scripts/deploy-doctor.mjs https://your-host.example.com
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { platform, homedir } from "node:os";

const PUBLIC_URL = process.argv[2]?.replace(/\/$/, "") ?? null;

let fails = 0, warns = 0;
const ok   = (m, d = "") => console.log(`  [ OK ]  ${m}${d ? "  — " + d : ""}`);
const bad  = (m, d = "") => { fails++; console.log(`  [FAIL]  ${m}${d ? "  — " + d : ""}`); };
const warn = (m, d = "") => { warns++; console.log(`  [WARN]  ${m}${d ? "  — " + d : ""}`); };
const head = (t) => console.log(`\n=== ${t} ${"=".repeat(Math.max(0, 58 - t.length))}`);

// ── 0. Where are we ──────────────────────────────────────────────────────────
head("Layout");
// Resolved from this file's own location, not the shell's cwd, so it works
// from anywhere: `node reverse-cad/scripts/deploy-doctor.mjs` at the repo
// root, `node scripts/deploy-doctor.mjs` inside reverse-cad/, or an absolute
// path from a service account's home directory.
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const BE = join(root, "reverse-cad", "backend");
const FE = join(root, "reverse-cad", "frontend");
if (!existsSync(BE)) {
  bad("reverse-cad/backend not found", `this script expected the repo at ${root}`);
  console.log("\nNothing else can be checked from here. cd to the repo root and re-run.");
  process.exit(1);
}
ok("repo root", root);
console.log(`  node ${process.version} on ${platform()}`);
if (Number(process.version.slice(1).split(".")[0]) < 20) bad("Node is older than 20");

// ── 1. Is it built? ──────────────────────────────────────────────────────────
head("Build output");
const fePage = join(FE, "dist", "index.html");
if (existsSync(fePage)) {
  const html = readFileSync(fePage, "utf8");
  const asset = (html.match(/src="([^"]*assets\/index[^"]*)"/) ?? [])[1];
  ok("frontend/dist/index.html", `${statSync(fePage).size} bytes, bundle ${asset ?? "(none referenced!)"}`);
  if (!asset) bad("the built page references no JS bundle", "the build is broken — re-run npm run build");
} else {
  bad("frontend/dist/index.html missing", "cd reverse-cad/frontend && npm ci && npm run build");
}
for (const [label, p] of [
  ["backend/dist/index.js", join(BE, "dist", "index.js")],
  ["backend/dist/kernel/occt-loader.cjs", join(BE, "dist", "kernel", "occt-loader.cjs")],
]) existsSync(p) ? ok(label) : bad(`${label} missing`, "cd reverse-cad/backend && npm run build");

const wasm = join(BE, "node_modules", "opencascade.js", "dist", "opencascade.full.wasm");
if (existsSync(wasm)) ok("opencascade.js linked", `${(statSync(wasm).size / 1e6).toFixed(0)} MB wasm`);
else bad("opencascade.js not installed in the backend",
         "INSTALL ORDER: frontend npm ci FIRST, then backend — it takes opencascade.js from frontend/node_modules");

// ── 2. The .env ──────────────────────────────────────────────────────────────
head("Environment (.env) — names only, never values");
const envPath = join(BE, ".env");
const envVars = new Map();
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) envVars.set(m[1], m[2].trim());
  }
  ok(".env present", `${envVars.size} setting(s)`);
} else {
  warn(".env not found at reverse-cad/backend/.env", "the server will run on defaults");
}
const isSet = (k) => {
  const v = envVars.get(k) ?? process.env[k];
  return v !== undefined && v !== "";
};

if (isSet("ANTHROPIC_API_KEY")) {
  ok("ANTHROPIC_API_KEY is set", "the API transport will be used");
  if (!isSet("LLM_PROVIDER")) {
    const rivals = ["GROQ_API_KEY", "KIMI_API_KEY", "OPENAI_API_KEY", "ZHIPU_API_KEY"].filter(isSet);
    if (rivals.length) {
      bad(`LLM_PROVIDER is not set and ${rivals.join(", ")} is also set`,
          "those are checked FIRST and cannot see an uploaded drawing — set LLM_PROVIDER=anthropic");
    } else {
      ok("no rival provider keys", "LLM_PROVIDER not strictly needed, but set it anyway for safety");
    }
  } else if (envVars.get("LLM_PROVIDER") === "anthropic" || process.env.LLM_PROVIDER === "anthropic") {
    ok("LLM_PROVIDER=anthropic");
  } else {
    warn(`LLM_PROVIDER is "${envVars.get("LLM_PROVIDER") ?? process.env.LLM_PROVIDER}"`, "not anthropic");
  }
  isSet("ARC_WORKER_USE_API_KEY")
    ? ok("ARC_WORKER_USE_API_KEY is set", "drawing → 3D runs on the same key")
    : bad("ARC_WORKER_USE_API_KEY is NOT set",
          "the key is stripped from the engine's child process — it will refuse every job and blame 'not logged in'");
} else if (isSet("CLAUDE_CODE_OAUTH_TOKEN")) {
  ok("CLAUDE_CODE_OAUTH_TOKEN is set", "running on a subscription, no API key");
} else {
  bad("no credential at all", "set ANTHROPIC_API_KEY (+ ARC_WORKER_USE_API_KEY=1) or CLAUDE_CODE_OAUTH_TOKEN");
}
if (isSet("LLM_TRANSPORT")) warn(`LLM_TRANSPORT is set to "${envVars.get("LLM_TRANSPORT") ?? process.env.LLM_TRANSPORT}"`,
  "leave it unset — the key already decides");

// ── 3. Prerequisites that are not .env ───────────────────────────────────────
head("Host prerequisites");
let py = null;
for (const cand of platform() === "win32" ? ["py", "python", "python3"] : ["python3", "python"]) {
  try { execFileSync(cand, ["--version"], { stdio: "pipe" }); py = cand; break; } catch { /* next */ }
}
if (!py) warn("no Python found", "only needed to EDIT models generated before the DSL switch");
else {
  try {
    execFileSync(py, ["-c", "import cadquery"], { stdio: "pipe" });
    ok(`Python + cadquery (${py})`);
  } catch {
    warn(`Python found (${py}) but cadquery is not installed`,
         "only needed for in-place edits of pre-DSL Python models; new models do not use it");
  }
}

const exe = platform() === "win32" ? "claude.exe" : "claude";
let claudeBin = null;
const argBin = envVars.get("ARC_CLAUDE_BIN") ?? process.env.ARC_CLAUDE_BIN;
if (argBin && existsSync(argBin)) claudeBin = `${argBin} (ARC_CLAUDE_BIN)`;
if (!claudeBin) {
  const local = join(homedir(), ".local", "bin", exe);
  if (existsSync(local)) claudeBin = `${local} (native installer)`;
}
if (!claudeBin) {
  for (const dir of (process.env.PATH ?? "").split(platform() === "win32" ? ";" : ":").filter(Boolean)) {
    if (existsSync(join(dir, exe))) { claudeBin = `${join(dir, exe)} (PATH)`; break; }
  }
}
// Since the API engine, the binary is one of two ways to run drawing → 3D,
// not the only one: with an ANTHROPIC_API_KEY the engine runs over the API and
// needs no binary, no login and no shell. So a missing CLI is only a failure
// when there is no key either.
if (claudeBin) {
  ok("Claude Code CLI found", claudeBin);
  if (/\.vscode[\\/]extensions/.test(claudeBin)) {
    warn("that is a VS Code extension copy",
         "a server has no VS Code. Harmless if ANTHROPIC_API_KEY is set (the API engine runs instead); otherwise install the CLI natively or set ARC_CLAUDE_BIN");
  }
} else if (isSet("ANTHROPIC_API_KEY")) {
  ok("no Claude Code CLI, and none needed", "ANTHROPIC_API_KEY is set — drawing → 3D runs on the API engine");
} else {
  bad("no engine available",
      "drawing → 3D needs either ANTHROPIC_API_KEY (the API engine) or an installed Claude Code CLI. Neither is present");
}

// ── 4. Is it answering? ──────────────────────────────────────────────────────
const port = envVars.get("PORT") ?? process.env.PORT ?? "4001";
const targets = [["localhost", `http://127.0.0.1:${port}`]];
if (PUBLIC_URL) targets.push(["public URL (through your proxy)", PUBLIC_URL]);

for (const [label, base] of targets) {
  head(`HTTP — ${label}`);
  let health;
  try {
    const r = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(10000) });
    health = await r.json().catch(() => null);
    r.ok ? ok("GET /api/health", JSON.stringify(health)) : bad(`GET /api/health returned ${r.status}`);
    // Reachable is not the same as right. A server answering on a provider that
    // cannot see an image returns 200 to a drawing request and builds geometry
    // invented from the text — the most damaging fault this app can have, and
    // the one /api/health alone reports as healthy.
    const prov = health?.provider;
    if (prov && prov !== "anthropic") {
      if (prov === "local" || prov === "mock") {
        warn(`provider is "${prov}"`, "a keyless offline provider — fine for a demo of canned shapes, not for drawings");
      } else {
        bad(`provider is "${prov}", not anthropic`,
            "it cannot see an uploaded drawing. Set ANTHROPIC_API_KEY and LLM_PROVIDER=anthropic, and remove the other provider's key — it is checked first");
      }
    }
  } catch (e) {
    bad("GET /api/health unreachable", e.message);
    if (label === "localhost") console.log(`          the server is not running: cd reverse-cad/backend && npm start`);
    continue;
  }

  // The page must come from the SAME origin as the API, or the relative
  // EventSource("/api/preview/stream") in the app hits the wrong host.
  try {
    const r = await fetch(`${base}/`, { signal: AbortSignal.timeout(10000) });
    const ct = r.headers.get("content-type") ?? "";
    const html = await r.text();
    const title = (html.match(/<title>([^<]*)<\/title>/) ?? [, "(none)"])[1];
    ct.includes("text/html")
      ? ok("GET /", `${r.status}, title "${title}"`)
      : bad("GET / did not return HTML", ct);
    const asset = (html.match(/src="([^"]*assets\/index[^"]*)"/) ?? [])[1];
    if (asset) {
      const a = await fetch(new URL(asset, base + "/"), { signal: AbortSignal.timeout(10000) });
      a.ok && (a.headers.get("content-type") ?? "").includes("javascript")
        ? ok("the JS bundle loads", `${a.status} ${a.headers.get("content-type")}`)
        : bad("the JS bundle does NOT load", `${a.status} ${a.headers.get("content-type")} — the page will be blank`);
    }
  } catch (e) { bad("GET / failed", e.message); }

  // An unknown /api path must 404 as JSON. If it returns the page, the proxy
  // or a catch-all is swallowing /api and SSE can never work.
  try {
    const r = await fetch(`${base}/api/__nope__`, { signal: AbortSignal.timeout(10000) });
    const ct = r.headers.get("content-type") ?? "";
    ct.includes("text/html")
      ? bad("an unknown /api path returns the HTML page",
          "real endpoints answer, so /api does reach the backend: either the build predates the JSON-404 guard (e83b4b1 — redeploy), or the proxy falls back to index.html for paths it does not find (check try_files on this location)")
      : ok("unknown /api path 404s correctly", `${r.status} ${ct}`);
  } catch (e) { warn("could not probe /api/__nope__", e.message); }

  // SSE — the one that breaks deployments.
  try {
    const t0 = Date.now();
    // Ended by aborting the request, not by reader.cancel(): on Windows the
    // cancel races process teardown and libuv asserts at exit, turning a clean
    // run into exit 127 — which any CI step would read as a failure.
    const sseAbort = new AbortController();
    const sseTimer = setTimeout(() => sseAbort.abort(), 20000);
    const r = await fetch(`${base}/api/preview/stream`, {
      headers: { accept: "text/event-stream" },
      signal: sseAbort.signal,
    });
    const ct = r.headers.get("content-type") ?? "";
    const accel = r.headers.get("x-accel-buffering");
    if (!ct.includes("text/event-stream")) {
      bad("SSE did not return an event-stream", `${r.status} ${ct}` +
        (ct.includes("text/html") ? " — the page and the API are on DIFFERENT ORIGINS, or /api is not proxied" : ""));
    } else {
      ok("SSE content-type", ct);
      accel === "no" ? ok("x-accel-buffering: no survived the proxy")
                     : warn("x-accel-buffering header missing at the client", "a proxy stripped it — nginx may still buffer");
      const reader = r.body.getReader();
      const first = await Promise.race([
        reader.read(),
        new Promise((res) => setTimeout(() => res(null), 8000)),
      ]);
      if (!first) {
        bad("no bytes in 8s", "the stream is being BUFFERED — set proxy_buffering off (and proxy_cache off)");
      } else {
        const text = new TextDecoder().decode(first.value);
        ok(`first bytes after ${Date.now() - t0}ms`, JSON.stringify(text.slice(0, 40)));
      }
    }
    clearTimeout(sseTimer);
    sseAbort.abort();
  } catch (e) { if (e.name !== "AbortError") bad("SSE probe failed", e.message); }

  // The engine's own view of whether it can authenticate.
  try {
    const r = await fetch(`${base}/api/worker/status`, { signal: AbortSignal.timeout(10000) });
    const w = await r.json();
    const line = `enabled=${w.enabled} auth=${w.auth} busy=${w.busy} pending=${w.pending}` +
                 (w.reason ? ` reason="${w.reason}"` : "");
    w.enabled ? ok("drawing → 3D engine", line) : bad("drawing → 3D engine is NOT active", line);
    // Only a problem where the CLI is what runs jobs. With a key present the
    // engine uses the API transport and never spawns this binary, so flagging
    // it as a failure would send an operator chasing a path that is not used.
    if (w.bin && /\.vscode[\\/]extensions/.test(w.bin) && !isSet("ANTHROPIC_API_KEY")) {
      bad("the engine resolved a VS Code extension binary", "a server has no VS Code — set ARC_CLAUDE_BIN, or set ANTHROPIC_API_KEY to use the API engine");
    }
  } catch (e) { warn("could not read /api/worker/status", e.message); }
}

// ── Verdict ──────────────────────────────────────────────────────────────────
head("Verdict");
if (!fails && !warns) console.log("  Everything checked passed.");
else console.log(`  ${fails} failure(s), ${warns} warning(s) above. Each [FAIL] line names its own fix.`);
if (!PUBLIC_URL) {
  console.log("\n  Localhost only. Re-run with your public URL to test the proxy as a visitor sees it:");
  console.log("      node reverse-cad/scripts/deploy-doctor.mjs https://your-host.example.com");
}
// exitCode, not process.exit(): exiting while fetch's sockets are still closing
// trips a libuv assertion on Windows (UV_HANDLE_CLOSING, async.c:94) and the
// process dies with 127 — a clean report read as a crash. Setting the code and
// letting the event loop drain closes the sockets first.
process.exitCode = fails ? 1 : 0;
