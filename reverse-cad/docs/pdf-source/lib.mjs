// Shared by the two documents of this folder: colours, the diagram renderer, and the HTML -> PDF step.
//
//   node build.mjs [flow|how|all] [out dir]   writes BNC-ARC-How-It-Works.pdf and BNC-ARC-Flow-Charts.pdf
//   (the guide is built twice when its pagination changes: toc-pages.json holds the contents page numbers)
//
// A diagram is data: nodes at explicit centres, edges between them, optional dashed groups. Shapes are
// drawn in SVG; every text is an HTML box laid over its shape, so wrapping and centring are the browser's.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The app's own palette (frontend/src/styles.css, "NEMI LMM"), on white paper. */
export const C = {
  ink: "#1F2423", ink2: "#3D4543", mute: "#6F7773", line: "#C9D2CD", soft: "#F4F6F5",
  g900: "#05231A", g800: "#0B4A38", g700: "#0E7355", g500: "#10A37E", g300: "#7FC0AC", g050: "#DCEBE4",
  paper: "#ECE7D0", paperL: "#F7F3E3", paperD: "#B9AF86", teal: "#0A2426", white: "#FFFFFF",
};

const TONES = {
  white: { fill: C.white, stroke: C.ink2, text: C.ink },
  tint:  { fill: C.g050, stroke: C.g700, text: C.g900 },
  paper: { fill: C.paperL, stroke: C.paperD, text: C.ink },
  green: { fill: C.g800, stroke: C.g800, text: C.white },
  ink:   { fill: C.teal, stroke: C.teal, text: C.paper },
  soft:  { fill: C.soft, stroke: C.line, text: C.ink2 },
  stop:  { fill: C.white, stroke: C.ink2, text: C.ink, dash: "4 3" },
};

const DEFAULT_TONE = { term: "ink", proc: "white", dec: "paper", io: "soft", doc: "white", db: "soft", sub: "tint" };
const DEFAULT_SIZE = { term: [150, 34], proc: [170, 46], dec: [160, 76], io: [170, 44], doc: [160, 52], db: [130, 62], sub: [170, 46] };

const r1 = (n) => Math.round(n * 10) / 10;
let chartSeq = 0;

function anchor(n, side, off = 0) {
  const hw = n.w / 2, hh = n.h / 2;
  const skew = n.t === "io" ? 6 : 0;
  if (n.t === "dec" && off) {
    // a point ON the diamond's outline, `off` along from the corner of that side
    const a = Math.abs(off);
    switch (side) {
      case "t": return [n.x + off, n.y - hh + (a * hh) / hw];
      case "b": return [n.x + off, n.y + hh - (a * hh) / hw];
      case "l": return [n.x - hw + (a * hw) / hh, n.y + off];
      default:  return [n.x + hw - (a * hw) / hh, n.y + off];
    }
  }
  switch (side) {
    case "t": return [n.x + off, n.y - hh];
    case "b": return [n.x + off, n.y + hh];
    case "l": return [n.x - hw + skew, n.y + off];
    default:  return [n.x + hw - skew, n.y + off];
  }
}

