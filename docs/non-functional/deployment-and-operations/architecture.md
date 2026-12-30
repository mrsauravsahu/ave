---
notion: https://app.notion.com/p/3b68d9b5959f8138a80dcf5de52d6fa6
---

# Architecture

Two Kubernetes nodes. A **Pi** that is always on and owns storage, ingest and the UI, and
a **PC** that joins when powered on to drain GPU work.

Three decisions carry the design:

- **Kubernetes is the job queue.** A Job pinned to the GPU node sits `Pending` until that
  node is `Ready`. "Ingest resumes when I turn the PC on" is plain scheduler semantics,
  not a bespoke queue.
- **Ingest quality is reviewed, not trusted.** The Pi runs a weak fast pass, the UI shows
  the waveform, the operator re-runs `large-v3` on the PC.
- **The `.LRF` sidecar is the proxy.** Nothing on the Pi decodes 10-bit HEVC. See
  [measurements.md](../performance/measurements.md).

## Physical topology

```mermaid
flowchart LR
  SD[("SD card<br/>MP4 + LRF")]
  PHONE["Phone browser<br/>ave UI"]

  subgraph PI["Raspberry Pi 5 - always on"]
    direction TB
    INBOX["input folder"]
    FAST["Fast pass<br/>ffmpeg · whisper base.en · peaks"]
    STORE[("USB3 SSD<br/>clips · proxies · transcripts")]
  end

  subgraph PC["Workstation - intermittent"]
    direction TB
    LARGE["Transcribe large-v3<br/>CUDA"]
    RENDER["Render<br/>melt · NVENC"]
  end

  SD ---->|"USB3 copy"| INBOX
  INBOX --> FAST
  FAST --> STORE
  STORE ---->|"720p proxy clips"| PHONE
  PHONE ---->|"re-run large"| LARGE
  PHONE ---->|"render"| RENDER
  LARGE ---->|"transcript.large"| STORE
  RENDER ---->|"finished mp4"| STORE

  classDef ext fill:#eff6ff,stroke:#1d4ed8,color:#1e3a8a;
  classDef pinode fill:#ecfdf5,stroke:#047857,color:#064e3b;
  classDef gpunode fill:#f5f3ff,stroke:#6d28d9,color:#4c1d95;
  class SD,PHONE ext;
  class INBOX,FAST,STORE pinode;
  class LARGE,RENDER gpunode;
```

Copying the SD card is a separate act from ingesting it. Copy whenever; ingest catches up.

## Kubernetes

```mermaid
flowchart TB
  PHONE["Phone browser"]
  ING["Ingress<br/>ave.local"]

  subgraph CLUSTER["Kubernetes - namespace: ave"]
    direction TB

    subgraph PINODE["Pi node · role=store · arm64 · always on"]
      direction TB
      UISVC(["Service ave-ui"])
      UIPOD["Deployment ave-ui<br/>nginx · static SPA"]
      APISVC(["Service ave-api"])
      APIPOD["Deployment ave-api<br/>express · creates Jobs"]
      RECON["CronJob ave-reconcile<br/>scans input folder"]
      INGEST["Job ave-ingest<br/>ffmpeg · whisper.cpp · peaks"]
    end

    subgraph PCNODE["PC node · role=gpu · amd64 · tainted · intermittent"]
      direction TB
      TRANS["Job ave-transcribe<br/>whisper large-v3 · CUDA"]
      REND["Job ave-render<br/>melt · NVENC"]
    end

    PVC[("PVC ave-media<br/>RWX")]
  end

  SSD[("USB3 SSD on Pi<br/>Samba export")]

  PHONE --> ING
  ING --> UISVC
  ING --> APISVC
  UISVC --> UIPOD
  APISVC --> APIPOD
  RECON ---->|"creates"| INGEST
  APIPOD ---->|"creates"| INGEST
  APIPOD ----->|"creates"| TRANS
  APIPOD ----->|"creates"| REND
  APIPOD --- PVC
  INGEST --- PVC
  TRANS --- PVC
  REND --- PVC
  PVC ----|"csi-driver-smb"| SSD

  classDef ext fill:#eff6ff,stroke:#1d4ed8,color:#1e3a8a;
  classDef pinode fill:#ecfdf5,stroke:#047857,color:#064e3b;
  classDef gpunode fill:#f5f3ff,stroke:#6d28d9,color:#4c1d95;
  classDef storage fill:#f1f5f9,stroke:#475569,color:#0f172a;
  classDef net fill:#fef3c7,stroke:#b45309,color:#78350f;
  class PHONE ext;
  class ING,UISVC,APISVC net;
  class UIPOD,APIPOD,RECON,INGEST pinode;
  class TRANS,REND gpunode;
  class PVC,SSD storage;
```

