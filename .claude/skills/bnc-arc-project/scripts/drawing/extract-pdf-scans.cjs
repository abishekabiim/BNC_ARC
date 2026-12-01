// node extract-pdf-scans.cjs <drawing.pdf> <out dir>  ->  page1.jpg, page2.jpg ... (each /DCTDecode image stream as-is)
// A scanned drawing PDF keeps every page as one JPEG at the scanner's resolution (often 3x the 1600 px upload).
const fs = require("fs"), path = require("path");
const [pdf, out] = process.argv.slice(2);
const b = fs.readFileSync(pdf), s = b.toString("latin1");
fs.mkdirSync(out, { recursive: true });
let i = 0, n = 0;
while ((i = s.indexOf("/Subtype/Image", i)) >= 0) {
  const st = s.lastIndexOf("<<", i);
  const dict = s.slice(st, i + 400);
  const len = +(/\/Length (\d+)/.exec(dict) || [])[1];
  let p = s.indexOf("stream", i) + 6; if (s[p] === "\r") p++; if (s[p] === "\n") p++;
  const ext = /DCTDecode/.test(dict) ? "jpg" : "bin";
  n++; fs.writeFileSync(path.join(out, `page${n}.${ext}`), b.subarray(p, p + len));
  console.log(`page${n}.${ext}`, len, (/\/Width (\d+)/.exec(dict) || [])[1], "x", (/\/Height (\d+)/.exec(dict) || [])[1]);
  i = p + len;
}
if (!n) console.log("no image streams (a vector PDF? read its text / paths instead)");
