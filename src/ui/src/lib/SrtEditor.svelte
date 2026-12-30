<script lang="ts">
  // A source's transcript as raw .srt, with find and replace that reads across blocks
  // (one word each in a word-level transcript). Saves the file; the page that opened it
  // is told what changed, for the edit's own words and changes.
  import { onDestroy, onMount } from 'svelte'
  import { EditorView, basicSetup } from 'codemirror'
  import { EditorState } from '@codemirror/state'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import ChevronUp from '@lucide/svelte/icons/chevron-up'
  import Save from '@lucide/svelte/icons/save'
  import * as api from '$lib/api'
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import { Spinner } from '$lib/components/ui/spinner'
  import { Switch } from '$lib/components/ui/switch'
  import {
    buildSrt,
    findInSrt,
    repairTimes,
    replaceInSrt,
    srtBlocks,
    srtProblems,
    type FindOptions,
    type SrtBlock,
  } from '$lib/srt-edit'

  export interface SrtSaved {
    content: string
    before: SrtBlock[]
    after: SrtBlock[]
    /** "Replace all" runs, in order, to repeat on words the edit itself holds. */
    replaced: { find: string; text: string; opts: FindOptions }[]
  }
  let {
    project,
    video,
    at = null,
    dirty = $bindable(false),
    onsaved,
  }: {
    project: string
    video: string
    /** Source seconds to open at: the word under the needle. */
    at?: number | null
    /** True while there are changes that are not saved. */
    dirty?: boolean
    onsaved?: (saved: SrtSaved) => void
  } = $props()

  const theme = EditorView.theme(
    {
      '&': { color: 'var(--color-foreground)', backgroundColor: 'transparent', fontSize: '12.5px', height: '100%' },
      '.cm-content': {
        fontFamily: "'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace",
        caretColor: 'var(--color-primary)',
        lineHeight: '1.7',
      },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-primary)' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: 'color-mix(in oklab, var(--color-warning) 45%, transparent)',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--color-background)',
        color: 'color-mix(in oklab, var(--color-foreground) 40%, transparent)',
        border: 'none',
      },
      '.cm-activeLine': { backgroundColor: 'color-mix(in oklab, var(--color-primary) 10%, transparent)' },
      '.cm-activeLineGutter': {
        backgroundColor: 'color-mix(in oklab, var(--color-primary) 16%, transparent)',
        color: 'var(--color-primary)',
      },
      '.cm-selectionMatch': { backgroundColor: 'color-mix(in oklab, var(--color-primary) 20%, transparent)' },
    },
    { dark: true },
  )

  let holder: HTMLDivElement
  let findBox = $state<HTMLElement | null>(null)
  let view: EditorView | null = null
  let loading = $state(true)
  let saving = $state(false)
  let error = $state('')
  let note = $state('')
  let doc = $state('')
  let saved = $state('')
  let find = $state('')
  let replacement = $state('')
  let matchCase = $state(false)
  let wholeWord = $state(true)
  let current = $state(0)
  let replaced: SrtSaved['replaced'] = []

  const opts = $derived({ matchCase, wholeWord })
  const blocks = $derived(srtBlocks(doc))
  const matches = $derived(find.trim() ? findInSrt(blocks, find, opts) : [])
  const problems = $derived(srtProblems(doc))
  $effect(() => {
    dirty = doc !== saved
  })

  onMount(async () => {
    try {
      // CodeMirror keeps \n only, so the text it is compared with does too.
      saved = doc = (await api.getSrt(project, video)).content.replace(/\r\n?/g, '\n')
      view = new EditorView({
        parent: holder,
        state: EditorState.create({
          doc,
          extensions: [
            // Before basicSetup, so its own search panel stays shut: this one reads across blocks.
            EditorView.domEventHandlers({
              keydown: (e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
                  e.preventDefault()
                  focusFind()
                  return true
                }
                return false
              },
            }),
            basicSetup,
            theme,
            // The browser's own spell check, which CodeMirror turns off.
            EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': 'Transcript' }),
            EditorView.updateListener.of((u) => {
              if (u.docChanged) {
                doc = u.state.doc.toString()
                note = ''
              }
            }),
          ],
        }),
      })
      const b = at === null ? null : blocks.find((x) => x.end > at!)
      if (b) show(b.textFrom, b.textTo)
    } catch (e: any) {
      error = e?.message ?? 'Could not read the transcript'
    } finally {
      loading = false
    }
  })
  onDestroy(() => view?.destroy())

  function focusFind() {
    findBox?.querySelector('input')?.focus()
  }
  function show(from: number, to: number) {
    view?.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }) })
  }
  function go(step: number) {
    if (!matches.length) return
    current = (current + step + matches.length) % matches.length
    show(matches[current].from, matches[current].to)
  }
  /** A new search starts from its first match. */
  function searched() {
    current = 0
    if (matches.length) show(matches[0].from, matches[0].to)
  }
  function replace(which: typeof matches) {
    if (!view || !which.length) return
    const unreadable = blocks.find((b) => Number.isNaN(b.start))
    if (unreadable) {
      error = `Line ${unreadable.line}: fix this time first.`
      return
    }
    error = ''
    const next = buildSrt(replaceInSrt(blocks, which, replacement))
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } })
  }
  function replaceOne() {
    const m = matches[Math.min(current, matches.length - 1)]
    if (!m) return
    replace([m])
    // The next one has taken its place, unless the new words match too.
    const next = matches.findIndex(
      (x) => x.first > m.first || (x.first === m.first && x.a >= m.a + replacement.trim().length),
    )
    current = Math.max(0, next)
    if (matches.length) show(matches[current].from, matches[current].to)
  }
  function replaceAll() {
    const n = matches.length
    if (!n) return
    replace(matches)
    if (error) return
    replaced.push({ find, text: replacement, opts: { matchCase, wholeWord } })
    current = 0
    note = `Replaced ${n}. Save to keep it.`
  }
  async function save() {
    if (saving || problems.length) return
    saving = true
    error = ''
    try {
      // In time order and numbered again, as every reader of the file expects.
      const sent = doc
      const content = buildSrt([...repairTimes(blocks)].sort((a, b) => a.start - b.start))
      await api.saveSrt(project, video, content)
      onsaved?.({ content, before: srtBlocks(saved), after: srtBlocks(content), replaced })
      replaced = []
      if (view && doc === sent) {
        saved = content
        if (content !== doc) {
          const caret = view.state.selection.main.head
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: content },
            selection: { anchor: Math.min(caret, content.length) },
          })
        }
      } else saved = sent
      note = 'Saved'
    } catch (e: any) {
      error = e?.message ?? 'Could not save'
    } finally {
      saving = false
    }
  }
