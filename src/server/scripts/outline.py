#!/usr/bin/env python3
"""Outline what was tapped or circled on one frame, with a local segmentation model.

  outline.py --input FILE --time T --prompt JSON

The prompt is one step on top of the selection so far:
  {"add": bool, "point": [x, y], "outline": [...]}      a tap
  {"add": bool, "loop": [[x, y], ...], "outline": [...]}  a circled area
Coordinates are fractions of the upright picture. An outline is a list of rings,
each a list of [x, y]; a ring inside another is a hole.

stdout is {"outline": [...]}, the selection after this step.

The model is EfficientSAM-Ti (Apache-2.0, from OpenCV's model zoo), run with
OpenCV. It is fetched to AVE_SEGMENT_MODEL the first time it is needed.
"""

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.request

import cv2
import numpy as np

from track import frame_at, probe, seek_to

MODEL_URL = ("https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/"
             "image_segmentation_efficientsam/image_segmentation_efficientsam_ti_2025april.onnx")
MODEL_SHA256 = "4eb496e0a7259d435b49b66faf1754aa45a5c382a34558ddda9a8c6fe5915d77"

# The long side the outline is worked out at, px.
SIZE = 960
# The model's own input side, and how many prompt points it takes.
MODEL_SIDE = 1024
POINTS = 6
# Point labels: on the object, and the two corners of a box around it.
ON, TOP_LEFT, BOTTOM_RIGHT = 1, 2, 3
# Specks and pinholes smaller than this share of the picture are noise.
SPECK = 0.0002


def model_path():
    path = os.environ.get("AVE_SEGMENT_MODEL") or os.path.expanduser("~/.cache/ave/efficientsam_ti_2025april.onnx")
    if os.path.exists(path):
        return path
    folder = os.path.dirname(path) or "."
    os.makedirs(folder, exist_ok=True)
    print(f"fetching the selection model to {path}", file=sys.stderr, flush=True)
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as part:
        try:
            digest = hashlib.sha256()
            with urllib.request.urlopen(MODEL_URL, timeout=60) as response:
                while chunk := response.read(1 << 20):
                    digest.update(chunk)
                    part.write(chunk)
            if digest.hexdigest() != MODEL_SHA256:
                sys.exit("the selection model that was downloaded is not the expected file")
            part.close()
            os.replace(part.name, path)
        finally:
            if os.path.exists(part.name):
                os.unlink(part.name)
    return path


def read_frame(path, time):
    width, height, fps = probe(path)
    scale = min(1, SIZE / max(width, height))
    width, height = round(width * scale / 2) * 2, round(height * scale / 2) * 2
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(seek_to(frame_at(time, fps), fps)), "-i", path, "-map", "0:v:0", "-frames:v", "1",
         "-vf", f"scale={width}:{height}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        capture_output=True, check=True).stdout
    if len(raw) < width * height * 3:
        sys.exit("there is no frame at that time")
    return np.frombuffer(raw, np.uint8, width * height * 3).reshape(height, width, 3)


def segment(picture, points, labels, net=None):
    """The model's candidate masks for the prompt, best first, as (score, mask)."""
    height, width = picture.shape[:2]
    image = cv2.resize(cv2.cvtColor(picture, cv2.COLOR_BGR2RGB), (MODEL_SIDE, MODEL_SIDE))
    coords = np.zeros((1, 1, POINTS, 2), np.float32)
    kinds = np.full((1, 1, POINTS, 1), -1, np.float32)
    for i, ((x, y), label) in enumerate(zip(points, labels)):
        coords[0, 0, i] = (x * MODEL_SIDE / width, y * MODEL_SIDE / height)
        kinds[0, 0, i] = label
    net = net or cv2.dnn.readNet(model_path())
    net.setInput(cv2.dnn.blobFromImage(image.astype(np.float32) / 255.0), "batched_images")
    net.setInput(coords, "batched_point_coords")
    net.setInput(kinds, "batched_point_labels")
    masks, scores = net.forward(["output_masks", "iou_predictions"])
    out = [(float(scores[0, 0, k]),
            cv2.resize((masks[0, 0, k] >= 0).astype(np.uint8) * 255, (width, height), interpolation=cv2.INTER_NEAREST))
           for k in range(masks.shape[2])]
    return sorted(out, key=lambda c: c[0], reverse=True)


