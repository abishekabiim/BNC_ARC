// node build.mjs [flow|how|all] [out dir]   ->  the PDFs (default out dir: C:/Users/dsk01/Desktop/abi)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { htmlToPdf } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const what = process.argv[2] ?? "all";
const out = process.argv[3] ?? "C:/Users/dsk01/Desktop/abi";
const date = "12 October 2026";

if (what === "flow" || what === "all") {
  const { flowChartsHtml } = await import("./flow-charts.mjs");
  const html = path.join(here, "flow-charts.html");
  fs.writeFileSync(html, flowChartsHtml({ date }));
  const pdf = path.join(out, "BNC-ARC-Flow-Charts.pdf");
  console.log(pdf, await htmlToPdf(html, pdf), "bytes");
}
if (what === "how" || what === "all") {
  const { howItWorksHtml } = await import("./how-it-works.mjs");
  const html = path.join(here, "how-it-works.html");
  fs.writeFileSync(html, howItWorksHtml({ date }));
  const pdf = path.join(out, "BNC-ARC-How-It-Works.pdf");
  console.log(pdf, await htmlToPdf(html, pdf), "bytes");
}
if (what === "webinar") {
  const { webinarHtml } = await import("./webinar.mjs");
  const html = path.join(here, "webinar.html");
  fs.writeFileSync(html, webinarHtml({ date: "12 November 2026" }));
  const pdf = path.join(out, "ANVIL-DRAW-3D-Webinar-Guide.pdf");
  console.log(pdf, await htmlToPdf(html, pdf, { port: 9348 }), "bytes");
}
