import { createServer } from 'node:http';
import { createPublicKey, verify } from 'node:crypto';
import { loadLocalEnv } from './env.js';

loadLocalEnv();

const port = Number(process.env.PORT || 8787);
const publicKeyHex = process.env.DISCORD_PUBLIC_KEY || '';
const publicKeyBytes = /^[a-f0-9]{64}$/i.test(publicKeyHex) ? Buffer.from(publicKeyHex, 'hex') : null;
const ed25519SpkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
const quizzes = [
  { clue: 'A signature melodic single from the 2018 debut studio album.', answer: 'Lucid Dreams' },
  { clue: 'A bright, high-energy collaboration with Marshmello from Legends Never Die.', answer: 'Come & Go' },
  { clue: 'A 2020 track with an official animated music video.', answer: 'Wishing Well' },
  { clue: 'A piano-led single from Death Race for Love.', answer: 'Robbery' },
  { clue: 'A collaboration with Future from WRLD ON DRUGS.', answer: 'Fine China' },
  { clue: 'An early single from Legends Never Die.', answer: 'Righteous' },
  { clue: 'A high-intensity track from Fighting Demons.', answer: 'Burn' }
];
const dailyPicks = [
  { title: 'We Don’t Get Along', context: '2026 single with Marshmello' },
  { title: 'The Way', context: '2025 collaboration with XXXTENTACION' },
  { title: 'Face 2 Face', context: '2022 single with an official video' },
  { title: 'In My Head', context: '2022 single with an official video' },
  { title: 'Wishing Well', context: 'Legends Never Die · 2020' },
  { title: 'Robbery', context: 'Death Race for Love · 2019' },
  { title: 'All Girls Are the Same', context: 'Goodbye & Good Riddance · 2018' }
];
const moodPicks = {
  reflective: 'Try “Wishing Well” or “Righteous” for a thoughtful listen.',
  melodic: 'Try “The Way” or “In My Head” for a melodic set.',
  energy: 'Try “Come & Go” or “We Don’t Get Along” for a lift in energy.'
};

function dayIndex(length) {
  return Math.floor(Date.now() / 86400000) % length;
}

function response(content) {
  return { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } };
}

function commandReply(interaction) {
  const name = interaction.data?.name;
  const options = interaction.data?.options || [];
  const option = key => options.find(item => item.name === key)?.value;

  if (name === 'help') {
    return response('AFTERGLOW 999 commands: `/daily`, `/wrldle`, `/guess`, `/mood`, `/release`, and `/rules`. Replies are private to you.');
  }
  if (name === 'daily') {
    const pick = dailyPicks[dayIndex(dailyPicks.length)];
    return response(`✳ **Today’s AFTERGLOW pick:** ${pick.title}\n${pick.context}\nFind the official video in the AFTERGLOW 999 app when it’s available.`);
  }
  if (name === 'wrldle') {
    const quiz = quizzes[dayIndex(quizzes.length)];
    return response(`✳ **Today’s clue:** ${quiz.clue}\nSend your guess with `/guess answer:` and a track title.`);
  }
  if (name === 'guess') {
    const quiz = quizzes[dayIndex(quizzes.length)];
    const guess = String(option('answer') || '').trim();
    return response(guess.toLocaleLowerCase() === quiz.answer.toLocaleLowerCase()
      ? 'That’s it! Come back tomorrow for another clue.'
      : 'Not quite. Try another title, or use `/wrldle` to see today’s clue again.');
  }
  if (name === 'mood') {
    const mood = option('feeling');
    return response(moodPicks[mood] || 'Pick a feeling: reflective, melodic, or energy.');
  }
  if (name === 'release') {
    return response('The newest official catalog entry listed here is **“We Don’t Get Along”** by Juice WRLD and Marshmello (2026). AFTERGLOW tracks only officially released music.');
  }
  if (name === 'rules') {
    return response('Keep AFTERGLOW kind and safe for all ages. Respect people, protect personal information, avoid spam and scams, and share official music links only. No leaked files, unlicensed downloads, or group-buy links. Follow Discord’s Community Guidelines and the server’s #rules.');
  }
  return response('I don’t recognize that command. Use `/help` to see what I can do.');
}

function isValidSignature(timestamp, signatureHex, body) {
  if (!publicKeyBytes || !/^\d{10,}$/.test(timestamp) || !/^[a-f0-9]{128}$/i.test(signatureHex)) return false;
  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (ageSeconds > 300) return false;
  try {
    const key = createPublicKey({
      key: Buffer.concat([ed25519SpkiPrefix, publicKeyBytes]),
      format: 'der',
      type: 'spki'
    });
    return verify(null, Buffer.concat([Buffer.from(timestamp), body]), key, Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
  res.end(body);
}

const server = createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/interactions') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const chunks = [];
  let size = 0;
  req.on('data', chunk => {
    size += chunk.length;
    if (size > 1_000_000) {
      res.writeHead(413);
      res.end();
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    if (!isValidSignature(req.headers['x-signature-timestamp'] || '', req.headers['x-signature-ed25519'] || '', body)) {
      res.writeHead(401);
      res.end();
      return;
    }

    try {
      const interaction = JSON.parse(body.toString('utf8'));
      if (interaction.type === 1) return sendJson(res, 200, { type: 1 });
      if (interaction.type === 2) return sendJson(res, 200, commandReply(interaction));
      return sendJson(res, 400, { error: 'Unsupported interaction type' });
    } catch {
      return sendJson(res, 400, { error: 'Invalid interaction payload' });
    }
  });
});

if (!publicKeyBytes) {
  process.stderr.write('DISCORD_PUBLIC_KEY must be a 32-byte hex key before the server can accept interactions.\n');
  process.exitCode = 1;
} else {
  server.listen(port, '127.0.0.1', () => {
    process.stdout.write(`AFTERGLOW 999 helper listening on 127.0.0.1:${port}. Expose it through an HTTPS endpoint.\n`);
  });
}
