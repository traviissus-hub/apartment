// Loads index.html in render mode and saves what he's doing now, plus his next 12 hours for the Kindle.
import { chromium } from 'playwright';
import { copyFileSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';
import sharp from 'sharp';

const seed = process.env.SEED || '7';
const now = Date.now();
const url = pathToFileURL(process.cwd() + '/index.html').href + `?render=1&seed=${seed}&t=${now}` + (process.env.TOUR === '1' ? '&tour=1' : `&hours=${process.env.HOURS || 12}`);

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
await page.goto(url);
await page.waitForFunction('window.__frames', null, { timeout: 240000 });
const { ms, scenes = [], ...tour } = await page.evaluate('window.__frames');
const { loop, kitchen, key } = scenes[0] || tour;
// Only show him walking over if he started this not long ago.
const intro = scenes[0] && now - scenes[0].from > 36e5 ? [] : (scenes[0] || tour).intro;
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

// Frames for the Kindle: gray, and turned a quarter turn because its screen is upright and it stands on its side with
// the logo end on the right. An empty .kitchen or .night file marks the frames that need the clock on them, black on
// white or white on black. Many beats look the same (he alternates between a few poses), so each picture is stored once
// and its repeats are links to it.
async function save(dir, frames, marks) {
  const stored = new Map();
  for (const [part, list] of Object.entries(frames)) {
    mkdirSync(`${dir}/${part}`, { recursive: true });
    const fresh = [], links = [];
    list.forEach((f, i) => {
      const file = `${dir}/${part}/${i}.png`;
      if (stored.has(f)) links.push([stored.get(f), file]);
      else { stored.set(f, file); fresh.push([f, file]); }
      if (marks[part][i]) writeFileSync(`${dir}/${part}/${i}.${marks[part][i]}`, '');
    });
    await Promise.all(fresh.map(([f, file]) =>
      sharp(Buffer.from(f.split(',')[1], 'base64')).removeAlpha().rotate(90).toColourspace('b-w').png({ compressionLevel: 9 }).toFile(file)));
    links.forEach(([from, to]) => linkSync(from, to));
  }
}
rmSync('kindle-frames', { recursive: true, force: true });
await save('kindle-frames/now', { intro, loop }, kitchen);
mkdirSync('kindle-frames/clock');
await Promise.all(clocks.out.map(async (f, i) => {
  const face = await sharp(Buffer.from(f.split(',')[1], 'base64')).removeAlpha().extract(box).png().toBuffer();
  await sharp(face).rotate(90).toColourspace('b-w').png().toFile(`kindle-frames/clock/${i}.png`);
  await sharp(face).negate().rotate(90).toColourspace('b-w').png().toFile(`kindle-frames/clock/${i}n.png`);
}));
const tar = (file, dir, ...what) => execFileSync('tar', ['-czf', file, '-C', dir, ...what]);

// frames.tar.gz is just what he's doing now, for the first version of the Kindle player.
writeFileSync('kindle-frames/now/frames.txt', info);
tar('public/frames.tar.gz', 'kindle-frames/now', 'frames.txt', 'intro', 'loop');

// plan.txt is for the player that keeps its own time: when each scene starts, and settings the Kindle picks up without
// having to copy anything to it. Each scene is its own download, and its name only changes when the scene does.
rmSync('public/scenes', { recursive: true, force: true });
mkdirSync('public/scenes', { recursive: true });
const page0 = readFileSync('index.html'), name = k => createHash('sha1').update(page0).update(k).digest('hex').slice(0, 12);
const plan = [`ms ${ms}`, 'clean 60', `tz ${-new Date(now).getTimezoneOffset()}`, `clock ${758 - box.top - box.height} ${box.left}`, `faces ${name('clock')}`];
tar(`public/scenes/${name('clock')}.tar.gz`, 'kindle-frames/clock', '.');
for (const s of scenes) {
  const id = name(s.key), dir = `kindle-frames/${id}`;
  await save(dir, { intro: s.intro, loop: s.loop }, s.kitchen);
  writeFileSync(`${dir}/frames.txt`, `intro ${s.intro.length}\nloop ${s.loop.length}\n`);
  tar(`public/scenes/${id}.tar.gz`, dir, 'frames.txt', 'intro', 'loop');
  plan.push(`at ${s.from / 1000} ${id} ${s.k}`);
}
writeFileSync('public/plan.txt', plan.join('\n') + '\n');

// A tiny viewer page so you can watch it in a normal browser too.
writeFileSync('public/index.html',
`<!doctype html><meta charset=utf-8><title>Apartment</title>
<meta http-equiv=refresh content=120>
<body style="margin:0;background:#111;display:grid;place-items:center;min-height:100vh">
<img style="max-width:100%;image-rendering:pixelated">
<script>const load=(d,n)=>Array.from({length:n},(_,i)=>{const m=new Image;m.src=d+'/'+i+'.png?t=${now}';return m});
const a=load('intro',${intro.length}),b=load('loop',${loop.length}),im=document.querySelector('img');let i=0;
const next=()=>{im.src=(i<a.length?a[i]:b[(i-a.length)%b.length]).src;i++};next();setInterval(next,${ms})</script>`);

if (scenes.length) console.log(scenes.map(s => new Date(s.from).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + ' ' + s.k).join(', '));
console.log('Rendered ' + intro.length + ' intro and ' + loop.length + ' loop frames (seed ' + seed + ', ' + new Date(now).toISOString() + ')');
