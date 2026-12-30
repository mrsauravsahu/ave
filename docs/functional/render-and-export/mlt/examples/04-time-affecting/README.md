# Example 4: Time-Affecting Multiple Clips

Combines clips from two different frame rate sources (24fps and 30fps) with a luma transition.

## Input Videos
- `../inputs/video.mp4` - 24fps, 1920x1080
- `../inputs/video30fps.mp4` - 30fps, 1280x720

## Run
```bash
melt 04-time-affecting.mlt \
  -producer xml:playlist0 \
  -mix length=1.0 \
  -mixer luma:in=0,out=24 \
  -consumer avformat:output.mp4
```

## Output
- `output.mp4` - Rendered output with time-based luma mixing
