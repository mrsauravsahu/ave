# Example 1: Basic Clip with XML Producer

Extracts a single clip (frames 0-119) from the input video using MLT's XML producer format.

## Input Video
- `../inputs/video.mp4` - 24fps, 1920x1080, ~5s duration

## Run
```bash
melt 01-basic-clip.mlt \
  -producer xml:clip.mlt \
  -consumer avformat:output.mp4
```

## Output
- `output.mp4` - Rendered clip output
