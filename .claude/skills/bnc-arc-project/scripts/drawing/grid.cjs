// node grid.cjs <img> <axisX> <axisY> <pxPerMm> <x0mm> <y0mm> <wmm> <hmm> <out> [zoom] [circles: "cx,cy,r;..." in mm]
// mm frame: +x right, +y UP, origin = axis. Draws 10 mm grid, 50 mm labels, optional circles.
const sharp = require("C:/Users/dsk01/Desktop/abi/backup/04-09-2026/BNC_ARC/reverse-cad/backend/node_modules/sharp");
const [img, ax, ay, s, x0, y0, w, h, out, zoomA, circ] = process.argv.slice(2);
const AX = +ax, AY = +ay, S = +s, X0 = +x0, Y0 = +y0, W = +w, H = +h, Z = +(zoomA || 3);
(async () => {
  const left = Math.round(AX + X0 * S), top = Math.round(AY - (Y0 + H) * S);
  const pw = Math.round(W * S), ph = Math.round(H * S);
  const base = await sharp(img).extract({ left, top, width: pw, height: ph }).greyscale().linear(1.4, -50).resize({ width: Math.round(pw * Z), height: Math.round(ph * Z), fit: "fill", kernel: "cubic" }).toBuffer();
  const OW = Math.round(pw * Z), OH = Math.round(ph * Z);
  const X = mx => (AX + mx * S - left) * Z, Y = my => (AY - my * S - top) * Z;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH}">`;
  for (let mx = Math.ceil(X0 / 10) * 10; mx <= X0 + W; mx += 10) { const big = mx % 50 === 0; svg += `<line x1="${X(mx)}" y1="0" x2="${X(mx)}" y2="${OH}" stroke="${big ? "#e00" : "#f99"}" stroke-width="${big ? 1.2 : 0.6}" opacity="0.7"/>`; if (big) svg += `<text x="${X(mx) + 3}" y="14" font-size="14" fill="#c00">${mx}</text>`; }
  for (let my = Math.ceil(Y0 / 10) * 10; my <= Y0 + H; my += 10) { const big = my % 50 === 0; svg += `<line x1="0" y1="${Y(my)}" x2="${OW}" y2="${Y(my)}" stroke="${big ? "#00c" : "#99f"}" stroke-width="${big ? 1.2 : 0.6}" opacity="0.7"/>`; if (big) svg += `<text x="3" y="${Y(my) - 3}" font-size="14" fill="#00a">${my}</text>`; }
  for (const c of (circ || "").split(";").filter(Boolean)) { const [cx, cy, r, col] = c.split(","); svg += `<circle cx="${X(+cx)}" cy="${Y(+cy)}" r="${+r * S * Z}" fill="none" stroke="${col || "#0a0"}" stroke-width="1.5" opacity="0.8"/>`; }
  svg += `</svg>`;
  await sharp(base).composite([{ input: Buffer.from(svg) }]).png().toFile(out);
  console.log(out, OW, OH);
})();
