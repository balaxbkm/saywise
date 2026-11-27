import fs from 'node:fs';
import path from 'node:path';

function wrapPngInIco(pngBuf) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(1, 4); // 1 image

  const entry = Buffer.alloc(16);
  entry[0] = 0; // 256px
  entry[1] = 0; // 256px
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12); // offset

  return Buffer.concat([header, entry, pngBuf]);
}

const outDir = path.resolve('build');
const pngPath = path.join(outDir, 'icon.png');
const png = fs.readFileSync(pngPath);
fs.writeFileSync(path.join(outDir, 'icon.ico'), wrapPngInIco(png));
console.log('Generated build/icon.ico from build/icon.png');
