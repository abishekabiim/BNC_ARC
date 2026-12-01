// usage: node app_check.mjs <out dir> [model.dsl | -] [steps...]
//
// Opens the running BNC ARC app (default http://localhost:5174) in a HEADLESS Edge page of its own and lets a
// session look at it and click it - without disturbing the owner's tab:
//   - the page's live stream is a stand-in: a model shown here reaches no other tab, and nothing is filed in the
//     part library (a real POST /api/preview reaches EVERY open tab, and for image requests saves into the library);
//   - POST /api/mcp-requests/cancel is answered locally: loading the app normally calls it ("the browser was
//     refreshed") and that ABANDONS whatever the ARC engine is building, for the owner's tab too;
//   - requestAnimationFrame is slowed (the 3D view otherwise renders in software on every core at 60 fps and the
//     page's own kernel work starves);
//   - downloads (Blob URLs: PDF, STEP, FCStd, CSV) are caught so `save:` can write them out.
// A model given as <model.dsl> is shown as if the engine had pushed it, and the script waits for it to build.
//
// steps (run in order):
//   shot:<name>        picture of the 3D viewport          whole:<name>      picture of the whole window
//   style:<edges|solid|wireframe>   top bar ▸ Display     menu:<name>       picture with the Display menu open
//   click:<css>        click an element                    text:<label>      click the button whose text starts so
//   zoom:<n>[,fx,fy]   mouse-wheel n clicks (+ in) at a fraction of the viewport (default its middle)
//   orbit:<dx>,<dy>    drag the view by pixels             wait:<seconds>
//   pick:<fx>,<fy>     a mouse click on the 3D view at a fraction of it (0.5,0.5 = its middle)
//   push:<file.json>   show {dsl, report?, target?} as the engine would push it (for checking the Report)
//   eval:<js>          run JavaScript in the page and print the result (async allowed)
//   save:<file>        write the next download to <out dir>/<file>
//   reload             load the page again (same profile: localStorage kept) and show the model again
//
// env: ARC_APP_URL (default http://localhost:5174), EDGE_PATH (default the usual Windows install path),
//      CDP_PORT (default 9351).
// Example (one line; quote arguments with [ ] in them): node app_check.mjs out part.dsl style:edges zoom:4
//   shot:edges "click:[data-role=report-button]" "click:[data-role=report-pdf]" save:report.pdf
// Needs Node 22+ (global WebSocket).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [outDir, dslArg, ...steps] = process.argv.slice(2);
if (!outDir) { console.log("usage: node app_check.mjs <out dir> [model.dsl | -] [steps...]"); process.exit(2); }
const dslFile = dslArg && dslArg !== "-" ? dslArg : null;
fs.mkdirSync(outDir, { recursive: true });
const APP = process.env.ARC_APP_URL ?? "http://localhost:5174/";
const EDGE = process.env.EDGE_PATH ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const port = Number(process.env.CDP_PORT ?? 9351);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "arc-ui-"));
spawn(EDGE, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target = null;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(500);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* not up yet */ }
}
if (!target) { console.log(`Edge did not start (EDGE_PATH=${EDGE})`); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0;
const waiting = new Map();
const logs = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") logs.push("EXCEPTION " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 400));
  if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning")) {
    logs.push(m.params.type.toUpperCase() + " " + m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 600));
  }
});
const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; waiting.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "evaluate failed");
  return r.result?.result?.value;
};
const until = async (what, expression, seconds) => {
  const t0 = Date.now();
  for (;;) {
    if (await js(expression)) return;
    if (Date.now() - t0 > seconds * 1000) throw new Error(`timed out after ${seconds} s waiting for ${what}`);
    await sleep(1000);
  }
};

await send("Page.enable"); await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `
  (() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => setTimeout(() => raf(cb), 400);
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/api/mcp-requests/cancel")) return Promise.resolve(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
      return real(input, init);
    };
    window.__files = [];
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      if (blob instanceof Blob) blob.arrayBuffer().then((buf) => {
        const bytes = new Uint8Array(buf); let str = "";
        for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        window.__files.push({ type: blob.type, size: blob.size, b64: btoa(str) });
      });
      return make(blob);
    };
    window.__streams = [];
    window.EventSource = class { constructor(url) { this.url = url; this.onmessage = null; this.onerror = null; window.__streams.push(this); } close() {} };
  })();` });