def pixels(points, width, height):
    return np.array([[round(x * (width - 1)), round(y * (height - 1))] for x, y in points], np.int32)


def fill(rings, width, height):
    mask = np.zeros((height, width), np.uint8)
    if rings:
        cv2.fillPoly(mask, [pixels(r, width, height) for r in rings], 255)
    return mask


def touching(mask, x, y):
    """The part of `mask` that holds the pixel, or None when the pixel is outside it."""
    _, labels = cv2.connectedComponents(mask)
    return (labels == labels[y, x]).astype(np.uint8) * 255 if labels[y, x] else None


def tapped(picture, point, add):
    height, width = picture.shape[:2]
    x, y = pixels([point], width, height)[0]
    found = [(score, part) for score, mask in segment(picture, [(x, y)], [ON])
             if (part := touching(mask, x, y)) is not None]
    if not found:
        # Nothing there the model knows as an object: take a dot, which another tap can grow.
        dot = np.zeros((height, width), np.uint8)
        cv2.circle(dot, (int(x), int(y)), max(4, round(0.02 * max(width, height))), 255, -1)
        return dot
    # Of the masks scored about as well, the tightest: a looser one takes in what
    # is around the object. Taking away reaches further down the scores, for the
    # small thing under the finger rather than the whole selection again.
    share = 0.9 if add else 0.5
    likely = [part for score, part in found if score >= found[0][0] * share]
    return min(likely, key=cv2.countNonZero)


def circled(picture, loop):
    height, width = picture.shape[:2]
    corners = pixels(loop, width, height)
    (left, top), (right, bottom) = corners.min(axis=0), corners.max(axis=0)
    inside = fill([loop], width, height)
    masks = segment(picture, [(left, top), (right, bottom)], [TOP_LEFT, BOTTOM_RIGHT])
    # A little slack, since a finger's circle runs close to the object's edge.
    part = cv2.bitwise_and(masks[0][1], cv2.dilate(inside, np.ones((9, 9), np.uint8)))
    # No object to be found in there: what was circled is what was meant.
    return part if cv2.countNonZero(part) >= 0.15 * cv2.countNonZero(inside) else inside


def rings_of(mask):
    """`mask` as rings of fractions, outer edges and holes, without the specks."""
    height, width = mask.shape
    contours, _ = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    rings = []
    for contour in sorted(contours, key=cv2.contourArea, reverse=True):
        if cv2.contourArea(contour) < SPECK * width * height:
            continue
        ring = cv2.approxPolyDP(contour, 1.5, True)[:, 0]
        if len(ring) >= 3:
            rings.append([[round(float(x) / (width - 1), 4), round(float(y) / (height - 1), 4)] for x, y in ring])
    # The most the server takes back with a tracking request.
    return [r[:: len(r) // 400 + 1] for r in rings[:8]]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--time", type=float, required=True)
    parser.add_argument("--prompt", required=True)
    args = parser.parse_args()
    prompt = json.loads(args.prompt)
    add, loop = prompt.get("add", True), prompt.get("loop")

    picture = read_frame(args.input, args.time)
    height, width = picture.shape[:2]
    selection = fill(prompt.get("outline"), width, height)
    # Taking a circled area away needs no model: it is exactly what was circled.
    if loop:
        part = circled(picture, loop) if add else fill([loop], width, height)
    else:
        part = tapped(picture, prompt["point"], add)
    selection = cv2.bitwise_or(selection, part) if add else cv2.bitwise_and(selection, cv2.bitwise_not(part))
    print(json.dumps({"outline": rings_of(selection)}))


if __name__ == "__main__":
    main()
