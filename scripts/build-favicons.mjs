// Use the navigation mark for every browser and installed-app icon.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const asset = name => new URL('../public/' + name, import.meta.url);
const mark = await readFile(asset('icons/atrani-arches.svg'), 'utf8');
const palette = await readFile(new URL('../src/styles/palette.css', import.meta.url), 'utf8');
const blue = palette.match(/--coast-blue:\s*(#[a-f\d]{6});/i)[1];
const paths = mark.slice(mark.indexOf('<path'), mark.lastIndexOf('</svg>'));
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
  <rect width="96" height="96" fill="${blue}"/>
  <g transform="translate(10 24) scale(.79)" fill="white">${paths.trim()}</g>
</svg>\n`;
await writeFile(asset('favicon.svg'), icon);
const png = size => sharp(Buffer.from(icon)).resize(size, size).png().toBuffer();
for (const [name, size] of [
  ['favicon-16x16.png', 16], ['favicon-32x32.png', 32], ['apple-touch-icon.png', 180],
  ['icon-192.png', 192], ['icon-512.png', 512], ['favicon.png', 512],
]) await writeFile(asset(name), await png(size));

// Modern ICO supports PNG frames; browsers can pick a native pixel size.
const sizes = [16, 32, 48];
const frames = await Promise.all(sizes.map(png));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (const [i, frame] of frames.entries()) {
  const pos = 6 + i * 16;
  header[pos] = header[pos + 1] = sizes[i];
  header.writeUInt16LE(1, pos + 4);
  header.writeUInt16LE(32, pos + 6);
  header.writeUInt32LE(frame.length, pos + 8);
  header.writeUInt32LE(offset, pos + 12);
  offset += frame.length;
}
await writeFile(asset('favicon.ico'), Buffer.concat([header, ...frames]));