const t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  ${s}`);
// (the overlay text is CSS-uppercased, and innerText returns it uppercased)
const building = `/building geometry/i.test(document.body.innerText)`;
const toast = `(document.querySelector(".toast-error")?.innerText ?? "").replace(/\\s+/g, " ").trim()`;
const canvasBox = `(() => { const c = document.querySelector("canvas"); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`;
const shot = async (name, whole = false) => {
  await sleep(1500);                                  // two slowed frames
  const clip = whole ? null : await js(canvasBox);
  const r = await send("Page.captureScreenshot", clip ? { format: "png", clip: { ...clip, scale: 1 } } : { format: "png" });
  fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(r.result.data, "base64"));
  say(`picture ${name}.png`);
};
const load = async () => {
  await send("Page.navigate", { url: APP });
  await until("the geometry kernel", `(() => { const b = [...document.querySelectorAll(".topbar-right button.tb-btn")].find((x) => x.title.startsWith("Upload a STEP")); return b && !b.disabled; })()`, 150);
  await until("the preview stream", `window.__streams.some((s) => s.url.includes("/api/preview/stream") && s.onmessage)`, 20);
  if (dslFile) {
    const dsl = fs.readFileSync(dslFile, "utf8");
    await js(`(() => { const s = window.__streams.find((x) => x.url.includes("/api/preview/stream")); s.onmessage({ data: JSON.stringify({ type: "preview", dsl: ${JSON.stringify(dsl)} }) }); return true; })()`);
    await until("the build to start", building, 40).catch(() => {});
    await until("the build to finish", `!(${building})`, 600);
    await sleep(2500);
  }
  say(`page ready${dslFile ? ", model on screen" : ""}. status line: ${(await js(toast)) || "(none)"}`);
};

try {
  await load();
  for (const step of steps) {
    const [what, ...rest] = step.split(":");
    const arg = rest.join(":");
    if (what === "style") {
      await js(`document.querySelector('[data-role=display-button]').click()`);
      await sleep(500);                               // (a scripted click does not update React synchronously)
      const ok = await js(`(() => { const it = document.querySelector('[data-role=display-${arg}]'); if (it) it.click(); return !!it; })()`);
      await sleep(1200);
      say(`Display > ${arg}: ${ok ? "chosen" : "NOT FOUND"}`);
    } else if (what === "menu") {
      await js(`document.querySelector('[data-role=display-button]').click()`);
      await sleep(600);
      await shot(arg || "menu", true);
      await js(`document.querySelector('[data-role=display-button]').click()`);
    } else if (what === "shot") {
      await shot(arg || "viewport");
    } else if (what === "whole") {
      await shot(arg || "window", true);
    } else if (what === "zoom") {
      const b = await js(canvasBox);
      const [n, fx, fy] = arg.split(",").map(Number);
      const x = b.x + b.width * (fx || 0.5), y = b.y + b.height * (fy || 0.5);
      for (let i = 0; i < Math.abs(n); i++) {
        await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: n > 0 ? -120 : 120 });
        await sleep(120);
      }
      await sleep(1500);
    } else if (what === "orbit") {
      const b = await js(canvasBox);
      const [dx, dy] = arg.split(",").map(Number);
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
      for (let i = 1; i <= 8; i++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + dx * i / 8, y: y + dy * i / 8, button: "left", buttons: 1 }); await sleep(60); }
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + dx, y: y + dy, button: "left", clickCount: 1 });
      await sleep(1500);
    } else if (what === "push") {
      // a stored part as the engine would push it: a JSON file {dsl, report?, target?} — the report and the
      // target are what the Report window compares; the model reaches only this page
      const p = JSON.parse(fs.readFileSync(arg, "utf8"));
      const preview = JSON.stringify({ type: "preview", dsl: p.dsl, ...(p.report ? { report: p.report } : {}) });
      const tgt = p.target ? JSON.stringify({ type: "target", target: p.target }) : null;
      await js(`(() => { const s = window.__streams.find((x) => x.url.includes("/api/preview/stream")); s.onmessage({ data: ${JSON.stringify(preview)} }); return true; })()`);
      await until("the build to start", building, 40).catch(() => {});
      await until("the build to finish", `!(${building})`, 600);
      if (tgt) await js(`(() => { const s = window.__streams.find((x) => x.url.includes("/api/preview/stream")); s.onmessage({ data: ${JSON.stringify(tgt)} }); return true; })()`);
      await sleep(2500);
      say(`pushed ${path.basename(arg)} to this page${p.report ? " with its report" : ""}${tgt ? " and target" : ""}`);
    } else if (what === "pick") {
      // a real mouse click on the 3D view (a face, a part), at a fraction of the viewport
      const b = await js(canvasBox);
      const [fx, fy] = arg.split(",").map(Number);
      const x = b.x + b.width * fx, y = b.y + b.height * fy;
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await sleep(200);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await sleep(60);
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
      say(`pick at ${fx},${fy} of the view`);
      await sleep(1000);
    } else if (what === "wait") {
      await sleep(Number(arg) * 1000);
    } else if (what === "click") {
      say(`click ${arg}: ${await js(`(() => { const it = document.querySelector(${JSON.stringify(arg)}); if (it) it.click(); return !!it; })()`)}`);
      await sleep(800);
    } else if (what === "text") {
      say(`click "${arg}": ${await js(`(() => { const it = [...document.querySelectorAll("button, [role=menuitem]")].find((x) => x.innerText.trim().toLowerCase().startsWith(${JSON.stringify(arg.toLowerCase())})); if (it) it.click(); return !!it; })()`)}`);
      await sleep(800);
    } else if (what === "eval") {
      say(`eval: ${JSON.stringify(await js(arg))}`);
    } else if (what === "save") {
      const start = Date.now();
      let f = null;
      while (!f && Date.now() - start < 180000) { f = await js("window.__files.length ? window.__files.pop() : null"); if (!f) await sleep(1000); }
      if (f) { fs.writeFileSync(path.join(outDir, arg), Buffer.from(f.b64, "base64")); say(`saved ${arg}: ${f.size} bytes (${f.type})`); }
      else say("nothing was downloaded within 3 min");
    } else if (what === "reload") {
      await load();
    } else {
      say(`unknown step "${step}"`);
    }
  }
} catch (e) {
  say("FAILED: " + e.message + " | status line: " + await js(toast).catch(() => "?"));
  try { await shot("failed", true); } catch { /* no page */ }
}
console.log(logs.length ? "page messages:\n  " + [...new Set(logs)].slice(0, 12).join("\n  ") : "page messages: none");
ws.close();
try {
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const b = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => b.addEventListener("open", r, { once: true }));
  b.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  await sleep(1500);
} catch { /* gone */ }
process.exit(0);
