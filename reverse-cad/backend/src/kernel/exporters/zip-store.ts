/**
 * Minimal uncompressed (STORE method) ZIP writer for Node.js.
 * Produces a valid ZIP that FreeCAD, 7-Zip, etc. can read.
 * Ported from reverse-cad/frontend/src/lib/zip.ts — uses Node.js Buffer instead of DataView.
 */

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ buf[i]!) & 0xff]!;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string;
  data: Buffer;
}

export function createZipBuffer(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  const offsets: number[] = [];
  let localOffset = 0;

  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const size = data.length;

    // Local file header: 30 bytes + name length
    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);   // signature
    local.writeUInt16LE(20, 4);            // version needed
    local.writeUInt16LE(0, 6);             // flags
    local.writeUInt16LE(0, 8);             // compression: STORE
    local.writeUInt16LE(0, 10);            // mod time
    local.writeUInt16LE(0, 12);            // mod date
    local.writeUInt32LE(crc, 14);          // CRC-32
    local.writeUInt32LE(size, 18);         // compressed size
    local.writeUInt32LE(size, 22);         // uncompressed size
    local.writeUInt16LE(nameBytes.length, 26); // filename length
    local.writeUInt16LE(0, 28);            // extra field length
    nameBytes.copy(local, 30);

    offsets.push(localOffset);
    localParts.push(local, data);
    localOffset += local.length + size;

    // Central directory header: 46 bytes + name length
    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);  // signature
    central.writeUInt16LE(20, 4);          // version made by
    central.writeUInt16LE(20, 6);          // version needed
    central.writeUInt16LE(0, 8);           // flags
    central.writeUInt16LE(0, 10);          // compression
    central.writeUInt16LE(0, 12);          // mod time
    central.writeUInt16LE(0, 14);          // mod date
    central.writeUInt32LE(crc, 16);        // CRC-32
    central.writeUInt32LE(size, 20);       // compressed size
    central.writeUInt32LE(size, 24);       // uncompressed size
    central.writeUInt16LE(nameBytes.length, 28); // filename length
    central.writeUInt16LE(0, 30);          // extra field length
    central.writeUInt16LE(0, 32);          // comment length
    central.writeUInt16LE(0, 34);          // disk number start
    central.writeUInt16LE(0, 36);          // internal attributes
    central.writeUInt32LE(0, 38);          // external attributes
    central.writeUInt32LE(offsets[offsets.length - 1]!, 42); // local header offset
    nameBytes.copy(central, 46);
    centralParts.push(central);
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);

  // End of central directory record: 22 bytes
  const eoc = Buffer.alloc(22);
  eoc.writeUInt32LE(0x06054b50, 0);        // signature
  eoc.writeUInt16LE(0, 4);                 // disk number
  eoc.writeUInt16LE(0, 6);                 // disk with central dir
  eoc.writeUInt16LE(entries.length, 8);    // entries on this disk
  eoc.writeUInt16LE(entries.length, 10);   // total entries
  eoc.writeUInt32LE(centralSize, 12);      // central dir size
  eoc.writeUInt32LE(localOffset, 16);      // central dir offset
  eoc.writeUInt16LE(0, 20);               // comment length

  return Buffer.concat([...localParts, ...centralParts, eoc]);
}
