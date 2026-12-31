#!/usr/bin/env python3
"""Outline a tracked object again on its own frames, so the edge follows it.

  reoutline.py --input FILE --start S --end E --every N < {"track": {...}, "seeds": [...]}

The tracker only moves and scales the outline the user selected. Here the
selection model looks at every Nth frame of the track, and the outline's edge
moves to where the model sees it, within a narrow band around the carried one:
what was selected stays what is selected.

stdout is one JSON object per line: {"progress": 0..1} while it works, then
{"seeds": [{"t", "x", "y", "w", "h", "outline"}]}, one for each frame outlined.
"""

import argparse
import json
import sys

import cv2
import numpy as np

from outline import BOTTOM_RIGHT, SIZE, TOP_LEFT, fill, model_path, pixels, rings_of, segment
from track import emit, frame_at, probe, read_frames

# How far the edge may move from the carried outline, as a share of the object's short side.
BAND = 0.08
# A mask that overlaps the carried outline less than this is of something else.
SAME = 0.5


def carried(seed, box):
    """The seed's outline moved and scaled from its own box to `box` (lib/cutout.js does the same)."""
    x, y, w, h = box
    return [[[x + (px - seed["x"]) / seed["w"] * w, y + (py - seed["y"]) / seed["h"] * h] for px, py in ring]
            for ring in seed["outline"]]


def snap(picture, rings, net):
    """`rings` with the edge where the model sees it, or None when it sees something else."""
    height, width = picture.shape[:2]
    before = fill(rings, width, height)
    if not cv2.countNonZero(before):
        return None
    corners = pixels([p for ring in rings for p in ring], width, height)
    left, top = np.clip(corners.min(axis=0), 0, (width - 1, height - 1))
    right, bottom = np.clip(corners.max(axis=0), 0, (width - 1, height - 1))

    def overlap(mask):
        either = cv2.countNonZero(cv2.bitwise_or(mask, before))
        return cv2.countNonZero(cv2.bitwise_and(mask, before)) / either if either else 0

    masks = segment(picture, [(left, top), (right, bottom)], [TOP_LEFT, BOTTOM_RIGHT], net)
    best = max((mask for _, mask in masks), key=overlap)
    if overlap(best) < SAME:
        return None
    reach = max(3, round(BAND * min(right - left, bottom - top)))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * reach + 1, 2 * reach + 1))
    after = cv2.bitwise_or(cv2.bitwise_and(best, cv2.dilate(before, kernel)), cv2.erode(before, kernel))
    return rings_of(after) or None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--start", type=float, required=True)
    parser.add_argument("--end", type=float, required=True)
    parser.add_argument("--every", type=int, required=True)
    args = parser.parse_args()
    given = json.load(sys.stdin)
    track, seeds = given["track"], given["seeds"]
    start, fps = track["start"], track["fps"]

    source_width, source_height, _ = probe(args.input)
    scale = min(1, SIZE / max(source_width, source_height))
    width, height = round(source_width * scale / 2) * 2, round(source_height * scale / 2) * 2
    # The same frames the tracker read, so frame i is box i.
    frames = read_frames(args.input, start, args.end - start, fps, width, height)

    # The frames the user selected on keep their selection as it is.
    selected = {min(max(frame_at(s["t"], fps) - frame_at(start, fps), 0), len(frames) - 1): s for s in seeds}
    net = cv2.dnn.readNet(model_path())
    todo = [i for i in range(0, min(len(frames), len(track["boxes"])), max(args.every, 1)) if i not in selected]
    out = []
    for n, i in enumerate(todo):
        *box, found = track["boxes"][i]
        if found and box[2] > 0 and box[3] > 0:
            # The user's selection that holds at this frame, never an outline made here.
            holds = max((k for k in selected if k <= i), default=min(selected))
            picture = cv2.imdecode(frames[i], cv2.IMREAD_COLOR)
            rings = snap(picture, carried(selected[holds], box), net)
            if rings:
                t = round(start + i / fps, 4)
                out.append({"t": t, "x": box[0], "y": box[1], "w": box[2], "h": box[3], "outline": rings})
        emit({"progress": round((n + 1) / len(todo), 3)})
    emit({"seeds": out})


if __name__ == "__main__":
    main()