function shapeSvg(n) {
  const tone = TONES[n.tone ?? DEFAULT_TONE[n.t]];
  const x0 = n.x - n.w / 2, y0 = n.y - n.h / 2, x1 = n.x + n.w / 2, y1 = n.y + n.h / 2;
  const st = `fill="${tone.fill}" stroke="${tone.stroke}" stroke-width="${n.t === "dec" ? 1.3 : 1.15}"${tone.dash ? ` stroke-dasharray="${tone.dash}"` : ""}`;
  switch (n.t) {
    case "term": return `<rect x="${x0}" y="${y0}" width="${n.w}" height="${n.h}" rx="${n.h / 2}" ${st}/>`;
    case "dec":  return `<polygon points="${n.x},${y0} ${x1},${n.y} ${n.x},${y1} ${x0},${n.y}" ${st}/>`;
    case "io":   return `<polygon points="${x0 + 12},${y0} ${x1},${y0} ${x1 - 12},${y1} ${x0},${y1}" ${st}/>`;
    case "doc":  return `<path d="M${x0} ${y0} H${x1} V${y1 - 5} Q${r1(n.x + n.w / 4)} ${y1 - 14} ${n.x} ${y1 - 5} T${x0} ${y1 - 5} Z" ${st}/>`;
    case "db":   return `<path d="M${x0} ${y0 + 7} A${n.w / 2} 7 0 0 1 ${x1} ${y0 + 7} V${y1 - 7} A${n.w / 2} 7 0 0 1 ${x0} ${y1 - 7} Z" ${st}/>` +
                        `<path d="M${x0} ${y0 + 7} A${n.w / 2} 7 0 0 0 ${x1} ${y0 + 7}" fill="none" stroke="${tone.stroke}" stroke-width="1.15"/>`;
    case "sub":  return `<rect x="${x0}" y="${y0}" width="${n.w}" height="${n.h}" ${st}/>` +
                        `<path d="M${x0 + 7} ${y0} V${y1} M${x1 - 7} ${y0} V${y1}" stroke="${tone.stroke}" stroke-width="1.15"/>`;
    default:     return `<rect x="${x0}" y="${y0}" width="${n.w}" height="${n.h}" ${st}/>`;
  }
}

function textBox(n) {
  const tone = TONES[n.tone ?? DEFAULT_TONE[n.t]];
  let x = n.x - n.w / 2, y = n.y - n.h / 2, w = n.w, h = n.h, pad = "2px 7px";
  if (n.t === "dec") { x += n.w * 0.17; w = n.w * 0.66; y += n.h * 0.14; h = n.h * 0.72; pad = "0"; }
  if (n.t === "io") pad = "2px 16px";
  if (n.t === "sub") pad = "2px 13px";
  if (n.t === "db") { y += 9; h -= 12; }
  if (n.t === "doc") { h -= 9; }
  if (n.t === "term") pad = "0 12px";
  // (a diamond's number sits beside its top corner, clear of the arrow that enters there)
  const badge = !n.badge ? "" : n.t === "dec"
    ? `<span class="fc-badge" style="left:${r1(n.x + 10)}px;top:${r1(n.y - n.h / 2 - 4)}px">${n.badge}</span>`
    : `<span class="fc-badge" style="left:${r1(n.x - n.w / 2 - 1)}px;top:${r1(n.y - n.h / 2 - 9)}px">${n.badge}</span>`;
  return `<div class="fc-n fc-${n.t}${n.align === "left" ? " fc-left" : ""}" style="left:${r1(x)}px;top:${r1(y)}px;width:${r1(w)}px;height:${r1(h)}px;padding:${pad};color:${tone.text}">` +
    `<div><div class="fc-l">${n.label}</div>${n.sub ? `<div class="fc-s"${tone.text === C.white || tone.text === C.paper ? ' style="color:inherit;opacity:.82"' : ""}>${n.sub}</div>` : ""}</div></div>${badge}`;
}

function sidesFor(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dy) >= Math.abs(dx) * 0.6 && Math.abs(dy) > 8) return dy > 0 ? ["b", "t"] : ["t", "b"];
  return dx > 0 ? ["r", "l"] : ["l", "r"];
}

function route(e, byId) {
  if (e.pts) return e.pts;
  const a = byId[e.from], b = byId[e.to];
  if (!a || !b) throw new Error(`edge ${e.from} -> ${e.to}: no such node`);
  const [dfs, dts] = sidesFor(a, b);
  const fs_ = e.fs ?? dfs, ts = e.ts ?? dts;
  const p0 = anchor(a, fs_, e.fo ?? 0), p1 = anchor(b, ts, e.to_ ?? 0);
  if (e.via) return [p0, ...e.via, p1];
  const vert = (s) => s === "t" || s === "b";
  if (vert(fs_) && vert(ts)) {
    if (Math.abs(p0[0] - p1[0]) < 0.6) return [p0, p1];
    const my = e.mid ?? (p0[1] + p1[1]) / 2;
    return [p0, [p0[0], my], [p1[0], my], p1];
  }
  if (!vert(fs_) && !vert(ts)) {
    if (Math.abs(p0[1] - p1[1]) < 0.6) return [p0, p1];
    const mx = e.mid ?? (p0[0] + p1[0]) / 2;
    return [p0, [mx, p0[1]], [mx, p1[1]], p1];
  }
  return vert(fs_) ? [p0, [p0[0], p1[1]], p1] : [p0, [p1[0], p0[1]], p1];
}

