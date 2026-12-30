import type { Preview } from '@storybook/sveltekit'
import '../src/app.css'

// The tokens are dark only, as in app.html.
document.documentElement.classList.add('dark')

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    // The editor is dark-only (shadcn-svelte tokens), and phone first: try the
    // Mobile viewport too, where a Sheet becomes a bottom sheet.
    backgrounds: { disable: true },
  },
}
export default preview
