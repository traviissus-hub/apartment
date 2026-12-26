# Stick-figure apartment (Kindle screensaver)

A little stick figure lives his life in this apartment, in real time (US Eastern). He sleeps
through the night, works on weekdays and does everything at a normal pace. A GitHub Action
draws his next 12 hours, and a jailbroken Kindle plays them as they happen.

- **Live image:** `https://<your-username>.github.io/<repo-name>/apartment.png`
- **Moving frames:** `intro/0.png`... then `loop/0.png`..., with the counts in `frames.txt`
- **Viewer:** `https://<your-username>.github.io/<repo-name>/`

## How it works
- `index.html` is the whole simulation. With `?render=1&seed=7&t=<ms>` it draws
  what he's doing at that moment (getting there, then a loop) in `window.__frames`, and with `&hours=12` everything
  after it too. His life always starts on the same day with the same seed, so every redraw agrees.
- `render.mjs` loads that in headless Chromium and saves everything to `public/`.
  `public/apartment.png` is the first frame of the loop.
- `.github/workflows/render.yml` runs it on a schedule and deploys to GitHub Pages.

Change `SEED` in the workflow to get a different guy. Everything is pure black
and white so it looks right on e-ink.

## Kindle
- `kindle/apartment.sh` is the player. It goes in the Kindle's `documents` folder, where the jailbreak
  shows it as a book called **Apartment**. It downloads `plan.txt` and the scenes in it, and starts each one by the
  Kindle's own clock, so a late redraw doesn't matter. It looks for more every 10 minutes. Tap the screen to go back
  to the normal Kindle.
- `clean` in `plan.txt` (set in `render.mjs`) is how many seconds pass between full screen refreshes.
- It also needs `ca.pem` (Mozilla's certificate list) in an `apartment` folder on the Kindle, and leaves
  its `log.txt` there.
- The player draws the kitchen clock itself, so it stays right between redraws. After changing `apartment.sh`,
  copy it to the Kindle again.
