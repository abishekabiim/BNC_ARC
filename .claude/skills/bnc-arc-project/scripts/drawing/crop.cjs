// node crop.cjs <page.jpg> <x> <y> <w> <h> <out.png> [maxW] [rot]   (coords in full-res px)
const path = require("path");
const sharp = require(path.resolve("C:/Users/dsk01/Desktop/abi/backup/04-09-2026/BNC_ARC/reverse-cad/backend/node_modules/sharp"));
const [src, x, y, w, h, out, maxW, rot] = process.argv.slice(2);
(async () => {
  let im = sharp(src);
  if (rot) im = sharp(await im.rotate(+rot).toBuffer());
  im = im.extract({ left: +x, top: +y, width: +w, height: +h });
  const mw = +(maxW || 1800);
  if (+w > mw) im = im.resize({ width: mw });
  await im.png().toFile(out);
  console.log(out);
})();
