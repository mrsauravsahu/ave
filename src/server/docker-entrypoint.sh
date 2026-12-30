#!/bin/sh
# Everything ave writes is under /data; the image's /app dirs are symlinks into it.
set -e
mkdir -p /data/projects /data/library /data/uploads /data/fonts /data/luts /data/cache "$TMPDIR"
# Only this server uses it, so whatever is here was left by a killed ingest or bake.
find "$TMPDIR" -mindepth 1 -delete
exec "$@"
