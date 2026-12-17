# Invoice X Pro — Moments seasonal experience

This package contains the Invoice X Pro website bundle with the Moments seasonal design layer.

## Website files
- `index.html` — existing Invoice X Pro application with Moments integration.
- `moments.css` and `moments.js` — premium seasonal greeting and subtle decorative effects.
- `service-worker.js` — cache version 28 and offline precache for the Moments assets.
- `firebase-messaging-sw.js` — existing Firebase messaging service worker.

## Direct GitHub update
See `GITHUB-UPDATE-GUIDE.md`. You can edit files from GitHub's website; Node.js, npm, terminal, and local build tools are not required.

## Important
Do not overwrite Firebase configuration, secrets, Firestore rules, or the deployed Cloudflare Worker just to install Moments. The `OPTIONAL-REFERENCE` and `CLOUDFLARE-WORKER` folders are included for reference/backup, not as files to upload during the seasonal UI update.

## Automated daily representative videos

See `README-DAILY-VIDEOS.md` for the one-time GitHub Actions and Cloudflare secrets setup. The daily representative video renderer is in `scripts/render_daily_videos.py`, with its manual workflow in `.github/workflows/daily-video-render.yml`. It uses FFmpeg to create personalised MP4 videos with original generated music and uploads them to Cloudinary.
