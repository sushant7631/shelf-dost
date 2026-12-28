#!/usr/bin/env bash
# Merge a screen recording with a voiceover and normalise loudness to -14 LUFS.
# Usage:
#   bash scripts/mux_demo_video.sh SCREEN_RECORDING VOICEOVER [OUTPUT.mp4]
# Does not upload, publish, or spend anything.
set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" || $# -lt 2 ]]; then
  echo "Usage: bash scripts/mux_demo_video.sh SCREEN_RECORDING VOICEOVER [OUTPUT.mp4]"
  echo "Merges the voiceover onto the screen recording and normalises audio to -14 LUFS."
  exit $([[ $# -lt 2 && "${1:-}" != "-h" && "${1:-}" != "--help" ]] && echo 2 || echo 0)
fi

VIDEO=$1
AUDIO=$2
OUT=${3:-demo-with-voiceover.mp4}

if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "ffmpeg and ffprobe are required." >&2
  exit 1
fi
if [[ ! -f "$VIDEO" ]]; then
  echo "Screen recording not found: $VIDEO" >&2
  exit 1
fi
if [[ ! -f "$AUDIO" ]]; then
  echo "Voiceover not found: $AUDIO" >&2
  exit 1
fi

dur() {
  ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$1"
}

VDUR=$(dur "$VIDEO")
ADUR=$(dur "$AUDIO")

# Keep the longer of the two so neither the picture nor the voice is cut off.
# If the voice is longer, hold the last video frame. If the picture is longer, pad the voice with silence.
python3 - "$VDUR" "$ADUR" << 'PY' > /tmp/mux_demo_pad_flags_$$.txt
import sys
v = float(sys.argv[1])
a = float(sys.argv[2])
target = max(v, a)
vpad = max(0.0, target - v)
apad = max(0.0, target - a)
print(f"{target:.3f}")
print(f"{vpad:.3f}")
print(f"{apad:.3f}")
PY
TARGET=$(sed -n '1p' /tmp/mux_demo_pad_flags_$$.txt)
VPAD=$(sed -n '2p' /tmp/mux_demo_pad_flags_$$.txt)
APAD=$(sed -n '3p' /tmp/mux_demo_pad_flags_$$.txt)
rm -f /tmp/mux_demo_pad_flags_$$.txt

MEASURE=$(mktemp)
ffmpeg -hide_banner -nostats -i "$AUDIO" -af "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json" -f null - 2>"$MEASURE" || {
  echo "Could not measure voiceover loudness." >&2
  cat "$MEASURE" >&2
  rm -f "$MEASURE"
  exit 1
}

read_json() {
  python3 - "$MEASURE" "$1" << 'PY'
import json, sys, re
text = open(sys.argv[1], encoding="utf-8", errors="replace").read()
start = text.rfind("{")
end = text.rfind("}")
data = json.loads(text[start:end+1])
print(data[sys.argv[2]])
PY
}

MI=$(read_json input_i)
MTP=$(read_json input_tp)
MLRA=$(read_json input_lra)
MTHRESH=$(read_json input_thresh)
MOFF=$(read_json target_offset)
rm -f "$MEASURE"

AF="loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${MI}:measured_TP=${MTP}:measured_LRA=${MLRA}:measured_thresh=${MTHRESH}:offset=${MOFF}:linear=true:print_format=summary"
if python3 -c "import sys; sys.exit(0 if float('${APAD}') > 0.05 else 1)"; then
  AF="${AF},apad=pad_dur=${APAD}"
fi

VF="scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p"
if python3 -c "import sys; sys.exit(0 if float('${VPAD}') > 0.05 else 1)"; then
  VF="${VF},tpad=stop_mode=clone:stop_duration=${VPAD}"
fi

mkdir -p "$(dirname "$OUT")"

ffmpeg -hide_banner -y \
  -i "$VIDEO" -i "$AUDIO" \
  -filter_complex "[0:v]${VF}[v];[1:a]${AF}[a]" \
  -map "[v]" -map "[a]" \
  -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -ar 48000 \
  -t "$TARGET" \
  -movflags +faststart \
  "$OUT"

echo "Wrote $OUT"
echo "Target loudness: -14 LUFS integrated"
ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$OUT"
