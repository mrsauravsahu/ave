# Example 2: Multiple Cuts with XML Playlist

Combines two segments from the same video (frames 0-100 and 105-200) into one output using a playlist.

## Input Video
- `../inputs/video.mp4` - 24fps, 1920x1080, ~5s duration

## Run
```bash
melt 02-multiple-cuts.mlt \
  -producer xml:playlist0 \
  -consumer avformat:output.mp4
```

## Output
- `output.mp4` - Rendered output with two clip segments