/**
 * One diagram.
 *   nodes:  { id, t: term|proc|dec|io|doc|db|sub, x, y, w?, h?, label, sub?, tone?, badge?, align? }   (x, y = centre)
 *   edges:  { from, to, fs?, ts?, fo?, to_?, label?, via?, mid?, pts?, dash?, both?, lx?, ly?, la? }
 *   groups: { x, y, w, h, label, tone? }                                                              (x, y = top left)
 *   notes:  { x, y, w, html }                                                                           (free text)
 */
export function chart({ w, h, nodes, edges = [], groups = [], notes = [] }) {
  const id = `fc${++chartSeq}`;
  const byId = {};
  for (const n of nodes) {
    const [dw, dh] = DEFAULT_SIZE[n.t] ?? DEFAULT_SIZE.proc;
    n.w ??= dw; n.h ??= dh;
    if (byId[n.id]) throw new Error(`node id used twice: ${n.id}`);
    byId[n.id] = n;
    if (n.x - n.w / 2 < 0 || n.x + n.w / 2 > w || n.y - n.h / 2 < 0 || n.y + n.h / 2 > h) throw new Error(`node ${n.id} lies outside the ${w} x ${h} canvas`);
  }
  let svg = `<svg class="fc-svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><defs>` +
    `<marker id="${id}a" markerWidth="9" markerHeight="8" refX="8.2" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0.6 L8.6 4 L0 7.4 Z" fill="${C.ink2}"/></marker>` +
    `<marker id="${id}b" markerWidth="9" markerHeight="8" refX="0.8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M8.6 0.6 L0 4 L8.6 7.4 Z" fill="${C.ink2}"/></marker></defs>`;
  let html = "";
  for (const g of groups) {
    const tint = g.tone === "tint";
    svg += `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" fill="${tint ? "#F3F8F6" : g.tone === "paper" ? "#FBF9F0" : "#FAFBFA"}" stroke="${tint ? C.g300 : C.line}" stroke-width="1" stroke-dasharray="5 3"/>`;
    html += `<div class="fc-g" style="left:${g.x + 8}px;top:${g.labelPos === "b" ? g.y + g.h - 15 : g.y + 5}px;max-width:${g.w - 16}px${tint ? `;color:${C.g700}` : ""}">${g.label}</div>`;
  }
  for (const e of edges) {
    const pts = route(e, byId);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${r1(p[0])} ${r1(p[1])}`).join(" ");
    svg += `<path d="${d}" fill="none" stroke="${C.ink2}" stroke-width="1.15"${e.dash ? ' stroke-dasharray="4 3"' : ""} marker-end="url(#${id}a)"${e.both ? ` marker-start="url(#${id}b)"` : ""}/>`;
    if (e.label) {
      // near the start of the edge, beside its first segment (or where lx / ly say)
      const [a, b] = [pts[0], pts[1]];
      const horiz = Math.abs(b[1] - a[1]) < 0.6;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = Math.min(e.la ?? 14, len / 2) / (len || 1);
      let x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      let tr = horiz ? "translate(-50%, -112%)" : "translate(5px, -50%)";
      if (horiz) x = a[0] + (b[0] - a[0]) * (e.lt ?? 0.5); else y = a[1] + (b[1] - a[1]) * (e.lt ?? t);
      if (e.lside === "l") tr = "translate(calc(-100% - 5px), -50%)";
      if (e.lside === "b") tr = "translate(-50%, 12%)";
      if (e.lx !== undefined) { x = e.lx; y = e.ly; tr = "translate(-50%, -50%)"; }
      html += `<div class="fc-e" style="left:${r1(x)}px;top:${r1(y)}px;transform:${tr}">${e.label}</div>`;
    }
  }
  for (const n of nodes) { svg += shapeSvg(n); html += textBox(n); }
  for (const t of notes) html += `<div class="fc-note" style="left:${t.x}px;top:${t.y}px;width:${t.w}px">${t.html}</div>`;
  return `<div class="fc" style="width:${w}px;height:${h}px">${svg}</svg>${html}</div>`;
}

/** The styles a page needs to show chart() output. */
export const CHART_CSS = `
.fc{position:relative;margin:0 auto;font-family:"IBM Plex Sans","Segoe UI",sans-serif}
.fc-svg{position:absolute;left:0;top:0;display:block}
.fc-n{position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.22}
.fc-n.fc-left{justify-content:flex-start;text-align:left}
.fc-l{font-size:9.4px;font-weight:600;letter-spacing:.05px}
.fc-s{font-size:8.1px;font-weight:400;color:${C.ink2};margin-top:1.5px;line-height:1.24}
.fc-dec .fc-l{font-size:9px}
.fc-term .fc-l{font-family:"Space Grotesk","Segoe UI",sans-serif;font-size:9.6px;letter-spacing:.2px}
.fc-n code,.fc-note code,.fc-e code{font-family:"IBM Plex Mono",Consolas,monospace;font-size:.93em}
.fc-e{position:absolute;font-size:8px;font-weight:500;color:${C.g800};background:#fff;padding:0 3px;white-space:nowrap;line-height:1.25}
.fc-g{position:absolute;font-family:"IBM Plex Mono",Consolas,monospace;font-size:7.6px;font-weight:600;letter-spacing:.7px;text-transform:uppercase;color:${C.mute}}
.fc-badge{position:absolute;font-family:"IBM Plex Mono",Consolas,monospace;font-size:7.6px;font-weight:600;background:${C.g800};color:#fff;padding:1px 5px 1.5px;line-height:1.2;letter-spacing:.3px}
.fc-note{position:absolute;font-size:8.2px;line-height:1.35;color:${C.ink2}}
.fc-note b{color:${C.ink}}
`;

/** Print an HTML file to PDF with headless Edge: backgrounds on, the CSS page size, fonts loaded first. */
export async function htmlToPdf(htmlFile, pdfFile, { port = 9347 } = {}) {
  const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
  if (!edge) throw new Error("Microsoft Edge was not found");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "arc-pdf-"));
  spawn(edge, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let target = null;
  for (let i = 0; i < 40 && !target; i++) {
    await sleep(400);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* not up yet */ }
  }
  if (!target) throw new Error("Edge did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let seq = 0;
  const waiting = new Map();
  ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; waiting.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  try {
    await send("Page.enable");
    await send("Page.navigate", { url: pathToFileURL(htmlFile).href });
    for (let i = 0; i < 60; i++) {
      await sleep(300);
      const r = await send("Runtime.evaluate", { expression: "document.readyState === 'complete' ? document.fonts.ready.then(() => document.fonts.size) : 0", awaitPromise: true, returnByValue: true });
      if (r.result?.result?.value) break;
    }
    await sleep(500);
    const r = await send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false, generateTaggedPDF: true });
    if (!r.result?.data) throw new Error("printToPDF failed: " + JSON.stringify(r.error ?? r).slice(0, 300));
    fs.writeFileSync(pdfFile, Buffer.from(r.result.data, "base64"));
  } finally {
    ws.close();
    try {
      const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      const b = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((res) => b.addEventListener("open", res, { once: true }));
      b.send(JSON.stringify({ id: 1, method: "Browser.close" }));
      await sleep(1200);
    } catch { /* gone */ }
  }
  return fs.statSync(pdfFile).size;
}
