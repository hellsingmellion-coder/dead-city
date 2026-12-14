// Run with: npx electron scripts/make-icon.cjs
// Turns build/icon-src.png into build/icon.png (256px) and build/icon.ico.
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'build');

function icoFromPng(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0); // 0 means 256 px
  entry.writeUInt8(0, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4); // colour planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12); // offset = header + entry
  return Buffer.concat([header, entry, png]);
}

app.whenReady().then(() => {
  const src = path.join(BUILD, 'icon-src.png');
  if (!fs.existsSync(src)) {
    console.error('missing', src);
    app.exit(1);
    return;
  }
  const img = nativeImage.createFromPath(src).resize({ width: 256, height: 256, quality: 'best' });
  const png = img.toPNG();
  fs.writeFileSync(path.join(BUILD, 'icon.png'), png);
  fs.writeFileSync(path.join(BUILD, 'icon.ico'), icoFromPng(png));
  console.log('wrote build/icon.png and build/icon.ico', png.length, 'bytes');
  app.exit(0);
});
