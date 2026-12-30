import type { Snippet } from 'svelte';

/**
 * A page's primary action, shown in the app bar on a wide screen next to the
 * Clips/Projects links. The page sets it while mounted and clears it on the way
 * out; on a phone the page shows its own FAB instead.
 */
export const header = $state<{ action: Snippet | null }>({ action: null });
