# Example 5: SRT Subtitles on Vertical 4K Output

Takes a 1080p horizontal video and an SRT file, outputs a 4K vertical video (2160x3840) with the video centered and subtitles in the black area below.

## Input
- `../inputs/video.mp4` — 24fps, 1920x1080
- `../inputs/subtitles.srt` — sample subtitle file

## Run
```bash
melt 05-srt-subtitles.mlt -consumer avformat:output.mp4
```

## Layout
- Canvas: 2160x3840 (9:16 vertical 4K)
- Video: centered vertically at Y=1380, stretched to 2160 wide
- Subtitles: 16px below the video bottom edge
