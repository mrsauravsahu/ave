import type { StorybookConfig } from '@storybook/sveltekit'

// Stories for the reusable UI pieces in src/lib, rendered with the app's own
// Vite config (Tailwind + shadcn-svelte), so they look as they do in the editor.
const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.@(ts|svelte)'],
  framework: { name: '@storybook/sveltekit', options: {} },
  core: { disableTelemetry: true },
}
export default config
