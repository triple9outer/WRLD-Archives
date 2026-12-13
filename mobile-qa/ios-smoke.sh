#!/bin/bash
# Launch the previously built simulator app and capture its populated native library.
set -euo pipefail

if [[ $# -ne 2 || ! -d "$1" || "$1" != /*.app ]]; then
  echo "Usage: $0 /absolute/path/to/WRLDArchives.app output-directory" >&2
  exit 2
fi

app=$1
mkdir -p "$2"
output=$(cd "$2" && pwd)
bundle=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
if [[ "$bundle" != com.wrldarchives.mobile ]]; then
  echo "Unexpected app bundle: $bundle" >&2
  exit 2
fi
work=$(mktemp -d)
device=""
cleanup() {
  if [[ -n "$device" ]]; then
    xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
    xcrun simctl delete "$device" >/dev/null 2>&1 || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT

# Use the newest installed iOS runtime that supports both requested display classes.
xcrun simctl list runtimes -j >"$work/runtimes.json"
python3 - "$work/runtimes.json" >"$work/models" <<'PY'
import json, re, sys
with open(sys.argv[1]) as source:
    runtimes = json.load(source)["runtimes"]
def version(s):
    return tuple(map(int, re.findall(r"\d+", s)))
for runtime in sorted(runtimes, key=lambda r: version(r["version"]), reverse=True):
    if not runtime.get("isAvailable") or ".iOS-" not in runtime["identifier"]:
        continue
    model_types = runtime.get("supportedDeviceTypes", [])
    phones = [d for d in model_types
              if re.fullmatch(r"iPhone (\d+) Pro Max", d["name"])
              and version(d["name"])[0] >= 16]
    tablets = [d for d in model_types if re.search(r"iPad Pro.*13.inch", d["name"], re.I)]
    if phones and tablets:
        print(runtime["identifier"])
        print(max(phones, key=lambda d: version(d["name"]))["identifier"])
        print(max(tablets, key=lambda d: version(d["name"]))["identifier"])
        break
else:
    sys.exit("No installed iOS runtime supports both a 6.9-inch Pro Max and 13-inch iPad Pro.")
PY
runtime=$(sed -n '1p' "$work/models")
phone=$(sed -n '2p' "$work/models")
tablet=$(sed -n '3p' "$work/models")

# Vision reads the real screenshot. Keep only a fully rendered library view; a splash
# screen or a loaded app shell with a failed network request must never pass this check.
cat >"$work/check.swift" <<'SWIFT'
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

let args = CommandLine.arguments
let input = URL(fileURLWithPath: args[1])
let output = URL(fileURLWithPath: args[3])
guard let source = CGImageSourceCreateWithURL(input as CFURL, nil),
      let type = CGImageSourceGetType(source), type as String == UTType.png.identifier,
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { exit(2) }
let dims = "\(image.width)x\(image.height)"
let allowed = args[2] == "iphone" ? ["1320x2868"] : ["2064x2752"]
guard allowed.contains(dims) else {
    fputs("Unsupported native screen dimensions \(dims) for \(args[2]).\n", stderr)
    exit(2)
}
let request = VNRecognizeTextRequest()
request.recognitionLevel = .fast
request.usesLanguageCorrection = false
request.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(cgImage: image).perform([request])
let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string.lowercased() }
let text = lines.joined(separator: " ")
let populated = lines.contains { $0.contains("juice") && $0.contains("wrld") }
guard text.contains("recordings"), text.contains("archive"), populated else {
    fputs("Waiting for the visible library: \(lines.prefix(12).joined(separator: " | "))\n", stderr)
    exit(3)
}
// Store screenshots must be opaque. Discard only the simulator's unused alpha
// channel, preserving native resolution, colorspace and the exact composition.
let colorSpace = image.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB)!
guard let context = CGContext(data: nil, width: image.width, height: image.height,
                              bitsPerComponent: 8, bytesPerRow: 0, space: colorSpace,
                              bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { exit(2) }
context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
guard let frame = context.makeImage(),
      let dest = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil)
else { exit(2) }
CGImageDestinationAddImage(dest, frame, nil)
guard CGImageDestinationFinalize(dest) else { exit(2) }
print("Verified \(args[2]) native library screenshot, \(dims).")
SWIFT
xcrun --sdk macosx swiftc "$work/check.swift" -o "$work/check"

capture() {
  local model=$1 kind=$2 name=$3
  echo "Testing $model on $runtime"
  device=$(xcrun simctl create "WRLD Smoke $kind" "$model" "$runtime")
  xcrun simctl boot "$device"
  xcrun simctl bootstatus "$device" -b
  xcrun simctl status_bar "$device" override --time '9:41'
  xcrun simctl install "$device" "$app"
  xcrun simctl launch "$device" "$bundle"
  local ready=false
  local attempt result
  for attempt in {1..24}; do
    if xcrun simctl io "$device" screenshot --type=png "$work/frame.png"; then
      if "$work/check" "$work/frame.png" "$kind" "$work/$name"; then
        ready=true
        break
      else
        result=$?
        if [[ $result -ne 3 ]]; then return "$result"; fi
      fi
    fi
    sleep 3
  done
  if [[ "$ready" != true ]]; then
    echo "A populated $kind library did not appear." >&2
    return 1
  fi
  if [[ $(sips -g hasAlpha "$work/$name" | awk '/hasAlpha:/ {print $2}') != no ]]; then
    echo "Screenshot contains an alpha channel" >&2
    return 1
  fi
  xcrun simctl terminate "$device" "$bundle"
  xcrun simctl shutdown "$device"
  xcrun simctl delete "$device"
  device=""
}
capture "$phone" iphone iphone-6.9-recordings.png
capture "$tablet" ipad ipad-13-recordings.png
cp "$work/iphone-6.9-recordings.png" "$work/ipad-13-recordings.png" "$output/"
