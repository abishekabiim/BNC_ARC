import { createRequire } from 'module';
const sharp = createRequire('C:/Users/dsk01/Desktop/abi/backup/04-09-2026/BNC_ARC/reverse-cad/backend/package.json')('sharp');
const src = 'C:/Users/dsk01/AppData/Local/Temp/bnc-arc-mcp-uploads/req-1794817737400-1x6imo-p1.jpg';
const jobs = [
  ['c134d.png', 1090, 160, 230, 120, 3.5],
  ['c134e.png', 1100, 580, 220, 120, 3.5],
  ['c134f.png', 230, 185, 220, 110, 3.5],
];
for (const [out, l, t, w, h, s] of jobs) {
  await sharp(src).extract({ left: l, top: t, width: w, height: h }).resize(Math.round(w * s)).toFile('C:/Users/dsk01/AppData/Local/Temp/bnc-arc-mcp-uploads/' + out);
}
console.log('ok');
