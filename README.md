# BlueShift

Desktop live broadcast PWA. Plain HTML, CSS and JavaScript. No build step, no backend.

## Run it locally

1. Copy your sample video to `media/sample.mp4` (MP4, H.264 video, AAC audio).
2. Windows: double-click `start-windows.bat`. Or in a terminal: `python serve.py`
3. Open http://localhost:8080 in Chrome.

Python 3 is required. Use this server, not `python -m http.server` (no resume support) and not
double-clicking `index.html` (storage and service workers do not work from a file).

To see the connecting screen for longer: `python serve.py --throttle 2` (2 MB/s).

## Test tools (test build only, bottom right)

| Button | Use it to check |
| --- | --- |
| Start in 1 min | Countdown, then automatic start |
| Join 2 min late | Late join and refresh sync |
| Already ended | Stream Ended |
| Real start time | Countdown to the scheduled start |
| Show install page | See the landing page again |
| Reset stream cache | A fresh download, so the connecting screen shows again |

Enter a main code first. The buttons change the start time on that device only.

## UAT checklist

- [ ] Wrong code shows `No live stream found`
- [ ] Each main code is accepted; `ASDFGH` starts after 10 seconds
- [ ] Landing page: Download BlueShift installs the app; Continue in browser and Launch App open the code page
- [ ] Footer links open Privacy, Terms, System Status and Support
- [ ] Installed app shows the splash, then the code card, with no top navigation
- [ ] Connecting screen rotates 20 messages every 5 seconds with no progress or file size
- [ ] Stop the server or Wi-Fi while connecting; it recovers by itself
- [ ] Countdown starts playback by itself
- [ ] Refresh mid-video lands at the correct position
- [ ] Media keys and headset button do not stop playback
- [ ] LIVE and viewer count stay visible; controls hide after 5 seconds, also in fullscreen
- [ ] Viewer count changes every minute and stays between 1 and 9
- [ ] Video ends with `Stream Ended`
- [ ] Windows clock set 2 minutes wrong shows the warning
- [ ] Install button works and the installed app opens in its own window

## Stage testing (GitHub Pages)

1. Push this whole folder to a repository (keep `media/sample.mp4` if it is under 100 MB;
   GitHub's web upload page only takes files up to 25 MB, so use git or GitHub Desktop for bigger ones).
2. Settings > Pages > deploy from the `main` branch.
3. Open the HTTPS address it gives you.

## Go live

1. Upload the film to a CORS-enabled host such as Cloudflare R2.
2. In `js/config.js` set:
   - `ENVIRONMENT: "production"` (hides the test tools)
   - `VIDEO_URL` to the film's https address
   - `VIDEO_BYTES` to its exact size
   - `VIDEO_DURATION_SEC` to its exact length
   - `VIDEO_FILE` to a new version name, for example `broadcast-v2.mp4`
3. Leave `TEST_VIDEO_URL` on the sample, so `ASDFGH` never shows the film early.
4. R2 CORS policy (use your own Pages origin, no path):

```json
[{ "AllowedOrigins": ["https://YOUR-NAME.github.io"], "AllowedMethods": ["GET", "HEAD"],
   "AllowedHeaders": ["Range"], "ExposeHeaders": ["Content-Length", "Content-Range", "ETag"],
   "MaxAgeSeconds": 3600 }]
```

## Unit tests

`node --test tests/*.test.mjs` (needs Node 20 or later; optional)

## Differences from the specification

- One app page with view states instead of a separate `watch.html`, so the click on "Connect to Stream" also permits sound.
- No Cache API / IndexedDB fallback: Chrome supports OPFS.
- Added: resumable download, pause blocking, test tools, local dev server.
