// node proof-pages.mjs <file.html> <out dir> [pages e.g. 3,7,9]  ->  p01.png … one picture per fixed page
// (.cover / .pg), taken in print media by headless Edge — for proofreading a document by eye.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [htmlFile, outDir, only] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const want = only ? new Set(only.split(",").map(Number)) : null;
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
const port = 9349;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "arc-proof-"));
spawn(edge, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1200,900", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target = null;
for (let i = 0; i < 40 && !target; i++) { await sleep(400); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* not up */ } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0; const waiting = new Map();
ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; waiting.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const js = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send("Page.enable");
await send("Emulation.setEmulatedMedia", { media: "print" });
await send("Page.navigate", { url: pathToFileURL(path.resolve(htmlFile)).href });
for (let i = 0; i < 60; i++) { await sleep(300); if (await js("document.readyState === 'complete' ? document.fonts.ready.then(() => 1) : 0")) break; }
await sleep(800);
const boxes = await js(`[...document.querySelectorAll(".cover, .pg")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, over: e.scrollHeight > e.clientHeight + 2 || [...e.querySelectorAll(".bd")].some((b) => b.scrollHeight > b.clientHeight + 2) }; })`);
console.log("pages", boxes.length);
for (const [i, b] of boxes.entries()) {
  // which pages overflow their fixed box (content would be cut off in the PDF)
  if (b.over) console.log(`page ${i + 1}: content overflows`);
  if (want && !want.has(i + 1)) continue;
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1.25 } });
  fs.writeFileSync(path.join(outDir, `p${String(i + 1).padStart(2, "0")}.png`), Buffer.from(r.result.data, "base64"));
}
const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const b = new WebSocket(v.webSocketDebuggerUrl);
await new Promise((res) => b.addEventListener("open", res, { once: true }));
b.send(JSON.stringify({ id: 1, method: "Browser.close" }));
await sleep(800);
process.exitCode = 0;
