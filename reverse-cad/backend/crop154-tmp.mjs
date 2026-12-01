import sharp from 'sharp';
const src = process.argv[2];
const jobs = JSON.parse(process.argv[3]);
for (const j of jobs) {
  await sharp(src).extract({ left: j[1], top: j[2], width: j[3], height: j[4] })
    .resize(Math.round(j[3] * j[5]), Math.round(j[4] * j[5]), { kernel: 'lanczos3' })
    .toFile(j[0]);
}
