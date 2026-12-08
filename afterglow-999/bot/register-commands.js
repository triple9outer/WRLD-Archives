import { loadLocalEnv } from './env.js';

loadLocalEnv();

const applicationId = process.env.DISCORD_APPLICATION_ID;
const botToken = process.env.DISCORD_BOT_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;

if (!applicationId || !botToken) {
  throw new Error('Set DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN in the environment or bot/.env first.');
}

const commands = [
  { name: 'help', description: 'Show AFTERGLOW 999 helper commands' },
  { name: 'daily', description: 'Get today’s official AFTERGLOW listening pick' },
  { name: 'wrldle', description: 'Get today’s Juice WRLD catalog clue' },
  { name: 'guess', description: 'Submit your WRLDle answer privately', options: [{ type: 3, name: 'answer', description: 'The track title you are guessing', required: true, max_length: 100 }] },
  { name: 'mood', description: 'Get a released-track pick for your mood', options: [{ type: 3, name: 'feeling', description: 'Choose a listening mood', required: true, choices: [{ name: 'Thoughtful', value: 'reflective' }, { name: 'Melodic', value: 'melodic' }, { name: 'In motion', value: 'energy' }] }] },
  { name: 'release', description: 'See the latest official catalog update' },
  { name: 'rules', description: 'Show the AFTERGLOW community basics' }
];

const route = guildId
  ? `applications/${applicationId}/guilds/${guildId}/commands`
  : `applications/${applicationId}/commands`;
const result = await fetch(`https://discord.com/api/v10/${route}`, {
  method: 'PUT',
  headers: { authorization: `Bot ${botToken}`, 'content-type': 'application/json' },
  body: JSON.stringify(commands)
});

if (!result.ok) {
  const detail = await result.text();
  throw new Error(`Discord command registration failed (${result.status}): ${detail.slice(0, 500)}`);
}

const registered = await result.json();
process.stdout.write(`Registered ${registered.length} AFTERGLOW 999 slash commands${guildId ? ' for the selected test server' : ' globally'}.\n`);
