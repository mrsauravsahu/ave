#!/usr/bin/env sh
# Start ave on the phone, in userland (Termux).
#
#   pkg install nodejs ffmpeg git
#   termux-setup-storage          # grants ~/storage/dcim, ~/storage/downloads
#   cd src/server && npm install
#   sh src/server/scripts/start-server.sh
#
# This server is a FILE SOURCE. It lists the camera folder and streams a file so
# the PWA on this phone can send a clip to the real ave server; transcription,
# the editor and rendering stay on the Mac. Every value below is overridable
# from the environment, so this is the explicit command, not a wrapper.
set -e

cd "$(dirname "$0")/../../.."

# Loopback only: on a phone there is no reason to put anything on whatever Wi-Fi
# it has joined. The gallery routes stay loopback-only however HOST is set.
export HOST="${HOST:-127.0.0.1}"
export PORT="${PORT:-3000}"

# Shared storage first, so a file manager can see the clips and a reinstall does
# not take them. But Android only reliably grants userland *write* access to the
# app's own home, and shared storage can be read-only (or allow mkdir and then
# refuse the file), so this proves it with a real write and falls back to $HOME
# rather than letting the first upload fail halfway.
DL="${AVE_DEVICE_DOWNLOADS:-/sdcard/Download}"
if [ -z "$AVE_MEDIA" ] || [ -z "$AVE_PROJECTS_DIR" ]; then
  if mkdir -p "$DL/ave" 2>/dev/null && : > "$DL/ave/.writable" 2>/dev/null; then
    rm -f "$DL/ave/.writable"
    BASE="$DL/ave"
  else
    BASE="$HOME/ave"
    echo "note: $DL is not writable from userland — using $BASE instead"
  fi
fi
export AVE_MEDIA="${AVE_MEDIA:-$BASE/media}"
export AVE_PROJECTS_DIR="${AVE_PROJECTS_DIR:-$BASE/projects}"

# Comma-separated gallery dirs. The camera's own folder, deliberately: the
# gallery at large is screen recordings and every other app's video. Unset, the
# server tries the Android DJI folders and keeps the ones that exist.
# A space in the path needs no escaping inside these quotes — a backslash here
# ends up in the value itself, and the dir then never resolves. Separate several
# dirs with commas, not spaces.
export AVE_DEVICE_GALLERY="${AVE_DEVICE_GALLERY:-/sdcard/DCIM/DJI Album}"

# No transcription here. Auto-subtitles are on by default, which is right on the
# Mac and wrong on the phone: whisper is the one stage this machine should never
# run, and a queued job it cannot finish is worse than no job.
export AVE_AUTO_SUBTITLES="${AVE_AUTO_SUBTITLES:-0}"

mkdir -p "$AVE_MEDIA" "$AVE_PROJECTS_DIR"
echo "ave media:    $AVE_MEDIA"
echo "ave projects: $AVE_PROJECTS_DIR"
echo "ave gallery:  $AVE_DEVICE_GALLERY"
echo
echo "Check it with: curl localhost:$PORT/api/device"
exec node src/server/index.js
