# AFTERGLOW 999

AFTERGLOW 999 is a fan-made Juice WRLD catalog and listening-room PWA. It includes daily picks, a track quiz, mood mixes, a searchable released catalog, saved tracks, and a private on-device journal.

## Open it locally

From this folder, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://localhost:8000>. The local page works without installing anything. Official video playback and installable PWA features require a browser with an internet connection.

## GitHub Pages

The app is live at <https://triple9outer.github.io/WRLD-Archives/afterglow-999/> under the existing `triple9outer/WRLD-Archives` repository. Relative asset paths and service-worker scope support this subdirectory deployment.

The app checks Apple’s public Juice WRLD catalog once each day in each browser. When it finds a new official release, it adds the release date and track names to that browser’s catalog. This check needs an internet connection and stores metadata locally; it does not upload new commits or add audio files.

The app embeds official music videos when available. It does not include leaked recordings, lyrics, or copyrighted audio downloads. Saved lists and journal exports are text files; journal notes stay in this browser on this device.

The Discord helper scaffold is in `bot/`. It is not registered or running until a Discord application is configured and hosted.
