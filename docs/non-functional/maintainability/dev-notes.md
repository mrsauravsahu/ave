# Working on ave

Conventions and traps, learned the hard way.

- **Servers**: the API is `npm --prefix src/server run dev` on :3000 (`node --watch`,
  so it restarts itself on a server change); `npm --prefix src/server start` is the
  same thing without the watcher. Vite on :5173 serves `src/ui/src` live and proxies
  `/api`. `src/ui/build/` is the built UI (`cd src/ui && npm run build`); the installed PWA
  is GitHub Pages and changes on `npm run publish` (force-pushes gh-pages to
  mrsauravsahu/ave; ask first), which `.github/workflows/publish-ui.yml` also
  runs for every push to main that touches the paths it lists (what the build uses).
- **Storybook**: `cd src/ui && npm run storybook` (:6006); `npm run build-storybook`
  writes the gitignored `src/ui/storybook-static/`. Stories live in
  `src/ui/stories/`, one `*.stories.ts` plus a small `*Demo.svelte` wrapper
  that holds state, for the reusable components the owner has reviewed so far:
  `Sheet` (the Transform-style tool sheet) and `TextStyleSheet`. Storybook 10,
  pinned: 11 needs SvelteKit 3.
- **Chats are in MongoDB** (`src/server/lib/chats-db.js`): `docker compose up -d mongo`,
  `MONGODB_URL` (default `mongodb://localhost:27017/ave`), collections
  `projectChats`, `chatMessages`, `chatJobs`. Without Mongo the chat routes answer
  503 and their tests skip. `chats.sqlite` is gone; it was copied in on 2026-12-05.
- **Installing it to the home screen**: the PWA -- manifest, icons, service
  worker -- only exists in a built UI, so build (`cd src/ui && npm run build`, which
  writes the gitignored `src/ui/build/`) and install from **:3000**, not the Vite port.
  Over `http://<lan-ip>:3000` the browser will not offer it: a service worker
  needs a secure context, so only `localhost` and HTTPS are installable. The site
  still works over LAN, it just cannot be installed.
- **The live dev UI on the phone, installed, with no publish**: a service worker
  needs HTTPS, so put a tunnel in front of Vite (:5173) and open the tunnel's
  address on the phone. With Tailscale on the Mac and the phone:
  `tailscale serve --bg --https=443 http://localhost:5173`, then open
  `https://<mac-name>.<tailnet>.ts.net` in Chrome and Add to Home screen.
  Without Tailscale: `cloudflared tunnel --url http://localhost:5173` prints a
  `*.trycloudflare.com` address (public to anyone who has it, so stop it after).
  `vite.config.ts` allows both host names; another one needs adding to
  `server.allowedHosts`. The API goes through Vite's `/api` proxy, so nothing
  else changes. Dev mode registers no service worker, so a change shows on reload.
  Not tried from this repo: `tailscale` is not installed on the Mac that wrote this.
- **Which server the app talks to**: its own origin by default -- the Vite `/api`
  proxy in dev, the reverse proxy on `ave.mrsauravsahu.in`. The gear icon adds
  another (`192.168.200.229:3000`; a bare host:port gets `http://`), probed at
  `GET /api/health` and marked Connected/Unreachable. The list lives in
  `localStorage` (`ave.servers`; the connected one's id in `ave.connectedServer` and
  address in `ave.serverUrl`, read by `src/ui/src/lib/api.ts` `apiUrl()`). One is
  connected at a time, by radio. With none answering (Off, or the health check
  fails or takes 8 s), the tab pages open empty, what needs a server is
  disabled and a bar at the bottom offers setup; every screen further in
  offers to connect one
  (`src/ui/src/lib/ConnectServer.svelte`, also at `/connect`).
  The server answers every route with `Access-Control-Allow-Origin: *`
  (`cors()` in `src/server/index.js`), which is what makes the Pages origin work --
  keep that header if you put a proxy in front.
- **Proxies on the device**: the editor's Proxies sheet can download them into the
  browser's own file system (OPFS, `src/ui/src/lib/device-proxies.ts`), and the preview
  then plays them from there. It needs HTTPS or localhost, so not a plain
  `http://<LAN address>`. Clearing the site's data removes them.
- **Container image**: `docker build --platform linux/arm64 -f src/server/Dockerfile -t ghcr.io/mrsauravsahu/ave:<version> .`
  from the ave dir, on an arm64 machine. `src/server/Dockerfile.dockerignore` is an
  allowlist, so a new dir the server needs must be added there and to the `Dockerfile`.
  The UI is not in the image: it is on GitHub Pages.
  Everything written goes to one volume at `/data`, which also holds `luts/`,
  `fonts/` and `library/models/`: none of them are in the image.
- **Helm chart**: `charts/ave`, published with the image to GHCR by
  `.github/workflows/publish-server.yml`; install and release steps in its README. It must stay
  free of homelab settings: those are values in kube-homelab, `molecules/cluster-resources/config/externals/ave/`.
- **Running on the phone**: `sh src/server/scripts/start-server.sh` under Termux (`pkg
  install nodejs ffmpeg`, `termux-setup-storage`, `npm install` in `src/server/`).
  Loopback-only, dirs under `~/storage/downloads`. That server is a file source:
  it lists `AVE_DEVICE_GALLERY` (comma-separated, DJI folder by default) and
  streams a file for the "On device" tab; whisper and melt stay on the Mac. Its
  routes answer loopback clients only however `HOST` is set. The UI reaches it at
  `http://localhost:3000` (`localStorage['ave.deviceUrl']` for another port),
  separately from the active server.
- **Testing without touching projects**: `AVE_PROJECTS_DIR=<copy>` (honoured by
  lib/ave-project.js and lib/pipeline.js); clone a project with `cp -cR` (APFS,
  no disk). Mount only the routers needed in a throwaway express app on another
  port; `src/server/index.js` at startup sweeps orphan clips and marks running
  renders failed.
- **The owner keeps staged WIP** in friday for long stretches. Commit only your
  own changes: pathspec commits for untouched files; for files with staged
  edits apply your diff to a temp index from HEAD (`GIT_INDEX_FILE`), commit,
  then re-apply it to the real index and check the staged set is unchanged.
  If it does not apply, stage your hunk into the owner's staged file instead.
- **Never rewrite history over untracked data**: `git filter-branch` checks out
  the rewritten branch and deletes newly untracked files from disk; `gc
  --prune=now` then removes the only copies. Back up first (this deleted the
  Samsung LUT pack once; restored from the download zip, its thumbnails lost).
- **Stale `.git/index.lock`**: check no git process runs before removing it.
- zsh does not word-split `$VAR` and aborts a command on an unmatched glob.
- Plan docs/backlog: one file, `docs/backlog.md` (numbered epics, stories
  `<epic>.<n>`). No emoji in the UI; icons from @lucide/svelte. Android first.

Related: [[e2e-tests]], [[backlog]], [[feature-map]], [[editor]], [[rendering]], [[genai]]
