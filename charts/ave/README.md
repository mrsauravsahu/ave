# ave Helm chart

Installs the ave server and a MongoDB for its chats. The UI is not in it: that is on GitHub
Pages, and connects to the server by its address.

**ave has no login.** Anyone who can open it can run commands in its container and read or delete
its media. Keep it on a LAN or a private tunnel (Tailscale), never the public internet.

## Before installing

1. **Image and chart.** The `Publish server` workflow puts both on GHCR (see
   [Releasing](#releasing)). The image is built for arm64 only. It contains FFmpeg and MLT, so a
   public package brings GPL/LGPL obligations; a private one needs a pull secret, set in
   `imagePullSecrets`.

   For another architecture, or without a registry, build it from the ave directory on the node
   that will run it:

   ```bash
   docker build -f src/server/Dockerfile -t ghcr.io/mrsauravsahu/ave:0.2.0 .
   ```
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
helm upgrade --install ave oci://ghcr.io/mrsauravsahu/charts/ave --version <published version> -n ave -f my-values.yaml
```

From a checkout, use `./charts/ave` in place of the `oci://` address, drop `--version`, and set
`image.tag` to a published version (the default, `0.2.0`, is only there if you built it). Every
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

The `Publish server` workflow versions the image and the chart `v<version>-beta-<short commit sha>`,
with `<version>` from `Chart.yaml`, so no publish replaces an earlier one. It runs when a chart
change is merged to `main`, and can be run by hand from the Actions tab to publish a newer server.
The run's summary names the version it published. Bump `version` in `Chart.yaml` to start a new
series.

A new GHCR package can start out private: make it public in its settings, or log in wherever you
install from.
