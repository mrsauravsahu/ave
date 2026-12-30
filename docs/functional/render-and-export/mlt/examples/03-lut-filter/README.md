# Example 3: Apply LUT Filter

Applies a color lookup table to a video clip. Bring your own: save any
`.cube` file as `../luts/look.cube` (ave ships none).

## Input Video
- `../inputs/video.mp4` - 24fps, 1920x1080

## Run
```bash
melt 03-lut-filter.mlt \
  -producer xml:clip.mlt \
  -filter ../luts/look.cube \
  -consumer avformat:output.mp4
```

## Output
- `output.mp4` - Rendered output with color grading applied
