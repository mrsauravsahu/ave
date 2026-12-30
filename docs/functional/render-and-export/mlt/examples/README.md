# MLT Video Editor Examples

Common input generation commands for all examples.

## Input Videos

### 24fps Horizontal Video (5 seconds)
```bash
ffmpeg -f lavfi -i testsrc=duration=5:size=1920x1080:rate=24 \
  -c:v libx264 -pix_fmt yuv420p docs/functional/render-and-export/mlt/examples/inputs/video.mp4
```

### 30fps Horizontal Video (3 seconds)
```bash
ffmpeg -f lavfi -i testsrc=duration=3:size=1280x720:rate=30 \
  -c:v libx264 -pix_fmt yuv420p docs/functional/render-and-export/mlt/examples/inputs/video30fps.mp4
```

## MLT Output Quality Commands

Specify output width, height, and quality in CLI:

```bash
melt <example>.mlt \
  -producer xml:playlist0 \
  -avcodec h264 \
  -width 1920 -height 1080 \
  -fps 24 \
  -crf 22 \
  -consumer avformat:<outdir>/output.mp4
```

For highest quality:
- `-crf 22` - Higher quality (0-51, lower = better)
- Match input resolution with `-width` and `-height`
- Use same FPS as input with `-fps`
