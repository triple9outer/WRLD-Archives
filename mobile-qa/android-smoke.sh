#!/usr/bin/env bash
# Inspect and run the existing QA artifact on an isolated Android emulator.
set -euo pipefail

if [[ $# -ne 2 || "$1" != /*.apk || ! -f "$1" ]]; then
  echo "Usage: $0 /absolute/path/to/WRLD-Archives-qa.apk output-directory" >&2
  exit 2
fi
apk=$1
output=$2
package=com.wrldarchives.mobile
build_tools_root=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Android SDK required}}/build-tools
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
die() { echo "$*" >&2; exit 1; }

# Use the newest installed non-preview SDK build tools with both utilities.
build_tools=$(python3 - "$build_tools_root" <<'PY'
from pathlib import Path
import re, sys
tools = [p for p in Path(sys.argv[1]).iterdir() if re.fullmatch(r'\d+(\.\d+)*', p.name)
         and all((p / exe).is_file() for exe in ('aapt', 'apksigner'))]
if not tools:
    sys.exit('Android SDK Build Tools with aapt and apksigner required.')
print(max(tools, key=lambda p: tuple(map(int, p.name.split('.')))))
PY
)
"$build_tools/aapt" dump badging "$apk" > "$work/badging"
grep -Fq "package: name='$package'" "$work/badging" || die "Unexpected Android package."
if grep -q '^application-debuggable' "$work/badging"; then die "Expected a non-debuggable release build."; fi
"$build_tools/apksigner" verify "$apk"
unzip -Z1 "$apk" > "$work/entries"
grep -Fxq 'assets/index.android.bundle' "$work/entries" || die "Embedded release bundle missing."
grep -Eq '^lib/x86_64/[^/]+\.so$' "$work/entries" || die "x86_64 native libraries missing."

adb_args=(-e)
if [[ -n ${ANDROID_SERIAL:-} ]]; then adb_args=(-s "$ANDROID_SERIAL"); fi
device() { adb "${adb_args[@]}" "$@"; }
prop() { device shell getprop "$1" | tr -d '\r'; }
[[ $(prop ro.boot.qemu) == 1 || $(prop ro.kernel.qemu) == 1 ]] || die "An Android emulator is required."
[[ $(prop ro.product.cpu.abi) == x86_64 ]] || die "An x86_64 emulator is required."
serial=$(device get-serialno | tr -d '\r')
# Android's built-in hierarchy dumper waits for a full second of idle time.
# Use a test-only accessibility client so the 500 ms player clock can stay live.
python3 -m venv "$work/venv"
"$work/venv/bin/python" -m pip --disable-pip-version-check install -q 'uiautomator2==3.4.2'
cat > "$work/snapshot.py" <<'PYTHON'
import pathlib, sys
import uiautomator2

device = uiautomator2.connect(sys.argv[1])
device.jsonrpc.setConfigurator({"waitForIdleTimeout": 0, "waitForSelectorTimeout": 0})
pathlib.Path(sys.argv[2]).write_text(device.dump_hierarchy(), encoding='utf-8')
PYTHON
device shell wm size 1080x1920
device shell wm density 420
device shell settings put system accelerometer_rotation 0
device shell settings put system user_rotation 0
device shell wm dismiss-keyguard
device install -r "$apk"
activity=$(device shell cmd package resolve-activity --brief -a android.intent.action.MAIN \
  -c android.intent.category.LAUNCHER "$package" | tr -d '\r' | tail -1)
[[ $activity == "$package/"* ]] || die "The installed app has no launcher activity."
device shell am start -W -n "$activity"

cat > "$work/check.py" <<'PY'
import re, sys
import xml.etree.ElementTree as ET

path, stage, package, selected_file = sys.argv[1:]
try:
    root = ET.parse(path)
except ET.ParseError:
    sys.exit(1)
nodes = [n.attrib for n in root.iter('node') if n.get('package') == package]
labels = {n.get(key, '') for n in nodes for key in ('text', 'content-desc')}
failures = ('Could not load the library', 'No recordings have been published', 'Playback could not', 'This recording is taking too long')
for label in labels:
    if label.startswith(failures):
        print(label, file=sys.stderr)
        sys.exit(2)
