# WRLD Archives

WRLD Archives is an installable music catalog for Juice WRLD. Catalog edits and user-selected audio stay in the browser. Audio linked through **Link audio & covers from drive** stays on the selected drive; the browser stores file handles locally and reads each file only for playback. Per-song **Add audio** copies that one file into browser storage. User-provided lyric files and personal cover overrides are stored locally too. These local files are not shared; licensed Musixmatch lyrics are fetched only when requested and are not saved. The optional Cloudflare audio archive serves publicly only recordings you own or have explicit distribution rights to; do not publish copyrighted recordings without authorization.

## Archive Guide and mobile apps

Open the [Archive Guide](https://wrld-archives.pages.dev/#guide) for catalog, playback, lyric, privacy, installation, and support information. The same guide is accessible offline after the web app has cached its shell. To build the native cloud player for iPhone, iPad, or Android, see the [mobile build instructions](mobile/README.md).

## Run locally

The app uses JavaScript modules and a service worker, so open it over HTTP rather than opening `index.html` directly:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000>.

## Deploy with GitHub Pages

1. Open the repository’s **Settings → Pages**.
2. Select **Deploy from a branch**, choose `main` and `/(root)`, then save.
3. Open the Pages URL shown in the settings.

The GitHub Pages build remains a static site. The app fetches public song metadata from Juice WRLD API; that catalog sync requires a working network connection and the API to be reachable from the browser.

## Cloud audio archive

[Listen to cloud audio](https://wrld-archives.pages.dev/?cloud=listen) or [open Publisher tools](https://wrld-archives.pages.dev/?cloud=publish) to enter the admin token on the website.

The **Cloud audio** sidebar page can list and stream audio for every visitor and provides an admin-only upload flow for authorized recordings. It streams through the Pages Function and a private R2 bucket; the bucket itself should not be made public. Uploads require the admin secret and an explicit rights confirmation, but the app cannot independently verify licenses. Do not upload leaked or other copyrighted recordings unless you have the rights to distribute those specific files. The GitHub Pages mirror reads the Cloudflare API, and publishing takes place on the Cloudflare site. Open **Cloud audio → Upload audio**. Choose audio files or a folder from iCloud Drive, enter the publisher token, confirm permission for the selection, and select **Publish**. The form checks the token and R2 binding before transferring audio. A file saved only in Drive songs stays on that device until published. If a drive link has expired, select the original file again in Publisher tools.

To configure it in Cloudflare:

1. Open the WRLD Archives project under **Workers & Pages** (connect the GitHub repository if needed). For this static app, use no framework, leave the build command blank, set the build output directory to `.`, and leave the root directory blank.
2. Enable R2 for the account in the Cloudflare dashboard, then create a private bucket such as `wrld-archives-audio`.
3. In **Settings → Bindings**, add an R2 bucket binding named `AUDIO_BUCKET` and select that bucket.
4. In **Settings → Variables and Secrets**, add an encrypted secret named `WRLD_CLOUD_ADMIN_TOKEN` with a long random value (at least 24 characters). Enter that same value in the Cloud audio publish form; it stays in the open page only and is not saved in browser storage. The form shows per-file reasons when a linked file cannot be read or uploaded. Never commit the token to GitHub or put it in frontend code.
5. Redeploy the Pages project. Open its **Cloud audio** page to check that the endpoint responds, then upload only individual files cleared for public distribution.

Cloudflare documents R2 setup and current pricing at [R2 Get started](https://developers.cloudflare.com/r2/get-started/) and [R2 pricing](https://developers.cloudflare.com/r2/pricing/). The free tier and rates can change; check the dashboard before storing large libraries. The publisher accepts recordings up to 1 GiB and sends large recordings in 8 MiB parts. It retries temporary transfer errors and skips copies that are already published. Public playback supports HTTP range requests. Upload time still depends on your connection and file sizes. The current Pages Function is `functions/api/cloud-audio.js`.

## Public catalog API

The Cloudflare Pages endpoint `https://wrld-archives.pages.dev/api/catalog` returns the complete song metadata catalog, including versions and released, unreleased, and unsurfaced categories. Use `?category=released`, `?category=unreleased`, or `?category=unsurfaced` to filter; `q`, `limit`, and `offset` support search and pagination. This endpoint contains metadata only and omits audio-file paths. The app uses this endpoint on Cloudflare Pages and falls back to the source catalog API on static hosts.

Public audio is served by `GET /api/cloud-audio?list=1` and streamed by `GET /api/cloud-audio?id=<catalog-id>`; byte ranges are supported. `POST /api/cloud-audio` is an admin-only upload route. Only recordings you own or have explicit distribution rights for may be published. A recording being shared online does not mean it is cleared to redistribute. Supabase remains responsible for sign-in, favorites, and playlists; Cloudflare Pages and R2 run the public catalog and authorized-audio endpoints.

## Ambient music-video backgrounds

Ambient desktop initially uses cover art. Enable **Use external music videos** in its background settings to show a matching muted video for the current released song. The choice is saved on this device. A custom uploaded video takes priority when selected. Automatic lookup requires Cloudflare Pages and a server-side YouTube Data API key: add an encrypted secret named `YOUTUBE_DATA_API_KEY` to the Pages project, then redeploy. The browser never receives the key. The function requests embeddable video search results and only accepts matching results from its configured official-channel allowlist. See Google's [YouTube Data API search.list reference](https://developers.google.com/youtube/v3/docs/search/list). GitHub Pages continues to show the cover background.

## Automatic synced lyrics

The expanded player looks for saved or recording-matched lyrics when playback starts. If it still needs lyrics, it can also check Musixmatch. Turn off **Automatically find synced captions** in the player to disable the automatic Musixmatch lookup. It skips local timed `.lrc` files, searches only once per song per page session, and still offers **Find synced lyrics** for a manual retry. The player opens automatically to show the lookup and captions; Ambient desktop displays the active line too. It displays the returned copyright and Musixmatch credit and sends the provider's tracking pixel or script as required. Provider lyrics remain in memory for the current song only; the app and service worker do not save or cache them. Only tracks covered by your Musixmatch account and plan can return captions.

This endpoint is a Cloudflare Pages Function at `functions/api/lyrics.js`. GitHub Pages cannot run it. To enable lookup:

1. Create a Musixmatch developer account and select a plan that permits lyrics display in this app. Create an API key from the Musixmatch developer portal; the provider requires a key for requests and says to keep it secret ([API setup](https://www.postman.com/musixmatch-dev/)).
2. In Cloudflare, open **Workers & Pages → Create application → Pages → Connect to Git**, select the WRLD Archives GitHub repository, and choose `main` as the production branch. Use no framework, leave **Build command** blank, set **Build output directory** to `.`, and leave **Root directory** blank so the app and `functions/api/lyrics.js` are at the repository root. Cloudflare can deploy directly from a connected GitHub repository ([setup guide](https://developers.cloudflare.com/pages/get-started/git-integration/)).
3. Open the new Pages project at **Workers & Pages → your project → Settings → Variables and Secrets → Add**. Name it `MUSIXMATCH_API_KEY`, paste the key as the value, select **Encrypt**, and save. Add it to both **Production** and **Preview** only if you want captions in preview deployments. Do not put this key in the repository or browser settings. Cloudflare stores these as encrypted secrets for Pages Functions ([Cloudflare secrets guide](https://developers.cloudflare.com/pages/functions/bindings/#secrets)).
4. After saving the secret, trigger a new deployment (for example, **Deployments → Retry deployment**) so the function runs with the secret. Keep this Pages site as the caption-enabled URL; GitHub Pages cannot run the server function.
5. Add a Cloudflare rate-limit rule for `/api/lyrics` before opening the site publicly. The function has a per-instance burst limit and sends `no-store` headers, but Cloudflare edge limits are needed for consistent quota protection across instances.
6. Open the Cloudflare Pages URL, start a song, and the app will look up captions automatically. **Find synced lyrics** remains available for a manual retry. The same timed lines will appear in Ambient desktop.

The API uses Musixmatch's `matcher.subtitle.get` endpoint, which returns synced subtitle data for a title, artist, and optional duration ([official endpoint](https://www.postman.com/musixmatch-dev/musixmatch-apis/request/pfer6zd/matcher-subtitle-get)). Unreleased tracks may not be in the authorized catalog, so they can still have no automatic captions. An API key and Cloudflare deployment are required; until then the app continues to work with user-selected local lyric files on GitHub Pages.

## Account sign-in

The sidebar’s **Account** panel lists enabled sign-in methods for Spotify, Discord, Google, email links and phone codes through Supabase Auth. When signed in, favorites and playlist definitions sync to the user’s Supabase account. Song files, lyrics, listening history, the queue, and other local library data stay on that device. Row-level security limits each account to its own favorites and playlists.

To enable sign-in:

1. Create a Supabase project and set its **Site URL** to `https://wrld-archives.pages.dev/`. Add that exact root URL and `http://localhost:4178` to the allowed redirect URLs. Supabase’s URL and redirect setup is documented in its [redirect URLs guide](https://supabase.com/docs/guides/auth/redirect-urls).
2. In Supabase Auth providers, enable the providers you offer. Turn on **Allow manual linking** to let listeners link identities from Connections. Spotify, Google and Discord each require an OAuth application. Use the callback URL Supabase shows, then store each provider’s client ID and secret in the Supabase dashboard. Never put an OAuth client secret or Supabase secret/service-role key in this repository or in chat. See Supabase’s [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) and [Discord](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord) guides.
3. For phone sign-in, configure an SMS provider in Supabase. SMS can incur provider fees; set rate limits and CAPTCHA before opening sign-up publicly. See the [phone sign-in guide](https://supabase.com/docs/guides/auth/phone-login).
4. `auth-config.js` contains the project URL and **publishable** key. The publishable key is intended for browser use; never place a Supabase secret key or OAuth client secret in the app.
5. In the Supabase SQL Editor, run [`supabase/cloud-library.sql`](supabase/cloud-library.sql) once to create the private favorites and playlists tables. It enables row-level security and grants table access only to authenticated users who own each row. The first signed-in account imports this browser’s existing favorites and playlists; later accounts keep separate cloud copies.

The Account area includes an overview, a Spotify library and sign-in connections. In **Spotify library**, connect Spotify to import available liked songs, saved albums, followed artists, playlists and their accessible items, saved shows, episodes, audiobooks, top artists and tracks, and recent plays. The personal API exposes a limited window of recent plays. For longer listening history, download your data from Spotify, unzip it, and choose the music library, playlist or streaming history JSON files in the same tab. Both sources are stored separately in IndexedDB for the signed-in WRLD account on this browser. Imported items link to Spotify for playback.

For the hosted app, register `https://wcnkbiwclauugifxauwl.supabase.co/auth/v1/callback` as a redirect URI in the WRLD Archives app's Spotify Developer Dashboard settings. In Supabase, open **Authentication → Sign In / Providers → Spotify** and save the client ID and secret from that same Spotify app. Spotify returns `invalid_client` when it rejects the configured client credentials. If Spotify reports a redirect mismatch, compare the registered URI with the callback above, including the scheme and trailing path. [Supabase Spotify configuration](https://supabase.com/docs/guides/auth/social-sign-in/auth-spotify)

The live import asks Spotify for read-only library, following, playlist and listening scopes. The app uses the returned Spotify access token in memory and verifies the Spotify profile before reading collections. The import reports collections that the account or API cannot access. [Spotify Web API access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers) · [Spotify account data](https://support.spotify.com/us/article/understanding-your-data/)

The app uses Supabase JS v2.119.2 from jsDelivr and PKCE browser sessions. If the SQL has not been run yet, favorites and playlists remain local and the Account panel explains how to finish setup.

## Discord update notices

`.github/workflows/discord-update-notice.yml` can post a short notice to a Discord channel after each push to `main`. It skips safely when the repository secret is missing. To enable it, create a new Discord channel webhook and add its URL in GitHub under **Settings → Secrets and variables → Actions → New repository secret**, named `DISCORD_WEBHOOK_URL`. Keep the URL out of source files and chat. If a webhook URL was shared publicly, delete it and make a replacement before adding the new one. The notice contains the commit summary and a link to its Actions run; mentions are disabled.

## Data and audio

**Versions & sessions** opens the full listening catalog from the sidebar or `?view=listen`. It includes every edition returned by the catalog metadata API at the last refresh. The main song tracker also lists documented studio sessions under **Filters & tools → Catalog entries → Studio sessions**. Search every listed edition by title, version or era, including studio sessions, session edits and unsurfaced entries. Choose **Versions** on a song with related recordings to compare the listed editions, durations and playback options. Use **Back to results** to return to your search. Select **Cloud audio** for verified recordings from the shared library. **Source audio without a Cloud match** shows editions the source lists as playable with no verified Cloud recording attached. **Listen on source page** opens that exact edition. Choose **Play in WRLD Archives** for an edition matched to a published cloud recording. For matched US releases, **Official preview** lets you open the exact preview or full release in a new tab. Song details can also offer **Open external player** for an available recording.

Run `node scripts/refresh-listening-sources.mjs` to refresh all edition metadata, then `node scripts/refresh-release-embeds.mjs` to update Apple Music matches. Both catalogs contain metadata. The source player and Apple Music handle playback on their respective services. [JuiceWRLD.io developer documentation](https://juicewrld.io/developers#terms) · [Apple Music embeddable players](https://artists.apple.com/support/1117-apple-music-marketing-tools)

- Song entries and catalog metadata are stored in this browser’s `localStorage`. Favorites are cached locally and sync through Supabase when signed in; playlist definitions sync the same way. Audio files, queue, and listening history remain device-local.
- Drive-linked audio remains on the selected drive; IndexedDB stores file handles, not audio bytes. When a public Cloud audio file matches a track by catalog source ID or normalized title and version, playback uses the Cloud copy in place of that track’s drive copy. If the Cloud catalog is still loading, a playable linked file can start immediately. A match that arrives during playback takes effect the next time you start the song. Per-song audio, cover overrides, and lyric attachments are stored in IndexedDB. These personal files and lyrics are not uploaded to GitHub or shared with other devices or visitors.
- To link a mounted external drive, use **Link audio & covers from drive** over HTTPS or localhost in a browser with folder access (such as Chrome or Edge), then select the folder. The app scans subfolders, matches known filenames to catalog entries, and adds non-matching audio as local Drive file entries so those files remain visible and playable. Embedded cover art is extracted automatically. Each device and visitor must select their own folder.
- Open **Drive songs** in the sidebar (under **More** on phones) to see all recordings linked on this device. To narrow search results to linked files, select **Drive songs** in the tracker’s filter bar.
- **Add your audio** accepts multiple files from a phone’s Files picker. **Choose a folder** scans folders in browsers with folder-selection support and falls back to multi-file selection where folder access is unavailable. These imports stay in this browser on this device.
- **Shuffle Drive** builds a randomized queue of every drive-linked song and plays each once per pass.
- **Shuffle library** builds a randomized queue from every song that currently has playable audio: files linked from the selected drive, audio added in this browser, authorized song URLs, and public Cloud audio. Songs without an audio source stay in the catalog but cannot play until audio is added.
- The **Grails** tab lets you keep a private, browser-local trophy list of favorite catalog entries.
- **Tier list** lets you rank songs S, A, B, C, D, or F, filters the catalog to ranked songs, and shares a text list through the device share sheet or a download. Rankings stay in this browser.
- **Filters & tools** now includes a recording-era selector populated from the catalog metadata, alongside availability, leak status, favorites, and listening-history sorting.
- With **Fresh shuffle** enabled in Ambient desktop, played and skipped songs leave the upcoming queue. Remaining playable songs reshuffle, then the cycle restarts after every available song has been heard.
- **Ambient desktop** opens a responsive, clock-led night view with the current song cover slowly drifting as the background, an audio-reactive orbit, up-next queue, glass playback bar, and fullscreen control. On phones and tablets the orb and controls scale down, and the queue collapses behind a toggle. For released songs, a configured Cloudflare Pages deployment can show a muted official music video behind the cover; otherwise the cover remains the background. Opening Ambient desktop attempts native fullscreen from the click; the control can retry or exit. Some browsers block fullscreen, so the player fills the app viewport and labels the state **Windowed**. The orb, queue, and player colors follow the cover’s sampled palette. The orb displays the current line from a timed local `.lrc` file as the song plays. It reuses the current player and local cover art.
- The Ambient desktop queue shows every queued song in a scrollable panel, brings the playing song into view when playback changes, and keeps the queue scroll independent from the visualizer. On narrow screens, use **Queue** to show or hide the upcoming songs.
- Song rows reflow for tablet and phone screens, giving long titles room to wrap and placing playback actions beneath the title when the layout narrows.
- In Now Playing, open **Sound & mini player** to set Bass, Midrange, and Treble across the library or for the current recording. **Slowed + reverb** runs at 85% of the selected playback speed and adds a short room reverb. **Nightcore** runs at 120% and raises pitch. **Level loud passages** uses a dynamics compressor. These settings stay in the browser.
- **Mini player** opens an always-on-top window in browsers that support Document Picture-in-Picture. Other browsers use the compact playback dock.
- The main player and Ambient desktop share a volume slider and remember its level in this browser. On mobile browsers that limit native volume control, local or same-origin audio can use Web Audio gain.
- **Surprise me** picks a random song from the current search, album, status, and favorite filters, highlights it in the archive, and offers playback when a local file or authorized link is available.
- **Filters & tools** expand in the page layout so they never cover album cards. Use the audio availability filter to find tracks with audio or entries that still need a file, and **Reset filters** to return to the full catalog.
- Sort by **Recently played** using this browser’s private history, or add any song to **Play next** without replacing the current track.
- **Library Checkup** scans files linked on this device for missing or unreadable audio, likely unsupported browser formats, possible same-name/same-size duplicates, missing covers or lyrics, and local drive entries. Duplicate matches are only suggestions; the scan never removes files.
- **WRLD Replay** keeps private play counts and listening time in this browser’s local storage and summarizes the most played songs and projects. These stats are not synced or shared.
- Browser Media Session controls expose current song metadata, artwork, play/pause, skip, and seeking to lock-screen, keyboard, headset, and operating-system media controls where the browser and device support them.
- The catalog, navigation, player, queue, forms, and dialogs use a shared liquid-glass treatment with translucent surfaces, soft highlights, and reduced-motion support.
- Use **Share** on a playlist to send it through the device share sheet or download a playlist JSON file. Importing a shared playlist matches tracks by source ID, title, and version; the share file contains track metadata only and no audio.
- Open the playing song and select **Add or edit lyrics**. Paste text or choose a `.txt` or `.lrc` file, then select **Save lyrics on this device**. This works for cloud recordings and local files. Each cloud recording keeps its own lyrics and timing in this browser.
- Timed lyrics highlight in Now Playing and on Ambient Desktop. Personal edits and manually published timed lyrics take priority. An attached JuiceWRLD.io original takes priority over automatic captions. Open **Lyrics & captions → Original .lrc files** to browse the source editions by song name and version. A catalog entry with several takes offers a recording selector.
- In Cloud audio, an offline download includes the matching original with the recording. The app checks the source file’s SHA-256. Recordings with an unverified original timeline show those words as plain text. To time your own plain text, select **Sync lyrics to audio**, play the song, select **Mark line** when each line starts, then choose **Save timed lyrics**.
- In Now Playing, **Artwork** hides the lyric panel and **Lyrics** brings it back. **Add or edit lyrics → Export** downloads the editable lyrics as `.lrc` when timed, or `.txt` when untimed.
- On the Cloudflare site, a publisher can open **Add or edit lyrics → Publish lyrics to the cloud**, review the text, confirm permission to share it and select **Publish lyrics for everyone**. **Publisher setup** opens the existing Cloud admin token field. Listeners automatically receive the public lyrics for the matching recording. Musixmatch responses are displayed separately from the editable text.
- **Find synced lyrics** checks the licensed Musixmatch catalog when the host has a configured API key. You can turn automatic lookup on or off in Now Playing. **Lyrics & captions** also accepts files for catalog songs. **Import lyrics** matches multiple files by song title and version, and the folder importer recognizes matching lyric sidecars. To copy a collection onto this device, open **Add a track → Choose a folder** and select the directory containing the audio and lyrics. The separate **Link audio & covers from drive** action can keep file handles in supporting browsers.
- Song and album art extracted from the supplied audio files is optimized and bundled in `assets/covers/`; `cover-index.mjs` maps recognized catalog IDs, versions, filenames, and titles to that art. The app also includes official released-album/song artwork fallbacks so tracks without an exact match still display a cover. Use **Add cover** to set a personal override, or put separate image files named after a song or album in the linked folder. Personal overrides stay in this browser.
- Embedded artwork is extracted automatically from audio tags when you add an audio file or link a folder. To rebuild the public cover bundle on macOS, run `node scripts/build-covers.mjs /path/to/audio-folder`. MP3, M4A, MP4, FLAC, WAV, AAC, OGG, Opus, AIFF, and ALAC files are scanned. HTML download pages such as `song.mp3.html` are ignored because they are not audio files. The rebuild updates `cover-index.mjs` and `assets/covers/`.
- Use **Export JSON** to back up the catalog metadata. This export does not include local audio, cover, or lyric files.
- The app links to streaming-service searches for released songs; those links do not guarantee availability of a specific recording.
- Do not add or publish copyrighted recordings unless you have permission to do so.

## Reimagined Discography

Fan-made alternate track sequences are stored separately in `reimagined-discography.mjs`; they do not change the official released or unreleased album lists. Each project is explicitly marked `fanMade`, and its `tracks` array (or three `acts` for *The Outsiders*) is rendered in source order. Track entries may include only a supplied title, version, and `released` or `unreleased` status. A missing status is resolved only when exact-title catalog matches agree; playback and song details require a unique title-and-version match. Ambiguous or missing metadata remains unknown.

Project artwork is displayed only when its data entry includes `artwork: { src, credit, authorized: true }`. Playback and queues resolve to audio already linked to the catalog or authorized cloud storage. Saved projects stay in the current browser's library. Discord hides the title and project name for unreleased entries from this section. The WRLD AI panel sends only the project list, selected catalog metadata, and the user's question to the local desktop companion; it does not send audio or lyrics.

## Checks

Requires Node.js 20 or newer. Run the same checks used by GitHub Actions:

```sh
node scripts/validate.mjs
node --test *.test.mjs desktop-assistant/discord-presence.test.mjs
```

## Local desktop assistant

The optional WRLD AI desktop companion is in [`desktop-assistant/`](desktop-assistant/). It runs locally with Ollama and a local model; it does not use ChatGPT or an OpenAI API. Its original 8-bit avatar, file access, public-web tools, and computer actions are documented in the assistant README. The optional Discord bot provides catalog search and local-model Q&A to everyone in one configured server; it cannot control the Mac.

The catalog records Juice WRLD API source IDs and categories, preserves local IDs/audio references, imports album tracklists and membership from the API, and applies unreleased project placement only for documented *The Outsiders* versions.

## Build roadmap

1. Catalog foundation: source-aware normalization, regression tests, safe local data migrations, and responsive full-catalog search.
2. Player foundation: persistent queue, playlists, playback history, and accessible controls.
3. Visualizers that analyze authorized audio selected by the user.
4. Cloud profiles, authorized cloud-file permissions, backups, and moderation. Sign-in alone does not sync or protect user data.
5. Server-side WRLD AI endpoints with usage limits and cost controls.
6. Optional Tauri desktop companion and Discord Rich Presence.

The backend features above are not part of the current static app. Evaluate hosting costs and data permissions before adding services.



## Daily listening home

The WRLD Archives home includes a daily released-track pick, mood-based sets, an album quiz, and a private note saved on this device. It checks the official artist catalog daily per browser and adds newly listed release metadata to that browser’s catalog. It does not add audio; playback uses local files or authorized cloud links already supported by WRLD Archives.

### Lyrics for cloud recordings

Listeners can open **Cloud audio** and play a recording to see its lyrics in **Now Playing**. Embedded timestamps follow playback. Under **Add or edit lyrics**, the publisher can publish a cleared TXT or LRC for the exact recording from the Cloudflare site. A replacement audio file needs its own lyrics. Listeners can keep a personal override or export available local, embedded, and published lyrics. Provider-supplied lyrics follow the provider’s display rules.

If the recording has no lyrics, **Generate timed captions on this device** runs speech recognition in a browser worker. The first use needs an internet connection to download the speech model and runtime. It analyzes the playing file and saves a draft on this device. Singing and overlapping vocals can produce errors. Open **Add or edit lyrics** to review the wording and timing. [Speech recognition model](https://huggingface.co/Xenova/whisper-tiny.en)


### Browsing the archive

Home opens with the album spotlight and an artwork shelf. Select an album to open its filtered song tracker. After you search, use Back to return to the album and Forward to reopen the same results. The current tab also remembers your filters and sort order when you reload. The header search works from any archive view. Press ⌘K on Mac or Ctrl+K on other desktop platforms, type a title or credit, and press Enter to focus the first result and save the search on this device. **Versions & sessions** carries your search into the edition catalog. Open **Liked songs** or **Playlists** from the sidebar. On phones these shortcuts are under **More**. Navigation keeps the playing recording and queue in place.

### Listening and lyric controls

**Home → Continue listening** saves a position on this device while you listen. Select **Resume** to return to that point in the same recording. Home also features an album from the released catalog and shortcuts to Cloud audio, playlists, grails and Now Playing. Appearance controls the accent and background. The interface adapts to the system’s reduced-motion and reduced-transparency settings.

Open **Now Playing → Lyrics → Lyric controls** to change the text size, pause automatic scrolling or adjust the delay for that recording. **Find a line** searches the current recording’s timed lyrics. Select a timestamped result to seek there, including a specific repetition of a chorus. The player applies your saved lyric delay when you jump. Cloud lyric responses identify original embedded text, automatic timing and automatic transcription. The public audio list includes a synced-lyrics filter. Audio revisions have separate lyric records.

**Lyrics & captions** shows which songs have synced lines, plain text or a matched online lyric page. The catalog uses the internal song ID from JuiceWRLDAPI, including alternate takes. Opening a lyric reader requests that recording from the provider and displays its source. The downloadable source audit lists the result per catalog entry. When several recordings share a title, use **Recording** in the lyric reader to choose the take by duration, era, and credits. Run `node scripts/audit-native-lyrics.mjs` to refresh the availability snapshot. [JuiceWRLDAPI song lookup](https://github.com/Juice-WRLD-API/Unreleased/wiki/Songs-and-Search)

When cloud or drive audio is playing, the player uses the audio fingerprint or the exact size and ETag to find an independently matched lyric source. Saved edits, embedded words and manually published lyrics take priority. A verified online source supersedes a machine transcription. If a recording's words match but its timing differs, Now Playing displays plain text. When both versions are available, the **Lyric version** menu switches between sourced words and automatic timed captions. Downloaded recordings can play their published captions offline.

**Song details → Lyrics** opens a reader even for catalog entries with no playable audio. The reader credits the lyric source. The metadata index can be refreshed with `node scripts/build-catalog-lyric-pages.mjs`. It uses version, release status, title and available duration to look for a single matching song page. [JuiceWRLD.io developer documentation](https://juicewrld.io/developers)

For a matched recording with a timed file, choose **Download original .lrc from JuiceWRLD.io**. To use downloaded files on this device, open **Filters & tools → Import lyrics** and select the `.lrc` files. Keep the ` -- recording-id.lrc` part of each filename so the app can identify alternate versions. The lyric reader can then open that edition’s lines offline. Cloud and drive playback use those timestamps when the audio file matches the recording.

### Community listening

- In **Listening party**, a host shares an invitation for guest browsers to follow public cloud playback. The room uses the configured Supabase Realtime service. The host’s signing key stays in memory. Refreshing or closing the host ends its ability to control that room. [Supabase Realtime Broadcast](https://supabase.com/docs/guides/realtime/broadcast)
- **Fan room** includes a daily mystery clip, blind rankings and cards earned by playing songs. These activities are optional.
- Queue search, **Play next** and **Reshuffle remaining** work in the player. Now Playing also supports repeating a marked section. Playlist import and export support JSON, CSV, TSV and M3U8.
- Drop a folder or audio, artwork and lyric files onto the library to use the existing local file importer. The account area and cloud publisher remain separate.


### Community requests

The feature discussions come from the [JuiceWRLD.io ideas board](https://juicewrld.io/ideas) and [JuiceWRLDAPI suggestions forum](https://discord.com/channels/1401391540898631690/1439813995438538792). The following groups track how those requests apply to WRLD Archives.

| Requests | Available in WRLD Archives | Remaining work |
| --- | --- | --- |
| Alternate takes, freestyles, recording dates and unheard tracks | Version-specific song links, recording-date sort and catalog filters for type and listening history | Missing recording dates or takes need an identifiable source. |
| Lyrics for sessions and versions | Public per-recording captions, local line timing, a catalog reader, source credits and lyric export for editable text | Catalog entries without matching words or recordings still need a source. |
| Library and playlist organization | Queue search, Play next, paste/import/export tracklists, reorder, rename, playlist artwork and home shortcuts | Public playlist discovery and concurrent editing are separate features. |
| Playback controls | A–B repeat, sleep timer, floating player, per-track EQ, leveling, reverb, nightcore, Ambient visualizers and listening parties | Native system-wide shortcuts and casting depend on platform support. |
| Fan activities | Daily listening challenge, blind rankings, song cards and personal listening statistics | Multiplayer competitions and leaderboards remain open. The chosen scope excludes gambling. |
| Community corrections | Song details prepares a version-specific correction with an evidence link and a route to the WRLD Archives review channel. Listeners can keep a draft on their device. | Global editor history and rollback would need a shared moderation backend. |
| Studio, raw vocals, live recordings and other media | Catalog filters expose documented recording types. The library can play authorized files. | New source material requires the actual recording or images and publication permission. A separate DAW, galleries and third-party service changes remain outside the released features. |

In WRLD Archives Discord, use [catalog corrections](https://discord.com/channels/1557617083779514428/1581255248301924463) for song details, [app help](https://discord.com/channels/1557617083779514428/1581255201246023690) for playback or sign-in problems, and [feature requests](https://discord.com/channels/1557617083779514428/1581255241611874334) for suggestions.


### Latest leak monitoring

The **Refresh WRLD Archives catalog** automation in Codex on the publishing Mac checks the public metadata API every 30 minutes while the device is available. It runs `node scripts/refresh-latest-leaks.mjs` and `node scripts/refresh-catalog-activity.mjs`, validates both snapshots, and publishes changes to `main` for Pages to deploy. Failed checks keep the last successful snapshots. The **Refresh latest leaks** GitHub Actions workflow provides a manual check for maintainers. The source returned HTTP 403 to the GitHub-hosted runner during setup.

An initial check covers the preceding 24 hours. Subsequent checks follow the source cursor back to the last checkpoint with a two-day overlap. The monitor ignores older catalog backfills whose documented surfacing predates the report by more than seven days. Home shows up to eight automatically reported editions alongside the manually maintained entries in `latest-leaks-config.mjs`. The full set remains searchable under **Versions & sessions**. The date on each card identifies whether it came from the documented surfacing date or the source report. The Latest Leaks play button uses an exact public Cloud Audio match. The title opens recording details, including when the cloud edition is unavailable. Drive recordings remain playable from the library and Versions & sessions.


The same half-hourly check refreshes **Catalog updates** on Home. Its most recent 40 source reports cover songs, studio sessions, projects, cover updates, catalog corrections, and notices that files or lyrics have been listed. The recorded date is when the source reported the change. A listing on this feed does not publish media to Cloud Audio. The workflow saves both metadata snapshots only after both checks and validation succeed.