| Object | Kind | Node | Work | Cost |
|---|---|---|---|---|
| `ave-ui` | Deployment | Pi | nginx serving the built SPA | — |
| `ave-api` | Deployment | Pi | Express API, creates Jobs | — |
| `ave-reconcile` | CronJob | Pi | Lists input folder, creates ingest Jobs | — |
| `ave-ingest` | Job | Pi | probe, audio `-vn -ac 1 -ar 16000`, peaks, `base.en`, segment, cut | 15-25 min |
| `ave-transcribe` | Job | PC | `large-v3` re-transcribe, on demand | minutes |
| `ave-render` | Job | PC | final render, NVENC | GPU-bound |
| `ave-media` | PVC | shared | RWX, identical paths on both nodes | — |

UI and API are separate pods so the phone still loads while the API restarts. Today they
are one process: `ave/ui` builds with `adapter-static` into `ave/public`, served by
`ave/index.js:17`.

Two images, one entrypoint contract (stage name plus source id, paths under `/media`):
`ave-worker` (arm64, ffmpeg + whisper.cpp) and `ave-worker-gpu` (amd64, CUDA + NVENC +
melt). `ave-api` needs a namespaced Role on `batch/jobs`.

## Scheduling

Node labels do the routing. No custom scheduler, no capability registry.

```yaml
nodeSelector: { ave.io/role: gpu, kubernetes.io/arch: amd64 }
tolerations: [{ key: ave.io/gpu, operator: Exists, effect: NoSchedule }]
resources: { limits: { nvidia.com/gpu: 1 } }
```

The PC carries an `ave.io/gpu=true:NoSchedule` taint, so only GPU work lands there.
**Do not set `activeDeadlineSeconds` on GPU Jobs** — they are meant to sit `Pending` for
days. Use `ttlSecondsAfterFinished` to reap them.

```mermaid
stateDiagram-v2
  [*] --> Pending: operator requests<br/>large pass or render
  Pending --> Pending: PC node absent
  Pending --> Running: PC joins, node Ready
  Running --> Succeeded: artifact written to PVC
  Running --> Failed: non-zero exit
  Failed --> Pending: backoffLimit retry
  Succeeded --> [*]: reaped by ttlSecondsAfterFinished
```

## Storage

One RWX volume via `csi-driver-smb` against a Samba share on the Pi's SSD.

```
/media
  input/                      SD card lands here
  quarantine/<file stem>/     failed ingest: the pair, and failure.json saying why
  clips/<id>/                 the pool: every clip, whatever put it there
    master.mp4                the camera file, renamed: full length, full quality
                              (or an action's output); source.json keeps its name
    <original>.LRF            its sidecar
    proxy.mp4                 720p H.264, browser-playable, cut from .LRF
    audio.16k.wav
    peaks.json                waveform for the review UI
    transcript.base.json      fast pass, Pi
    transcript.large.json     authoritative pass, PC
    segments.json
    master.srt                transcript, written by transcribe and backfill
    source.json               id, originalName, sidecarName, ingestedAt, origin
  library/<source>/           a source still being ingested; promoted to clips/<id>/
  projects/<name>/            ave.json, config.mlt, out/
```

A finished ingest promotes its dir, intact, from `library/<id>/` to `clips/<id>/`, so
ingested footage, pasted-in uploads and quick-action outputs are one list in one shape:
`<uuid>/master.<ext>` plus `source.json`. `library/` is staging, not storage.

**Retention: move, never delete.** A successful ingest moves the originals into the
clip dir beside the artifacts; a failed one moves them to `quarantine/<stem>/` with the
reason recorded. Segmentation decides what is discarded, the audio is measurably hard,
and a missed moment is unrecoverable.

## Open items

- Benchmark whisper.cpp on the real Pi; pick the fast-pass model from that number.
- Sources without a `.LRF` transcode their proxy from the master; route that to the GPU node.
- Verify `.LRF` audio is the same take as the master; check the channel split across rigs.
- Cut with `-map 0:v:0 -map 0:a:0` — the MP4 carries `data` streams and an mjpeg thumbnail.

Known bugs in the current single-machine code are listed in [pipeline.md](pipeline.md).

Related: [[pipeline]], [[measurements]], [[api]], [[backlog]]