if not {'WRLD Archives', 'Recordings', 'Search recordings'} <= labels:
    sys.exit(1)
if stage == 'library':
    for node in nodes:
        label = node.get('content-desc', '')
        if not label.startswith('Play ') or not label[5:].strip() or node.get('clickable') != 'true' or node.get('enabled') != 'true':
            continue
        bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if not bounds:
            continue
        x1, y1, x2, y2 = map(int, bounds.groups())
        if not (0 <= x1 < x2 <= 1080 and 0 <= y1 < y2 <= 1920 and y2-y1 >= 48):
            continue
        with open(selected_file, 'w') as output:
            output.write(label[5:])
        print((x1+x2)//2, (y1+y2)//2)
        sys.exit(0)
else:
    if {'NOW PLAYING', 'Pause'} <= labels:
        with open(selected_file) as source:
            selected = source.read()
        # Track labels may append a version to the actual Now Playing title.
        headings = [n['text'] for n in nodes if n.get('text')]
        next_title = next((title for heading, title in zip(headings, headings[1:]) if heading == 'NOW PLAYING'), '')
        if next_title and (selected == next_title or selected.startswith(next_title+' ')):
            for label in labels:
                timer = re.fullmatch(r'(\d+):(\d{2}) / (\d+):(\d{2})', label)
                if timer:
                    m, s, total_m, total_s = map(int, timer.groups())
                    if 0 < 60*m+s <= 60*total_m+total_s:
                        sys.exit(0)
sys.exit(1)
PY

wait_for_ui() {
  local stage=$1 result deadline=$((SECONDS+90))
  while (( SECONDS < deadline )); do
    if timeout 30s "$work/venv/bin/python" "$work/snapshot.py" "$serial" "$work/ui.xml"; then
      if python3 "$work/check.py" "$work/ui.xml" "$stage" "$package" "$work/selected" > "$work/tap"; then
        return 0
      else
        result=$?
        if [[ $result != 1 ]]; then return "$result"; fi
      fi
    fi
    sleep 1
  done
  if [[ -s "$work/ui.xml" ]]; then
    python3 - "$work/ui.xml" "$package" <<'PYTHON'
import sys, xml.etree.ElementTree as ET
for n in ET.parse(sys.argv[1]).iter('node'):
    if n.get('package') == sys.argv[2]:
        label = n.get('text') or n.get('content-desc')
        if label:
            print(label[:120], file=sys.stderr)
PYTHON
  fi
  die "Timed out waiting for the native $stage view on $activity."
}

# Encode the exact emulator pixels as an opaque RGB PNG, a Play Store image format.
capture() {
  device exec-out screencap > "$work/raw"
  python3 - "$work/raw" "$work/$1" <<'PY'
import pathlib, struct, sys, zlib
raw = pathlib.Path(sys.argv[1]).read_bytes()
width, height, fmt = struct.unpack_from('<III', raw)
header = len(raw) - width*height*4
if (width, height) != (1080, 1920) or fmt not in (1, 2) or header not in (12, 16):
    sys.exit('Expected a portrait 1080x1920 RGBA/RGBX Android screenshot.')
pixels = memoryview(raw)[header:]
stride = 1 + width*3
rows = bytearray(stride*height)
for row in range(height):
    start = width*4*row
    rgba = pixels[start:start+width*4]
    line = memoryview(rows)[row*stride+1:(row+1)*stride]
    for c in range(3):
        line[c::3] = rgba[c::4]
def chunk(name, payload):
    return struct.pack('>I', len(payload))+name+payload+struct.pack('>I', zlib.crc32(name+payload))
png = (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,2,0,0,0))
       +chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b''))
pathlib.Path(sys.argv[2]).write_bytes(png)
PY
}

wait_for_ui library
read -r x y < "$work/tap"
capture library.png
device shell input tap "$x" "$y"
wait_for_ui playback
capture now-playing.png
mkdir -p "$output"
cp "$work/library.png" "$work/now-playing.png" "$output/"
echo "Verified the native catalog and active playback. Saved both 1080x1920 screenshots."
