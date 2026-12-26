const waiting = 'Sharing is on. Play a song on this computer to show it on Discord.';

export function discordStatusText(status, track) {
  if (!status?.configured) return 'Set WRLD_DISCORD_APPLICATION_ID in the desktop companion, then restart it. See Setup details.';
  if (status.error) return 'Discord reported: ' + status.error;
  if (status.state === 'connecting') return 'Connecting to the Discord desktop app…';
  if (!track) return waiting;
  if (status.connected && status.enabled) {
    if (status.activitySet === true) return 'Discord accepted this song. Open your Discord profile to see the activity.';
    if (status.activitySet === false) return 'Connected to Discord. Waiting for it to accept this song.';
    return 'Connected to the Discord desktop app. Check your profile’s activity.';
  }
  return 'Open the Discord desktop app and the WRLD desktop companion, then select Retry connection.';
}

export function createDiscordSharing({ request, readTrack, isPlaying, isOwner, claim, report, now = Date.now }) {
  let enabled = false, revision = 0, lastSend = -Infinity;
  let sending = false, queued = false, participated = false;
  let writes = Promise.resolve();

  // Serializing bridge writes keeps an older in-flight publish ahead of an explicit clear.
  function write(action) {
    const result = writes.then(action);
    writes = result.catch(() => {});
    return result;
  }
  const current = rev => enabled && revision === rev && isOwner();

  async function sync(force = false, allowPaused = false) {
    if (!enabled || !isOwner() || (!isPlaying() && !(allowPaused && participated))) return;
    if (!force && now() - lastSend < 12000) return;
    if (sending) { queued = true; return; }
    sending = true;
    lastSend = now();
    const rev = revision;
    try {
      const payload = await readTrack();
      if (!payload?.track || !current(rev)) return;
      const status = await write(() => {
        if (!current(rev)) return null;
        participated = true;
        return request('/presence', { enabled: true, ...payload });
      });
      if (status && current(rev)) report(discordStatusText(status, payload.track));
    } catch (error) {
      if (current(rev)) report(error.message);
    } finally {
      sending = false;
      if (queued) { queued = false; void sync(true, true); }
    }
  }

  async function retry() {
    if (!enabled) return;
    if (isPlaying()) { claim(); return sync(true); }
    if (participated && isOwner()) return sync(true, true);
    const rev = revision;
    try {
      const status = await request('/status');
      if (enabled && rev === revision && !isPlaying()) report(discordStatusText(status, null));
    } catch (error) {
      if (enabled && rev === revision && !isPlaying()) report(error.message);
    }
  }

  function setEnabled(value, explicitlyChanged = false) {
    const shouldClear = explicitlyChanged || participated;
    revision++;
    enabled = value;
    participated = false;
    queued = false;
    lastSend = -Infinity;
    if (value) return retry();
    report('Off · your listening stays private.');
    if (shouldClear) return write(() => request('/presence', { enabled: false })).catch(error => {
      if (!enabled) report('Sharing is off here. Could not clear Discord. ' + error.message);
    });
  }

  function playbackStarted() {
    if (!enabled) return;
    claim();
    return sync(true);
  }

  return { setEnabled, retry, playbackStarted, paused: () => sync(true, true), sync };
}
