#!/usr/bin/env node
/* Makes the listing icon for each artist from that artist's poster.

   Input:  artists/<slug>/images/poster.jpg
   Output: artists/<slug>/images/poster-thumb.jpg

   The icon keeps the aspect ratio of the poster. It is 32px high, and its
   width follows from the aspect ratio. Nothing is cropped. The listing shows
   it at 1em high (11px), so 32px is sharp on a 2x or 3x screen.

   Output: artists/<slug>/images/poster-preview.jpg

   The preview is the picture over a hovered cluster of the ship. The page
   shows it at 8rem high (88px), so 264px is sharp on a 3x screen. A poster
   that is less than 264px high keeps its own height.

   Output: artists/<slug>/images/poster-share.jpg

   The picture in a link preview (see pageMeta in build.js). It is at most
   1200px on its longer side and about 300 KB, because some chat apps skip a larger
   file. Its quality goes down in steps, and then its size, until the file is
   small enough.

   This script also limits each poster to 1600px on its longer side.

   The script uses macOS `sips`, so it needs no npm package. Run it after you
   add or replace a poster:

     node scripts/make-thumbs.js            # only the missing files
     node scripts/make-thumbs.js --force    # remake every file */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ARTISTS_DIR = path.join(__dirname, '..', 'artists');
const THUMB_SIZE = 32;
const PREVIEW_SIZE = 264;
const POSTER_MAX = 1600;
const SHARE_SIZES = [1200, 1000, 800];
const SHARE_QUALITIES = [85, 75, 65];
const SHARE_BYTES = 300 * 1000;
const force = process.argv.includes('--force');

function size(file) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], {
    encoding: 'utf8',
  });
  return {
    width: Number(out.match(/pixelWidth: (\d+)/)[1]),
    height: Number(out.match(/pixelHeight: (\d+)/)[1]),
  };
}

function sips(args) {
  execFileSync('sips', args, { stdio: 'ignore' });
}

let made = 0;
for (const slug of fs.readdirSync(ARTISTS_DIR).sort()) {
  const imagesDir = path.join(ARTISTS_DIR, slug, 'images');
  const poster = path.join(imagesDir, 'poster.jpg');
  if (!fs.existsSync(poster)) continue;

  // Keep the poster at a web size.
  const p = size(poster);
  if (Math.max(p.width, p.height) > POSTER_MAX) {
    sips(['-Z', String(POSTER_MAX), poster]);
  }

  // Scale the poster to each height. The width keeps the aspect ratio.
  const height = size(poster).height;
  for (const [name, wanted] of [['poster-thumb.jpg', THUMB_SIZE], ['poster-preview.jpg', PREVIEW_SIZE]]) {
    const out = path.join(imagesDir, name);
    if (fs.existsSync(out) && !force) continue;
    sips(['--resampleHeight', String(Math.min(wanted, height)), poster, '--out', out]);
    sips(['-s', 'formatOptions', '80', out]);
    console.log(`  Made: artists/${slug}/images/${name}`);
    made++;
  }

  const share = path.join(imagesDir, 'poster-share.jpg');
  if (fs.existsSync(share) && !force) continue;
  const full = size(poster);
  const longer = Math.max(full.width, full.height);
  const tries = SHARE_SIZES.flatMap((px) => SHARE_QUALITIES.map((quality) => [px, quality]));
  for (const [px, quality] of tries) {
    sips(['-Z', String(Math.min(px, longer)), '-s', 'formatOptions', String(quality), poster, '--out', share]);
    if (fs.statSync(share).size <= SHARE_BYTES) break;
  }
  console.log(`  Made: artists/${slug}/images/poster-share.jpg`);
  made++;
}
console.log(`Made ${made} file(s).`);
