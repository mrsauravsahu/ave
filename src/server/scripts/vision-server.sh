#!/bin/sh
# OpenAI-compatible MLX server that can read images, for the --vision pass.
# mlx_lm.server rejects image parts; this serves the same weights through mlx_vlm.
# It serves text too, so by default it replaces mlx_lm.server on 8080. To run it
# beside one instead: AVE_VISION_PORT=8081, and AVE_VISION_BASE_URL=http://localhost:8081 for ave.
# --exclude-newer pins the dependencies too; without it uvx reinstalls whenever one of them
# has a new release. Move the date forward to update.
exec uvx --exclude-newer 2026-12-30T00:00:00Z --python 3.12 --from mlx-vlm==0.7.11 --with torch --with torchvision \
  python -m mlx_vlm.server \
  --model "${AVE_VISION_MODEL:-mlx-community/Qwen3.8-27B-4bit}" \
  --host 127.0.0.1 \
  --port "${AVE_VISION_PORT:-8080}"
