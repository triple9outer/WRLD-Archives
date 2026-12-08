# AFTERGLOW 999

AFTERGLOW 999 is a fan-made Juice WRLD catalog and listening-room PWA. It includes daily picks, a track quiz, mood mixes, a searchable released catalog, saved tracks, and a private on-device journal.

## Open it locally

From this folder, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://localhost:8000>. The local page works without installing anything. Official video playback and installable PWA features require a browser with an internet connection.

## GitHub Pages

The app is being added under `afterglow-999/` in the existing `triple9outer/WRLD-Archives` repository. Its expected GitHub Pages address is `https://triple9outer.github.io/WRLD-Archives/afterglow-999/`. Relative asset paths and service-worker scope support this subdirectory deployment.

The app is not publicly hosted yet. Its daily feature rotates locally; the release catalog is curated in `app.js` and does not refresh itself in the background. Add catalog entries only after confirming them against official artist or label sources.

The app embeds official music videos when available. It does not include leaked recordings, lyrics, or copyrighted audio downloads. Saved lists and journal exports are text files; journal notes stay in this browser on this device.

The Discord helper scaffold is in `bot/`. It is not registered or running until a Discord application is configured and hosted.