</script>

<div class="flex h-full min-h-0 flex-col gap-2">
  <div
    bind:this={findBox}
    class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]"
  >
    <Input
      class="h-8"
      placeholder="Find"
      aria-label="Find"
      bind:value={find}
      oninput={() => queueMicrotask(searched)}
      onkeydown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          go(e.shiftKey ? -1 : 1)
        }
      }}
    />
    <div class="flex items-center gap-1">
      <span class="min-w-12 text-center font-mono text-[0.6875rem] text-muted-foreground" aria-live="polite">
        {find.trim() ? `${matches.length ? Math.min(current, matches.length - 1) + 1 : 0}/${matches.length}` : ''}
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        onclick={() => go(-1)}
        disabled={!matches.length}
        aria-label="Previous match"
      >
        <ChevronUp size={14} />
      </Button>
      <Button variant="ghost" size="icon-xs" onclick={() => go(1)} disabled={!matches.length} aria-label="Next match">
        <ChevronDown size={14} />
      </Button>
    </div>
    <Input
      class="h-8"
      placeholder="Replace with"
      aria-label="Replace with"
      bind:value={replacement}
      onkeydown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          replaceOne()
        }
      }}
    />
    <div class="flex items-center gap-1">
      <Button variant="outline" size="xs" onclick={replaceOne} disabled={!matches.length}>Replace</Button>
      <Button variant="outline" size="xs" onclick={replaceAll} disabled={!matches.length}>All</Button>
    </div>
  </div>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
    <label class="flex items-center gap-1.5"><Switch size="sm" bind:checked={wholeWord} /> Whole words</label>
    <label class="flex items-center gap-1.5"><Switch size="sm" bind:checked={matchCase} /> Match case</label>
  </div>
  <div class="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted">
    {#if loading}
      <div class="absolute inset-0 grid place-items-center"><Spinner class="size-5" /></div>
    {/if}
    <div bind:this={holder} class="h-full overflow-auto"></div>
  </div>
  <div class="flex items-center gap-2">
    <span
      class="min-w-0 flex-1 text-xs {error || problems.length ? 'text-destructive' : 'text-muted-foreground'}"
      role={error || problems.length ? 'alert' : 'status'}
    >
      {#if error}
        {error}
      {:else if problems.length}
        Line {problems[0].line}: {problems[0].message}{problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''}
      {:else}
        {note || (dirty ? 'Not saved yet' : '')}
      {/if}
    </span>
    <Button size="sm" onclick={save} disabled={!dirty || saving || loading || problems.length > 0}>
      {#if saving}<Spinner class="size-3.5" />{:else}<Save size={14} />{/if} Save
    </Button>
  </div>
</div>
