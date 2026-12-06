// THE WORLD — Sunday 6 December 2026
// Validates the bundled front page and copies it to the output directory.
import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "entry.png");
const outDir = process.env.MAKEFUN_OUTPUT_DIR || process.argv[2] || "/output";
const MAX_BYTES = 1024 * 1024;

function fail(message: string): never {
  console.error(`entry check failed: ${message}`);
  process.exit(1);
}

const bytes = readFileSync(source);
if (bytes.length === 0 || bytes.length > MAX_BYTES) {
  fail(`entry.png is ${bytes.length} bytes; limit is ${MAX_BYTES}`);
}
const signature = [137, 80, 78, 71, 13, 10, 26, 10];
for (let i = 0; i < signature.length; i++) {
  if (bytes[i] !== signature[i]) fail("entry.png is not a PNG");
}
// IHDR is the first chunk: length(4) type(4) width(4) height(4) ...
if (bytes.toString("ascii", 12, 16) !== "IHDR") fail("missing IHDR chunk");
const width = bytes.readUInt32BE(16);
const height = bytes.readUInt32BE(20);
if (width !== 1024 || height !== 1024) {
  fail(`entry.png is ${width}x${height}; expected 1024x1024`);
}
// Walk every chunk, verifying each CRC, so a corrupt IDAT is caught
// here rather than by the grader. CRC-32 (IEEE) table built once.
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
let offset = 8;
let sawIend = false;
while (offset < bytes.length) {
  if (offset + 12 > bytes.length) fail("truncated chunk");
  const length = bytes.readUInt32BE(offset);
  const type = bytes.toString("ascii", offset + 4, offset + 8);
  const end = offset + 12 + length;
  if (end > bytes.length) fail(`chunk ${type} overruns file`);
  const stored = bytes.readUInt32BE(offset + 8 + length);
  const actual = crc32(bytes.subarray(offset + 4, offset + 8 + length));
  if (stored !== actual) fail(`chunk ${type} CRC mismatch`);
  offset = end;
  if (type === "IEND") { sawIend = true; break; }
}
if (!sawIend) fail("missing IEND chunk");
if (offset !== bytes.length) fail("trailing bytes after IEND");

mkdirSync(outDir, { recursive: true });
const destination = join(outDir, "entry.png");
copyFileSync(source, destination);
const written = statSync(destination).size;
if (written !== bytes.length) fail("copied file size differs from source");
console.log(`wrote ${destination} (${written} bytes, ${width}x${height})`);
