// Loads index.html in render mode and saves the current apartment frame as a PNG.
import { chromium } from 'playwright';
import { copyFileSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';
import sharp from 'sharp';

const seed = process.env.SEED || '7';
const now = Date.now();
const url = pathToFileURL(process.cwd() + '/index.html').href + `?render=1&seed=${seed}&t=${now}` + (process.env.TOUR === '1' ? '&tour=1' : '');

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
await page.goto(url);
await page.waitForFunction('window.__frames', null, { timeout: 20000 });
const { intro, loop, ms, kitchen, key } = await page.evaluate('window.__frames');
const clocks = await page.evaluate('window.__clocks()');
await browser.close();

// intro: him walking to where he is now (may be empty). loop: a short loop of what he is doing.
// Play intro once, then repeat loop, one frame every `ms`. frames.txt lists the counts for the Kindle.
for (const [dir, list] of Object.entries({ intro, loop })) {
  mkdirSync(`public/${dir}`, { recursive: true });
  list.forEach((f, i) => writeFileSync(`public/${dir}/${i}.png`, Buffer.from(f.split(',')[1], 'base64')));
}
// The Kindle only downloads again when the id or time zone changes. It keeps its own clock right, so what the hands
// showed when this was drawn doesn't count. (Set KINDLE_CLOCK=1 once the Kindle has the player that does that.)
const hash = createHash('sha1').update(readFileSync('index.html')).update(key);
if (process.env.KINDLE_CLOCK !== '1') hash.update(String(Math.floor(now / 3e5)));
const box = clocks.rect;
const info = `id ${hash.digest('hex').slice(0, 12)}\nintro ${intro.length}\nloop ${loop.length}\nms ${ms}\n`
  + `tz ${-new Date(now).getTimezoneOffset()}\nclock ${758 - box.top - box.height} ${box.left}\n`;
writeFileSync('public/frames.txt', info);
copyFileSync('public/loop/0.png', 'public/apartment.png');

// The same frames for the Kindle, in one download: gray, and turned a quarter turn because its screen is upright
// and it stands on its side with the logo end on the right.
// An empty .kitchen or .night file marks the frames that need the clock on them, black on white or white on black.
rmSync('kindle-frames', { recursive: true, force: true });
// Many beats look the same (he alternates between a few poses), so each picture is stored once and its repeats are links to it.
const stored = new Map();
for (const [dir, list] of Object.entries({ intro, loop })) {
  mkdirSync(`kindle-frames/${dir}`, { recursive: true });
  const fresh = [], links = [];
  list.forEach((f, i) => {
    const file = `kindle-frames/${dir}/${i}.png`;
    if (stored.has(f)) links.push([stored.get(f), file]);
    else { stored.set(f, file); fresh.push([f, file]); }
  });
  await Promise.all(fresh.map(([f, file]) =>
    sharp(Buffer.from(f.split(',')[1], 'base64')).removeAlpha().rotate(90).toColourspace('b-w').png({ compressionLevel: 9 }).toFile(file)));
  links.forEach(([from, to]) => linkSync(from, to));
}
for (const [dir, list] of Object.entries(kitchen)) list.forEach((k, i) => k && writeFileSync(`kindle-frames/${dir}/${i}.${k}`, ''));
mkdirSync('kindle-frames/clock');
await Promise.all(clocks.out.map(async (f, i) => {
  const face = await sharp(Buffer.from(f.split(',')[1], 'base64')).removeAlpha().extract(box).png().toBuffer();
  await sharp(face).rotate(90).toColourspace('b-w').png().toFile(`kindle-frames/clock/${i}.png`);
  await sharp(face).negate().rotate(90).toColourspace('b-w').png().toFile(`kindle-frames/clock/${i}n.png`);
}));
writeFileSync('kindle-frames/frames.txt', info);
execFileSync('tar', ['-czf', 'public/frames.tar.gz', '-C', 'kindle-frames', 'frames.txt', 'intro', 'loop', 'clock']);

// A tiny viewer page so you can watch it in a normal browser too.
writeFileSync('public/index.html',
`<!doctype html><meta charset=utf-8><title>Apartment</title>
<meta http-equiv=refresh content=120>
<body style="margin:0;background:#111;display:grid;place-items:center;min-height:100vh">
<img style="max-width:100%;image-rendering:pixelated">
<script>const load=(d,n)=>Array.from({length:n},(_,i)=>{const m=new Image;m.src=d+'/'+i+'.png?t=${now}';return m});
const a=load('intro',${intro.length}),b=load('loop',${loop.length}),im=document.querySelector('img');let i=0;
const next=()=>{im.src=(i<a.length?a[i]:b[(i-a.length)%b.length]).src;i++};next();setInterval(next,${ms})</script>`);

console.log('Rendered ' + intro.length + ' intro and ' + loop.length + ' loop frames (seed ' + seed + ', ' + new Date(now).toISOString() + ')');
