import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Linking, Pressable, StatusBar,
  StyleSheet, Text, TextInput, View, useWindowDimensions
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { setAudioModeAsync, useAudioPlaylist, useAudioPlaylistStatus } from 'expo-audio';
import { cloudListUrl, parseLibrary, searchLibrary, site, timeLabel } from './library.mjs';

const queueSize = 25;

function Cover({ track, size }) {
  const [failed, setFailed] = useState('');
  const url = track.cover;
  if (!url || url === failed) return null;
  return <Image accessible={false} source={{ uri: url }} onError={() => setFailed(url)}
    style={{ width: size, height: size, borderRadius: 8 }} />;
}

function Action({ label, onPress, primary = false, disabled = false, accessibilityLabel }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.action, primary && styles.primary, disabled && styles.disabled, pressed && styles.pressed]}>
    <Text style={[styles.actionText, primary && styles.primaryText]}>{label}</Text>
  </Pressable>;
}

async function openPage(path) {
  try { await Linking.openURL(site + path); }
  catch { Alert.alert('Could not open the archive', 'Check your connection and try again.'); }
}

function Player({ tracks, onCurrent }) {
  const sources = useMemo(() => tracks.map(track => ({ uri: track.url, name: track.title })), [tracks]);
  const playlist = useAudioPlaylist({ sources, updateInterval: 500, loop: 'none' });
  const status = useAudioPlaylistStatus(playlist);
  const [audioIssue, setAudioIssue] = useState('');
  const index = Math.max(0, Math.min(status.currentIndex, tracks.length - 1));
  const current = tracks[index];
  const [restart, setRestart] = useState(0);

  useEffect(() => {
    let active = true;
    setAudioIssue('');
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' })
      .then(() => {
        if (!active) return;
        playlist.setActiveForLockScreen(true);
        playlist.play();
      })
      .catch(() => { if (active) setAudioIssue('Playback could not start.'); });
    return () => { active = false; };
  }, [playlist, restart]);

  useEffect(() => {
    onCurrent(current.id);
    if (status.isLoaded) {
      playlist.updateLockScreenMetadata({ title: current.title, artist: current.artist,
        albumTitle: current.album, artworkUrl: current.cover || undefined });
    }
  }, [current, status.isLoaded, playlist, onCurrent]);

  useEffect(() => {
    if (status.isLoaded) { setAudioIssue(''); return; }
    const timer = setTimeout(() => setAudioIssue('This recording is taking too long to load.'), 20000);
    return () => clearTimeout(timer);
  }, [current, status.isLoaded, restart]);

  async function toggle() {
    if (status.playing) { playlist.pause(); return; }
    if (status.duration > 0 && status.currentTime >= status.duration - 0.25) await playlist.seekTo(0);
    playlist.play();
  }

  const next = tracks[index + 1];
  return <View style={styles.player}>
    <View style={styles.trackRow}>
      <Cover track={current} size={48} />
      <View style={styles.fill}>
        <Text style={styles.kicker}>NOW PLAYING</Text>
        <Text style={styles.song}>{current.title}</Text>
        <Text style={styles.detail}>{[current.artist, current.version].filter(Boolean).join(' · ')}</Text>
        {current.coverCredit ? <Text style={styles.detail}>{current.coverCredit}</Text> : null}
      </View>
    </View>
    <View style={styles.timeline}>
      <View style={styles.rail}><View style={[styles.position, { width: (status.duration ? Math.min(100, status.currentTime * 100 / status.duration) : 0) + '%' }]} /></View>
      <Text style={styles.time}>{timeLabel(status.currentTime)} / {timeLabel(status.duration)}</Text>
    </View>
    <View style={styles.actions}>
      <Action label="Previous" disabled={index === 0} onPress={() => playlist.previous()} />
      <Action label={status.playing ? 'Pause' : 'Play'} primary onPress={() => { void toggle().catch(() => setAudioIssue('Playback could not resume.')); }} />
      <Action label="Next" disabled={!next} onPress={() => playlist.next()} />
    </View>
    {audioIssue ? <View style={styles.feedback}>
      <Text accessibilityLiveRegion="polite" style={styles.detail}>{audioIssue}</Text>
      <Action label="Retry" onPress={() => setRestart(value => value + 1)} />
    </View> : <Text numberOfLines={1} style={styles.next}>{next ? 'Up next · ' + next.title : 'Last in queue'}</Text>}
  </View>;
}

