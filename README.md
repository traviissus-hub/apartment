# Stick-figure apartment (Kindle screensaver)

A little stick figure lives his life in this apartment. A GitHub Action redraws
the scene every ~20 minutes and publishes it as an image, which a jailbroken
Kindle shows as its screensaver.

- **Live image:** `https://<your-username>.github.io/<repo-name>/apartment.png`
- **Moving frames:** `intro/0.png`... then `loop/0.png`..., with the counts in `frames.txt`
- **Viewer:** `https://<your-username>.github.io/<repo-name>/`

## How it works
- `index.html` is the whole simulation. With `?render=1&seed=7&t=<ms>` it draws a
  walk-in and a 12-frame loop for a given moment, deterministically, in `window.__frames`.
- `render.mjs` loads that in headless Chromium and saves everything to `public/`.
  `public/apartment.png` is the first frame of the loop.
- `.github/workflows/render.yml` runs it on a schedule and deploys to GitHub Pages.

Change `SEED` in the workflow to get a different guy. Everything is pure black
and white so it looks right on e-ink.

## Kindle
- `kindle/apartment.sh` is the player. It goes in the Kindle's `documents` folder, where the jailbreak
  shows it as a book called **Apartment**. It downloads `frames.tar.gz`, plays it full screen, and looks
  for new frames every 5 minutes. Tap the screen to go back to the normal Kindle.
- It also needs `ca.pem` (Mozilla's certificate list) in an `apartment` folder on the Kindle, and leaves
  its `log.txt` there.
- The player draws the kitchen clock itself, so it stays right between redraws. After changing `apartment.sh`,
  copy it to the Kindle again.
