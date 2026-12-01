// node unwrap.cjs <img> <cx> <cy> <pxPerMm> <r0> <r1> <out> [dTheta=0.25] [dr=0.1] [lines "136,142.5,..."] [theta0=0 theta1=360]
// theta: 0 at bottom of the view, counter-clockwise as seen (90 = right, 180 = top). Output: x = theta, y = r (r1 at top).
const sharp = require("C:/Users/dsk01/Desktop/abi/backup/04-09-2026/BNC_ARC/reverse-cad/backend/node_modules/sharp");
const [img, cx, cy, s, r0, r1, out, dTh, dR, lines, th0, th1] = process.argv.slice(2);
const CX = +cx, CY = +cy, S = +s, R0 = +r0, R1 = +r1, DT = +(dTh || 0.25), DR = +(dR || 0.1), T0 = +(th0 || 0), T1 = +(th1 || 360);
(async () => {
  const { data, info } = await sharp(img).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = Math.round((T1 - T0) / DT), H = Math.round((R1 - R0) / DR);
  const buf = Buffer.alloc(W * H * 3, 255);
  for (let i = 0; i < W; i++) { const t = (T0 + i * DT) * Math.PI / 180;
    for (let j = 0; j < H; j++) { const r = R1 - j * DR; const x = CX + r * S * Math.sin(t), y = CY + r * S * Math.cos(t);
      const xi = Math.round(x), yi = Math.round(y); let v = 255; if (xi >= 0 && yi >= 0 && xi < info.width && yi < info.height) v = data[yi * info.width + xi];
      v = Math.max(0, Math.min(255, (v - 60) * 1.5)); const k = (j * W + i) * 3; buf[k] = buf[k + 1] = buf[k + 2] = v; } }
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
  for (let t = Math.ceil(T0 / 10) * 10; t <= T1; t += 10) { const x = (t - T0) / DT; svg += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#f66" stroke-width="${t % 30 ? 0.5 : 1.2}"/><text x="${x + 2}" y="12" font-size="12" fill="#c00">${t}</text>`; }
  for (const r of (lines || "").split(",").filter(Boolean)) { const y = (R1 - +r) / DR; svg += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#36f" stroke-width="0.8" opacity="0.8"/><text x="2" y="${y - 2}" font-size="12" fill="#00c">${r}</text>`; }
  svg += `</svg>`;
  await sharp(buf, { raw: { width: W, height: H, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).png().toFile(out);
  console.log(out, W, H);
})();
