# ave Helm chart

Installs the ave server and a MongoDB for its chats. The UI is not in it: that is on GitHub
Pages, and connects to the server by its address.

**ave has no login.** Anyone who can open it can run commands in its container and read or delete
its media. Keep it on a LAN or a private tunnel (Tailscale), never the public internet.

## Before installing

1. **Image.** Build it from the ave directory, on the architecture of the node it will run on, then
   push it to a registry your cluster can pull from, or load it straight onto the node:

   ```bash
   docker build --platform linux/arm64 -f src/server/Dockerfile -t <registry>/ave:0.1.0 .
   ```

   The image contains FFmpeg and MLT, so publishing it brings GPL/LGPL obligations.
2. **PVC.** An existing claim with a `data` dir owned by uid 1000 and a `mongo` dir owned by uid 999.
3. **Secret**, in the same namespace. Hex, because the password goes into a URL:

   ```bash
   kubectl -n ave create secret generic ave --from-literal=mongo-password="$(openssl rand -hex 24)"
   ```

## Install

```yaml
# my-values.yaml
image:
  repository: <registry>/ave
nodeSelector:
  kubernetes.io/arch: arm64   # whatever the image was built for
ave:
  pvc: <your PVC>
ingress:                      # optional; without it use kubectl port-forward
  enabled: true
  host: ave.example.com
  className: nginx
  tlsSecret: ave-tls
  annotations:
    cert-manager.io/cluster-issuer: <your issuer>
    nginx.ingress.kubernetes.io/proxy-body-size: "0"   # footage uploads are large
```

```bash
helm upgrade --install ave oci://ghcr.io/mrsauravsahu/charts/ave --version 0.1.0 -n ave -f my-values.yaml
```

From a checkout, use `./charts/ave` in place of the `oci://` address and drop `--version`. Every
setting is in [values.yaml](values.yaml). Object names are fixed, so install it once per namespace.

## Models, LUTs and fonts

They live on the volume, not in the image. Ingest needs these two Whisper models:

```bash
kubectl -n ave exec deploy/ave -- src/server/pipeline/bin/fetch-model base.en
kubectl -n ave exec deploy/ave -- src/server/pipeline/bin/fetch-model silero-v5.1.2
```

LUT packs go in the volume's `data/luts`, fonts in `data/fonts`. Without them, an edit that uses one
renders ungraded or in another font.

## AI features

Work in progress, and off by default. To turn them on:

```yaml
ave:
  extraEnv:
    - name: AVE_AI_FEATURES
      value: "1"
    - name: OLLAMA_BASE_URL
      value: http://ollama.ollama.svc.cluster.local:11434
    - name: AVE_GENAI_MODEL
      value: <a model that server has>
```

## Notes

- A restart or upgrade stops any running render or ingest.
- A 4K render takes about 3 GB of memory.
- MongoDB stays at 4.4.18: later versions do not run on a Raspberry Pi 4.
- Center Audio's script is not in the image. Pressing Center Audio restarts the server (backlog 6.2).

## Releasing

Bump `version` in `Chart.yaml` for any chart change, and `appVersion` when there is a new image
(it is the default image tag). Then, from the ave directory:

```bash
helm lint charts/ave --set ave.pvc=x
helm package charts/ave -d /tmp
helm push /tmp/ave-<version>.tgz oci://ghcr.io/mrsauravsahu/charts
```

`helm push` needs `helm registry login ghcr.io` with a token that has `write:packages`. A new GHCR
package is private: make it public in its settings, or log in wherever you install from.
