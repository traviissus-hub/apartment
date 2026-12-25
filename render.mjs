// Loads index.html in render mode and saves the current apartment frame as a PNG.
import { chromium } from 'playwright';
import { copyFileSync, mkdirSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';

const seed = process.env.SEED || '7';
const now = Date.now();
const url = pathToFileURL(process.cwd() + '/index.html').href + `?render=1&seed=${seed}&t=${now}`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
await page.goto(url);
await page.waitForFunction('window.__frames', null, { timeout: 20000 });
const { intro, loop, ms } = await page.evaluate('window.__frames');
await browser.close();

// intro: him walking to where he is now (may be empty). loop: a short loop of what he is doing.
// Play intro once, then repeat loop, one frame every `ms`. frames.txt lists the counts for the Kindle.
for (const [dir, list] of Object.entries({ intro, loop })) {
  mkdirSync(`public/${dir}`, { recursive: true });
  list.forEach((f, i) => writeFileSync(`public/${dir}/${i}.png`, Buffer.from(f.split(',')[1], 'base64')));
}
writeFileSync('public/frames.txt', `id ${now}\nintro ${intro.length}\nloop ${loop.length}\nms ${ms}\n`);
copyFileSync('public/loop/0.png', 'public/apartment.png');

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