function Archive() {
  const [library, setLibrary] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [update, setUpdate] = useState(0);
  const [query, setQuery] = useState('');
  const [queue, setQueue] = useState(null);
  const [currentId, setCurrentId] = useState('');
  const { height, width } = useWindowDimensions();
  const compact = height < 530 && width > height;
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    setBusy(true); setError('');
    (async () => {
      const response = await fetch(cloudListUrl, { signal: controller.signal });
      if (!response.ok) throw Error(String(response.status));
      const songs = parseLibrary(await response.json());
      if (active) setLibrary(songs);
    })().catch(() => {
      if (active) setError('Could not load the library. Check your connection and try again.');
    }).finally(() => { clearTimeout(timer); if (active) setBusy(false); });
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [update]);
  const reload = useCallback(() => setUpdate(n => n + 1), []);
  const matches = useMemo(() => searchLibrary(library, query), [library, query]);

  function select(index) {
    const tracks = matches.slice(index, index + queueSize);
    if (!tracks.length) return;
    setCurrentId(tracks[0].id);
    setQueue(previous => ({ revision: (previous?.revision || 0) + 1, tracks }));
  }
  return <SafeAreaView style={styles.screen}>
    <StatusBar barStyle="light-content" />
    <View style={[styles.content, compact && styles.compact]}>
      <View style={styles.fill}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.brand}>WRLD Archives</Text>
          <View style={styles.actions}>
            <Action label="Full archive ↗" onPress={() => openPage('/')} />
            <Action label="Guide ↗" onPress={() => openPage('/#guide')} />
          </View>
        </View>
        <Text accessibilityRole="header" style={styles.heading}>Recordings</Text>
        <TextInput accessibilityLabel="Search recordings" style={styles.search}
          placeholder="Search songs, versions, or albums" placeholderTextColor="#b7a8c3"
          value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
        {error ? <View style={styles.feedback}>
          <Text accessibilityRole="alert" style={[styles.detail, styles.fill]}>{error}</Text>
          <Action label="Retry" onPress={reload} disabled={busy} />
        </View> : null}
        <FlatList data={matches} extraData={currentId} keyExtractor={track => track.id}
          keyboardShouldPersistTaps="handled" refreshing={busy && library.length > 0} onRefresh={reload}
          ListEmptyComponent={busy ? <ActivityIndicator color="#cd9bfa" style={styles.empty} /> :
            error ? null : <Text style={styles.empty}>{query ? 'No matching recordings.' : 'No recordings have been published yet.'}</Text>}
          renderItem={({ item, index }) => <Pressable accessibilityRole="button" accessibilityLabel={'Play ' + [item.title, item.version].filter(Boolean).join(' ')}
            accessibilityState={{selected:currentId === item.id}} style={({ pressed }) => [styles.row, currentId === item.id && styles.selected, pressed && styles.pressed]} onPress={() => select(index)}>
            <Cover track={item} size={46} />
            <View style={styles.fill}><Text numberOfLines={2} style={styles.song}>{item.title}</Text>
              <Text numberOfLines={2} style={styles.detail}>{[item.artist, item.version, item.album].filter(Boolean).join(' · ')}</Text></View>
            <Text accessible={false} style={styles.playIcon}>▶</Text>
          </Pressable>} />
      </View>
      {queue && <View style={compact && styles.sidePlayer}>
        <Player key={queue.revision} tracks={queue.tracks} onCurrent={setCurrentId} />
      </View>}
    </View>
  </SafeAreaView>;
}

export default function App() { return <SafeAreaProvider><Archive /></SafeAreaProvider>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#100c16' },
  content: { flex: 1, paddingHorizontal: 16, alignSelf: 'center', width: '100%', maxWidth: 920 },
  compact: { flexDirection: 'row', gap: 16 }, sidePlayer: { width: '43%', justifyContent:'center' }, fill: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 4, marginTop: 6 },
  brand: { color: '#f3ecfa', fontSize: 19, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  action: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#35273f' },
  actionText: { color: '#f2eaf7', fontWeight: '600' }, primary: { backgroundColor: '#c799f4', paddingHorizontal: 23 }, primaryText: { color: '#20102e' },
  disabled: { opacity: 0.45 }, pressed: { opacity: 0.73 },
  heading: { color: '#faf5ff', fontSize: 32, fontWeight: '800', marginTop: 10, marginBottom: 10 },
  search: { minHeight: 46, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, borderColor: '#684c78', borderWidth: 1, color: '#fff', backgroundColor: '#251d2d', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems:'center', gap:12, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12 }, selected: { backgroundColor:'#302038' },
  song: { color:'#f8f2fd', fontSize:16, fontWeight:'700' }, detail: { color:'#c2b2cb', fontSize:13, marginTop:2 },
  playIcon:{color:'#cd9bfa',fontSize:17,paddingHorizontal:7}, empty:{color:'#d7c7e0',textAlign:'center',padding:24},
  player: { backgroundColor:'#25192e', borderRadius:18, borderColor:'#644674',borderWidth:1, padding:14, marginVertical:8 }, trackRow: { flexDirection:'row', alignItems:'center', gap:12 },
  kicker: { color:'#d7adef', fontWeight:'700', fontSize:10, letterSpacing:1.1, marginBottom:3 },
  timeline:{flexDirection:'row',alignItems:'center',gap:8,marginVertical:8}, rail:{height:4,borderRadius:2,backgroundColor:'#5a4563',flex:1,overflow:'hidden'}, position:{backgroundColor:'#d5a1ff',height:4},
  time:{color:'#c8bbd0',fontVariant:['tabular-nums'],fontSize:12},next:{color:'#c5b7ce',marginTop:7,fontSize:13},feedback:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,marginVertical:6}
});
