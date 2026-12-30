import { sveltekit } from '@sveltejs/kit/vite'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Vite runs this file in Node; the UI has no @types/node for the rest of it.
declare const process: { env: Record<string, string | undefined> }

export default defineConfig({
  plugins: [tailwindcss(), sveltekit()],
  server: {
    // Bind all interfaces so the UI is reachable from a phone on the same
    // network — this is a phone-first app, so it is the normal way to use it.
    host: true,
    // A tunnel (Tailscale, Cloudflare) reaches this server under its own host name;
    // Vite refuses names it does not know. See docs/non-functional/maintainability/dev-notes.md.
    allowedHosts: ['.ts.net', '.trycloudflare.com'],
    // The proxy runs on the dev-server host, so localhost is still correct
    // here even when the browser is on another device. AVE_API_URL points a
    // second dev server at another API (the e2e tests run their own).
    proxy: {
      '/api': process.env.AVE_API_URL ?? 'http://localhost:3000',
    },
  },
})
