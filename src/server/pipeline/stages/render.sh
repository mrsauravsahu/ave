#!/usr/bin/env bash
# render <project-name>
#
# Encoder comes from AVE_ENCODER: libx264 locally, h264_nvenc on the GPU node.
# That is the entire difference between the two, which is the point of putting
# it in the environment now rather than at deploy time.
set -euo pipefail

AVE_STAGE=render
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"

project="${1:-}"
[ -n "$project" ] || die "usage: render <project-name>"
need melt

project_dir="$AVE_PROJECTS_DIR/$project"
mlt="$project_dir/config.mlt"
[ -s "$mlt" ] || die "no config.mlt in $project_dir"

atomic_begin
mkdir -p "$project_dir/out"

render_id="$(date +%Y%m%d-%H%M%S)"
out="$project_dir/out/render-$render_id.mp4"

log "melt -> $(basename "$out") (encoder $AVE_ENCODER)"
profile_args=()
if [ -s "$project_dir/profile" ]; then
  profile_args=(-profile "$project_dir/profile")
else
  # melt's default is dv_pal, which would downscale the render to 720x576.
  log "WARNING: no profile in $project_dir, melt will use its dv_pal default"
fi

# -progress would emit a line per frame; the caller tails logs, so keep it quiet.
melt -quiet "${profile_args[@]}" "$mlt" \
  -consumer "avformat:$TMP_DIR/render.mp4" \
  vcodec="$AVE_ENCODER" \
  acodec=aac \
  movflags=+faststart \
  >&2

commit_artifact "$TMP_DIR/render.mp4" "$out"
log "wrote $out"
echo "$out"
