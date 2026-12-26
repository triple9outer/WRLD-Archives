# WRLD AI Local Assistant

WRLD AI is a separate local desktop companion. Chat requests go to Ollama at `127.0.0.1` and are not sent to a cloud AI service. Conversations stay in the open browser tab and are not saved by the app.

The corner avatar inside the assistant window is an original 8-bit WRLD/999 themed character. Speech uses an English voice already installed on macOS, with a relaxed pace and gently lowered pitch. This is an original system voice, not Juice WRLD’s voice or an imitation of him.

## Start it

Requirements: macOS 14 or newer, Node.js 22 or newer, Ollama, and the `qwen3:1.7b` local model.

1. Install Ollama from [ollama.com/download/mac](https://ollama.com/download/mac).
2. In Terminal, download the local model once:

   ```sh
   ollama pull qwen3:1.7b
   ```

3. Start this app by double-clicking `Launch-WRLD-AI.command`, or run:

   ```sh
   cd desktop-assistant
   node server.mjs
   ```

4. Open <http://127.0.0.1:47821>.

The default workspace is `~/WRLD-AI-Workspace`. Use **Choose workspace** to select another folder. WRLD AI can list, search, and read supported text files only inside that folder. All built-in actions run without an approval prompt: it can create or edit text files, create folders, move or trash workspace files, search and read public web pages, open public websites, and launch Finder, Safari, Music, Notes, Calendar, Calculator, System Settings, or Discord. Before replacing text, it saves a timestamped backup beside the original. File creation and moves never overwrite an existing destination. It can also control play, pause, next, and previous in Apple Music when asked. Web searches send the query to DuckDuckGo Lite; page reads are read-only and cannot access local or private network addresses, submit forms, upload files, or send messages. It has no terminal or arbitrary command tool, cannot access files outside the chosen workspace, and cannot change protected system settings. macOS still controls its own privacy permissions.

## Discord bot

The optional Discord bot adds `/wrld-search` and `/wrld-ai` for everyone in one configured server. Search reads the public Juice WRLD metadata API. The AI command uses the local Ollama model and relevant catalog metadata; it does not have access to the Mac workspace or desktop controls. Replies are private to the person who invoked the command, and each user is rate-limited.

1. Create a Discord application and bot in the [Discord Developer Portal](https://discord.com/developers/applications).
2. Invite it to your server with the `bot` and `applications.commands` scopes. It needs no Administrator permission and does not request message-history or message-content intents.
3. Copy `.env.example` to `.env`. Set the bot token, application ID, and server ID. Keep `.env` private; it is ignored by Git.
4. From this directory, run `npm install` once, then `npm run discord`.

The bot must stay running for slash commands to respond. This source package does not contain your Discord credentials or automatically create the Discord application.

## Discord listening status (Rich Presence)

Turn on **Share my listening status** to send the current song, album, playback time and public cover to Discord. The companion connects to the running Discord desktop client using its local Rich Presence interface. The sharing switch also clears the activity when turned off.

1. In the Discord Developer Portal, create or choose an application and copy its Application ID into `WRLD_DISCORD_APPLICATION_ID` in `.env`.
2. Start the desktop companion and Discord on the same computer. The companion accepts presence requests from the production WRLD Archives site. For another hosted copy, set `WRLD_ARCHIVES_ORIGIN` to its exact origin and restart the companion.
3. Open the music page, expand **Listening status** and enable sharing. Allow your browser to reach the local companion if prompted. Discord’s activity privacy settings control who can see it.

With Node.js 22 or newer, running `node server.mjs` from `desktop-assistant` starts the companion for Discord sharing. Ollama is used for AI chat. In **Home → Listening status**, **Retry connection** checks the companion again. While a song plays, “Discord accepted this song” means the desktop client acknowledged the activity. To see it, open your Discord profile on the same account. Discord’s activity privacy setting controls whether other people can see it. Playback on a phone or tablet currently cannot publish this activity through the desktop companion.

The app checks the playing file’s embedded artwork against the archive’s published assets, then looks for public track or album art. For a local image you have permission to publish, open **Cover setup**, enter your publisher token, confirm permission and enable **Publish local covers for Discord**. Published images remain in R2 until removed there. When you hide unreleased titles, their artwork stays private. [Discord Rich Presence documentation](https://docs.discord.com/developers/discord-social-sdk/development-guides/setting-rich-presence)

## Reimagined Discography AI

The fan-made project pages can send a question and catalog-only context to `POST /api/archive/ask` on this computer. The route uses the local Ollama model without file, web, or desktop tools, accepts requests only from loopback or the exact `WRLD_ARCHIVES_ORIGIN`, and limits use to 10 questions per minute. For a hosted page, set `WRLD_ARCHIVES_ORIGIN` to that exact site origin in `desktop-assistant/.env` and restart the companion; for the companion's own local page, leave it blank. Start Ollama and this companion to use the in-app WRLD AI panel. Only tracklist and catalog metadata plus the typed question are sent; no audio or lyrics are included.

## Local model

The default model is `qwen3:1.7b`. Ollama lists this model at about 1.4 GB. The app sends chat only to the local Ollama endpoint. Do not enable a cloud model in Ollama if you want to keep inference local.

## Limits

This assistant is a starting point, not a system administrator. It cannot perform every possible computer task. Its tools are limited to the selected workspace and the listed app, browser, and Apple Music controls.
