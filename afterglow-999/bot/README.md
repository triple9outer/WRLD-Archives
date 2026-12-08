# AFTERGLOW 999 Discord helper

This is a small interaction-endpoint bot scaffold. It answers slash commands for the daily pick, WRLDle, mood suggestions, official release notes, help, and community rules. Every answer is ephemeral, so only the person who ran the command sees it.

## Scope

- Slash commands only; it does not read messages, chat history, member lists, or voice channels.
- No moderation, role management, file hosting, audio downloads, or administrator permissions.
- It replies only when someone invokes a command.
- The music recommendations refer to officially released tracks. The bot does not serve audio.

## Setup when ready to install

1. Create an application in the Discord Developer Portal and copy its application ID, public key, and bot token into `bot/.env` using `.env.example` as a guide. Keep `.env` private and out of source control.
2. Set the Interactions Endpoint URL to the public HTTPS URL ending in `/interactions`. The Node server listens on `127.0.0.1`; put it behind a trusted HTTPS reverse proxy or host it on a service that provides HTTPS.
3. Install slash commands with `npm run register`. Set `DISCORD_GUILD_ID` for a single-server test; leave it unset to register globally.
4. If adding a bot user to the server, use only the `applications.commands` and `bot` install scopes with zero gateway intents and zero server permissions. The slash-command interaction endpoint is enough for the features here.

The scaffold is not registered, hosted, or connected to AFTERGLOW 999 yet. Do not paste a bot token into chat.
