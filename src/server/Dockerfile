# The ave server: API, ffmpeg, melt, whisper, yt-dlp, OpenCV's trackers. The UI is not in it: that is on
# GitHub Pages (npm run publish), and connects to this server by its address.
# arm64 first (Raspberry Pi 4 and up). Build from the ave directory:
#   docker build --platform linux/arm64 -f src/server/Dockerfile -t ghcr.io/mrsauravsahu/ave:0.1.0 .
# Mount one volume at /data. Models, LUTs and fonts live there, not in the image.

FROM node:24-trixie-slim AS deps
WORKDIR /app
COPY src/server/package.json src/server/package-lock.json src/server/
COPY src/genai-editor/package.json src/genai-editor/package-lock.json src/genai-editor/
RUN npm ci --omit=dev --prefix src/server && npm ci --omit=dev --prefix src/genai-editor

FROM debian:trixie-slim AS whisper
ARG WHISPER_CPP_VERSION=v1.9.6
RUN apt-get update && apt-get install -y --no-install-recommends build-essential ca-certificates cmake git
RUN git clone --depth 1 --branch "$WHISPER_CPP_VERSION" https://github.com/ggml-org/whisper.cpp /src
# One CPU backend per instruction set, picked at run time: the Pi 4 has no dotprod
# and dies on a build made for the Pi 5, or for the machine that built the image.
RUN cmake -S /src -B /build -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/opt/whisper \
      -DCMAKE_INSTALL_RPATH=/opt/whisper/lib -DGGML_NATIVE=OFF -DGGML_BACKEND_DL=ON \
      -DGGML_CPU_ALL_VARIANTS=ON -DGGML_BACKEND_DIR=/opt/whisper/lib/ggml -DWHISPER_BUILD_TESTS=OFF \
  && cmake --build /build -j "$(nproc)" && cmake --install /build --strip

FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      bc ca-certificates curl ffmpeg fontconfig fonts-dejavu-core jq melt python3-venv tini \
  && rm -rf /var/lib/apt/lists/*

# Python packages come from pyproject.toml, at the versions in uv.lock. Keep the
# uv version the same as in .tool-versions.
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv
COPY pyproject.toml uv.lock /tmp/python/
RUN UV_PROJECT_ENVIRONMENT=/opt/venv uv sync --project /tmp/python --locked --no-cache \
  && rm -rf /tmp/python \
  && echo "--js-runtimes node" > /etc/yt-dlp.conf

COPY --from=whisper /opt/whisper /opt/whisper
ENV PATH=/opt/venv/bin:/opt/whisper/bin:$PATH

WORKDIR /app
COPY src/server/docker-entrypoint.sh ./
COPY .assets/templates .assets/templates
COPY --from=deps /app/src/server/node_modules src/server/node_modules
COPY --from=deps /app/src/genai-editor/node_modules src/genai-editor/node_modules
COPY src/server src/server
COPY src/genai-editor src/genai-editor
COPY src/project-tasks src/project-tasks

# Symlinks into one volume, not one mount each: moving a clip from uploads to the
# library then stays a rename, not a copy of a 10 GB file.
RUN ln -s /data/projects projects && ln -s /data/library library \
  && ln -s /data/uploads .uploads && ln -s /data/fonts .assets/fonts && ln -s /data/luts .assets/luts \
  && install -d -o 1000 -g 1000 /data
VOLUME /data

USER 1000:1000
ENV HOME=/home/node
# TMPDIR: ingest cuts whole masters in there before moving them into the library.
ENV NODE_ENV=production PORT=3000 TMPDIR=/data/tmp HF_HOME=/data/cache/huggingface \
    AVE_ACCOUNTS_FILE=/data/ave.json \
    AVE_SEGMENT_MODEL=/data/cache/models/efficientsam_ti_2025april.onnx
EXPOSE 3000
ENTRYPOINT ["tini", "--", "/app/docker-entrypoint.sh"]
CMD ["node", "src/server/index.js"]
