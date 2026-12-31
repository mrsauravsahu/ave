#!/usr/bin/env python3
"""Follow a boxed area through a stretch of a video with OpenCV's CSRT tracker.

  track.py --input FILE --start S --end E --seeds JSON

Seeds are boxes the user drew: [{"t": seconds, "x", "y", "w", "h"}], the box in
fractions of the upright picture. The first is tracked backwards to --start and
forwards; each later one is a correction that restarts the tracker from there.

stdout is one JSON object per line: {"progress": 0..1} while it works, then
{"start", "fps", "boxes": [[x, y, w, h, found], ...]}, one box per frame at
start + i / fps. Where the tracker knows the area is lost, found is 0 and the box
stays put. It does not always know: it can move on to something else and say 1.
"""

import argparse
import json
import subprocess
import sys

import cv2
import numpy as np

# The long side frames are tracked at, px, and the highest rate they are read at.
SIZE = 960
MAX_FPS = 30
MIN_BOX = 8


def fail(message):
    sys.exit(message)


def emit(value):
    print(json.dumps(value), flush=True)


def probe(path):
    """The upright width and height, and the frame rate, of the first video stream."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height,avg_frame_rate:stream_side_data=rotation", "-of", "json", path],
        capture_output=True, check=True, text=True).stdout
    stream = json.loads(out)["streams"][0]
    width, height = stream["width"], stream["height"]
    turn = next((d["rotation"] for d in stream.get("side_data_list", []) if "rotation" in d), 0)
    if abs(int(turn)) % 180 == 90:
        width, height = height, width
    num, den = (int(v) for v in stream["avg_frame_rate"].split("/"))
    return width, height, num / den if num and den else MAX_FPS


def frame_at(t, fps):
    """The number of the frame on screen at second `t`."""
    return max(int(t * fps + 0.01), 0)


def seek_to(frame, fps):
    """Where to seek so that ffmpeg's first frame is `frame`: half a frame before it."""
    return max((frame - 0.5) / fps, 0)


def read_frames(path, start, length, fps, width, height):
    """The stretch's frames as JPEGs: going backwards needs them again, and raw frames do not fit."""
    proc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-ss", str(seek_to(frame_at(start, fps), fps)), "-t", str(length), "-i", path, "-map", "0:v:0",
         "-vf", f"fps={fps},scale={width}:{height}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        stdout=subprocess.PIPE)
    frames = []
    size = width * height * 3
    while len(raw := proc.stdout.read(size)) == size:
        picture = np.frombuffer(raw, np.uint8).reshape(height, width, 3)
        frames.append(cv2.imencode(".jpg", picture, [cv2.IMWRITE_JPEG_QUALITY, 92])[1])
    if proc.wait() != 0:
        fail("ffmpeg could not read the video")
    return frames


def follow(frames, indexes, box, on_frame):
    """Track `box` from the frame at indexes[0] through the rest of them."""
    if not hasattr(cv2, "TrackerCSRT_create"):
        fail("this OpenCV has no trackers: run `uv sync`, then start the server with `uv run`")
    tracker = cv2.TrackerCSRT_create()
    tracker.init(cv2.imdecode(frames[indexes[0]], cv2.IMREAD_COLOR), box)
    found = {indexes[0]: (box, 1)}
    on_frame()
    for i in indexes[1:]:
        ok, next_box = tracker.update(cv2.imdecode(frames[i], cv2.IMREAD_COLOR))
        if ok:
            box = tuple(int(v) for v in next_box)
        found[i] = (box, int(ok))
        on_frame()
    return found


def pixel_box(seed, width, height):
    x = min(max(round(seed["x"] * width), 0), width - MIN_BOX)
    y = min(max(round(seed["y"] * height), 0), height - MIN_BOX)
    w = min(max(round(seed["w"] * width), MIN_BOX), width - x)
    h = min(max(round(seed["h"] * height), MIN_BOX), height - y)
    return (x, y, w, h)


def fractions(box, width, height):
    x, y, w, h = box
    left, top = max(x, 0), max(y, 0)
    right, bottom = min(x + w, width), min(y + h, height)
    return [round(left / width, 4), round(top / height, 4),
            round(max(right - left, 0) / width, 4), round(max(bottom - top, 0) / height, 4)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--start", type=float, required=True)
    parser.add_argument("--end", type=float, required=True)
    parser.add_argument("--seeds", required=True)
    args = parser.parse_args()

    source_width, source_height, source_fps = probe(args.input)
    scale = min(1, SIZE / max(source_width, source_height))
    width, height = round(source_width * scale / 2) * 2, round(source_height * scale / 2) * 2
    fps = round(min(source_fps, MAX_FPS), 3)
    # From the frame on screen at --start, so that box i is what shows at start + i / fps.
    start_at = frame_at(args.start, fps) / fps
    frames = read_frames(args.input, start_at, args.end - start_at, fps, width, height)
    if not frames:
        fail("there are no frames between start and end")

    # One seed per frame, the latest given winning.
    seeds = {}
    for seed in json.loads(args.seeds):
        index = min(max(frame_at(seed["t"], fps) - frame_at(args.start, fps), 0), len(frames) - 1)
        seeds[index] = pixel_box(seed, width, height)
    if not seeds:
        fail("draw a box to track")
    starts = sorted(seeds)

    done = 0

    def on_frame():
        nonlocal done
        done += 1
        if done % 15 == 0:
            emit({"progress": round(min(done / len(frames), 0.99), 2)})

    found = {}
    if starts[0] > 0:
        found.update(follow(frames, range(starts[0], -1, -1), seeds[starts[0]], on_frame))
    for start, stop in zip(starts, starts[1:] + [len(frames)]):
        found.update(follow(frames, range(start, stop), seeds[start], on_frame))

    boxes = [fractions(found[i][0], width, height) + [found[i][1]] for i in range(len(frames))]
    emit({"start": round(start_at, 4), "fps": fps, "boxes": boxes})


if __name__ == "__main__":
    main()
