// node probe.cjs <img> <cmd...>   cmds: row y x0 x1 | col x y0 y1 | ray cx cy angDeg r0 r1   (dark runs, threshold T env, default 160)
const sharp = require("C:/Users/dsk01/Desktop/abi/backup/04-09-2026/BNC_ARC/reverse-cad/backend/node_modules/sharp");
const [img, ...rest] = process.argv.slice(2);
const T = +(process.env.T || 160);
(async () => {
  const { data, info } = await sharp(img).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const px = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 255 : data[Math.round(y) * W + Math.round(x)];
  const runs = (pts) => { const out = []; let s = -1; for (let i = 0; i <= pts.length; i++) { const d = i < pts.length && px(pts[i][0], pts[i][1]) < T; if (d && s < 0) s = i; if (!d && s >= 0) { out.push((s + i - 1) / 2); s = -1; } } return out; };
  const cmds = rest.join(" ").split(";").map(s => s.trim().split(/\s+/)).filter(a => a[0]);
  for (const [c, ...a] of cmds) {
    const n = a.map(Number); let pts = [], lab = "";
    if (c === "row") { for (let x = n[1]; x <= n[2]; x++) pts.push([x, n[0]]); lab = `row y=${n[0]}: x=`; const r = runs(pts).map(v => (n[1] + v).toFixed(1)); console.log(lab + r.join(" ")); }
    else if (c === "col") { for (let y = n[1]; y <= n[2]; y++) pts.push([n[0], y]); const r = runs(pts).map(v => (n[1] + v).toFixed(1)); console.log(`col x=${n[0]}: y=` + r.join(" ")); }
    else if (c === "ray") { const [cx, cy, ang, r0, r1] = n; const t = ang * Math.PI / 180; for (let r = r0; r <= r1; r += 0.5) pts.push([cx + r * Math.sin(t), cy - r * Math.cos(t)]); const r = runs(pts).map(v => (r0 + v * 0.5).toFixed(1)); console.log(`ray ${ang}deg from (${cx},${cy}): r=` + r.join(" ")); }
  }
})();
