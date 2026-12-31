<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import * as Dialog from '$lib/components/ui/dialog'
  import * as Popover from '$lib/components/ui/popover'
  import CaseUpper from '@lucide/svelte/icons/case-upper'
  import CaseLower from '@lucide/svelte/icons/case-lower'
  import TextInitial from '@lucide/svelte/icons/text-initial'
  import { Button, buttonVariants } from '$lib/components/ui/button'
  import { Badge } from '$lib/components/ui/badge'
  import { Spinner } from '$lib/components/ui/spinner'
  import { Input } from '$lib/components/ui/input'
  import { Checkbox } from '$lib/components/ui/checkbox'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { Range } from '$lib/components/ui/range'
  import { ButtonGroup } from '$lib/components/ui/button-group'
  import { Switch } from '$lib/components/ui/switch'
  import { Progress } from '$lib/components/ui/progress'
  import Zap from '@lucide/svelte/icons/zap'
  import { ColorInput } from '$lib/components/ui/color-input'
  import Undo2 from '@lucide/svelte/icons/undo-2'
  import Redo2 from '@lucide/svelte/icons/redo-2'
  import StepBack from '@lucide/svelte/icons/step-back'
  import Pause from '@lucide/svelte/icons/pause'
  import Play from '@lucide/svelte/icons/play'
  import StepForward from '@lucide/svelte/icons/step-forward'
  import Volume1 from '@lucide/svelte/icons/volume-1'
  import Minus from '@lucide/svelte/icons/minus'
  import Music from '@lucide/svelte/icons/music'
  import VolumeX from '@lucide/svelte/icons/volume-x'
  import SquareSplitHorizontal from '@lucide/svelte/icons/square-split-horizontal'
  import Snowflake from '@lucide/svelte/icons/snowflake'
  import Crop from '@lucide/svelte/icons/crop'
  import Move from '@lucide/svelte/icons/move'
  import Contrast from '@lucide/svelte/icons/contrast'
  import Copy from '@lucide/svelte/icons/copy'
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right'
  import Clapperboard from '@lucide/svelte/icons/clapperboard'
  import Ellipsis from '@lucide/svelte/icons/ellipsis'
  import { relayout, cropBars } from '$lib/relayout'
  import { ASPECT_RATIO, FRAME_FOR_ASPECT, RATIOS, containersFor, joinAspect, splitAspect } from '$lib/aspects'
  import { FULL_PICTURE, MAX_ZOOM, panBy, pictureWindow, zoomOf, type ClipZoom } from '$lib/clip-zoom'
  import AlignCenter from '@lucide/svelte/icons/align-center'
  import AlignLeft from '@lucide/svelte/icons/align-left'
  import AlignRight from '@lucide/svelte/icons/align-right'
  import ArrowLeftFromLine from '@lucide/svelte/icons/arrow-left-from-line'
  import ArrowRightFromLine from '@lucide/svelte/icons/arrow-right-from-line'
  import Captions from '@lucide/svelte/icons/captions'
  import ClosedCaption from '@lucide/svelte/icons/closed-caption'
  import Gauge from '@lucide/svelte/icons/gauge'
  import { speedOf, clipLen, speedLabel, SPEED_MIN, SPEED_MAX } from '$lib/clip-speed'
  import CaseSensitive from '@lucide/svelte/icons/case-sensitive'
  import Check from '@lucide/svelte/icons/check'
  import Highlighter from '@lucide/svelte/icons/highlighter'
  import Bold from '@lucide/svelte/icons/bold'
  import Italic from '@lucide/svelte/icons/italic'
  import Circle from '@lucide/svelte/icons/circle'
  import FilePlus from '@lucide/svelte/icons/file-plus'
  import Film from '@lucide/svelte/icons/film'
  import FoldHorizontal from '@lucide/svelte/icons/fold-horizontal'
  import FolderOpen from '@lucide/svelte/icons/folder-open'
  import LogOut from '@lucide/svelte/icons/log-out'
  import Pencil from '@lucide/svelte/icons/pencil'
  import Eye from '@lucide/svelte/icons/eye'
  import EyeOff from '@lucide/svelte/icons/eye-off'
  import ScanSearch from '@lucide/svelte/icons/scan-search'
  import Link2 from '@lucide/svelte/icons/link-2'
  import Plus from '@lucide/svelte/icons/plus'
  import { expandReferences } from '$lib/reference-layers'
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw'
  import RefreshCw from '@lucide/svelte/icons/refresh-cw'
  import Save from '@lucide/svelte/icons/save'
  import Send from '@lucide/svelte/icons/send'
  import Shapes from '@lucide/svelte/icons/shapes'
  import Sparkles from '@lucide/svelte/icons/sparkles'
  import Square from '@lucide/svelte/icons/square'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Type from '@lucide/svelte/icons/type'
  import Settings from '@lucide/svelte/icons/settings'
  import Upload from '@lucide/svelte/icons/upload'
  import Video from '@lucide/svelte/icons/video'
  import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down'
  import ChevronUp from '@lucide/svelte/icons/chevron-up'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import ChevronLeft from '@lucide/svelte/icons/chevron-left'
  import Slice from '@lucide/svelte/icons/slice'
  import Scissors from '@lucide/svelte/icons/scissors'
  import GitCompareArrows from '@lucide/svelte/icons/git-compare-arrows'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import Triangle from '@lucide/svelte/icons/triangle'
  import X from '@lucide/svelte/icons/x'
  import { onMount, onDestroy, tick, untrack } from 'svelte'
  import { page } from '$app/state'
  import { beforeNavigate, goto } from '$app/navigation'
  import * as api from '$lib/api'
  import { canKeepProxies, dropProxies, keepProxy, keptProxies } from '$lib/device-proxies'
  import Download from '@lucide/svelte/icons/download'
  import LutCanvas from '$lib/LutCanvas.svelte'
  import FontPicker from '$lib/FontPicker.svelte'
  import RulerSlider from '$lib/RulerSlider.svelte'
  import Sheet from '$lib/Sheet.svelte'
  import ExtrasSheet from '$lib/ExtrasSheet.svelte'
  import { swipeDismiss } from '$lib/actions/swipe-dismiss'
  import FullscreenButton from '$lib/FullscreenButton.svelte'
  import { aiEnabled } from '$lib/servers.svelte'
  import CropStage from '$lib/CropStage.svelte'
  import TrackObjectModal from '$lib/TrackObjectModal.svelte'
  import FinerTracking, { type Finer } from '$lib/FinerTracking.svelte'
  import { cutoutVideo, type CutoutView } from '$lib/cutout'
  import { fitBoxToAspect, cropBoxLayout } from '$lib/layer-box'
  import { boxOffsets, maxBox, nearestRatio, pixelAspect, type Box } from '$lib/crop-box'
  import { containLayout } from '$lib/contain-layout'
  import Smile from '@lucide/svelte/icons/smile'
  import TextStyleSheet, { type TextStyleValue } from '$lib/TextStyleSheet.svelte'
  import { loadFont } from '$lib/fonts'
  import RemoveButton from '$lib/RemoveButton.svelte'
  import { composeCubes, parseCube, type CubeData } from '$lib/parseCube'
  import { COLOR_KEYS, COLOR_LABELS, gradeCube, normalizeColor, type ColorAdjust, type ColorKey } from '$lib/grade'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import { clipSubtitleLines } from '$lib/subtitle-lines'
  import { cutSilences } from '$lib/silences'
  import { movedKeys, replaceText, timelineSrt } from '$lib/srt-edit'
  import type { SrtSaved } from '$lib/SrtEditor.svelte'
  import {
    clearClipGrades,
    gradedClips,
    isGrade,
    mapLayerGrades,
    withLayerGrade,
    type LayerGrades,
  } from '$lib/layer-grade'
  import { copySetting, isLayerSetting, settingTargets } from '$lib/layer-settings'
  import { closeGaps, deleteVideoLayer, trackWithout } from '$lib/gaps'

  const name = $derived(page.params.name ?? '')

  // --- Source video state ---
  let status = $state<api.ProjectStatus | null>(null)
  let videoEl = $state<HTMLVideoElement | null>(null)
  let currentTime = $state(0)
  let duration = $state(0)
  let videoPaused = $state(true)
  let activeSourceIndex = $state(0)

  const sourceVideo = $derived(status?.videos?.[activeSourceIndex] ?? null)
  // --- Proxies: small copies of the sources, for a preview a phone can keep up
  // with. Whether to play them is this device's choice; exports never do.
  let proxies = $state<api.SourceProxy[]>([])
  let proxySheetOpen = $state(false)
  let proxyAnchor = $state<DOMRect | null>(null)
  let proxyError = $state('')
  // False until the first answer (or failure), so an empty list is not shown as "no videos".
  let proxiesLoaded = $state(false)
  const PROXY_KEY = 'ave:use-proxies'
  let useProxies = $state(typeof localStorage === 'undefined' || localStorage.getItem(PROXY_KEY) !== 'off')
  const readyProxies = $derived(new Map(proxies.filter((p) => p.state === 'ready').map((p) => [p.file, p])))
  const proxiesBusy = $derived(proxies.some((p) => p.state === 'queued' || p.state === 'running'))
  const proxiesMissing = $derived(proxies.filter((p) => p.state === 'none' || p.state === 'failed').length)
  /** All of them as one 0..100, for the tool rail. */
  const proxyPct = $derived(
    proxies.length
      ? Math.floor(
          (proxies.reduce((n, p) => n + (p.state === 'ready' ? 1 : (p.progress ?? 0)), 0) / proxies.length) * 100,
        )
      : 0,
  )
  /** What the preview plays for a source: its proxy when there is one and it is wanted. */
  const previewUrl = (file: string) => {
    const proxy = useProxies ? readyProxies.get(file) : undefined
    if (!proxy) return api.publicFileUrl(name, file)
    return (proxy.version && deviceUrls[proxy.version]) || api.proxyFileUrl(name, file)
  }

  function setUseProxies(on: boolean) {
    useProxies = on
    try {
      localStorage.setItem(PROXY_KEY, on ? 'on' : 'off')
    } catch {
      /* private mode: for this visit only */
    }
  }
  // Copies kept on this device: version -> object URL, played before the server's.
  const canKeep = canKeepProxies()
  let deviceUrls = $state<Record<string, string>>({})
  let deviceDropped = 0
  let download = $state<{ file: string; done: number; abort: AbortController } | null>(null)
  const onDevice = (p: api.SourceProxy) => !!p.version && !!deviceUrls[p.version]
  const proxiesOnDevice = $derived(proxies.filter((p) => p.state === 'ready' && onDevice(p)))
  const proxiesToKeep = $derived(proxies.filter((p) => p.state === 'ready' && p.version && !onDevice(p)))
  const mb = (list: api.SourceProxy[]) => `${(list.reduce((n, p) => n + (p.bytes ?? 0), 0) / 1e6).toFixed(1)} MB`

  async function readDevice(list: api.SourceProxy[]) {
    const dropped = deviceDropped
    // Unreadable storage only means playing from the server.
    const kept = await keptProxies(name, list).catch(() => new Map<string, File>())
    if (dropped !== deviceDropped || closed) return
    for (const [version, file] of kept) deviceUrls[version] ??= URL.createObjectURL(file)
  }
  async function downloadProxies() {
    const abort = new AbortController()
    proxyError = ''
    // Asks the browser not to evict them when space runs low; it may say no.
    navigator.storage.persist?.().catch(() => {})
    try {
      for (const p of [...proxiesToKeep]) {
        download = { file: p.file, done: 0, abort }
        await keepProxy(name, p, abort.signal, (done) => {
          if (download) download.done = done
        })
        await readDevice(proxies)
      }
    } catch (e) {
      if (!abort.signal.aborted) proxyError = e instanceof Error ? e.message : String(e)
    } finally {
      download = null
    }
  }
  async function removeFromDevice() {
    deviceDropped++
    const urls = Object.values(deviceUrls)
    deviceUrls = {}
    await tick() // the preview is back on the server's copy before these go
    urls.forEach((u) => URL.revokeObjectURL(u))
    try {
      await dropProxies(name)
    } catch (e) {
      proxyError = e instanceof Error ? e.message : String(e)
    } finally {
      proxiesLoaded = true
    }
  }
  let closed = false
  onDestroy(() => {
    closed = true
    download?.abort.abort()
    Object.values(deviceUrls).forEach((u) => URL.revokeObjectURL(u))
  })

  async function runProxies(call: (project: string) => Promise<api.SourceProxy[]>) {
    try {
      const list = await call(name)
      // First, so the preview goes straight to the copy on this device.
      await readDevice(list)
      proxies = list
      proxyError = ''
    } catch (e) {
      proxyError = e instanceof Error ? e.message : String(e)
    }
  }
  function openProxySheet(e: MouseEvent) {
    proxyAnchor = (e.currentTarget as HTMLElement).getBoundingClientRect()
    proxySheetOpen = true
    runProxies(api.getProxies)
  }
  // Follow the work while there is any; each one is used as soon as it is ready.
  $effect(() => {
    if (!proxiesBusy) return
    const timer = setInterval(() => runProxies(api.getProxies), 1500)
    return () => clearInterval(timer)
  })

  const videoUrl = $derived(sourceVideo ? previewUrl(sourceVideo.name) : null)
  // The same source moving between its file and its proxy reloads the video:
  // carry on from the same moment, with the last frame held over the gap.
  let playedSource: { name: string; url: string } | null = null
  $effect.pre(() => {
    const now = sourceVideo && videoUrl ? { name: sourceVideo.name, url: videoUrl } : null
    untrack(() => {
      if (now && playedSource?.name === now.name && playedSource.url !== now.url && videoEl && pendingSeek === null) {
        holdFrame()
        pendingSeek = videoEl.currentTime
      }
      playedSource = now
    })
  })
  // A source's own crop (set on the project page, ave.json sourceCrops). The
  // render treats the cropped picture as the source, so the preview does too:
  // object-view-box makes a <video> behave as if its frame were just that part,
  // and object-fit then frames it exactly as before.
  const sourceCrop = $derived(sourceVideo?.crop ?? null)
  function sourceCropFor(source: string) {
    return status?.videos?.find((v) => v.name === source)?.crop ?? null
  }
  /** A clip's picture, width over height, after the source's own crop. 0 until it is known. */
  function pictureAspectOf(clip: api.EditorClip | null): number {
    const sc = clip ? sourceCropFor(clip.source) : null
    return ((clip && status?.mediaAspects?.[clip.source]) || 0) * (sc ? sc.width / sc.height : 1)
  }
  /** The part of the picture a crop keeps; null for no crop or a stretch, which keep all of it. */
  function cropRegionOf(c: CropFilter | null, aspect: number): Box | null {
    if (!c || c.stretch) return null
    return (
      c.rect ??
      (c.aspectRatio && aspect
        ? maxBox(ASPECT_RATIO[c.aspectRatio] ?? 1, aspect * 1000, 1000, c.offsetX ?? 0, c.offsetY ?? 0)
        : null)
    )
  }
  /** A box in fractions of the picture, as fractions of the file it was cut from. */
  function inSource(sc: api.SourceCrop | null, box: Box | null): api.SourceCrop | null {
    if (!box) return sc
    const b = sc ?? FULL_PICTURE
    return {
      x: b.x + box.x * b.width,
      y: b.y + box.y * b.height,
      width: box.width * b.width,
      height: box.height * b.height,
    }
  }
  /**
   * The part of a layer's picture that shows: its own crop on top of the source's, and
   * with `zoomed` its zoom in that (layerRegion in src/server/routes/editor.js).
   */
  function layerViewCrop(clip: api.EditorClip, zoomed = false): api.SourceCrop | null {
    const aspect = pictureAspectOf(clip)
    const crop = clipCropOf(clip)
    const kept = cropRegionOf(crop, aspect)
    const zoom = zoomed && aspect ? zoomOf(clip) : null
    if (!zoom) return inSource(sourceCropFor(clip.source), kept)
    return inSource(
      sourceCropFor(clip.source),
      pictureWindow(kept ?? FULL_PICTURE, aspect, crop?.stretch ? null : boxAspectOf(clip), zoom),
    )
  }
  /** A layer's box, width over height. */
  const boxAspectOf = (clip: api.EditorClip) => {
    const l = ensureClipLayout(clip)
    return (l.width * bandAspect) / l.height
  }
  function viewBoxStyle(c: api.SourceCrop | null) {
    if (!c) return ''
    const p = (v: number) => `${(v * 100).toFixed(3)}%`
    return `object-view-box:inset(${p(c.y)} ${p(1 - c.x - c.width)} ${p(1 - c.y - c.height)} ${p(c.x)});`
  }

  // --- Add clips modal ---
  let showAddClipsModal = $state(false)

  // --- Manual in/out point selection ---
  let inPoint = $state<number | null>(null)
  let outPoint = $state<number | null>(null)

  // --- Per-source video durations (populated as user switches sources) ---
  let videoDurations = $state<Record<string, number>>({})

  // --- Editor state ---
  let clips = $state<api.EditorClip[]>([])
  let currentClipIdx = $state(0)
  let selectedClipId = $state<string | null>(null)
  const selectedClip = $derived(clips.find((c) => c.id === selectedClipId) ?? null)

  /**
   * The clip the playhead is sitting on. The preview follows this rather than the
   * selection, because the preview is meant to show what the render will put at
   * this instant of the timeline — which is the clip under the playhead, whether
   * or not anything is selected. Selection only decides what the inspector edits.
   */
  const playheadClip = $derived(clips[currentClipIdx] ?? null)

  /**
   * The clip whose look the preview shows. It is the clip under the playhead;
   * the selection is the fallback for the moment before the timeline has
   * resolved one (an empty or freshly loaded edit). `selectClip` moves the
   * playhead onto the clip as it selects it, so the two agree in practice.
   */
  const previewClip = $derived(playheadClip ?? selectedClip)

  let textOverlays = $state<api.TextOverlay[]>([])
  let shapes = $state<api.ShapeOverlay[]>([])
  let audioClips = $state<api.AudioClip[]>([])
  let videoTrackCount = $state(1)
  let textTrackCount = $state(1)
  let editingTextId = $state<string | null>(null)
  let showSubtitles = $state(true)
  // Video tracks whose picture is hidden; their sound plays and they can be referenced.
  let hiddenTracks = $state<number[]>([])
  // Names given to layers, by kind and number ("video:1" is V2). Unnamed = absent.
  let layerNames = $state<Record<string, string>>({})
  /** As saved: left out when no layer has a name. */
  const savedLayerNames = $derived(Object.keys(layerNames).length ? { ...layerNames } : undefined)
  // Grades of whole video layers, by track. A clip with a grade of its own keeps it.
  let layerGrades = $state<LayerGrades>({})
  /** As saved: left out when no layer has a grade. */
  const savedLayerGrades = $derived(Object.keys(layerGrades).length ? { ...layerGrades } : undefined)
  // The part of the timeline Melt renders. null = automatic: In follows the earliest
  // start (0 unless an overlay hangs before it), Out follows the end of the timeline.
  let renderIn = $state<number | null>(null)
  let renderOut = $state<number | null>(null)
  // Where burnt-in subtitles sit in the output frame (percentages, see api.ts).
  let subtitlePos = $state<api.SubtitlePos>({ ...api.SUBTITLE_POS_DEFAULT })
  // Kept from the loaded edit (ready reels set it); the render draws it.
  let subtitleShadow = $state<api.TextShadow | null>(null)
  // The box behind the subtitles, part of the text style. null = the default
  // box (black at 35%), which is what subtitles have always had.
  let subtitleBackground = $state<api.TextBackground | null>(null)
  // Outline round the subtitles, px at 1080 lines (0 = none). Null = the
  // renderer's own: 2px without a shadow, none with one.
  let subtitleOutline = $state<number | null>(null)
  // Output frame the edit renders into. 9:16 for now; the server is the source
  // of truth so more ratios need no change here.
  let frame = $state({ width: 2160, height: 3840 })
  const frameAspect = $derived(`${frame.width} / ${frame.height}`)
  // Edit settings (the gear): saved in the edit JSON with the timeline, so each
  // edit exports at its own ratio and quality. null = the project's ratio / standard.
  let editAspect = $state<string | null>(null)
  let editQuality = $state<api.RenderQuality>('standard')
  // The clips render into a band of the project's ratio, centred on the output
  // frame; the preview draws that band so the framing matches the render. An
  // unset ratio is 9:16, the editor's first option and the shape of the output
  // canvas itself (lib/aspects.js DEFAULT_ASPECT) — it is not the old 2:1 strip.
  const DEFAULT_ASPECT = '9:16'
  const aspectNow = $derived(editAspect ?? status?.aspectRatio ?? DEFAULT_ASPECT)
  /** The two settings in it: the file's shape, and the box the video sits in (null = the same). */
  const aspectParts = $derived(splitAspect(aspectNow))
  function frameForAspect(aspect: string | null | undefined) {
    return (aspect && FRAME_FOR_ASPECT[aspect]) || { width: 2160, height: 3840 }
  }
  // The band is always the PROJECT's ratio, never the selected clip's: the
  // server puts one affine on the tractor (the project band) and a clip's own
  // crop only changes what is fitted inside that band. A 4:3 clip in a 9:16
  // project renders as 4:3 picture spanning the 9:16 band's width with bars
  // above and below, so the preview keeps the band fixed and frames the content
  // within it.
  const bandAspect = $derived(ASPECT_RATIO[aspectNow] ?? ASPECT_RATIO[DEFAULT_ASPECT])
  const bandPct = $derived.by(() => {
    let w = frame.width,
      h = Math.round(frame.width / bandAspect)
    if (h > frame.height) {
      h = frame.height
      w = Math.round(frame.height * bandAspect)
    }
    return {
      top: ((frame.height - h) / 2 / frame.height) * 100,
      height: (h / frame.height) * 100,
      left: ((frame.width - w) / 2 / frame.width) * 100,
      width: (w / frame.width) * 100,
    }
  })
  // The ratio the picture actually shows inside the band. The clip under the
  // playhead is re-framed by the server to its own ratio if it has a crop;
  // without one the picture takes the band's ratio (the server crops the source
  // to the band). This is the aspect the LUT canvas crops the source to, and the
  // box the content sits in.
  const clamp1 = (v: number) => Math.max(-1, Math.min(1, Number(v) || 0))

  /** A clip's crop filter, as its own type: the preview reads its options. */
  type CropFilter = Extract<api.ClipFilter, { type: 'crop' }>

  // The crop being placed: the clip it belongs to, the ratio it is going to take
  // (null = the project's own framing) and where its box sits. Live only while
  // the Frame sheet is open.
  // `rect` is a box the user has dragged to a size or shape the preset ratio alone does not
  // give (fractions of the picture); `free` means no ratio is held while dragging.
  /** The picture on the crop stage after the source's own crop, in the source's pixels. */
  let stagePic = $state<{ w: number; h: number } | null>(null)
  let cropDraft = $state<{
    clipId: string
    aspectRatio: string | null
    stretch: boolean
    offsetX: number
    offsetY: number
    rect: Box | null
    free: boolean
  } | null>(null)

  function openCropDraft() {
    if (!selectedClip) return
    stagePic = null
    const c = clipCropOf(selectedClip)
    cropDraft = {
      clipId: selectedClip.id,
      aspectRatio: c?.aspectRatio ?? null,
      stretch: c?.stretch === true,
      offsetX: clamp1(c?.offsetX ?? 0),
      offsetY: clamp1(c?.offsetY ?? 0),
      rect: c?.rect ? { ...c.rect } : null,
      free: Boolean(c?.rect),
    }
  }

  const CROP_PRESETS: Record<string, number> = { '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9 }
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4
  const roundBox = (b: Box): Box => ({ x: r4(b.x), y: r4(b.y), width: r4(b.width), height: r4(b.height) })
  const isFullBox = (b: Box) => b.x < 0.001 && b.y < 0.001 && b.width > 0.999 && b.height > 0.999

  /** The picture a crop is measured on, in pixels: the video after the source's own crop. */
  function picDims() {
    // While the Crop tool is open the box is on the stage's picture, whichever clip that is.
    if (cropDraft && stagePic) return stagePic
    // A proxy is smaller than its source: measure in the source's own pixels.
    const real = sourceVideo && useProxies ? readyProxies.get(sourceVideo.name) : null
    return {
      w: (real?.width ?? videoEl?.videoWidth ?? 0) * (sourceCrop?.width ?? 1),
      h: (real?.height ?? videoEl?.videoHeight ?? 0) * (sourceCrop?.height ?? 1),
    }
  }

  /** The crop the draft would save, or null for the project's own framing. */
  function cropFromDraft(d: NonNullable<typeof cropDraft>): CropFilter | null {
    if (!d.aspectRatio) return null
    if (d.rect) {
      // A box dragged to its own size. Covering the whole picture is no crop at all.
      if (isFullBox(d.rect)) return null
      const { w, h } = picDims()
      const near = d.free && w ? nearestRatio(pixelAspect(d.rect, w, h), CROP_PRESETS) : null
      return { type: 'crop', aspectRatio: near ?? d.aspectRatio, stretch: false, rect: roundBox(d.rect) }
    }
    return {
      type: 'crop',
      aspectRatio: d.aspectRatio,
      stretch: d.stretch,
      // A stretch keeps every pixel, so there is no box to place.
      ...(d.stretch
        ? {}
        : { offsetX: Math.round(d.offsetX * 1000) / 1000, offsetY: Math.round(d.offsetY * 1000) / 1000 }),
    }
  }

  function applyCropDraft() {
    if (!cropDraft) return
    const d = cropDraft
    const crop = cropFromDraft(d)
    const pic = picDims() // the stage's picture, read before the draft goes
    const savedClip = clips.find((c) => c.id === d.clipId) ?? null // as it was, before the new crop
    setClipFilter('crop', crop)
    clips = clips.map((c) => (c.id === d.clipId ? cropLayerBox(c, clipCropOf(savedClip), pic.w / pic.h) : c))
    cropDraft = null
    clipFilterMenu = null
  }

  /**
   * A layer clip whose crop was `old`, with its box fitted to the crop it has now. The
   * box does not follow a crop by itself, and a crop must not move or rescale what is
   * left: the picture keeps its scale and its place, and the box becomes the part kept
   * (the whole picture when the crop is removed). `aspect` is the picture's own.
   */
  function cropLayerBox(clip: api.EditorClip, old: CropFilter | null, aspect: number): api.EditorClip {
    if ((clip.track ?? 0) === 0 || clip.reference || !(aspect > 0)) return clip
    const crop = clipCropOf(clip)
    const layout = ensureClipLayout(clip)
    // A stretch has no region: the whole picture is reshaped.
    if (old?.stretch || crop?.stretch) {
      const shape = crop?.aspectRatio ? (ASPECT_RATIO[crop.aspectRatio] ?? null) : aspect
      return shape ? { ...clip, layout: fitBoxToAspect(layout, shape, bandAspect) } : clip
    }
    const before = cropRegionOf(old, aspect) ?? FULL_PICTURE
    const after = cropRegionOf(crop, aspect) ?? FULL_PICTURE
    return { ...clip, layout: cropBoxLayout(layout, before, after, aspect, bandAspect) }
  }

  // --- One tab's setting on every clip of the layer ($lib/layer-settings) ---
  /** The clip the open tab describes: the selected one, with the crop still being drawn. */
  const layerSource = $derived.by(() => {
    if (!selectedClip || clipTab !== 'crop' || !cropDraft) return selectedClip
    const crop = cropFromDraft(cropDraft)
    const rest = (selectedClip.filters ?? []).filter((f) => f.type !== 'crop')
    return { ...selectedClip, filters: crop ? [...rest, crop] : rest }
  })
  /** What applying the open tab to the layer would change; null on a tab that cannot. */
  const layerApply = $derived.by(() => {
    if (!clipFilterMenu || !layerSource || !isLayerSetting(clipTab)) return null
    // A stretched picture has no window to zoom.
    const list = clipTab === 'zoom' ? clips.filter((c) => !zoomBlocked(c)) : clips
    return settingTargets(list, layerSource, clipTab, ensureClipLayout)
  })
  const SETTING_NAMES = {
    zoom: 'zoom',
    scale: 'scale',
    rotation: 'rotation',
    position: 'position',
    crop: 'crop',
    effects: 'blur or outline',
  }
  /** Waiting for a yes before the other clips' own settings are replaced. */
  let confirmLayerApply = $state(false)
  function applyToLayer() {
    confirmLayerApply = false
    const from = layerSource
    const setting = clipTab
    if (!from || !layerApply || !isLayerSetting(setting)) return
    const ids = new Set(layerApply.targets.map((c) => c.id))
    if (setting === 'crop') applyCropDraft()
    clips = clips.map((c) => {
      if (!ids.has(c.id)) return c
      const next = copySetting(from, c, setting, ensureClipLayout)
      return setting === 'crop' ? cropLayerBox(next, clipCropOf(c), pictureAspectOf(c)) : next
    })
  }

  /** Which moment of a clip's file the crop stage shows: under the needle if it is on the clip, else its first frame. */
  function cropStageTime(clip: api.EditorClip): number {
    if (isStill(clip)) return 0
    const idx = clips.indexOf(clip)
    const from = idx < 0 ? 0 : clipOffset(idx)
    const inside = assembledTime >= from && assembledTime < from + clipLen(clip)
    return Math.max(0, inside ? clip.inTime + (assembledTime - from) * speedOf(clip) : clip.inTime + 0.05)
  }

  function cancelCropDraft() {
    cropDraft = null
    clipFilterMenu = null
  }

  /** True once the draft differs from what the clip already carries. */
  const cropDraftDirty = $derived.by(() => {
    const d = cropDraft
    if (!d) return false
    const c = clipCropOf(clips.find((x) => x.id === d.clipId) ?? null)
    const saved = !c
      ? null
      : c.rect
        ? { type: 'crop', aspectRatio: c.aspectRatio, stretch: false, rect: roundBox(c.rect) }
        : {
            type: 'crop',
            aspectRatio: c.aspectRatio,
            stretch: c.stretch === true,
            ...(c.stretch ? {} : { offsetX: clamp1(c.offsetX ?? 0), offsetY: clamp1(c.offsetY ?? 0) }),
          }
    return JSON.stringify(cropFromDraft(d)) !== JSON.stringify(saved)
  })

  /** The crop the preview draws: the open draft for this clip, else the saved one. */
  const previewCrop = $derived.by(() => {
    const d = cropDraft
    // While the box is being dragged the whole picture shows, with the box over it.
    if (d && previewClip && d.clipId === previewClip.id)
      return cropEditing ? null : d.aspectRatio ? cropFromDraft(d) : null
    return clipCropOf(previewClip ?? null)
  })
  /**
   * How a main-track clip's zoom, or its crop in an edit with a content container of
   * its own, frames it (mainFraming in src/server/routes/editor.js, in the same order).
   * `base` is what the crop keeps, `region` the part of it that shows.
   */
  function mainFraming(clip: api.EditorClip | null, crop: CropFilter | null) {
    const zoom = zoomOf(clip)
    const container = aspectParts.container !== null
    const stretch = crop?.stretch === true
    if (!zoom && !(container && crop)) return null
    if (stretch && !container) return null
    const aspect = pictureAspectOf(clip)
    if (!aspect) return null
    const fill = container || !crop
    const base = cropRegionOf(crop, aspect) ?? FULL_PICTURE
    return { base, region: pictureWindow(base, aspect, fill && !stretch ? bandAspect : null, zoom), fill, aspect }
  }
  const previewFraming = $derived(mainFraming(previewClip ?? null, previewCrop))
  const previewCropOffset = $derived.by(() => {
    const c = previewCrop
    return !previewFraming && c && c.type === 'crop' && c.stretch !== true && !c.rect
      ? { x: clamp1(c.offsetX ?? 0), y: clamp1(c.offsetY ?? 0) }
      : { x: 0, y: 0 }
  })
  /** object-position for the cover crop, so the preview keeps the same part the bake will. */
  const previewCropPosition = $derived(
    `object-position:${(50 + previewCropOffset.x * 50).toFixed(2)}% ${(50 + previewCropOffset.y * 50).toFixed(2)}%;`,
  )
  /** The box the draft shows over the picture: its own, or the preset ratio's biggest box. Null when there is none (project default, or stretch). */
  const draftBox = $derived.by((): Box | null => {
    const d = cropDraft
    if (!d || !d.aspectRatio || d.stretch) return null
    if (d.rect) return d.rect
    const { w, h } = picDims()
    return w ? maxBox(ASPECT_RATIO[d.aspectRatio] ?? 1, w, h, d.offsetX, d.offsetY) : null
  })
  /** The crop box is on the preview: the whole picture shows, with handles. */
  // The box lives on the crop stage now, so the preview itself is never in box-editing mode.
  const cropEditing = false

  /** A dragged box becomes the draft. A preset's own-size box stays a ratio plus offsets. */
  function setDraftBox(box: Box) {
    const d = cropDraft
    if (!d) return
    const { w, h } = picDims()
    if (!d.free && d.aspectRatio && w) {
      const mx = maxBox(ASPECT_RATIO[d.aspectRatio] ?? 1, w, h)
      if (Math.abs(box.width - mx.width) < 0.003 && Math.abs(box.height - mx.height) < 0.003) {
        const o = boxOffsets(box)
        cropDraft = { ...d, rect: null, offsetX: o.x, offsetY: o.y }
        return
      }
    }
    cropDraft = { ...d, rect: box }
  }
  function chooseFreeCrop() {
    const d = cropDraft
    if (!d) return
    const { w, h } = picDims()
    cropDraft = {
      ...d,
      free: true,
      stretch: false,
      aspectRatio: d.aspectRatio ?? (w ? nearestRatio(w / h, CROP_PRESETS) : '16:9'),
      rect: draftBox ?? { x: 0, y: 0, width: 1, height: 1 },
    }
  }
  function resetCropBox() {
    const d = cropDraft
    if (!d) return
    cropDraft = d.free
      ? { ...d, rect: { x: 0, y: 0, width: 1, height: 1 } }
      : { ...d, rect: null, offsetX: 0, offsetY: 0 }
  }

  // The crop being placed in the Frame sheet counts here, so the ratio and the
  // placement are previewed before they are saved (see previewCrop).
  const contentAspectKey = $derived(previewCrop?.aspectRatio ?? aspectNow)
  /** A saved (or applied) free crop's box on the picture; none while the box is being dragged. */
  const previewRect = $derived(
    previewFraming?.region ??
      (!cropEditing && previewCrop?.type === 'crop' && previewCrop.rect ? previewCrop.rect : null),
  )
  /** The source's own crop with the clip's free crop inside it: what the preview keeps of the video. */
  const previewSourceCrop = $derived(inSource(sourceCrop, previewRect))
  const contentAspect = $derived.by(() => {
    const { w, h } = picDims()
    if (cropEditing && w) return w / h
    if (previewFraming?.fill) return bandAspect
    if (previewFraming) return (previewFraming.region.width * previewFraming.aspect) / previewFraming.region.height
    if (previewRect && w) return pixelAspect(previewRect, w, h)
    return ASPECT_RATIO[contentAspectKey] ?? 2
  })
  // Where that content box sits inside the band, in percent of the band. A crop
  // fills the band's width where the shape allows and is centred on whatever
  // axis is left over, trimming top and bottom — it does not shrink-wrap to its
  // own size, or a wide clip would sit as a narrow strip in the middle of the
  // band. A clip taller than the band is the one case it cannot fill: the
  // picture's height runs out first, so the width stops short too. This mirrors
  // cropBox/framingFilter in src/server/routes/editor.js, in the same order and
  // units, so the two cannot drift.
  const contentPct = $derived.by(() => {
    // The container is always full, whatever the zoom or the crop.
    if (previewFraming?.fill) return { top: 0, height: 100, left: 0, width: 100 }
    const bw = frame.width,
      bh = Math.round(frame.width / bandAspect) // band box, pre-clamp
    // The crop box, in source pixels: the source's width, shrunk if the ratio
    // at that width is taller than the source has.
    // Measured on the cropped picture when the source has its own crop.
    const srcW = (videoEl?.videoWidth ?? 0) * (previewSourceCrop?.width ?? 1)
    const srcH = (videoEl?.videoHeight ?? 0) * (previewSourceCrop?.height ?? 1)
    const wantW = srcW > 0 ? srcW : bw
    const wantH = wantW / contentAspect
    const shrink = srcH > 0 ? Math.min(1, srcH / wantH) : 1
    const pw = wantW * shrink,
      ph = wantH * shrink
    // Then the affine fit of that box into the band, which is what is seen.
    const fit = Math.min(bw / pw, bh / ph)
    const boxW = pw * fit,
      boxH = ph * fit
    return {
      top: ((bh - boxH) / 2 / bh) * 100,
      height: (boxH / bh) * 100,
      left: ((bw - boxW) / 2 / bw) * 100,
      width: (boxW / bw) * 100,
    }
  })
  // Whether the picture fills its content box or fits inside it. Every project
  // has a ratio now (lib/aspects.js readAspect defaults to 9:16), so the content
  // box is always a real ratio and the picture is cropped into it. A stretched
  // clip is squeezed into its box rather than cropped, so it distorts on screen
  // the way it will in the file — object-fill is the CSS that means "make it
  // fit, whatever that does to the picture". object-contain is the fallback for
  // the moment before the video's own dimensions are known, when there is no
  // ratio to crop to yet.
  const stretching = $derived(previewCrop?.stretch === true)
  const fillsBand = $derived(Boolean(contentAspectKey))
  const bandFit = $derived(stretching ? 'object-fill' : fillsBand ? 'object-cover' : 'object-contain')
  const subAlignClass = $derived(
    subtitlePos.halign === 'left' ? 'justify-start' : subtitlePos.halign === 'right' ? 'justify-end' : 'justify-center',
  )
  const subTextAlign = $derived(subtitlePos.halign === 'centre' ? 'center' : subtitlePos.halign)
  // cqh units are % of the preview frame's height, so the on-screen size is the
  // same fraction of the frame as the rendered font size is of the output.
  const subPreviewFontSize = $derived(`${(subtitlePos.size / frame.height) * 100}cqh`)

  // --- Subtitle placement: drag in the preview, arrow keys for fine control ---
  // The preview frame, which the drag measures against.
  let previewFrameEl = $state<HTMLElement | null>(null)
  let draggingSub = $state(false)
  // Text may sit anywhere on the frame, so a letterboxed reel (16:9 or 4:3 in
  // 9:16) can put its hook in the bar above the picture and captions in the bar
  // below — the render's geometryFor clamps the same way. Leave room for one
  // line so a block can't hang off the bottom edge.
  const clampToBand = (v: number, size: number) => {
    const textPct = ((size * 1.5) / frame.height) * 100
    const max = Math.max(0, 100 - textPct)
    return Math.min(max, Math.max(0, Math.round(v * 10) / 10))
  }

  /**
   * Drag any framed text block vertically. `get`/`set` let the same gesture
   * drive the subtitle placement or an individual overlay's.
   */
  function startPosDrag(e: PointerEvent, get: () => number, set: (v: number) => void, size: number) {
    const box = previewFrameEl?.getBoundingClientRect()
    if (!box) return
    e.preventDefault()
    draggingSub = true
    // Grab offset, so the block doesn't jump to the cursor on the first move.
    const grabOffset = e.clientY - (box.top + (clampToBand(get(), size) / 100) * box.height)
    // Listeners live on window, not the block: the block is destroyed and
    // recreated as lines come and go, which would kill the drag.
    const move = (ev: PointerEvent) => {
      set(clampToBand(((ev.clientY - grabOffset - box.top) / box.height) * 100, size))
    }
    const up = () => {
      draggingSub = false
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const startSubDrag = (e: PointerEvent) =>
    startPosDrag(
      e,
      () => subtitlePos.top,
      (v) => (subtitlePos.top = v),
      subtitlePos.size,
    )

  // --- Text overlay placement ---
  /**
   * Overlay placement. Read-only fallback for overlays saved before placement
   * existed — never assigns, since this runs during render. `withPos` below
   * fills the field in at load and creation instead.
   */
  function overlayPos(o: api.TextOverlay): api.FramePos {
    return o.pos ?? api.TEXT_POS_DEFAULT
  }
  const withPos = (o: api.TextOverlay): api.TextOverlay => ({
    ...o,
    pos: { ...api.TEXT_POS_DEFAULT, ...(o.pos ?? {}) },
  })

  // "All" in the sub-placement strip: a font or placement change made to the
  // selected overlay is copied to every other overlay, so a look is set once
  // rather than overlay by overlay.
  let applyOverlayToAll = $state(false)

  /** Copy the shown overlay's placement to the other targets (the group, or all). */
  function applyPosToAll() {
    const cur = primaryText
    if (!cur) return
    const pos = { ...overlayPos(cur) }
    textOverlays = textOverlays.map((x) => (x.id === cur.id || !textTargets.has(x.id) ? x : { ...x, pos: { ...pos } }))
  }

  /** Same, for the font. */
  /**
   * Colour, highlight, bold and italic for the text targets: the selected text
   * and its group, or every overlay when "All" is on. The render reads the same fields (overlayColours in editor.js), so
   * the preview below and the output agree.
   */
  function setOverlayStyle(
    patch: Partial<
      Pick<
        api.TextOverlay,
        'color' | 'background' | 'backgroundOpacity' | 'fontWeight' | 'italic' | 'font' | 'outline' | 'shadow'
      >
    >,
  ) {
    if (!primaryText) return
    textOverlays = textOverlays.map((x) => (textTargets.has(x.id) ? { ...x, ...patch } : x))
  }

  /** Text size for the text layers being edited. */
  function setOverlaySize(size: number) {
    if (!primaryText) return
    textOverlays = textOverlays.map((x) => (textTargets.has(x.id) ? { ...x, pos: { ...overlayPos(x), size } } : x))
  }

  /** Open (or close) the Text style sheet for the subtitles or the text layers, by its button. */
  function openTextStyle(e: MouseEvent, what: 'subs' | 'text') {
    const again = subStyleOpen && styleFor === what
    subStyleAnchor = (e.currentTarget as HTMLElement).getBoundingClientRect()
    styleMsg = ''
    styleFor = what
    subStyleOpen = !again
  }

  /** The highlight box as CSS, matching overlayColours: dark at 35% unless set, none when null. */
  function overlayBackground(o: api.TextOverlay): string {
    if (o.background === null) return 'transparent'
    const hex = /^#?[0-9a-f]{6}$/i.test(o.background ?? '') ? o.background!.replace('#', '') : '000000'
    const a = Math.min(1, Math.max(0, o.backgroundOpacity ?? 0.35))
    return `rgba(${parseInt(hex.slice(0, 2), 16)},${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},${a})`
  }

  function applyFontToAll() {
    const cur = primaryText
    if (!cur) return
    const font = cur.font ?? null
    textOverlays = textOverlays.map((x) => (x.id === cur.id || !textTargets.has(x.id) ? x : { ...x, font }))
  }

  // Overlay being edited in place on the frame. Dragging is suppressed while
  // this is set, or a click to place the caret would move the overlay instead.
  let inlineEditId = $state<string | null>(null)

  async function startInlineEdit(o: api.TextOverlay, _el?: HTMLElement) {
    inlineEditId = o.id
    editingTextId = o.id
    await tick() // contenteditable is only set once the state has flushed
    // The span is rebuilt when editing starts ({#key} below), so find the new one.
    const el = document.querySelector<HTMLElement>(`[data-overlay-text="${o.id}"]`)
    if (!el) {
      inlineEditId = null
      return
    }
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }

  function commitInlineEdit(o: api.TextOverlay, el: HTMLElement) {
    if (inlineEditId !== o.id || !el.isConnected) return // a span the rebuild dropped
    // innerText keeps the line breaks a contenteditable inserts as <div>/<br>,
    // which textContent would silently run together.
    const text = el.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, '')
    inlineEditId = null
    if (text !== o.text) textOverlays = textOverlays.map((x) => (x.id === o.id ? { ...x, text } : x))
  }

  const startOverlayDrag = (e: PointerEvent, o: api.TextOverlay) => {
    if (inlineEditId === o.id) return // let the caret land where it was clicked
    editingTextId = o.id
    if (!o.pos) o.pos = { ...api.TEXT_POS_DEFAULT }
    startPosDrag(
      e,
      () => o.pos!.top,
      (v) => (o.pos!.top = v),
      overlayPos(o).size,
    )
  }
  function onOverlayKey(e: KeyboardEvent, o: api.TextOverlay) {
    const step = e.shiftKey ? 5 : 0.5
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    if (!o.pos) o.pos = { ...api.TEXT_POS_DEFAULT }
    o.pos.top = clampToBand(o.pos.top + (e.key === 'ArrowUp' ? -step : step), o.pos.size)
  }
  const alignClass = (h: string) => (h === 'left' ? 'justify-start' : h === 'right' ? 'justify-end' : 'justify-center')
  const textAlign = (h: string) => (h === 'centre' ? 'center' : h)
  const previewFontSize = (px: number) => `${(px / frame.height) * 100}cqh`
  // Text stays inside the requested aspect: the project's band, narrowed to the
  // strip of a crop on the clip under the playhead. Same rule as the render.
  const textBandPx = $derived.by(() => {
    const r = ASPECT_RATIO[aspectNow] ?? ASPECT_RATIO[DEFAULT_ASPECT]
    return { width: Math.min(frame.width, frame.height * r), height: Math.min(frame.height, frame.width / r) }
  })
  // Drawn at the size asked for, as the render does: too big runs past the frame and clips.
  const fittedSize = (o: api.TextOverlay) => overlayPos(o).size
  /** The overlay whose controls the strip is showing, if any. */
  const selectedOverlay = $derived(textOverlays.find((o) => o.id === editingTextId) ?? null)
  // Texts picked together: the selected one plus any shift-selected into the
  // group. The text strip shows the first and edits them all.
  const selectedTextIds = $derived.by(() => {
    const ids = new Set(multiSel.filter((k) => k.startsWith('text:')).map((k) => k.slice('text:'.length)))
    if (editingTextId) ids.add(editingTextId)
    return ids
  })
  const primaryText = $derived(selectedOverlay ?? textOverlays.find((o) => selectedTextIds.has(o.id)) ?? null)
  /** What a text-strip change applies to: every overlay with "All", else the selection. */
  const textTargets = $derived(applyOverlayToAll ? new Set(textOverlays.map((o) => o.id)) : selectedTextIds)
  const videoTracks = $derived(
    Array.from({ length: Math.max(videoTrackCount, ...clips.map((c) => (c.track ?? 0) + 1)) }, (_, i) => i),
  )
  const textTracks = $derived(
    Array.from({ length: Math.max(textTrackCount, ...textOverlays.map((o) => (o.track ?? 0) + 1)) }, (_, i) => i),
  )

  function onSubKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 5 : 0.5
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      subtitlePos.top = clampToBand(subtitlePos.top - step, subtitlePos.size)
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      subtitlePos.top = clampToBand(subtitlePos.top + step, subtitlePos.size)
    }
  }
  let videoVolume = $state(0.5)

  // --- Subtitle style from config.mlt ---
  let subtitleStyle = $state<api.SubtitleStyle | null>(null)

  // --- LUT preview ---
  // Project default font for subtitles and overlays; null = the renderer's
  // built-in. Each overlay may override it.
  let defaultFont = $state<string | null>(null)
  // The subtitles' own weight and slant, and the fallback for a text overlay
  // that sets neither. Null weight = whatever the chosen face already carries,
  // so picking "Britti Sans Trial Bold" needs no second control.
  let defaultFontWeight = $state<number | null>(null)
  let defaultFontItalic = $state(false)
  const defaultBold = $derived((defaultFontWeight ?? 400) >= 600)
  let fonts = $state<string[]>([])
  const BUILTIN_FONT = 'Bowlby One'
  // The preview draws text in the font the render will use, wherever it is opened.
  $effect(() => {
    loadFont(defaultFont ?? BUILTIN_FONT)
    for (const o of textOverlays) loadFont(o.font)
  })

  let lutSize = $state(0)
  let lutData = $state<Float32Array | null>(null)
  let previewLut = $state(true)
  /** Held down to see the clip without its grade. */
  let comparing = $state(false)
  /**
   * True once LutCanvas has actually painted a graded frame. WebGL2 is missing on
   * some Android WebViews, in which case the canvas can never draw and the plain
   * video has to stay visible — so the <video> is only hidden while this is true.
   */
  let lutCanvasOk = $state(false)
  // Carried through saves so an edit written before per-clip grades round-trips
  // unchanged. Nothing sets it and the render ignores it: a grade is per clip.
  let selectedLut = $state<string | null>(null)
  let lutLibrary = $state<api.LutEntry[]>([])
  let lutCategories = $derived([...new Set(lutLibrary.map((l) => l.category))].sort())

  // --- Assembled timeline playback ---
  let assembledTime = $state(0)
  let playingAssembled = $state(false)
  let assembledEl = $state<HTMLDivElement | null>(null)
  let draggingAssembled = $state(false)
  let pendingSeek = $state<number | null>(null)

  // Swapping the main video's src blanks it until the new source has loaded and
  // seeked: a quarter second of black at every cut between two sources. The
  // outgoing frame is copied to a canvas over the video and held until then.
  let holdCanvas = $state<HTMLCanvasElement | null>(null)
  let holdingFrame = $state(false)
  let holdTimer: ReturnType<typeof setTimeout> | undefined
  /** Copy the frame on show to the canvas over the video, until the next one is there. */
  function holdFrame() {
    if (videoEl && holdCanvas && videoEl.readyState >= 2 && videoEl.videoWidth) {
      // Only the outgoing source's cropped part, so the held frame matches it.
      const w = videoEl.videoWidth,
        h = videoEl.videoHeight,
        c = sourceCrop
      const sx = Math.round((c?.x ?? 0) * w),
        sy = Math.round((c?.y ?? 0) * h)
      const sw = Math.max(1, Math.round((c?.width ?? 1) * w)),
        sh = Math.max(1, Math.round((c?.height ?? 1) * h))
      holdCanvas.width = sw
      holdCanvas.height = sh
      holdCanvas.getContext('2d')?.drawImage(videoEl, sx, sy, sw, sh, 0, 0, sw, sh)
      holdingFrame = true
      clearTimeout(holdTimer)
      // Never hold for good, whatever happens to the load.
      holdTimer = setTimeout(() => {
        holdingFrame = false
      }, 3000)
    }
  }
  function switchSource(srcIdx: number, seekTo: number) {
    holdFrame()
    pendingSeek = seekTo
    activeSourceIndex = srcIdx
  }
  function releaseHeldFrame() {
    // Seeked can come before the frame there is decoded; canplay follows it.
    if (pendingSeek !== null || !videoEl || videoEl.readyState < 2) return
    clearTimeout(holdTimer)
    holdingFrame = false
  }

  // The assembled player drives one video element, so a music bed has to be
  // played alongside it by hand — one Audio per audio clip, kept in step with
  // assembledTime. Without this the preview is silent of whatever the edit's
  // audioClips carry, even though the render mixes them in.
  let beds: { id: string; url: string; el: HTMLAudioElement }[] = []

  function syncBeds(playing: boolean) {
    for (const { id, el } of beds) {
      const ac = audioClips.find((a) => a.id === id)
      if (!ac) {
        el.pause()
        continue
      }
      const start = ac.startTime ?? 0
      const end = start + (ac.duration ?? 0)
      el.volume = Math.min(1, Math.max(0, ac.volume ?? 1))
      if (!playing || assembledTime < start || assembledTime >= end) {
        el.pause()
        continue
      }
      el.currentTime = assembledTime - start
      el.play().catch(() => {})
    }
  }

  // While playing, audio follows the needle: a clip the needle reaches starts, one it
  // has passed stops. syncBeds only runs on play and seek, so without this a clip that
  // begins after playback started (one before 0:00, say) never sounded.
  $effect(() => {
    const t = assembledTime
    if (!playingAssembled) return
    for (const { id, el } of beds) {
      const ac = audioClips.find((x) => x.id === id)
      if (!ac) continue
      const start = ac.startTime ?? 0
      const inside = t >= start && t < start + (ac.duration ?? 0)
      el.volume = Math.min(1, Math.max(0, ac.volume ?? 1))
      if (inside && el.paused) {
        el.currentTime = t - start
        el.play().catch(() => {})
      } else if (!inside && !el.paused) el.pause()
    }
  })

  // Rebuild the Audio elements when the bed list changes (add/remove/rename).
  $effect(() => {
    const wanted = audioClips.map((a) => ({ id: a.id, url: api.publicFileUrl(name ?? '', a.filename) }))
    for (const b of beds) if (!wanted.some((w) => w.id === b.id)) b.el.pause()
    beds = beds.filter((b) => wanted.some((w) => w.id === b.id))
    for (const w of wanted) {
      const existing = beds.find((b) => b.id === w.id)
      if (!existing) beds.push({ id: w.id, url: w.url, el: new Audio(w.url) })
      else if (existing.url !== w.url) {
        existing.url = w.url
        existing.el.src = w.url
      }
    }
  })

  // --- Subtitle entries parsed from SRT per source video ---
  interface SubEntry {
    startTime: number
    endTime: number
    text: string
  }
  let srtCache = $state<Record<string, SubEntry[]>>({})

  // Subtitles mapped onto assembled timeline, with this edit's changes to each
  // line (see $lib/subtitle-lines). `key` names the line in the clip's
  // subtitleShifts / subtitleEdits; `id` names it across the whole edit.
  interface AssembledSub {
    startAssembled: number
    endAssembled: number
    text: string
    source: string
    srcStart: number
    clipId: string
    key: string
    id: string
    layer: number
    replaced?: boolean
  }
  /** Every line, with those a part heard again stands in for (`replaced`). */
  const allSubs = $derived.by<AssembledSub[]>(() => {
    const result: AssembledSub[] = []
    clips.forEach((clip, i) => {
      // Only the main track speaks for the edit, as in the render; a layer
      // such as a PiP copy of the talking head would repeat every line.
      if (clip.hideSubtitles || (clip.track ?? 0) > 0) return
      for (const l of clipSubtitleLines(clip, srtCache[clip.source] ?? [], clipOffset(i), oneFrame(), true)) {
        result.push({
          startAssembled: l.start,
          endAssembled: l.end,
          text: l.text,
          source: clip.source,
          srcStart: l.srcStart,
          clipId: clip.id,
          key: l.key,
          id: `${clip.id}|${l.key}`,
          layer: l.layer,
          replaced: l.replaced,
        })
      }
    })
    return result
  })
  /** The lines that show and render: S1, with S2 in the parts heard again. */
  const assembledSubs = $derived(allSubs.filter((x) => !x.replaced))

  // --- Clip trim drag (deferred: clips only updated on mouseup) ---
  let trimDrag = $state<{
    clipId: string
    clipIdx: number
    edge: 'in' | 'out'
    startX: number
    startInTime: number
    startOutTime: number
    clipOffsetTime: number
  } | null>(null)
  let trimDeltaPx = $state(0)

  // --- Overlay drag (deferred: textOverlays only updated on mouseup) ---
  let overlayDrag = $state<{
    id: string
    handle: 'left' | 'right' | 'body'
    startX: number
    startInTime: number
    startOutTime: number
  } | null>(null)
  let overlayDeltaPx = $state(0)

  // --- Subtitle line edits ---
  // A subtitle line is edited like a text overlay - moved, trimmed, reworded,
  // split, removed - but the change is kept on its clip, in this edit only:
  // the transcript is the source and stays as it was.

  /** Patch one line's edit on its clip; empty fields are dropped. */
  function patchSubLine(sub: AssembledSub, patch: api.SubtitleLineEdit) {
    clips = clips.map((c) => {
      if (c.id !== sub.clipId) return c
      const edit: api.SubtitleLineEdit = { ...(c.subtitleEdits?.[sub.key] ?? {}), ...patch }
      for (const k of Object.keys(edit) as (keyof api.SubtitleLineEdit)[]) {
        if (edit[k] === undefined || edit[k] === 0 || edit[k] === false) delete edit[k]
      }
      const edits = { ...(c.subtitleEdits ?? {}) }
      if (Object.keys(edit).length) edits[sub.key] = edit
      else delete edits[sub.key]
      const { subtitleEdits: _, ...rest } = c
      return Object.keys(edits).length ? { ...rest, subtitleEdits: edits } : rest
    })
  }

  function setSubText(sub: AssembledSub, text: string) {
    if (text !== sub.text) patchSubLine(sub, { text })
  }

  /** Remove a line from the edit. A split's second half goes altogether. */
  function removeSub(sub: AssembledSub) {
    if (selectedSubId === sub.id) selectedSubId = null
    if (inlineSubId === sub.id) inlineSubId = null
    const added = clips.find((c) => c.id === sub.clipId)?.subtitleAdded?.some((a) => a.id === sub.key)
    if (!added) {
      patchSubLine(sub, { removed: true })
      return
    }
    clips = clips.map((c) => {
      if (c.id !== sub.clipId) return c
      const strip = <T>(r: Record<string, T> | undefined) => {
        if (!r || !(sub.key in r)) return r
        const { [sub.key]: _, ...kept } = r
        return Object.keys(kept).length ? kept : undefined
      }
      const list = (c.subtitleAdded ?? []).filter((a) => a.id !== sub.key)
      return {
        ...c,
        subtitleAdded: list.length ? list : undefined,
        subtitleShifts: strip(c.subtitleShifts),
        subtitleEdits: strip(c.subtitleEdits),
      }
    })
  }

  const subSplitDisabledReason = $derived.by(() => {
    const sub = selectedSub
    if (!sub) return 'No subtitle selected'
    if (assembledTime < sub.startAssembled + oneFrame() - 1e-6 || assembledTime > sub.endAssembled - oneFrame() + 1e-6)
      return 'Needle is outside this subtitle'
    return null
  })

  /**
   * Cut the selected line in two at the needle, keeping the same words. The
   * first half is the line trimmed; the second is a line of the edit's own,
   * laid out from the same source time so it moves with the clip.
   */
  function splitSub() {
    const sub = selectedSub
    if (!sub || subSplitDisabledReason) return
    const at = assembledTime
    const clip = clips.find((c) => c.id === sub.clipId)
    if (!clip) return
    const edit = clip.subtitleEdits?.[sub.key] ?? {}
    const shift = clip.subtitleShifts?.[sub.key] ?? 0
    const offset = clipOffset(clips.indexOf(clip))
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    // Source time under the needle, as the second half lays itself out
    // (no trim of its own, the same shift).
    const speed = speedOf(clip)
    const srcAt = r3(clip.inTime + (at - offset - shift) * speed)
    const id = `s${Date.now()}`
    const added = {
      id,
      start: srcAt,
      end: r3(srcAt + (sub.endAssembled - at) * speed),
      text: sub.text,
      ...(sub.layer ? { layer: sub.layer } : {}),
    }
    clips = clips.map((c) =>
      c.id !== clip.id
        ? c
        : {
            ...c,
            subtitleAdded: [...(c.subtitleAdded ?? []), added],
            subtitleShifts: shift ? { ...(c.subtitleShifts ?? {}), [id]: shift } : c.subtitleShifts,
            subtitleEdits: {
              ...(c.subtitleEdits ?? {}),
              [sub.key]: { ...edit, end: r3((edit.end ?? 0) - (sub.endAssembled - at)) },
            },
          },
    )
    selectedSubId = sub.id
  }

  /** Change the selected line's case, as for a text overlay. */
  function setSubCase(mode: TextCase) {
    if (selectedSub) setSubText(selectedSub, applyCase(selectedSub.text, mode))
    caseMenuOpen = false
  }

  /** Trim a line by its edge on the timeline; it snaps to frames and to clip edges. */
  function startSubTrim(e: PointerEvent, sub: AssembledSub, edge: 'start' | 'end') {
    if (e.shiftKey || !totalAssembledDuration || !timelineContentW) return
    e.preventDefault()
    e.stopPropagation()
    const clip = clips.find((c) => c.id === sub.clipId)
    if (!clip) return
    const base = clip.subtitleEdits?.[sub.key]?.[edge] ?? 0
    const pxPerSec = timelineContentW / totalAssembledDuration
    const startX = e.clientX
    const { startAssembled: a, endAssembled: b } = sub
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const slop = dragSlop(e)
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) <= slop) return
      moved = true
      const dt = (ev.clientX - startX) / pxPerSec
      const edgeAt =
        edge === 'start'
          ? Math.max(0, Math.min(b - oneFrame(), snapToFrame(snapToClips(a + dt))))
          : Math.max(a + oneFrame(), snapToFrame(snapToClips(b + dt)))
      patchSubLine(sub, { [edge]: r3(base + edgeAt - (edge === 'start' ? a : b)) })
    }
    const up = () => {
      if (moved) swallowNextClick()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // The line being typed into on the frame, as inlineEditId is for overlays.
  let inlineSubId = $state<string | null>(null)
  // Touch double tap, by hand: the box has touch-action:none, so a phone may
  // never send dblclick for it.
  let lastSubTap: { t: number; x: number; y: number } | null = null
  function subTap(e: PointerEvent) {
    if (e.pointerType === 'mouse' || typingSub) return
    const sub = currentSourceSubs[0]
    const prev = lastSubTap
    if (sub && prev && e.timeStamp - prev.t < 400 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30) {
      lastSubTap = null
      editSub(sub)
    } else lastSubTap = { t: e.timeStamp, x: e.clientX, y: e.clientY }
  }

  function commitSubInline(el: HTMLElement) {
    if (!el.isConnected) return // a span the rebuild dropped
    const sub = assembledSubs.find((x) => x.id === inlineSubId)
    inlineSubId = null
    if (!sub) return
    setSubText(sub, el.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, ''))
  }

  // --- Save edit snapshot ---
  let editId = $state<string | null>(null)
  let editSavedName = $state<string>('')
  // The genai request that made this edit, carried with the snapshot so a
  // re-save keeps it. Read-only here.
  let editPrompt = $state<string>('')
  let saveEditMsg = $state('')
  let showSaveAsModal = $state(false)
  let pendingSaveName = $state('')
  // true = save-as modal will overwrite editId on confirm; false = create new

  // Saving a loaded edit just saves it, under the name it has. Only a new edit
  // needs a name, so only that asks.
  function doSaveEdit() {
    if (editId) saveEditOverwrite()
    else saveAsNew()
  }

  function saveAsNew() {
    pendingSaveName = editSavedName
    showSaveAsModal = true
  }

  async function confirmSaveAs() {
    showSaveAsModal = false
    const saveName = pendingSaveName.trim()
    pendingSaveName = ''
    try {
      const result = await api.saveAveEdit(name, {
        clips,
        textOverlays,
        shapes,
        audioClips,
        showSubtitles,
        hiddenTracks,
        layerNames: savedLayerNames,
        layerGrades: savedLayerGrades,
        renderIn: renderIn ?? undefined,
        renderOut: renderOut ?? undefined,
        subtitlePos,
        subtitleShadow,
        subtitleBackground,
        subtitleOutline,
        selectedLut,
        defaultFont,
        defaultFontWeight,
        defaultFontItalic,
        aspectRatio: aspectNow,
        quality: editQuality,
        name: saveName || undefined,
        prompt: editPrompt || undefined,
      })
      editId = result.filename
      editSavedName = saveName
      saveEditMsg = 'Saved!'
      markSaved()
      if (exportAfterSave) {
        exportAfterSave = false
        doRender()
      }
    } catch {
      saveEditMsg = 'Save failed'
    }
    setTimeout(() => (saveEditMsg = ''), 2500)
  }

  async function saveEditOverwrite() {
    if (!editId) return
    try {
      await api.updateAveEdit(name, editId, {
        clips,
        textOverlays,
        shapes,
        audioClips,
        showSubtitles,
        hiddenTracks,
        layerNames: savedLayerNames,
        layerGrades: savedLayerGrades,
        renderIn: renderIn ?? undefined,
        renderOut: renderOut ?? undefined,
        subtitlePos,
        subtitleShadow,
        subtitleBackground,
        subtitleOutline,
        selectedLut,
        defaultFont,
        defaultFontWeight,
        defaultFontItalic,
        aspectRatio: aspectNow,
        quality: editQuality,
        name: editSavedName || undefined,
        prompt: editPrompt || undefined,
      })
      saveEditMsg = 'Saved!'
      markSaved()
    } catch {
      saveEditMsg = 'Save failed'
    }
    setTimeout(() => (saveEditMsg = ''), 2500)
  }

  // --- Edit document: dirty tracking + undo/redo ---
  // The document is exactly what a saved edit persists. videoVolume is
  // deliberately out: it is a monitoring preference, not part of the edit, so
  // nudging it must not mark the edit dirty or land in the undo stack.
  interface EditDoc {
    clips: api.EditorClip[]
    textOverlays: typeof textOverlays
    shapes?: typeof shapes
    audioClips: typeof audioClips
    showSubtitles: boolean
    hiddenTracks: number[]
    layerNames?: Record<string, string>
    layerGrades?: LayerGrades
    renderIn?: number
    renderOut?: number
    subtitlePos: typeof subtitlePos
    subtitleShadow: typeof subtitleShadow
    subtitleBackground?: typeof subtitleBackground
    subtitleOutline?: typeof subtitleOutline
    selectedLut: string | null
    defaultFont: string | null
    defaultFontWeight: number | null
    defaultFontItalic: boolean
    aspectRatio: string | null
    quality: api.RenderQuality
  }

  function readDoc(): string {
    return JSON.stringify({
      clips,
      textOverlays,
      shapes,
      audioClips,
      showSubtitles,
      hiddenTracks,
      layerNames: savedLayerNames,
      layerGrades: savedLayerGrades,
      renderIn: renderIn ?? undefined,
      renderOut: renderOut ?? undefined,
      subtitlePos: { ...subtitlePos },
      subtitleShadow,
      subtitleBackground,
      subtitleOutline,
      selectedLut,
      defaultFont,
      defaultFontWeight,
      defaultFontItalic,
      aspectRatio: editAspect,
      quality: editQuality,
    })
  }

  function writeDoc(json: string) {
    const d: EditDoc = JSON.parse(json)
    clips = d.clips
    textOverlays = d.textOverlays
    shapes = d.shapes ?? []
    audioClips = d.audioClips
    showSubtitles = d.showSubtitles
    hiddenTracks = d.hiddenTracks ?? []
    layerNames = d.layerNames ?? {}
    layerGrades = d.layerGrades ?? {}
    renderIn = d.renderIn ?? null
    renderOut = d.renderOut ?? null
    subtitlePos = d.subtitlePos
    subtitleShadow = d.subtitleShadow
    subtitleBackground = d.subtitleBackground ?? null
    subtitleOutline = d.subtitleOutline ?? null
    selectedLut = d.selectedLut
    defaultFont = d.defaultFont
    defaultFontWeight = d.defaultFontWeight
    defaultFontItalic = d.defaultFontItalic
    editAspect = d.aspectRatio ?? null
    editQuality = d.quality ?? 'standard'
    frame = frameForAspect(aspectNow)
  }

  // The document as last written to a named saved edit. null until the editor
  // has loaded, so the initial hydration never counts as an edit.
  let savedDoc = $state<string | null>(null)
  const currentDoc = $derived(readDoc())
  const isDirty = $derived(savedDoc !== null && currentDoc !== savedDoc)
  const markSaved = () => (savedDoc = readDoc())
  // Save has something to do when the timeline is not empty and either it has
  // never been saved as an edit, or it changed since the edit was saved.
  const saveDisabled = $derived(!clips.length || (editId !== null && !isDirty))
  const saveTitle = $derived(
    !clips.length ? 'Nothing to save yet' : editId && !isDirty ? 'No changes since the last save' : 'Save this edit',
  )

  const HISTORY_LIMIT = 100
  let past = $state<string[]>([])
  let future = $state<string[]>([])
  let historyDoc: string | null = null
  let applyingHistory = false
  let historyTimer: ReturnType<typeof setTimeout> | null = null
  const canUndo = $derived(past.length > 0)
  const canRedo = $derived(future.length > 0)

  // Record after a pause so a drag lands as one step, not one per frame.
  $effect(() => {
    const doc = currentDoc
    if (historyDoc === null || applyingHistory || doc === historyDoc) {
      if (historyDoc === null) historyDoc = doc
      return
    }
    if (historyTimer) clearTimeout(historyTimer)
    historyTimer = setTimeout(() => {
      if (historyDoc === null || doc === historyDoc) return
      past = [...past, historyDoc].slice(-HISTORY_LIMIT)
      future = []
      historyDoc = doc
    }, 350)
  })

  async function applyHistory(doc: string) {
    if (historyTimer) {
      clearTimeout(historyTimer)
      historyTimer = null
    }
    applyingHistory = true
    writeDoc(doc)
    historyDoc = doc
    await tick()
    applyingHistory = false
  }

  /**
   * Record a change still waiting out the pause above. Undo right after an
   * edit otherwise stepped back past it to the one before, and the edit was
   * lost from redo too.
   */
  function flushHistory() {
    if (!historyTimer) return
    clearTimeout(historyTimer)
    historyTimer = null
    const doc = readDoc()
    if (historyDoc === null || doc === historyDoc) return
    past = [...past, historyDoc].slice(-HISTORY_LIMIT)
    future = []
    historyDoc = doc
  }

  function undo() {
    flushHistory()
    if (!past.length) return
    const prev = past[past.length - 1]
    past = past.slice(0, -1)
    future = [historyDoc ?? readDoc(), ...future].slice(0, HISTORY_LIMIT)
    applyHistory(prev)
  }

  function redo() {
    flushHistory()
    if (!future.length) return
    const next = future[0]
    future = future.slice(1)
    past = [...past, historyDoc ?? readDoc()].slice(-HISTORY_LIMIT)
    applyHistory(next)
  }

  // --- Leaving with unsaved changes ---
  let showUnsavedModal = $state(false)
  let pendingLeave: (() => void) | null = null

  beforeNavigate((nav) => {
    if (!isDirty || showUnsavedModal) return
    if (!nav.to) return
    const href = nav.to.url.href
    nav.cancel()
    pendingLeave = () => goto(href)
    showUnsavedModal = true
  })

  function discardAndLeave() {
    showUnsavedModal = false
    savedDoc = readDoc() // stop the guard re-firing on the retry
    pendingLeave?.()
    pendingLeave = null
  }

  async function saveAndLeave() {
    showUnsavedModal = false
    if (editId) await saveEditOverwrite()
    else {
      pendingLeave = null
      doSaveEdit()
      return
    }
    pendingLeave?.()
    pendingLeave = null
  }

  // --- Render state ---
  let rendering = $state(false)
  let renderMsg = $state('')

  // --- Save debounce ---
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let saving = $state(false)

  const track0Clips = $derived(clips.filter((c) => (c.track ?? 0) === 0))
  // A main-track clip's span on the timeline: the empty gap left before it by a
  // deleted clip, then the clip itself.
  const mainSpan = (c: api.EditorClip) => (c.gapBefore ?? 0) + clipLen(c)

  /** Playable seconds of a source file: the server's measure, else what a <video> reported. */
  /** A one-frame still (a freeze). Its file is a few seconds long, but the picture never changes, so
   * nothing about it is bounded by that file: it can be trimmed or stretched to any length. */
  const isStill = (c: api.EditorClip) => !c.reference && (c.still === true || /^freeze-.*\.mp4$/i.test(c.source))
  function mediaDur(file: string): number | null {
    return status?.mediaDurations?.[file] ?? videoDurations[file] ?? null
  }

  // An element can claim more time than its media plays: a clip trimmed or
  // planned past the end of its source, or a music clip longer than its file.
  // The timeline would draw that tail, the preview would go dark under it and
  // the render would freeze the last frame. Fit every media-backed element
  // (main clips, video layers, audio) to its media. Only elements that run
  // over change, so this settles after one pass.
  $effect(() => {
    const durs = status?.mediaDurations
    if (!durs) return
    const fit = (c: api.EditorClip): api.EditorClip => {
      const d = c.reference || isStill(c) ? null : durs[c.source]
      if (!d || c.outTime <= d + 0.01) return c
      const inTime = Math.max(0, Math.min(c.inTime, d - oneFrame()))
      const next = { ...c, inTime, outTime: d }
      if ((c.track ?? 0) > 0) next.assembledOutTime = (c.assembledInTime ?? 0) + (d - inTime) / speedOf(c)
      return next
    }
    const nextClips = clips.map(fit)
    if (nextClips.some((c, i) => c !== clips[i])) clips = nextClips
    const nextAudio = audioClips.map((a) => {
      const d = durs[a.filename]
      return d && a.duration > d + 0.01 ? { ...a, duration: d } : a
    })
    if (nextAudio.some((a, i) => a !== audioClips[i])) audioClips = nextAudio
  })
  const mainDuration = $derived(track0Clips.reduce((sum, c) => sum + mainSpan(c), 0))
  // Where the timeline's non-text tracks end. A layer can run past the main track.
  const endWithoutText = $derived(
    Math.max(
      mainDuration,
      ...clips
        .filter((c) => (c.track ?? 0) > 0)
        .map((c) => c.assembledOutTime ?? (c.assembledInTime ?? 0) + clipLen(c)),
      ...shapes.map((s) => s.outTime),
      ...audioClips.map((a) => a.startTime + a.duration),
    ),
  )
  // A live drag holds the timeline at its length, or dragging the last thing on
  // it would rescale the strip under the pointer.
  let timelineHold = $state(0)
  const totalAssembledDuration = $derived(Math.max(endWithoutText, timelineHold, ...textOverlays.map((o) => o.outTime)))

  // Clip colors for timeline
  // Clips sit on a raised Aegean surface; the accent stays on selection and playhead.
  function clipColor(_i: number) {
    return '#1F2536'
  }
  /** A thumbnail's width on the timeline, px: tiles fill a clip at about this size. */
  const FILM_TILE_PX = 56
  // A clip's picture is 48px tall (the row, less its margins); its thumbnails keep the
  // source's own shape at that height. They load FILM_CHUNK at a time.
  const FILM_PICTURE_H = 48
  const FILM_CHUNK = 12
  /** A thumbnail's width over height for a picture of this shape and crop, as the server draws it (even pixels at 72 tall). */
  const filmTileAspect = (full: number, view: api.SourceCrop | null) =>
    (2 * Math.round((72 * full * (view ? view.width / view.height : 1)) / 2)) / 72
  /** Spacing of the frames asked for, snapped to quarter-octaves so zooming reuses cached pieces. */
  const filmStep = (sec: number) => Math.round(2 ** (Math.round(Math.log2(Math.max(0.01, sec)) * 4) / 4) * 1000) / 1000
  // Thumbnail pieces load a few at a time: each one is a server decode, and a page that
  // opens a dozen requests at once fills the browser's connections, so the preview video
  // and the status poll queue behind them and playback stalls.
  const FILM_PARALLEL = 3
  let filmActive = 0
  const filmQueue: { url: string; node: HTMLElement; done: () => void }[] = []
  function pumpFilm() {
    while (filmActive < FILM_PARALLEL && filmQueue.length) {
      // The piece nearest the needle first, so what is being watched fills in before what is not.
      const mid = (timelineScrollEl?.getBoundingClientRect().left ?? 0) + (timelineViewportW || 0) / 2
      let bi = 0,
        bd = Infinity
      filmQueue.forEach((q, i) => {
        const r = q.node.getBoundingClientRect()
        const d = Math.abs((r.left + r.right) / 2 - mid)
        if (d < bd) {
          bd = d
          bi = i
        }
      })
      const job = filmQueue.splice(bi, 1)[0]
      filmActive++
      const img = new Image()
      const finish = () => {
        filmActive--
        job.done()
        pumpFilm()
      }
      img.onload = () => {
        job.node.style.backgroundImage = `url('${job.url}')`
        finish()
      }
      img.onerror = finish
      img.src = job.url
    }
  }
  /** Sets a background image once its box is near the screen, so a long clip asks only for what is seen. */
  function lazyBackground(node: HTMLElement, url: string) {
    let io: IntersectionObserver | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let queued: (typeof filmQueue)[number] | null = null
    const cancel = () => {
      clearTimeout(timer)
      io?.disconnect()
      if (queued) {
        const i = filmQueue.indexOf(queued)
        if (i >= 0) filmQueue.splice(i, 1)
        queued = null
      }
    }
    // A short wait first: while a trim or a zoom is being dragged the address changes
    // on every move, and only the one it settles on should be asked for.
    const load = (u: string) => {
      cancel()
      timer = setTimeout(() => {
        io = new IntersectionObserver(
          (entries) => {
            if (!entries.some((e) => e.isIntersecting)) return
            io?.disconnect()
            queued = {
              url: u,
              node,
              done: () => {
                queued = null
              },
            }
            filmQueue.push(queued)
            pumpFilm()
          },
          { rootMargin: '400px' },
        )
        io.observe(node)
      }, 150)
    }
    load(url)
    return {
      update: (u: string) => {
        node.style.backgroundImage = ''
        load(u)
      },
      destroy: cancel,
    }
  }
  /** The selected clip's outline, as in Edits. */
  const SEL_YELLOW = '#facc15'

  // Offset (assembled seconds) before clip at index i.
  // Track 0 clips form the main timeline sequentially. Track >0 clips use their
  // own assembledInTime so they can overlap the main timeline.
  function clipOffset(idx: number): number {
    const clip = clips[idx]
    if (!clip) return 0
    if ((clip.track ?? 0) > 0) return clip.assembledInTime ?? 0
    let off = clip.gapBefore ?? 0
    for (let i = 0; i < idx; i++) {
      const c = clips[i]
      if ((c.track ?? 0) === 0) off += mainSpan(c)
    }
    return off
  }

  // Resolve assembled time -> main-track clip + source time. Inside a gap it
  // resolves to the clip after the gap, at its first frame, with `gap` set: the
  // preview shows black there and playback runs a clock instead of the video.
  // Past the end of the main track, where only other tracks run, is the same.
  function resolveAssembled(
    t: number,
  ): { clip: api.EditorClip; clipIdx: number; sourceTime: number; gap: boolean } | null {
    if (!track0Clips.length) return null
    if (totalAssembledDuration > mainDuration && t >= mainDuration) {
      const last = track0Clips[track0Clips.length - 1]
      return { clip: last, clipIdx: clips.indexOf(last), sourceTime: last.outTime, gap: true }
    }
    let offset = 0
    for (let i = 0; i < track0Clips.length; i++) {
      const c = track0Clips[i]
      offset += c.gapBefore ?? 0
      if (t < offset) return { clip: c, clipIdx: clips.indexOf(c), sourceTime: c.inTime, gap: true }
      const dur = clipLen(c)
      if (t < offset + dur || i === track0Clips.length - 1) {
        return { clip: c, clipIdx: clips.indexOf(c), sourceTime: c.inTime + (t - offset) * speedOf(c), gap: false }
      }
      offset += dur
    }
    return null
  }

  // Subtitles on screen at the needle, read off the edit's own timeline: that
  // already leaves out clips with subtitles hidden, applies lines moved in this
  // edit, and shows nothing in a gap - none of which the source time knows.
  const currentSourceSubs = $derived(
    assembledSubs.filter((s) => assembledTime >= s.startAssembled && assembledTime <= s.endAssembled),
  )
  // The line being typed in, wherever the needle is: the words in the element are
  // that line's, whatever else comes under the needle.
  const typingSub = $derived(assembledSubs.find((x) => x.id === inlineSubId) ?? null)

  // The needle leaving the line ends the edit, keeping what was typed.
  $effect(() => {
    if (!typingSub || currentSourceSubs.some((x) => x.id === typingSub.id)) return
    const el = document.querySelector<HTMLElement>('[data-subtitle-text]')
    if (el) commitSubInline(el)
    else inlineSubId = null
  })

  // timeupdate fires about four times a second. Most words in a word-level
  // transcript are shorter than that, so the preview skipped them, and a cut
  // could play up to a quarter second past its out point. While playing, read
  // the video every frame instead.
  $effect(() => {
    if (!playingAssembled) return
    let raf = requestAnimationFrame(function frame() {
      onTimeUpdate()
      raf = requestAnimationFrame(frame)
    })
    return () => cancelAnimationFrame(raf)
  })

  // --- Gaps on the main track ---
  // Empty spans left by deleted clips (gapBefore on the clip after them),
  // shown on the timeline and removable from a right-click menu.
  const mainGaps = $derived(
    clips.flatMap((c, i) =>
      (c.track ?? 0) === 0 && (c.gapBefore ?? 0) > 0
        ? [{ clipId: c.id, end: clipOffset(i), start: clipOffset(i) - c.gapBefore! }]
        : [],
    ),
  )
  let gapMenu = $state<{ clipId: string; x: number; y: number; length: number } | null>(null)

  function openGapMenu(e: MouseEvent, gap: { clipId: string; start: number; end: number }) {
    e.preventDefault()
    e.stopPropagation()
    gapMenu = { clipId: gap.clipId, x: e.clientX, y: e.clientY, length: gap.end - gap.start }
  }

  /**
   * Close a gap: the clips after it move up, and so does everything timed
   * against them (layers, text, music), so nothing comes apart from the main
   * track. Anything that started inside the gap lands at its start.
   */
  function removeGap(clipId: string) {
    gapMenu = null
    const idx = clips.findIndex((c) => c.id === clipId)
    const gap = idx >= 0 ? (clips[idx].gapBefore ?? 0) : 0
    if (!gap) return
    const end = clipOffset(idx)
    const start = end - gap
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const shift = (t: number) => (t >= end ? r3(t - gap) : t > start ? start : t)
    clips = clips.map((c) => {
      if (c.id === clipId) {
        const { gapBefore: _, ...rest } = c
        return rest
      }
      if ((c.track ?? 0) === 0) return c
      const aIn = c.assembledInTime ?? 0
      const aOut = c.assembledOutTime ?? aIn + clipLen(c)
      const nIn = shift(aIn)
      return nIn === aIn ? c : { ...c, assembledInTime: nIn, assembledOutTime: r3(nIn + (aOut - aIn)) }
    })
    textOverlays = textOverlays.map((o) => {
      const nIn = shift(o.inTime)
      return nIn === o.inTime ? o : { ...o, inTime: nIn, outTime: r3(nIn + (o.outTime - o.inTime)) }
    })
    audioClips = audioClips.map((a) => {
      const n = shift(a.startTime)
      return n === a.startTime ? a : { ...a, startTime: n }
    })
    shapes = shapes.map((x) => {
      const nIn = shift(x.inTime)
      return nIn === x.inTime ? x : { ...x, inTime: nIn, outTime: r3(nIn + (x.outTime - x.inTime)) }
    })
    if (assembledTime >= end) seekAssembled(assembledTime - gap)
    else if (assembledTime > start) seekAssembled(start)
  }

  /** The next main-track clip after `idx` in the clip list, skipping layers. */
  function nextMainClipIdx(idx: number): number {
    for (let i = idx + 1; i < clips.length; i++) if ((clips[i].track ?? 0) === 0) return i
    return -1
  }

  /**
   * Move the needle to t, on a whole frame unless `snap` is false: scrolling
   * the strip passes the exact time, since writing the snapped position back
   * mid-fling would stop the fling. It snaps when the scroll comes to rest.
   */
  function seekAssembled(t: number, { snap = true } = {}) {
    // The needle can sit in the overhang before 0:00 (down to the earliest start).
    assembledTime = Math.max(Math.min(0, autoIn), Math.min(snap ? snapToFrame(t) : t, totalAssembledDuration))
    syncBeds(playingAssembled)
    const resolved = resolveAssembled(assembledTime)
    if (!resolved || !status?.videos) return
    const { clip, clipIdx, sourceTime } = resolved
    const srcIdx = status.videos.findIndex((v) => v.name === clip.source)
    currentClipIdx = clipIdx
    const target = Math.max(clip.inTime, Math.min(sourceTime, clip.outTime))
    if (srcIdx >= 0 && srcIdx !== activeSourceIndex) {
      // Swapping src reloads the element, so defer the seek to onloadedmetadata.
      switchSource(srcIdx, target)
      return
    }
    if (videoEl) videoEl.currentTime = target
  }

  // What the layers actually draw: every reference as the clips it stands for.
  const drawnClips = $derived(expandReferences(clips))

  function activeOverlayClips(at: number) {
    const out: { clip: api.EditorClip; sourceTime: number }[] = []
    for (const c of drawnClips) {
      if ((c.track ?? 0) === 0) continue
      const inTime = c.assembledInTime ?? 0
      const outTime = c.assembledOutTime ?? inTime + clipLen(c)
      if (at >= inTime - 0.001 && at < outTime + 0.001) {
        out.push({ clip: c, sourceTime: c.inTime + Math.max(0, at - inTime) * speedOf(c) })
      }
    }
    return out
  }

  const resolvedMainClip = $derived(resolveAssembled(assembledTime))
  // Stacked by track, higher on top, as the render stacks them: the list order
  // is whatever order clips were added in, and a full-frame track 1 layer
  // listed after a track 2 PiP would cover it.
  const overlayClips = $derived(
    activeOverlayClips(assembledTime)
      .filter(({ clip }) => !resolvedMainClip || clip.id !== resolvedMainClip.clip.id)
      .sort((a, b) => (a.clip.track ?? 0) - (b.clip.track ?? 0)),
  )
  // A layer's <video> mounted the moment the layer comes in shows its black box
  // (or nothing) until the source loads and seeks: a flash at every layer
  // boundary. Layers starting within this many seconds are mounted ahead,
  // hidden and paused on their first frame, and the same element (keyed by clip)
  // then becomes the visible layer.
  const LAYER_LOOKAHEAD = 2.5
  const upcomingOverlayClips = $derived(
    drawnClips
      .filter((c) => (c.track ?? 0) > 0)
      .filter((c) => {
        const start = c.assembledInTime ?? 0
        return start > assembledTime + 0.001 && start - assembledTime <= LAYER_LOOKAHEAD
      }),
  )
  const layerElements = $derived([
    ...overlayClips.map((o) => ({ ...o, upcoming: false })),
    ...upcomingOverlayClips.map((clip) => ({ clip, sourceTime: clip.inTime, upcoming: true })),
  ])

  /** `cutoutVideo` on a layer that is a tracked object, nothing on any other. */
  function maybeCutout(node: HTMLVideoElement, view: CutoutView | undefined) {
    let action = view ? cutoutVideo(node, view) : null
    return {
      update(next: CutoutView | undefined) {
        if (!next) {
          action?.destroy()
          action = null
        } else if (action) action.update(next)
        else action = cutoutVideo(node, next)
      },
      destroy: () => action?.destroy(),
    }
  }

  let overlayVideoMap = $state<Map<string, HTMLVideoElement>>(new Map())
  const isLiveLayer = (id: string) => overlayClips.some((o) => o.clip.id === id)
  function registerOverlayVideo(node: HTMLVideoElement, id: string) {
    overlayVideoMap.set(id, node)
    // The play/pause effect below cannot see this Map change, so a layer that
    // comes in mid-playback has to start itself or it sits paused.
    if (playingAssembled && !mainWaiting && pendingSeek === null && isLiveLayer(id)) node.play().catch(() => {})
    return {
      destroy() {
        overlayVideoMap.delete(id)
      },
    }
  }

  // True while the main video cannot play: loading another source, or
  // buffering. The timeline stands still then, so the layers have to as well,
  // or they run ahead and jump back once the main video catches up.
  let mainWaiting = $state(false)

  // Layers on screen play with the preview; layers waiting to come in stay paused.
  $effect(() => {
    const playing = playingAssembled && !mainWaiting && pendingSeek === null
    const live = new Set(overlayClips.map((o) => o.clip.id))
    for (const [id, el] of overlayVideoMap) {
      if (playing && live.has(id)) {
        if (el.paused) el.play().catch(() => {})
      } else if (!el.paused) el.pause()
    }
  })

  $effect(() => {
    const t = assembledTime
    for (const { clip, sourceTime } of layerElements) {
      const el = overlayVideoMap.get(clip.id)
      if (!el || el.readyState < 1) continue
      const speed = speedOf(clip)
      if (el.playbackRate !== speed) el.playbackRate = speed
      // A cutout lies exactly over its footage, where a lag shows as a ghost.
      if (Math.abs(el.currentTime - sourceTime) > (clip.cutout ? 0.05 : 0.15) * Math.max(1, speed)) {
        el.currentTime = sourceTime
      }
    }
  })

  function ensureClipLayout(clip: api.EditorClip): api.ClipLayout {
    return clip.layout ?? defaultClipLayoutForTrack(clip.track ?? 0)
  }

  /**
   * The box a clip's layout percentages are measured against, in screen pixels.
   * Layers use the output frame; a track 0 clip uses the band, the same box the
   * renderer (clipLayoutGeometry) measures every layout against.
   */
  function layoutBoxRect(): { width: number; height: number } | null {
    const r = previewFrameEl?.getBoundingClientRect()
    if (!r) return null
    return { width: (r.width * bandPct.width) / 100, height: (r.height * bandPct.height) / 100 }
  }

  /** A layout is in percent of the band, as the render reads it: this is that box in percent of the frame. */
  function layoutFramePct(l: { x: number; y: number; width: number; height: number }) {
    return {
      top: bandPct.top + (l.y / 100) * bandPct.height,
      height: (l.height / 100) * bandPct.height,
      left: bandPct.left + (l.x / 100) * bandPct.width,
      width: (l.width / 100) * bandPct.width,
    }
  }

  function layoutFrameStyle(l: { x: number; y: number; width: number; height: number }): string {
    const b = layoutFramePct(l)
    return `left:${b.left}%;top:${b.top}%;width:${b.width}%;height:${b.height}%;`
  }

  /** Where the main-track clip under the playhead sits, in percent of the frame. */
  const mainBoxPct = $derived.by(() => layoutFramePct(playheadClip?.layout ?? FULL_LAYOUT))

  /**
   * A clip's opacity at time t, playing over [start, end]: a fade (or
   * crossfade) transition fades it in over its first `duration` seconds and out
   * over its last, as the render does. A layer fades over the track below; a
   * main-track clip fades through black.
   */
  function fadeOpacity(clip: api.EditorClip, start: number, end: number, t: number): number {
    const f = (clip.filters ?? []).find((x) => x.type === 'transition' && (x.kind === 'fade' || x.kind === 'crossfade'))
    if (!f || f.type !== 'transition') return 1
    const d = Math.min(Math.max(0, f.duration ?? 0.3), (end - start) / 2)
    if (d <= 0) return 1
    return Math.max(0, Math.min(1, (t - start) / d, (end - t) / d))
  }

  function layerOpacity(clip: api.EditorClip, t: number): number {
    const start = clip.assembledInTime ?? 0
    return fadeOpacity(clip, start, clip.assembledOutTime ?? start + clipLen(clip), t)
  }

  const mainOpacity = $derived.by(() => {
    const r = resolvedMainClip
    if (!r || r.gap) return 1
    const start = clipOffset(r.clipIdx)
    return fadeOpacity(r.clip, start, start + clipLen(r.clip), assembledTime)
  })

  /**
   * The highest track with a layer on screen that fills the whole frame and is
   * fully faded in; -1 when there is none. Everything under it is hidden (kept
   * playing, so it is in step when uncovered): the render draws nothing of it,
   * and the preview must not either, or the track below shows through for the
   * moment the layer is loading or switching source.
   */
  const coverTrack = $derived.by(() => {
    let top = -1
    for (const { clip } of overlayClips) {
      // A tracked object is see-through around it, so it covers nothing.
      if (hiddenTracks.includes(clip.track ?? 0) || clip.cutout) continue
      const l = ensureClipLayout(clip)
      const fills = l.x <= 0 && l.y <= 0 && l.x + l.width >= 100 && l.y + l.height >= 100
      if (fills && layerOpacity(clip, assembledTime) >= 1) top = Math.max(top, clip.track ?? 0)
    }
    return top
  })

  function clipLayoutStyle(clip: api.EditorClip): string {
    return layoutFrameStyle(ensureClipLayout(clip))
  }

  function resizeHandleStyle(handle: string): string {
    const base = 'position:absolute;width:16px;height:16px;'
    const n = handle.includes('n') ? 'top:-8px;' : ''
    const s = handle.includes('s') ? 'bottom:-8px;' : ''
    const w = handle.includes('w') ? 'left:-8px;' : ''
    const e = handle.includes('e') ? 'right:-8px;' : ''
    const hCenter = handle === 'n' || handle === 's' ? 'left:50%;transform:translateX(-50%);' : ''
    const vCenter = handle === 'e' || handle === 'w' ? 'top:50%;transform:translateY(-50%);' : ''
    return base + n + s + w + e + hCenter + vCenter
  }

  function updateClipLayout(clipId: string, patch: Partial<api.ClipLayout>) {
    clips = clips.map((c) => {
      if (c.id !== clipId) return c
      return { ...c, layout: { ...ensureClipLayout(c), ...patch } }
    })
  }

  let draggingOverlayId = $state<string | null>(null)
  let resizingOverlayId = $state<string | null>(null)

  // Moving and resizing a box on the preview: a layer clip, a main clip with
  // a layout, or a shape. The target says where its layout lives and which box
  // its percentages are measured against.
  interface LayoutTarget {
    id: string
    layout: api.ClipLayout
    box: { width: number; height: number } | null
    set: (patch: Partial<api.ClipLayout>) => void
  }
  const clipTarget = (clip: api.EditorClip): LayoutTarget => ({
    id: clip.id,
    layout: ensureClipLayout(clip),
    box: layoutBoxRect(),
    set: (p) => updateClipLayout(clip.id, p),
  })
  const shapeTarget = (s: api.ShapeOverlay): LayoutTarget => ({
    id: s.id,
    layout: s.layout,
    box: layoutBoxRect(),
    set: (p) => updateShape(s.id, { layout: { ...(shapes.find((x) => x.id === s.id)?.layout ?? s.layout), ...p } }),
  })

  /**
   * Whether a main-track clip is framed by zoom and pan alone: always in an edit with a
   * content container of its own, so nothing moves or resizes the container.
   */
  const inContainer = (clip: api.EditorClip | null) =>
    !!clip && (clip.track ?? 0) === 0 && !clip.reference && aspectParts.container !== null
  /** Whether a stretched picture leaves no window to zoom (see mainFraming). */
  const zoomBlocked = (clip: api.EditorClip) =>
    (clip.track ?? 0) === 0 && !aspectParts.container && clipCropOf(clip)?.stretch === true

  function setClipZoom(clip: api.EditorClip, patch: Partial<ClipZoom>) {
    patchClip(clip.id, { zoom: zoomOf({ zoom: { scale: 1, x: 0, y: 0, ...zoomOf(clip), ...patch } }) ?? undefined })
  }

  /** Drag the picture inside its box: the box stays, another part of the picture shows. */
  function startPan(e: PointerEvent, clip: api.EditorClip) {
    e.preventDefault()
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const start: ClipZoom = zoomOf(clip) ?? { scale: 1, x: 0, y: 0 }
    const crop = clipCropOf(clip)
    const aspect = pictureAspectOf(clip)
    if (!aspect || !box.width || !box.height) return
    const base = cropRegionOf(crop, aspect) ?? FULL_PICTURE
    const ratio = crop?.stretch || (crop && !aspectParts.container) ? null : bandAspect
    const shown = pictureWindow(base, aspect, ratio, start)
    draggingOverlayId = clip.id
    const move = (ev: PointerEvent) =>
      setClipZoom(
        clip,
        panBy(start, base, shown, (ev.clientX - e.clientX) / box.width, (ev.clientY - e.clientY) / box.height),
      )
    const up = () => {
      draggingOverlayId = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function startOverlayLayoutMove(e: PointerEvent, clip: api.EditorClip) {
    selectClip(clip.id, { seek: false })
    startLayoutMove(e, clipTarget(clip))
  }

  function startLayoutMove(e: PointerEvent, target: LayoutTarget) {
    e.preventDefault()
    draggingOverlayId = target.id
    const frame = target.box
    if (!frame) return
    const layout = target.layout
    const startX = e.clientX
    const startY = e.clientY
    const startLeft = (layout.x / 100) * frame.width
    const startTop = (layout.y / 100) * frame.height
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      let x = ((startLeft + dx) / frame.width) * 100
      let y = ((startTop + dy) / frame.height) * 100
      x = Math.min(100 - layout.width, Math.max(0, x))
      y = Math.min(100 - layout.height, Math.max(0, y))
      target.set({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })
    }
    const up = () => {
      draggingOverlayId = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function startLayoutResize(e: PointerEvent, target: LayoutTarget, handle: (typeof RESIZE_HANDLES)[number]) {
    e.preventDefault()
    e.stopPropagation()
    resizingOverlayId = target.id
    const frame = target.box
    if (!frame) return
    const layout = target.layout
    const startX = e.clientX
    const startY = e.clientY
    const startLeft = layout.x
    const startTop = layout.y
    const startWidth = layout.width
    const startHeight = layout.height
    const move = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / frame.width) * 100
      const dyPct = ((ev.clientY - startY) / frame.height) * 100
      let x = startLeft
      let y = startTop
      let w = startWidth
      let h = startHeight
      if (handle.includes('e')) w = Math.max(5, Math.min(100 - x, startWidth + dxPct))
      if (handle.includes('s')) h = Math.max(5, Math.min(100 - y, startHeight + dyPct))
      if (handle.includes('w')) {
        const newW = Math.max(5, Math.min(startLeft + startWidth, startWidth - dxPct))
        x = Math.max(0, startLeft + startWidth - newW)
        w = newW
      }
      if (handle.includes('n')) {
        const newH = Math.max(5, Math.min(startTop + startHeight, startHeight - dyPct))
        y = Math.max(0, startTop + startHeight - newH)
        h = newH
      }
      target.set({
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        width: Math.round(w * 10) / 10,
        height: Math.round(h * 10) / 10,
      })
    }
    const up = () => {
      resizingOverlayId = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // --- Shapes: blur / fill regions over the picture ---
  let selectedShapeId = $state<string | null>(null)
  let shapeSheetOpen = $state(false)
  let shapeSheetAnchor = $state<DOMRect | null>(null)
  let shapeTab = $state<string>('form')
  const selectedShape = $derived(shapes.find((x) => x.id === selectedShapeId) ?? null)
  // The selected audio clip's one dialog is the Audio sheet (volume).
  let audioSheetOpen = $state(false)
  let audioSheetAnchor = $state<DOMRect | null>(null)
  const selectedAudio = $derived(audioClips.find((a) => a.id === selectedAudioId) ?? null)
  // Higher shape tracks are drawn over lower ones, in the preview and the render.
  const activeShapes = $derived(
    shapes
      .filter((x) => assembledTime >= x.inTime && assembledTime <= x.outTime)
      .sort((a, b) => (a.track ?? 0) - (b.track ?? 0)),
  )
  const shapeTracks = $derived(
    Array.from({ length: Math.max(0, ...shapes.map((x) => (x.track ?? 0) + 1)) }, (_, i) => i),
  )

  function updateShape(id: string, patch: Partial<api.ShapeOverlay>) {
    shapes = shapes.map((x) => (x.id === id ? { ...x, ...patch } : x))
  }

  function addShape() {
    const total = totalAssembledDuration
    if (!total) return
    const inTime = Math.min(assembledTime, Math.max(0, total - oneFrame()))
    const shape: api.ShapeOverlay = {
      id: `shape-${Date.now()}`,
      inTime: Math.round(inTime * 1000) / 1000,
      outTime: Math.round(Math.min(total, inTime + 3) * 1000) / 1000,
      shape: 'rect',
      layout: { x: 35, y: 35, width: 30, height: 30 },
      blur: 20,
      color: null,
      opacity: 0.6,
    }
    shapes = [...shapes, shape]
    selectShape(shape.id)
  }

  function removeShape(id: string) {
    shapes = shapes.filter((x) => x.id !== id)
    if (selectedShapeId === id) selectedShapeId = null
  }

  function selectShape(id: string, { seek = true } = {}) {
    clearTimelineSelection()
    selectedShapeId = id
    const s = shapes.find((x) => x.id === id)
    if (s && seek) seekAssembled(s.inTime)
  }

  /**
   * How far a press may wander before it counts as a drag rather than a tap.
   * A finger never lands and lifts on the same pixel, and under the old flat
   * 3px a tap on a clip read as a tiny drag: the click was swallowed, so the
   * clip was never selected and the needle never moved to its edge. Android is
   * the target, so touch gets a finger-sized slop; a mouse keeps a tighter one,
   * still above the wobble a press-and-release picks up in practice.
   */
  function dragSlop(e: PointerEvent): number {
    return e.pointerType === 'mouse' ? 8 : 12
  }

  /** Snap a time to the playhead or any item edge within SNAP_PX, ignoring item `self`. */
  function snapTime(t: number, pxPerSec: number, self: string): number {
    const edges = [assembledTime]
    clips.forEach((c, i) => {
      const a = clipOffset(i)
      edges.push(a, (c.track ?? 0) > 0 ? (c.assembledOutTime ?? a + clipLen(c)) : a + clipLen(c))
    })
    for (const o of textOverlays) edges.push(o.inTime, o.outTime)
    for (const x of shapes) if (x.id !== self) edges.push(x.inTime, x.outTime)
    let best = t,
      bestPx = SNAP_PX + 1
    for (const c of edges) {
      const px = Math.abs(c - t) * pxPerSec
      if (px < bestPx) {
        bestPx = px
        best = c
      }
    }
    return bestPx <= SNAP_PX ? best : t
  }

  /** Drag a shape along the timeline: its body moves it, an edge trims it. */
  function startShapeTimeDrag(e: PointerEvent, s: api.ShapeOverlay, handle: 'left' | 'right' | 'body') {
    if (e.shiftKey || !totalAssembledDuration || !timelineContentW) return
    e.preventDefault()
    e.stopPropagation()
    const pxPerSec = timelineContentW / totalAssembledDuration
    timelineHold = totalAssembledDuration
    negHold = -autoIn
    const startX = e.clientX
    const { inTime, outTime } = s
    const len = outTime - inTime
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const slop = dragSlop(e)
    let moved = false
    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / pxPerSec
      if (Math.abs(ev.clientX - startX) > slop) moved = true
      if (handle === 'body') {
        const n = Math.min(totalAssembledDuration - len, inTime + dt)
        updateShape(s.id, { inTime: r3(n), outTime: r3(n + len) })
      } else if (handle === 'left') {
        updateShape(s.id, { inTime: r3(Math.min(outTime - oneFrame(), snapTime(inTime + dt, pxPerSec, s.id))) })
      } else {
        updateShape(s.id, { outTime: r3(Math.max(inTime + oneFrame(), snapTime(outTime + dt, pxPerSec, s.id))) })
      }
    }
    const up = () => {
      timelineHold = 0
      if (moved) {
        swallowNextClick()
        settleTracks([`shape:${s.id}`])
      }
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function togglePlayAssembled() {
    if (!videoEl || !clips.length) return
    if (playingAssembled) {
      stopGapClock()
      videoEl.pause()
      playingAssembled = false
      syncBeds(false)
      return
    }
    // From the start of the render (before 0:00 when something hangs there), not 0:00.
    if (assembledTime >= totalAssembledDuration - 0.05 || Math.abs(assembledTime) < 1e-3)
      seekAssembled(Math.min(0, effIn))
    playFrom(assembledTime)
  }

  // --- Gaps: a clock stands in for the video while the needle crosses one ---
  let gapRaf = 0
  function stopGapClock() {
    if (gapRaf) cancelAnimationFrame(gapRaf)
    gapRaf = 0
  }
  function runGapClock(until: number) {
    stopGapClock()
    let last = performance.now()
    const tick = (now: number) => {
      if (!playingAssembled) {
        gapRaf = 0
        return
      }
      assembledTime = Math.min(until, assembledTime + (now - last) / 1000)
      last = now
      if (assembledTime >= until) {
        gapRaf = 0
        playFrom(until)
        return
      }
      gapRaf = requestAnimationFrame(tick)
    }
    gapRaf = requestAnimationFrame(tick)
  }

  /** Start assembled playback at `t`, through a gap first if `t` is in one. */
  function playFrom(t: number) {
    if (!videoEl) return
    // Past the main track there is no video to follow: a clock runs to the end.
    if (totalAssembledDuration > mainDuration && t >= mainDuration) {
      if (t >= totalAssembledDuration) {
        videoEl.pause()
        playingAssembled = false
        assembledTime = totalAssembledDuration
        syncBeds(false)
        return
      }
      assembledTime = t
      playingAssembled = true
      syncBeds(true)
      videoEl.pause()
      runGapClock(totalAssembledDuration)
      return
    }
    const resolved = resolveAssembled(t)
    if (!resolved || !status?.videos) return
    assembledTime = t
    currentClipIdx = resolved.clipIdx
    playingAssembled = true
    syncBeds(true)
    if (resolved.gap) {
      videoEl.pause()
      runGapClock(clipOffset(resolved.clipIdx))
      return
    }
    const srcIdx = status.videos.findIndex((v) => v.name === resolved.clip.source)
    if (srcIdx >= 0 && srcIdx !== activeSourceIndex) {
      // The clip lives in another source: load it first, then seek and play
      // from onloadedmetadata. Seeking the outgoing element would be thrown
      // away by the src swap, and its pause event would cancel playback.
      switchSource(srcIdx, resolved.sourceTime)
      return
    }
    videoEl.currentTime = resolved.sourceTime
    syncMainRate()
    videoEl.play().catch(() => {
      playingAssembled = false
    })
  }

  /** The main video plays at its clip's speed. Loading a source puts it back to 1. */
  function syncMainRate() {
    const clip = clips[currentClipIdx]
    if (!videoEl || !clip) return
    const speed = speedOf(clip)
    if (videoEl.playbackRate !== speed) videoEl.playbackRate = speed
  }

  function onTimeUpdate() {
    if (!videoEl) return
    currentTime = videoEl.currentTime
    // While the gap clock runs the clock owns the time. The paused video still
    // fires a timeupdate, and reading it against the clip after the gap put
    // the needle far below zero, which the strip took for a manual scroll.
    if (!playingAssembled || !clips.length || gapRaf) return
    const clip = clips[currentClipIdx]
    if (!clip) {
      playingAssembled = false
      return
    }
    // A still is not played: its file is a few seconds, the clip may be any length. The frame
    // stays on screen and a clock runs to the clip's end.
    if (isStill(clip)) {
      const until = clipOffset(currentClipIdx) + clipLen(clip)
      videoEl.pause()
      if (assembledTime < until - 0.02) runGapClock(until)
      else playFrom(until)
      return
    }
    videoEl.muted = !!clip.muted
    syncMainRate()
    if (videoEl.currentTime >= clip.outTime - 0.04) {
      // Step to the next main-track clip; layers in between are not part of
      // the main sequence and would play the wrong source.
      const nextIdx = nextMainClipIdx(currentClipIdx)
      if (nextIdx < 0) {
        if (totalAssembledDuration > mainDuration) {
          playFrom(mainDuration)
          return
        }
        videoEl.pause()
        playingAssembled = false
        assembledTime = totalAssembledDuration
        syncBeds(false)
        return
      }
      const nextClip = clips[nextIdx]
      if (nextClip.gapBefore) {
        playFrom(clipOffset(currentClipIdx) + clipLen(clip))
        return
      }
      currentClipIdx = nextIdx
      const srcIdx = status?.videos?.findIndex((v) => v.name === nextClip.source) ?? -1
      if (srcIdx >= 0 && srcIdx !== activeSourceIndex) {
        switchSource(srcIdx, nextClip.inTime)
      } else {
        videoEl.currentTime = nextClip.inTime
      }
    } else {
      assembledTime = clipOffset(currentClipIdx) + (videoEl.currentTime - clip.inTime) / speedOf(clip)
    }
  }

  function onLoadedMetadata() {
    if (!videoEl) return
    duration = videoEl.duration
    syncMainRate()
    if (sourceVideo) videoDurations = { ...videoDurations, [sourceVideo.name]: videoEl.duration }
    if (pendingSeek !== null) {
      videoEl.currentTime = pendingSeek
      pendingSeek = null
      if (playingAssembled)
        videoEl.play().catch(() => {
          playingAssembled = false
        })
    }
  }

  // pendingSeek === 0 is a real seek, so compare against null: the pause the
  // browser fires while swapping src must not cancel assembled playback.
  // The gap clock pauses the video on purpose, so that pause is not a stop either.
  function onPause() {
    if (pendingSeek === null && !gapRaf) {
      playingAssembled = false
      syncBeds(false)
    }
    videoPaused = true
  }
  function onPlay() {
    videoPaused = false
  }

  function parseSrt(content: string): SubEntry[] {
    const blocks = content.trim().split(/\n\s*\n/)
    const entries: SubEntry[] = []
    for (const block of blocks) {
      const lines = block.trim().split('\n')
      const timeLine = lines.find((l) => l.includes('-->'))
      if (!timeLine) continue
      const [startStr, endStr] = timeLine.split('-->').map((s) => s.trim())
      const toSec = (t: string) => {
        const [hms, ms] = t.replace(',', '.').split('.')
        const parts = hms.split(':').map(Number)
        const [h, m, s] = parts.length === 3 ? parts : [0, parts[0], parts[1]]
        return h * 3600 + m * 60 + s + (ms ? Number(ms) / 1000 : 0)
      }
      // Everything under the time is text, a number said aloud ("200") too.
      const textLines = lines.slice(lines.indexOf(timeLine) + 1)
      entries.push({ startTime: toSec(startStr), endTime: toSec(endStr), text: textLines.join('\n') })
    }
    return entries
  }

  // --- Hover readout on a video clip: where the pointer sits, as time from the
  // clip's start and as time in its source file, so a cut layer can still be
  // lined up against another recording by its source time.
  let clipHover = $state<{ x: number; y: number; inClip: number; source: number | null; label: string } | null>(null)
  const hmsc = (t: number) => {
    const s = Math.max(0, t)
    const two = (n: number) => String(n).padStart(2, '0')
    return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${(s % 60).toFixed(2).padStart(5, '0')}`
  }
  function showClipHover(e: PointerEvent, clip: api.EditorClip) {
    // Mouse only, and never mid-drag: a held button is a trim or a move.
    if (e.pointerType !== 'mouse' || e.buttons) {
      clipHover = null
      return
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const len = clipLen(clip)
    const inClip = Math.min(len, Math.max(0, ((e.clientX - r.left) / (r.width || 1)) * len))
    clipHover = {
      x: e.clientX,
      y: r.top,
      inClip,
      source: clip.reference ? null : clip.inTime + inClip * speedOf(clip),
      label: clip.reference ? `Reference: V${clip.reference.track + 1}` : clip.source,
    }
  }

  function formatTime(s: number): string {
    const m = Math.floor(s / 60)
    const sec = (s % 60).toFixed(1).padStart(4, '0')
    return `${m}:${sec}`
  }

  // --- Frames ---------------------------------------------------------------
  // The edit's frame rate, from the server (the render's rate). Seeks land on
  // whole frames and the clock reads in frames, so what the needle sits on is
  // a frame the render will have.
  let editFps = $state(30)
  /**
   * One frame, in seconds: the shortest anything on the timeline may be. Clip,
   * layer, text, shape, audio and subtitle trims stop here, and a cut must leave
   * at least this much on each side. A function, so code above can use it.
   */
  function oneFrame() {
    return 1 / editFps
  }
  /** One frame as a percent of the timeline, for the trims measured in percent. */
  function framePct() {
    return totalAssembledDuration ? (oneFrame() / totalAssembledDuration) * 100 : 0.5
  }

  /**
   * How far (percent of the timeline) a trim drag may take one edge of a clip.
   * An edge only reveals footage the clip has: the left edge goes back no further
   * than the start of the source, the right edge on no further than its end, and
   * neither goes past the timeline's start or shrinks the clip to nothing. The
   * live outline and the commit both ask here, so the box never grows past what
   * is left of the footage and then snaps back on release.
   */
  function clampTrimPct(
    clip: api.EditorClip,
    edge: 'in' | 'out',
    deltaPct: number,
    startPct: number,
    widthPct: number,
  ): number {
    const toPct = (sec: number) => (totalAssembledDuration ? (sec / totalAssembledDuration) * 100 : 0)
    if (edge === 'in') {
      // A layer may grow left past 0:00; only the main track starts there.
      const layer = (clip.track ?? 0) > 0
      const room = isStill(clip)
        ? Infinity
        : clip.reference
          ? layer
            ? Infinity
            : startPct
          : Math.min(layer ? Infinity : startPct, toPct(clip.inTime / speedOf(clip)))
      return Math.max(-room, Math.min(deltaPct, widthPct - framePct()))
    }
    const srcEnd = clip.reference || isStill(clip) ? 0 : mediaDur(clip.source)
    const room = srcEnd ? Math.max(0, toPct((srcEnd - clip.outTime) / speedOf(clip))) : Infinity
    return Math.min(room, Math.max(-(widthPct - framePct()), deltaPct))
  }
  /** Whether an edge, already dragged by `shiftPct`, has footage left to reveal: the line
   * on its handle turns into a caret. Same limit as the drag, so a still (no length of its own) always has
   * more; a reference has no footage of its own and shows none. */
  function hasMoreFootage(
    clip: api.EditorClip,
    edge: 'in' | 'out',
    shiftPct: number,
    startPct: number,
    widthPct: number,
  ): boolean {
    if (clip.reference || (!isStill(clip) && !mediaDur(clip.source))) return false
    const limit = clampTrimPct(clip, edge, edge === 'in' ? -Infinity : Infinity, startPct, widthPct)
    return Math.abs(limit - shiftPct) > framePct() / 2
  }
  const frameAt = (t: number) => Math.round(t * editFps + 1e-6)
  const snapToFrame = (t: number) => frameAt(t) / editFps
  // The frame on screen at t: a video shows frame n from n/fps until n+1. While
  // playing, time runs between frames; the needle and the clock show this.
  const frameOn = (t: number) => Math.floor(t * editFps + 1e-6)
  const shownFrame = $derived(frameOn(assembledTime))

  /** mm:ss:ff (h:mm:ss:ff past an hour), frames counted from the second. */
  function formatTimecode(t: number): string {
    const f = frameOn(Math.max(0, t))
    const perSec = Math.round(editFps)
    const total = Math.floor(f / perSec)
    const ff = String(f % perSec).padStart(2, '0')
    const ss = String(total % 60).padStart(2, '0')
    const m = Math.floor(total / 60)
    return m >= 60
      ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${ss}:${ff}`
      : `${String(m).padStart(2, '0')}:${ss}:${ff}`
  }

  /**
   * A time typed into the clock, in seconds: a frame number (`120`, `f120`,
   * `120f`) or a timecode (`03:10` is 3s + 10 frames, `00:03:10`,
   * `0:00:03:10`). Null when it reads as neither.
   */
  function parseTimecode(text: string): number | null {
    const v = text.trim().toLowerCase()
    const frame = v.match(/^f?\s*(\d+)\s*f?$/)
    if (frame) return Number(frame[1]) / editFps
    if (!/^\d+(:\d+){1,3}$/.test(v)) return null
    const parts = v.split(':').map(Number)
    const ff = parts.pop()!
    const secs = parts.reverse().reduce((acc, n, i) => acc + n * 60 ** i, 0)
    return secs + ff / editFps
  }

  let clockEditing = $state(false)
  let clockText = $state('')
  function commitClock() {
    const t = parseTimecode(clockText)
    clockEditing = false
    if (t === null) return
    if (playingAssembled) {
      stopGapClock()
      videoEl?.pause()
      playingAssembled = false
      syncBeds(false)
    }
    seekAssembled(t)
  }

  /** Close an open DaisyUI dropdown: it stays open while it holds focus. */
  let addOpen = $state(false)

  /** Step the needle by whole frames; playback stops, as it does for any manual seek. */
  function stepFrames(n: number) {
    if (playingAssembled) {
      stopGapClock()
      videoEl?.pause()
      playingAssembled = false
      syncBeds(false)
    }
    seekAssembled(snapToFrame(assembledTime) + n / editFps)
  }

  // The cube the preview should show. It follows the playhead: the grade of the
  // clip under it, or of its layer, as the render will apply it ($lib/grade).
  // A string, so a patch to the clip that leaves its grade alone rebuilds nothing.
  const gradedPreviewClip = $derived(previewClip ? withLayerGrade(previewClip, layerGrades) : null)
  const previewGradeKey = $derived(gradeKeyOf(gradedPreviewClip))

  // An HLG source is corrected to BT.709 by the producer before any grade
  // (docs/functional/render-and-export/rendering.md), and the browser shows the raw file instead, so the
  // render looked graded next to a preview that showed nothing. The correction
  // is fetched as one cube and chained ahead of the grade, in the render's
  // order.
  // It rides with the grade, as in the render: an ungraded HDR clip is left
  // alone there, so the preview must leave it alone too.
  const previewHdr = $derived(
    hasGrade(gradedPreviewClip) && !!previewClip?.source && (status?.hdrSources ?? []).includes(previewClip.source),
  )
  let hdrCube: Promise<CubeData> | null = null
  /** Parsed LUTs by id, so a dragged slider never fetches or parses one again. */
  const lutCubes = new Map<string, Promise<CubeData>>()
  let gradeJob: { key: string; hdr: boolean } | null = null
  let gradeQueued = false

  async function buildPreviewGrade() {
    gradeQueued = false
    const job = gradeJob
    if (!job) return
    const [lut, strength, color] = JSON.parse(job.key) as [string | null, number, ColorAdjust | null]
    try {
      if (job.hdr) hdrCube ??= api.getHdrCube(name).then(parseCube)
      if (lut && !lutCubes.has(lut)) lutCubes.set(lut, api.getLutCube(name, lut).then(parseCube))
      const [correction, table] = await Promise.all([job.hdr ? hdrCube : null, lut ? lutCubes.get(lut)! : null])
      if (job !== gradeJob) return
      const grade = table && !color && strength === 100 ? table : gradeCube(color, table, strength)
      const cube = correction ? composeCubes(correction, grade) : grade
      lutSize = cube.size
      lutData = cube.data
    } catch {
      // Ask again next time rather than keeping a failed fetch.
      if (lut) lutCubes.delete(lut)
      hdrCube = null
      if (job === gradeJob) {
        lutData = null
        lutCanvasOk = false
      }
    }
  }

  $effect(() => {
    const key = previewGradeKey
    const hdr = previewHdr
    if (!hasGrade(untrack(() => gradedPreviewClip))) {
      gradeJob = null
      lutData = null
      lutCanvasOk = false
      return
    }
    gradeJob = { key, hdr }
    // At most one rebuild a screen refresh: a dragged slider sends many more.
    if (!gradeQueued) {
      gradeQueued = true
      requestAnimationFrame(buildPreviewGrade)
    }
  })

  // Sync the video element's monitoring volume
  $effect(() => {
    if (videoEl) videoEl.volume = videoVolume
  })
  // The render turns the video volume down after mixing the layers in, so an
  // unmuted layer plays at the same volume as the main track.
  $effect(() => {
    const v = videoVolume
    void overlayClips
    for (const el of overlayVideoMap.values()) el.volume = v
  })

  // Auto-save
  $effect(() => {
    // Spread subtitlePos so the effect reads each field — mutating a single
    // property has to re-trigger the autosave, not just replacing the object.
    const snapshot = {
      clips: [...clips],
      textOverlays: [...textOverlays],
      shapes: [...shapes],
      audioClips: [...audioClips],
      showSubtitles,
      hiddenTracks: [...hiddenTracks],
      layerNames: savedLayerNames,
      layerGrades: savedLayerGrades,
      renderIn: renderIn ?? undefined,
      renderOut: renderOut ?? undefined,
      subtitlePos: { ...subtitlePos },
      subtitleShadow,
      subtitleBackground,
      subtitleOutline,
      videoVolume,
      selectedLut,
      defaultFont,
      defaultFontWeight,
      defaultFontItalic,
      aspectRatio: aspectNow,
      quality: editQuality,
    }
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      saving = true
      try {
        await api.saveEditorState(name, snapshot)
      } catch {}
      saving = false
    }, 1000)
  })

  // --- GenAI chat ---
  let chatOpen = $state(false)
  // editFilename: a "Load edit" button for an edit the AI created. saveAction:
  // a "Save" button after the AI changed the open edit (not saved until then).
  let chatMessages = $state<
    { role: 'user' | 'model' | 'status'; text: string; editFilename?: string; saveAction?: boolean }[]
  >([])
  let chatInput = $state('')
  let chatBusy = $state(false)
  let chatAvailable = $state(false)
  let chatModel = $state<string>('')
  let chatBackend = $state<string>('ollama')
  let chatBaseUrl = $state<string>('')
  let chatAbort = $state<AbortController | null>(null)
  let chatProgressTimer: ReturnType<typeof setInterval> | null = null
  const CHAT_STAGES = [
    'Reading sources...',
    'Planning the cut...',
    'Trimming silences...',
    'Building timeline...',
    'Polishing transitions...',
  ]
  const EXAMPLE_PROMPTS = [
    'Make a 45-second reel from the best moments',
    'Cut out the pauses and keep only the explanation',
    'Sync the talking head with the screen recording and switch to screencast for the demo',
    'Open with a hook, add a title overlay, and use the cinematic LUT',
  ]

  /** Open another edit, asking first if this one has unsaved changes. */
  function openEditGuarded(filename: string) {
    if (!isDirty) {
      loadEdit(filename)
      return
    }
    pendingLeave = () => loadEdit(filename)
    showUnsavedModal = true
  }

  async function loadEdit(filename: string) {
    const toLoad = await api.getAveEdit(name, filename)
    clips = toLoad.clips
    textOverlays = toLoad.textOverlays.map(withPos)
    shapes = toLoad.shapes ?? []
    audioClips = toLoad.audioClips ?? []
    showSubtitles = toLoad.showSubtitles !== false
    hiddenTracks = toLoad.hiddenTracks ?? []
    layerNames = toLoad.layerNames ?? {}
    layerGrades = toLoad.layerGrades ?? {}
    renderIn = toLoad.renderIn ?? null
    renderOut = toLoad.renderOut ?? null
    subtitlePos = { ...api.SUBTITLE_POS_DEFAULT, ...(toLoad.subtitlePos ?? {}) }
    subtitleShadow = toLoad.subtitleShadow ?? null
    subtitleBackground = toLoad.subtitleBackground ?? null
    subtitleOutline = toLoad.subtitleOutline ?? null
    frame = frameForAspect(aspectNow)
    selectedLut = toLoad.selectedLut ?? null
    defaultFont = toLoad.defaultFont ?? null
    defaultFontWeight = toLoad.defaultFontWeight ?? null
    defaultFontItalic = toLoad.defaultFontItalic ?? false
    editAspect = toLoad.aspectRatio ?? null
    editQuality = toLoad.quality ?? 'standard'
    frame = frameForAspect(aspectNow)
    editId = filename
    editSavedName = toLoad.name ?? ''
    editPrompt = toLoad.prompt ?? ''
    seekAssembled(0)

    const url = new URL(page.url)
    url.searchParams.set('edit_id', filename)
    goto(url.toString(), { replaceState: true })

    const sources = [...new Set(clips.filter((c) => !c.reference).map((c) => c.source))]
    const srtResults = await Promise.allSettled(sources.map((src) => api.getSrt(name, src)))
    const cache: Record<string, SubEntry[]> = {}
    sources.forEach((src, i) => {
      const r = srtResults[i]
      if (r.status === 'fulfilled') cache[src] = parseSrt(r.value.content)
    })
    srtCache = cache

    await tick()
    savedDoc = readDoc()
    historyDoc = readDoc()
    past = []
    future = []
  }

  async function sendChat() {
    const text = chatInput.trim()
    if (!text) return

    // While an edit is running, any new message is treated as a stop signal.
    if (chatBusy) {
      chatAbort?.abort()
      chatInput = ''
      if (chatProgressTimer) {
        clearInterval(chatProgressTimer)
        chatProgressTimer = null
      }
      chatBusy = false
      chatAbort = null
      chatMessages = [
        ...chatMessages,
        { role: 'model', text: 'Edit stopped. Send your next instruction whenever you are ready.' },
      ]
      return
    }

    chatBusy = true
    const previousClipCount = clips.length
    chatMessages = [...chatMessages, { role: 'user', text }]
    chatInput = ''
    const statusIdx = chatMessages.length
    chatMessages = [...chatMessages, { role: 'status', text: CHAT_STAGES[0] }]
    const start = Date.now()
    chatProgressTimer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000)
      const stage = CHAT_STAGES[Math.min(Math.floor(elapsed / 3), CHAT_STAGES.length - 1)]
      chatMessages[statusIdx] = { role: 'status', text: `${stage} (${elapsed}s)` }
      chatMessages = [...chatMessages]
    }, 1000)
    chatAbort = new AbortController()

    try {
      // auto: the service decides whether this is a question, a change to the
      // edit open here, or a new edit, and says which in `kind`.
      const result = await api.createGenaiEdit(name, text, { mode: 'auto', signal: chatAbort.signal })
      if (!chatBusy) return // a cancel raced us
      if (result.ok && result.answered) {
        // A question, not an edit: show the answer, leave the timeline alone.
        chatMessages = [...chatMessages.slice(0, -1), { role: 'model', text: result.answer || 'No answer came back.' }]
      } else if (result.ok && result.kind === 'create') {
        // A new saved edit. The one open here is untouched; offer to open the new one.
        const label = result.name ?? 'GenAI edit'
        chatMessages = [
          ...chatMessages.slice(0, -1),
          {
            role: 'model',
            text: `Created a new edit, “${label}”${result.summary ? `: ${result.summary}` : '.'}\nIt is saved under Edits; the edit open here is unchanged.`,
            editFilename: result.filename,
          },
        ]
      } else if (result.ok && Array.isArray(result.clips)) {
        const duration = result.clips.filter((c) => (c.track ?? 0) === 0).reduce((sum, c) => sum + clipLen(c), 0)
        const clipCount = result.clips.length
        const delta = clipCount - previousClipCount
        const deltaText =
          delta === 0
            ? 'same number of clips'
            : `${Math.abs(delta)} ${delta > 0 ? 'more' : 'fewer'} clip${Math.abs(delta) === 1 ? '' : 's'}`
        const detail = [
          `Changed this edit: ${result.summary || 'timeline updated'}`,
          `Duration: ${duration.toFixed(1)}s · ${clipCount} clip${clipCount !== 1 ? 's' : ''} (${deltaText})`,
          editId
            ? `Not saved yet: save to keep it in “${editSavedName || 'this edit'}”, or Undo.`
            : 'Not saved as an edit yet: save to keep it, or Undo.',
        ].join('\n')
        chatMessages = [...chatMessages.slice(0, -1), { role: 'model', text: detail, saveAction: true }]
        clips = result.clips.map((c) => ({ ...c, track: c.track ?? 0 }))
        await tick()
      } else {
        chatMessages = [
          ...chatMessages.slice(0, -1),
          { role: 'model', text: 'Could not apply edit. Is the genai-editor service running and the model reachable?' },
        ]
      }
    } catch (e: any) {
      if (!chatBusy) return
      if (e.name === 'AbortError' || /aborted/i.test(e.message)) {
        chatMessages = [
          ...chatMessages.slice(0, -1),
          { role: 'model', text: 'Edit stopped. Send your next instruction whenever you are ready.' },
        ]
      } else {
        chatMessages = [
          ...chatMessages.slice(0, -1),
          { role: 'model', text: `Error: ${e.message || 'request failed'}` },
        ]
      }
    } finally {
      if (chatProgressTimer) {
        clearInterval(chatProgressTimer)
        chatProgressTimer = null
      }
      chatAbort = null
      chatBusy = false
    }
  }

  onMount(() => {
    api
      .getTextPresets(name)
      .then((list) => (textStyles = list))
      .catch(() => {})
  })
  onMount(async () => {
    if (aiEnabled())
      api
        .getGenaiStatus(name)
        .then((s) => {
          chatAvailable = s.available
          chatBackend = s.backend || 'ollama'
          chatBaseUrl = s.baseUrl || ''
          chatModel = s.model
        })
        .catch(() => {
          chatAvailable = false
        })

    runProxies(api.getProxies)
    ;[status] = await Promise.all([api.getStatus(name)])

    const editIdParam = page.url.searchParams.get('edit_id')

    const [saved, config] = await Promise.all([api.getEditorState(name), api.getConfig(name).catch(() => null)])

    let toLoad: api.EditorState = saved
    if (editIdParam) {
      try {
        toLoad = await api.getAveEdit(name, editIdParam)
        editId = editIdParam
        editSavedName = toLoad.name ?? ''
        editPrompt = toLoad.prompt ?? ''
      } catch {}
    }

    editFps = saved.fps && saved.fps > 0 ? saved.fps : 30
    clips = toLoad.clips
    // Overlays saved before placement existed get the default filled in, so
    // every overlay has a live `pos` to drag.
    textOverlays = toLoad.textOverlays.map(withPos)
    shapes = toLoad.shapes ?? []
    audioClips = toLoad.audioClips ?? []
    showSubtitles = toLoad.showSubtitles !== false
    hiddenTracks = toLoad.hiddenTracks ?? []
    layerNames = toLoad.layerNames ?? {}
    layerGrades = toLoad.layerGrades ?? {}
    renderIn = toLoad.renderIn ?? null
    renderOut = toLoad.renderOut ?? null
    subtitlePos = { ...api.SUBTITLE_POS_DEFAULT, ...(toLoad.subtitlePos ?? {}) }
    subtitleShadow = toLoad.subtitleShadow ?? null
    subtitleBackground = toLoad.subtitleBackground ?? null
    subtitleOutline = toLoad.subtitleOutline ?? null
    frame = frameForAspect(aspectNow)
    videoVolume = toLoad.videoVolume ?? 0.5
    subtitleStyle = config?.subtitleStyle ?? null

    // Load SRTs for each unique source video
    const sources = [...new Set(toLoad.clips.filter((c) => !c.reference).map((c) => c.source))]
    const srtResults = await Promise.allSettled(sources.map((src) => api.getSrt(name, src)))
    const cache: Record<string, SubEntry[]> = {}
    sources.forEach((src, i) => {
      const r = srtResults[i]
      if (r.status === 'fulfilled') cache[src] = parseSrt(r.value.content)
    })
    srtCache = cache

    // Load LUT library from Film-Luts submodule
    try {
      lutLibrary = await api.getLutLibrary(name)
    } catch {}

    selectedLut = toLoad.selectedLut ?? null
    defaultFont = toLoad.defaultFont ?? null
    defaultFontWeight = toLoad.defaultFontWeight ?? null
    defaultFontItalic = toLoad.defaultFontItalic ?? false
    editAspect = toLoad.aspectRatio ?? null
    editQuality = toLoad.quality ?? 'standard'
    frame = frameForAspect(aspectNow)
    try {
      fonts = await api.getFonts()
    } catch {
      fonts = []
    }

    // Everything above is hydration, not editing: baseline the dirty flag and
    // the undo stack here so the first real change is step one.
    await tick()
    savedDoc = readDoc()
    historyDoc = readDoc()
    past = []
    future = []

    // Show the first main-track clip's source, not just the first source in
    // the project: an edit that opens on the webcam otherwise previews the
    // screencast until playback starts. The fonts above can arrive after the
    // page is usable: once someone has pressed play or moved the needle, the
    // preview is already where they put it, and this would yank it to 0.
    if (!playingAssembled && assembledTime === 0) seekAssembled(0)

    // A new edit with nothing on it yet starts at choosing the clips.
    if (page.url.searchParams.has('new') && !clips.length) showAddClipsModal = true

    const clipId = page.url.searchParams.get('clip')
    if (clipId) {
      const clip = saved.clips.find((c) => c.id === clipId)
      if (clip) {
        const idx = status?.videos?.findIndex((v) => v.name === clip.source) ?? -1
        if (idx >= 0) activeSourceIndex = idx
        setTimeout(() => {
          if (videoEl) videoEl.currentTime = clip.inTime
        }, 300)
      }
    }
  })

  onDestroy(() => {
    if (saveTimer) clearTimeout(saveTimer)
    for (const b of beds) b.el.pause()
  })

  // --- Assembled timeline scrub ---

  // --- Clip trim drag (deferred) ---
  function trimMouseDown(e: PointerEvent, clip: api.EditorClip, clipIdx: number, edge: 'in' | 'out') {
    if (playingAssembled) {
      videoEl?.pause()
      playingAssembled = false
    }
    trimDrag = {
      clipId: clip.id,
      clipIdx,
      edge,
      startX: e.clientX,
      startInTime: clip.inTime,
      startOutTime: clip.outTime,
      clipOffsetTime: clipOffset(clipIdx),
    }
    trimDeltaPx = 0
    e.preventDefault()
    e.stopPropagation()
  }

  // --- Overlay drag (deferred) ---
  function overlayMouseDown(e: PointerEvent, o: api.TextOverlay, handle: 'left' | 'right' | 'body') {
    overlayDrag = { id: o.id, handle, startX: e.clientX, startInTime: o.inTime, startOutTime: o.outTime }
    overlayDeltaPx = 0
    e.preventDefault()
    e.stopPropagation()
  }

  // Helper: timeline width in pixels (assembledEl)
  function tlWidth(): number {
    return assembledEl?.getBoundingClientRect().width ?? 1
  }
  function pxToTime(px: number): number {
    return totalAssembledDuration ? (px / tlWidth()) * totalAssembledDuration : 0
  }

  // Snap a time value to the nearest clip start/end, on any track, within
  // SNAP_PX pixels. A layer's edges are its own assembled times, so a clip on
  // V2 snaps to the start or end of one on V1 or V3. `exclude` is the clip being
  // moved (it must not snap to itself); `playhead` adds the needle as a target.
  const SNAP_PX = 8
  function snapToClips(t: number, exclude = '', playhead = false): number {
    if (!totalAssembledDuration) return t
    const threshold = (SNAP_PX / tlWidth()) * totalAssembledDuration
    const edges = playhead ? [assembledTime] : []
    clips.forEach((c, i) => {
      if (c.id === exclude) return
      const start = clipOffset(i)
      edges.push(start, (c.track ?? 0) > 0 ? (c.assembledOutTime ?? start + clipLen(c)) : start + clipLen(c))
    })
    let best = t,
      bestD = threshold + 1e-9
    for (const e of edges) {
      const d = Math.abs(t - e)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    return best
  }

  // Resolve overlay ghost times (with snap) given current drag state
  function overlayGhostTimes(o: api.TextOverlay): { inTime: number; outTime: number } {
    if (!overlayDrag || overlayDrag.id !== o.id) return { inTime: o.inTime, outTime: o.outTime }
    const dTime = pxToTime(overlayDeltaPx)
    const { handle, startInTime, startOutTime } = overlayDrag
    const dur = startOutTime - startInTime
    // A text can be as short as one frame. This used to be 0.5s, which is 12
    // frames at 23.976fps, so a shorter text could not be trimmed to. The
    // floor is applied again after snapping, so snapping to a cut next to
    // the other edge cannot shrink the text to nothing.
    const minLen = 1 / editFps
    if (handle === 'left') {
      const raw = Math.min(startInTime + dTime, startOutTime - minLen)
      return { inTime: Math.min(snapToClips(raw), startOutTime - minLen), outTime: startOutTime }
    }
    if (handle === 'right') {
      const raw = Math.min(totalAssembledDuration, Math.max(startOutTime + dTime, startInTime + minLen))
      return { inTime: startInTime, outTime: Math.max(snapToClips(raw), startInTime + minLen) }
    }
    // body: snap the leading edge, shift the whole block
    const rawIn = Math.min(startInTime + dTime, totalAssembledDuration - dur)
    const snappedIn = snapToClips(rawIn)
    // also try snapping the trailing edge
    const rawOut = rawIn + dur
    const snappedOut = snapToClips(rawOut)
    const newIn = Math.abs(snappedIn - rawIn) <= Math.abs(snappedOut - rawOut - dur) ? snappedIn : snappedOut - dur
    return { inTime: newIn, outTime: newIn + dur }
  }

  // Ghost overlay position during drag
  function overlayGhostLeft(o: api.TextOverlay): string {
    if (!totalAssembledDuration) return '0%'
    return `${(overlayGhostTimes(o).inTime / totalAssembledDuration) * 100}%`
  }
  function overlayGhostWidth(o: api.TextOverlay): string {
    if (!totalAssembledDuration) return '10%'
    const { inTime, outTime } = overlayGhostTimes(o)
    return `${((outTime - inTime) / totalAssembledDuration) * 100}%`
  }

  // --- Combined mouse move ---
  function onWindowMouseMove(e: PointerEvent) {
    if (trimDrag) {
      // The dragged edge snaps to every other clip's start or end (any layer)
      // and to the needle.
      let px = e.clientX - trimDrag.startX
      const w = tlWidth()
      if (totalAssembledDuration && w) {
        const span = trimDrag.startOutTime - trimDrag.startInTime
        const edgeT = trimDrag.clipOffsetTime + (trimDrag.edge === 'out' ? span : 0)
        const snapped = snapToClips(edgeT + (px / w) * totalAssembledDuration, trimDrag.clipId, true)
        px = ((snapped - edgeT) / totalAssembledDuration) * w
      }
      trimDeltaPx = px
    }
    if (overlayDrag) overlayDeltaPx = e.clientX - overlayDrag.startX
    if (audioDrag) audioDeltaPx = e.clientX - audioDrag.startX
  }

  function cancelAllDrags() {
    draggingAssembled = false
    trimDrag = null
    trimDeltaPx = 0
    overlayDrag = null
    overlayDeltaPx = 0
    audioDrag = null
    audioDeltaPx = 0
  }

  /**
   * A clip whose right edge was dragged out takes up the gap after it.
   * On the main track the next clip's gapBefore shrinks by what the clip grew,
   * so later clips only move once the gap is used up. On a layer the clip
   * stops at the next clip on that layer, filling the gap exactly, instead of
   * running into it and being moved to another track.
   */
  function fillGapAfter(clipId: string, startOutTime: number) {
    const clip = clips.find((c) => c.id === clipId)
    if (!clip || clip.reference) return
    const grew = (clip.outTime - startOutTime) / speedOf(clip)
    if (grew <= 0) return
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const track = clip.track ?? 0
    if (track === 0) {
      const next = clips.slice(clips.indexOf(clip) + 1).find((c) => (c.track ?? 0) === 0)
      if (!next?.gapBefore) return
      const left = r3(next.gapBefore - Math.min(next.gapBefore, grew))
      clips = clips.map((c) => {
        if (c !== next) return c
        const { gapBefore: _g, ...rest } = c
        return left > 0.001 ? { ...c, gapBefore: left } : rest
      })
      return
    }
    const start = clip.assembledInTime ?? 0
    const end = clip.assembledOutTime ?? start + clipLen(clip)
    const wall = Math.min(
      ...clips
        .filter((c) => c.id !== clip.id && (c.track ?? 0) === track && (c.assembledInTime ?? 0) >= start)
        .map((c) => c.assembledInTime ?? 0),
    )
    if (!(end > wall)) return
    const over = end - wall
    clips = clips.map((c) =>
      c.id === clip.id ? { ...c, outTime: r3(c.outTime - over * speedOf(c)), assembledOutTime: r3(wall) } : c,
    )
  }

  /**
   * A left-edge trim keeps the clip's end where it was. Shrinking turns the
   * trimmed footage into a gap before the clip (the main track's gapBefore
   * grows; a layer clip's start moves right), so nothing after it moves.
   * Growing back uses that gap first: the main track's gapBefore shrinks, and
   * a layer clip stops at the previous clip on its layer (or the timeline start).
   */
  function keepEndOnLeftTrim(clipId: string, startInTime: number, startOutTime: number) {
    const clip = clips.find((c) => c.id === clipId)
    if (!clip || clip.reference) return
    const speed = speedOf(clip)
    const delta = (clip.inTime - startInTime) / speed // > 0 shrank, < 0 grew
    if (Math.abs(delta) < 0.001) return
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const track = clip.track ?? 0
    if (track === 0) {
      const gap = r3(Math.max(0, (clip.gapBefore ?? 0) + delta))
      clips = clips.map((c) => {
        if (c.id !== clipId) return c
        const { gapBefore: _g, ...rest } = c
        return gap > 0.001 ? { ...c, gapBefore: gap } : rest
      })
      return
    }
    // The commit kept the layer clip's start; move it by what was trimmed, end fixed.
    const oldIn = clip.assembledInTime ?? 0
    const end = oldIn + (startOutTime - startInTime) / speed
    // Only another clip on this layer stops it: nothing is special about 0:00.
    const floor = Math.max(
      -Infinity,
      ...clips
        .filter((c) => c.id !== clip.id && (c.track ?? 0) === track && (c.assembledOutTime ?? 0) <= oldIn + 0.001)
        .map((c) => c.assembledOutTime ?? 0),
    )
    const at = Math.max(floor, oldIn + delta)
    const inTime = isStill(clip) ? startInTime + (at - oldIn) * speed : Math.max(0, startInTime + (at - oldIn) * speed)
    clips = clips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            inTime: r3(inTime),
            assembledInTime: r3(end - (c.outTime - inTime) / speed),
            assembledOutTime: r3(end),
          }
        : c,
    )
  }

  function onWindowMouseUp() {
    draggingAssembled = false
    // Commit clip trim using same clamping as ghost to avoid off-by-pixel errors
    if (trimDrag && assembledEl && totalAssembledDuration) {
      const { clipIdx, edge, startInTime, startOutTime, clipOffsetTime } = trimDrag
      const speed = speedOf(clips[clipIdx] ?? {})
      const startPct = (clipOffsetTime / totalAssembledDuration) * 100
      const widthPct = ((startOutTime - startInTime) / speed / totalAssembledDuration) * 100
      const ghostDeltaPct = (trimDeltaPx / (assembledEl.getBoundingClientRect().width || 1)) * 100
      clips = clips.map((c) => {
        if (c.id !== trimDrag!.clipId) return c
        const isOverlay = (c.track ?? 0) > 0
        const assembledIn = isOverlay ? (c.assembledInTime ?? clipOffsetTime) : clipOffsetTime
        if (c.reference) {
          // A reference has no source of its own to trim: its edges move on the timeline.
          const pct =
            edge === 'in'
              ? Math.max(isOverlay ? -Infinity : -startPct, Math.min(ghostDeltaPct, widthPct - framePct()))
              : Math.max(-(widthPct - framePct()), ghostDeltaPct)
          const shift = (pct / 100) * totalAssembledDuration
          const from = edge === 'in' ? assembledIn + shift : assembledIn
          const to = assembledIn + clipLen(c) + (edge === 'out' ? shift : 0)
          return { ...c, inTime: 0, outTime: to - from, assembledInTime: from, assembledOutTime: to }
        }
        if (edge === 'in') {
          const clampedShift = clampTrimPct(c, 'in', ghostDeltaPct, startPct, widthPct)
          const newInTime = startInTime + (clampedShift / 100) * totalAssembledDuration * speed
          // A still has no footage behind its in-point: its left edge moves freely, either way.
          const next = { ...c, inTime: isStill(c) ? newInTime : Math.max(0, newInTime) }
          if (isOverlay) next.assembledOutTime = assembledIn + clipLen(next)
          return next
        }
        const clampedShift = clampTrimPct(c, 'out', ghostDeltaPct, startPct, widthPct)
        const newOutTime = startOutTime + (clampedShift / 100) * totalAssembledDuration * speed
        // Never past the end of the source: there is nothing there to play.
        const srcEnd = isStill(c) ? null : mediaDur(c.source)
        const next = { ...c, outTime: srcEnd ? Math.min(newOutTime, srcEnd) : newOutTime }
        if (isOverlay) next.assembledOutTime = assembledIn + clipLen(next)
        return next
      })
    }
    // Growing a clip's right edge fills the gap after it before anything moves;
    // trimming its left edge leaves a gap where the footage was.
    if (trimDrag && trimDrag.edge === 'out') fillGapAfter(trimDrag.clipId, trimDrag.startOutTime)
    if (trimDrag && trimDrag.edge === 'in')
      keepEndOnLeftTrim(trimDrag.clipId, trimDrag.startInTime, trimDrag.startOutTime)
    // A trimmed layer clip that now runs into its neighbour moves up a track.
    if (trimDrag) settleTracks([`clip:${trimDrag.clipId}`])
    trimDrag = null
    trimDeltaPx = 0
    // Commit overlay drag (use ghost times so snap is applied consistently)
    if (overlayDrag && assembledEl && totalAssembledDuration) {
      const { id } = overlayDrag
      textOverlays = textOverlays.map((o) => {
        if (o.id !== id) return o
        const { inTime, outTime } = overlayGhostTimes(o)
        return { ...o, inTime, outTime }
      })
      settleTracks([`text:${id}`])
    }
    overlayDrag = null
    overlayDeltaPx = 0
    // Commit audio drag
    if (audioDrag && assembledEl && totalAssembledDuration) {
      const dTime = pxToTime(audioDeltaPx)
      const { id, handle, startStart, startDuration } = audioDrag
      audioClips = audioClips.map((ac) => {
        if (ac.id !== id) return ac
        if (handle === 'left') {
          const newStart = Math.min(startStart + dTime, startStart + startDuration - oneFrame())
          return { ...ac, startTime: newStart, duration: startDuration - (newStart - startStart) }
        }
        if (handle === 'right') {
          const fileEnd = mediaDur(ac.filename)
          const duration = Math.max(oneFrame(), startDuration + dTime)
          return { ...ac, duration: fileEnd ? Math.min(duration, fileEnd) : duration }
        }
        const newStart = Math.min(startStart + dTime, totalAssembledDuration - startDuration)
        return { ...ac, startTime: newStart }
      })
    }
    audioDrag = null
    audioDeltaPx = 0
  }

  // --- Clip management ---
  // --- Memes & sounds: library extras dropped at the playhead ---
  let extrasOpen = $state(false)
  async function addExtraToTimeline(r: api.AddedExtra) {
    const at = assembledTime
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    if (r.kind === 'audio') {
      audioClips = [
        ...audioClips,
        { id: `audio-${Date.now()}`, filename: r.filename, startTime: r3(at), duration: r.duration, volume: 1 },
      ]
    } else {
      // A picture goes on a layer of its own over everything below it.
      const track = Math.max(videoTrackCount, ...clips.map((c) => (c.track ?? 0) + 1))
      videoTrackCount = track + 1
      const clip: api.EditorClip = {
        id: `clip-${Date.now()}`,
        source: r.filename,
        inTime: 0,
        outTime: r.duration,
        track,
        assembledInTime: r3(at),
        assembledOutTime: r3(at + r.duration),
        // As large as its own shape allows inside the output frame.
        layout: containLayout(r.width, r.height, RATIOS[aspectParts.frame] ?? 9 / 16),
      }
      clips = [...clips, clip]
      selectedClipId = clip.id
    }
    // The new file is a source now; the editor's lists follow the project's status.
    try {
      status = await api.getStatus(name)
    } catch {}
  }

  function addClipFromSegment(sourceName: string, inTime: number, outTime: number) {
    clips = [...clips, { id: `clip-${Date.now()}`, source: sourceName, inTime, outTime }]
  }

  // --- Source preview modal ---
  let previewModal = $state<{ source: string; startAt?: number } | null>(null)
  let previewEl = $state<HTMLVideoElement | null>(null)
  let previewTime = $state(0)
  let previewDuration = $state(0)
  let previewPaused = $state(true)

  function openPreview(source: string, startAt?: number) {
    inPoint = null
    outPoint = null
    previewModal = { source, startAt }
  }

  function closePreview() {
    previewEl?.pause()
    previewModal = null
    previewTime = 0
    previewDuration = 0
    previewPaused = true
  }

  function markIn() {
    inPoint = previewTime
    if (outPoint !== null && outPoint <= previewTime) outPoint = null
  }
  function markOut() {
    outPoint = previewTime
    if (inPoint !== null && inPoint >= previewTime) inPoint = null
  }
  function addMarkedClip() {
    if (!previewModal) return
    const src = previewModal.source
    const i = inPoint ?? 0
    const o = outPoint ?? previewDuration
    if (o <= i) return
    addClipFromSegment(src, i, o)
    inPoint = null
    outPoint = null
  }
  /**
   * Put the subtitles back the way the source files have them.
   *
   * Every subtitle change in the editor is kept on the clip — `subtitleShifts`
   * (moved), `subtitleEdits` (trimmed, reworded, removed) and `subtitleAdded`
   * (the second half of a split line) — and the transcript next to the source
   * is never written to. Dropping those three puts each clip back to the lines
   * its own `<source>.subtitle.srt` carries, which is what a re-transcription
   * leaves on disk too.
   */
  function resetSubtitlesFromSource(target: api.EditorClip[]) {
    const ids = new Set(target.map((c) => c.id))
    clips = clips.map((c) => {
      if (!ids.has(c.id)) return c
      const { subtitleShifts: _s, subtitleEdits: _e, subtitleAdded: _a, subtitleRetries: _r, ...rest } = c
      return rest
    })
    selectedSubId = null
    inlineSubId = null
    pendingSubtitleReset = false
  }

  /** True once some clip in the target carries subtitle changes to undo. */
  const subtitleResetTargets = $derived(selectedClip ? [selectedClip] : clips)
  const subtitlesEdited = $derived(
    subtitleResetTargets.some((c) => c.subtitleShifts || c.subtitleEdits || c.subtitleAdded || c.subtitleRetries),
  )
  let pendingSubtitleReset = $state(false)

  /**
   * Transcribe the subtitles again, only where the clips play: each source gets
   * its clips' in/out ranges (server pads them, re-transcribes just those, and
   * keeps the rest of the transcript). Sources go one at a time because a
   * project runs one stage at once. Lines left unchanged keep their edits.
   */
  // Text styles (project settings): font, size, bold/italic, shadow and box.
  // Picking one restyles the subtitles; "Save as style" keeps the current look.
  let textStyles = $state<api.TextPreset[]>([])
  let styleMsg = $state('')
  function applyTextStyle(p: api.TextPreset) {
    if (p.font) defaultFont = p.font
    defaultFontWeight = p.bold ? 700 : null
    defaultFontItalic = p.italic
    subtitlePos = { ...subtitlePos, size: p.size }
    subtitleShadow = p.shadow.enabled ? { ...p.shadow } : null
    subtitleBackground = { ...(p.background ?? api.TEXT_BACKGROUND_DEFAULT) }
  }
  type TextLook = Omit<api.TextPreset, 'id' | 'name'>
  const shadowLook = (sh: api.TextShadow | null | undefined) =>
    sh && sh.enabled !== false ? { ...sh, enabled: true } : { ...api.TEXT_SHADOW_DEFAULT, enabled: false }
  /** The subtitles' current look, as a style. */
  const subtitleLook = (): TextLook => ({
    font: defaultFont,
    size: subtitlePos.size,
    bold: (defaultFontWeight ?? 400) >= 600,
    italic: defaultFontItalic,
    underline: false,
    color: 'ffffff',
    shadow: shadowLook(subtitleShadow),
    background: { ...(subtitleBackground ?? api.TEXT_BACKGROUND_DEFAULT) },
  })
  /** A text layer's current look, as a style (the render's defaults filled in). */
  const overlayLook = (o: api.TextOverlay): TextLook => ({
    font: o.font ?? null,
    size: overlayPos(o).size,
    bold: (o.fontWeight ?? 400) >= 600,
    italic: o.italic === true,
    underline: false,
    color: (o.color ?? '#ffffff').replace('#', '').toLowerCase(),
    shadow: shadowLook(o.shadow),
    background:
      o.background === null
        ? { ...api.TEXT_BACKGROUND_DEFAULT, enabled: false }
        : {
            enabled: true,
            color: (o.background ?? '000000').replace('#', '').toLowerCase(),
            opacity: o.backgroundOpacity ?? 0.35,
          },
  })
  /** A style on the text layers being edited (the selection, or all with "All"). */
  function applyTextStyleToOverlays(p: api.TextPreset) {
    if (!primaryText) return
    textOverlays = textOverlays.map((o) => {
      if (!textTargets.has(o.id)) return o
      const bg = p.background ?? api.TEXT_BACKGROUND_DEFAULT
      return {
        ...o,
        font: p.font,
        fontWeight: p.bold ? 700 : undefined,
        italic: p.italic,
        color: `#${p.color}`,
        shadow: p.shadow.enabled ? { ...p.shadow } : null,
        background: bg.enabled ? `#${bg.color}` : null,
        backgroundOpacity: bg.opacity,
        pos: { ...overlayPos(o), size: p.size },
      }
    })
  }
  async function saveTextStyle(look: TextLook, suggested: string) {
    const styleName = prompt('Name this text style', suggested)?.trim()
    if (!styleName) return
    try {
      const saved = await api.createTextPreset(name, { name: styleName, ...look })
      textStyles = [...textStyles, saved]
      styleMsg = `Saved style "${saved.name}"`
    } catch (e: any) {
      styleMsg = e?.message ?? 'Could not save the style'
    }
  }
  const subtitleBoxOn = $derived(subtitleBackground?.enabled !== false)

  let retryingSubs = $state('')
  let retrySubsError = $state('')
  const retrySubtitles = () =>
    transcribeClips(selectedClip ? [selectedClip] : clips.filter((c) => (c.track ?? 0) === 0))
  async function transcribeClips(wanted: api.EditorClip[]) {
    if (retryingSubs) return
    const target = wanted.filter((c) => c.source && !c.reference)
    const bySource = new Map<string, { start: number; end: number }[]>()
    for (const c of target) {
      if (!(c.outTime > c.inTime)) continue
      const list = bySource.get(c.source) ?? []
      list.push({ start: c.inTime, end: c.outTime })
      bySource.set(c.source, list)
    }
    if (!bySource.size) return
    retrySubsError = ''
    const sources = [...bySource.keys()]
    try {
      for (const [i, src] of sources.entries()) {
        retryingSubs = sources.length > 1 ? `${i + 1}/${sources.length}` : '…'
        await api.subtitles(name, src, undefined, bySource.get(src))
        // Wait for the stage to finish before the next source can start.
        do await new Promise((r) => setTimeout(r, 2000))
        while ((await api.getStatus(name)).busy)
        try {
          srtCache[src] = parseSrt((await api.getSrt(name, src)).content)
        } catch {
          /* no transcript came back: keep the old lines */
        }
      }
    } catch (e: any) {
      retrySubsError = e?.message ?? 'Subtitle retry failed'
    } finally {
      retryingSubs = ''
    }
  }

  // Deletes ask first unless this device was told not to ("Don't ask again" in the
  // dialog; Edit settings turns it back on). Undo brings a delete back either way.
  const CONFIRM_KEY = 'ave:confirm-deletes'
  let confirmDeletes = $state(typeof localStorage === 'undefined' || localStorage.getItem(CONFIRM_KEY) !== 'off')
  function setConfirmDeletes(on: boolean) {
    confirmDeletes = on
    try {
      localStorage.setItem(CONFIRM_KEY, on ? 'on' : 'off')
    } catch {}
  }
  /** The dialog's toggle. It only counts when the delete goes ahead. */
  let dontAskAgain = $state(false)
  function askDelete(ask: () => void, remove: () => void) {
    if (!confirmDeletes) {
      remove()
      return
    }
    dontAskAgain = false
    ask()
  }
  function confirmedDelete(remove: () => void) {
    if (dontAskAgain) setConfirmDeletes(false)
    remove()
  }

  let pendingRemoveClipId = $state<string | null>(null)

  function confirmRemoveClip(id: string) {
    askDelete(
      () => (pendingRemoveClipId = id),
      () => removeClip(id),
    )
  }
  const confirmRemoveMulti = () => askDelete(() => (pendingRemoveMulti = true), removeMulti)
  const confirmRemoveText = (id: string) =>
    askDelete(
      () => (pendingRemoveTextId = id),
      () => removeOverlay(id),
    )

  function removeClip(id: string) {
    const idx = clips.findIndex((c) => c.id === id)
    if (idx < 0) return
    const removed = clips[idx]
    const wasTrack0 = (removed.track ?? 0) === 0
    // Deleting a main-track clip leaves its slot empty rather than pulling the
    // rest of the timeline back: the next main clip takes the removed span as
    // a gap, so everything after it (clips, text, layers) stays where it was.
    const nextIdx = wasTrack0 ? nextMainClipIdx(idx) : -1
    const nextId = nextIdx >= 0 ? clips[nextIdx].id : null
    const span = mainSpan(removed)
    const mainBefore = mainDuration
    clips = clips
      .filter((c) => c.id !== id)
      .map((c) => (c.id === nextId ? { ...c, gapBefore: (c.gapBefore ?? 0) + span } : c))
    // Only removing the last main clip shortens the main track; text that was on
    // the stretch it took away goes with it. Text placed past the main track was
    // never on that stretch, and stays.
    if (wasTrack0) {
      const end = endWithoutText
      textOverlays = textOverlays.filter((o) => o.inTime < end || o.inTime >= mainBefore)
    }
    assembledTime = Math.min(assembledTime, totalAssembledDuration)
    pendingRemoveClipId = null
    if (selectedClipId === id) selectedClipId = null
    // The preview plays one source at a time and tracks which clip it is on, so
    // re-resolve it here: without this the element keeps showing the deleted
    // clip until its old out point passes.
    playingAssembled = false
    videoEl?.pause()
    syncBeds(false)
    seekAssembled(assembledTime)
  }

  // --- Timeline selection ---
  // One selection across all three tracks: a clip, a text overlay, or a
  // subtitle. Picking one drops the others, so the tool rail and the controls
  // strip always describe the same thing. Text reuses `editingTextId`, which
  // already meant "the overlay the strip is showing", rather than keeping a
  // second source of truth beside it.
  //
  // A single tap only ever selects. Opening an editor - the caret in the text,
  // the subtitle textarea - is a double tap, so a tap on a phone cannot throw
  // the keyboard up over the timeline.
  let selectedSubId = $state<string | null>(null)
  const selectedSub = $derived(assembledSubs.find((x) => x.id === selectedSubId) ?? null)
  /** Which per-clip filter popover is open ('lut' | 'crop' | null). */
  let clipFilterMenu = $state<'sheet' | null>(null)
  const CLIP_TABS = [
    ['speed', 'Speed'],
    ['zoom', 'Zoom'],
    ['scale', 'Scale'],
    ['rotation', 'Rotation'],
    ['position', 'Position'],
    ['crop', 'Crop'],
    ['filter', 'Filter'],
    ['adjust', 'Adjust'],
    ['effects', 'Effects'],
  ] as const
  /** The slider the Adjust tab is showing. */
  let adjustKey = $state<ColorKey>('exposure')
  /** The video layer whose grade sheet is open. */
  let gradeTrack = $state<number | null>(null)
  let layerGradeTab = $state<string>('filter')
  /** The layer waiting for a yes before its clips' own grades are removed. */
  let pendingGradeTrack = $state<number | null>(null)
  /** What the Filter and Adjust controls show and change: a whole layer, or the selected clip. */
  const gradeTarget = $derived(gradeTrack === null ? selectedClip : { filters: layerGrades[gradeTrack] })
  const gradeTabOpen = $derived(
    gradeTrack !== null || (Boolean(clipFilterMenu) && (clipTab === 'filter' || clipTab === 'adjust')),
  )
  // One grade sheet at a time, and none for a layer that is gone.
  $effect(() => {
    if (gradeTrack !== null && (clipFilterMenu || !videoTracks.includes(gradeTrack))) gradeTrack = null
  })
  function confirmGradeLayer(track: number) {
    layerPanel = null
    if (gradedClips(clips, track).length) pendingGradeTrack = track
    else openLayerGrade(track)
  }
  /** Grade a whole layer. Its clips' own grades go: they would win over the layer's. */
  function openLayerGrade(track: number) {
    pendingGradeTrack = null
    if (gradedClips(clips, track).length) clips = clearClipGrades(clips, track)
    clipFilterMenu = null
    gradeTrack = track
    // The main track is the one whose grade the preview draws.
    if (track === 0 && !playheadClip) {
      const first = clips.findIndex((c) => (c.track ?? 0) === 0)
      if (first >= 0) seekAssembled(clipOffset(first))
    }
  }
  // Grading needs the picture: with Filter or Adjust open, the needle goes to the
  // clip being graded if it is somewhere else.
  $effect(() => {
    if (!gradeTabOpen) {
      comparing = false
      return
    }
    if (gradeTrack !== null) return
    const id = selectedClipId
    untrack(() => {
      const idx = clips.findIndex((c) => c.id === id)
      if (idx < 0 || (clips[idx].track ?? 0) > 0 || playheadClip?.id === id) return
      seekAssembled(clipOffset(idx))
    })
  })
  let clipTab = $state<string>('scale')
  /** The sheet's tabs for the selected clip. In a container there is no box to scale or place: Zoom does both. */
  const clipTabs = $derived(
    CLIP_TABS.filter(
      ([t]) =>
        !(t === 'speed' && selectedClip?.reference) &&
        !((t === 'scale' || t === 'position') && inContainer(selectedClip)),
    ),
  )
  $effect(() => {
    if (clipFilterMenu && !clipTabs.some(([t]) => t === clipTab)) clipTab = 'zoom'
  })
  /** The rail button that opened the clip sheet; on a wide screen the sheet sits beside it. */
  let clipSheetAnchor = $state<DOMRect | null>(null)
  /** Open the clip sheet on a tab (or close it when that tab is already showing). */
  function openClipSheet(e: MouseEvent, tab: string) {
    if (clipFilterMenu && (clipTab === tab || (tab === 'scale' && clipTab === 'zoom'))) {
      if (cropDraft) cancelCropDraft()
      else clipFilterMenu = null
      return
    }
    clipSheetAnchor = (e.currentTarget as HTMLElement).getBoundingClientRect()
    clipTab = tab === 'scale' && inContainer(selectedClip) ? 'zoom' : tab
    clipFilterMenu = 'sheet'
  }
  // The crop tab edits a draft the preview shows; any other tab drops it.
  $effect(() => {
    if (!clipFilterMenu) return
    if (clipTab === 'crop') {
      if (!cropDraft) untrack(() => openCropDraft())
    } else if (cropDraft) cropDraft = null
  })
  /** The subtitles' Text style sheet (font, size, outline, box), and its tab. */
  let subStyleOpen = $state(false)
  /** What the sheet styles: the subtitles or the text layers being edited. */
  let styleFor = $state<'subs' | 'text'>('subs')
  /** The Text style button that opened the sheet; on a wide screen it sits beside it. */
  let subStyleAnchor = $state<DOMRect | null>(null)
  let subStyleTab = $state<'font' | 'size' | 'outline' | 'shadow' | 'box' | 'layout'>('font')
  const textStyleOpen = $derived(
    subStyleOpen && (styleFor === 'text' ? Boolean(primaryText) : !selectedClip && showSubtitles),
  )
  /** What the Text style sheet shows: the subtitles' look or the shown text layer's. */
  const textStyleValue = $derived.by((): TextStyleValue => {
    const o = styleFor === 'text' ? primaryText : null
    if (o)
      return {
        font: o.font ?? null,
        bold: (o.fontWeight ?? 400) >= 600,
        italic: Boolean(o.italic),
        size: overlayPos(o).size,
        outline: o.outline ?? null,
        boxOn: o.background !== null,
        boxOpacity: o.backgroundOpacity ?? api.TEXT_BACKGROUND_DEFAULT.opacity,
        color: o.color ?? '#ffffff',
        shadow: o.shadow?.enabled ? o.shadow : null,
      }
    return {
      font: defaultFont,
      bold: defaultBold,
      italic: defaultFontItalic,
      size: subtitlePos.size,
      outline: subtitleOutline,
      boxOn: subtitleBoxOn,
      boxOpacity: subtitleBackground?.opacity ?? api.TEXT_BACKGROUND_DEFAULT.opacity,
      shadow: subtitleShadow?.enabled ? subtitleShadow : null,
    }
  })
  /** A change from the Text style sheet, onto the subtitles or the text layers being edited. */
  function setTextStyle(p: Partial<TextStyleValue>) {
    if (styleFor === 'text') {
      if (p.size !== undefined) setOverlaySize(p.size)
      setOverlayStyle({
        ...(p.font !== undefined ? { font: p.font } : {}),
        ...(p.bold !== undefined ? { fontWeight: p.bold ? 700 : 400 } : {}),
        ...(p.italic !== undefined ? { italic: p.italic } : {}),
        ...(p.outline !== undefined ? { outline: p.outline } : {}),
        ...(p.boxOn !== undefined ? { background: p.boxOn ? undefined : null } : {}),
        ...(p.boxOpacity !== undefined ? { backgroundOpacity: p.boxOpacity } : {}),
        ...(p.color !== undefined ? { color: p.color } : {}),
        ...(p.shadow !== undefined ? { shadow: p.shadow } : {}),
      })
      return
    }
    if (p.font !== undefined) defaultFont = p.font
    if (p.bold !== undefined) defaultFontWeight = p.bold ? 700 : null
    if (p.italic !== undefined) defaultFontItalic = p.italic
    if (p.size !== undefined) subtitlePos.size = p.size
    if (p.outline !== undefined) subtitleOutline = p.outline
    if (p.shadow !== undefined) subtitleShadow = p.shadow
    if (p.boxOn !== undefined || p.boxOpacity !== undefined) {
      const box = subtitleBackground ?? api.TEXT_BACKGROUND_DEFAULT
      subtitleBackground = {
        ...box,
        enabled: p.boxOn ?? true,
        ...(p.boxOpacity !== undefined ? { opacity: p.boxOpacity } : {}),
      }
    }
  }
  function saveCurrentTextStyle() {
    const o = styleFor === 'text' ? primaryText : null
    if (o) saveTextStyle(overlayLook(o), o.text.split('\n')[0].slice(0, 30) || 'Title')
    else saveTextStyle(subtitleLook(), 'Subtitles')
  }

  /**
   * Empty timeline: a gap, bare track, the space between rows or past either end.
   * Not an item or its handles, not a control, and not the ruler or the needle,
   * which move the needle for the item in hand (select, move the needle, split).
   */
  const isEmptyTimeline = (el: EventTarget | null) =>
    el instanceof Element &&
    !el.closest('[data-sel-key], button, input, [data-testid="ruler"], [data-testid="needle-head"], [data-retry-part]')
  let pressedEmpty = false
  /** A click on empty timeline deselects. The press counts too: a drag that starts on an item can end anywhere. */
  function clearIfEmpty(e: MouseEvent) {
    // Shift belongs to box selection.
    if (e.shiftKey || swallowClick) {
      swallowClick = false
      return
    }
    if (!reorderMode && pressedEmpty && isEmptyTimeline(e.target)) clearTimelineSelection()
  }

  function clearTimelineSelection() {
    selectedClipId = null
    editingTextId = null
    selectedSubId = null
    inlineSubId = null
    clipFilterMenu = null
    cropDraft = null
    multiSel = []
    selectedShapeId = null
    selectedAudioId = null
  }

  // --- Group selection: shift + drag draws a box on the timeline, and the
  // clips, text and music it touches become one group that drags as a block.
  // A shift + click without dragging adds or removes the one item under it.
  // Keys are `clip:<id>`, `text:<id>` and `audio:<id>`; each timeline item
  // carries its key as data-sel-key.
  let multiSel = $state<string[]>([])
  let selectedAudioId = $state<string | null>(null)
  const inMulti = (key: string) => multiSel.includes(key)
  // A drag or a box ends in a click on whatever is under the pointer; that
  // click must not collapse the group or clear it. Reset after the click
  // would have fired, in case the pointer came up over nothing clickable.
  let swallowClick = false
  function swallowNextClick() {
    swallowClick = true
    setTimeout(() => (swallowClick = false))
  }

  function toggleMulti(key: string) {
    if (!multiSel.length) {
      // The item already selected the ordinary way joins the group first.
      const cur = selectedClipId
        ? `clip:${selectedClipId}`
        : editingTextId
          ? `text:${editingTextId}`
          : selectedSubId
            ? `sub:${selectedSubId}`
            : null
      if (cur && cur !== key) multiSel = [cur]
    }
    multiSel = inMulti(key) ? multiSel.filter((k) => k !== key) : [...multiSel, key]
  }

  /** Start dragging the group if `key` is in it. Returns whether it did. */
  function maybeStartGroupDrag(e: PointerEvent, key: string): boolean {
    if (e.shiftKey || !multiSel.length || !inMulti(key)) return false
    return startTimeDrag(e, new Set(multiSel))
  }

  /**
   * Drag items along the timeline: the group, or a single clip / text / shape
   * dragged without a selection. The rules, as a timeline editor has them:
   * - an overlay can be pulled anywhere left of 0:00, even wholly before it;
   * - a main-track clip moves into the gaps beside it and stops at its
   *   neighbours, so it never overwrites anything;
   * - edges snap to the playhead and to the edges of everything else;
   * - a layer clip, text or shape dropped onto another item on its track
   *   moves up to the first free track (settleTracks).
   */
  let layerDrop = $state<{ track: number; open: boolean } | null>(null)
  function startTimeDrag(e: PointerEvent, group: Set<string>): boolean {
    if (!totalAssembledDuration || !timelineContentW) return false
    const inMulti = (key: string) => group.has(key)
    e.preventDefault()
    e.stopPropagation()
    if (playingAssembled) {
      stopGapClock()
      videoEl?.pause()
      playingAssembled = false
      syncBeds(false)
    }
    const snap = { clips, textOverlays, audioClips, shapes }
    const pxPerSec = timelineContentW / totalAssembledDuration
    timelineHold = totalAssembledDuration
    negHold = -autoIn
    const startX = e.clientX

    // Main-track clips have no start time of their own: they move by moving
    // the gaps around them. Each run of selected neighbours takes the gap
    // before it, and the first unselected clip after the run gives the same
    // amount back, so nothing outside the group shifts. That bounds the drag
    // by the gaps there are.
    const main = snap.clips.filter((c) => (c.track ?? 0) === 0)
    const gapDelta = new Map<string, number>() // clip id -> +1 (run start) / -1 (after run)
    let minDt = -Infinity,
      maxDt = Infinity
    for (let k = 0; k < main.length; k++) {
      if (!inMulti(`clip:${main[k].id}`) || (k > 0 && inMulti(`clip:${main[k - 1].id}`))) continue
      gapDelta.set(main[k].id, 1)
      minDt = Math.max(minDt, -(main[k].gapBefore ?? 0))
      let end = k
      while (end + 1 < main.length && inMulti(`clip:${main[end + 1].id}`)) end++
      const after = main[end + 1]
      if (after) {
        gapDelta.set(after.id, -1)
        maxDt = Math.min(maxDt, after.gapBefore ?? 0)
      }
    }
    // Overlays have no left limit: they can go wholly before 0:00 (the overhang is kept).

    // A subtitle whose clip moves with the group rides along already. One
    // selected without its clip moves on its own, in this edit only: the
    // shift is stored on the clip (subtitleShifts), never in the transcript.
    const subMoves = new Map<string, Map<string, number>>() // clip id -> line key -> shift at drag start
    for (const key of group) {
      if (!key.startsWith('sub:')) continue
      const [clipId, lineKey] = key.slice(4).split('|')
      if (inMulti(`clip:${clipId}`)) continue
      const clip = snap.clips.find((c) => c.id === clipId)
      const sub = assembledSubs.find((x) => x.clipId === clipId && x.key === lineKey)
      if (!clip || !sub) continue
      if (!subMoves.has(clipId)) subMoves.set(clipId, new Map())
      subMoves.get(clipId)!.set(lineKey, clip.subtitleShifts?.[lineKey] ?? 0)
      minDt = Math.max(minDt, -sub.startAssembled)
    }

    // Snapping: the moved items' edges against everyone else's and the playhead.
    const moving: number[] = []
    const fixed: number[] = [assembledTime]
    snap.clips.forEach((c, i) => {
      const a = clipOffset(i)
      const b = (c.track ?? 0) > 0 ? (c.assembledOutTime ?? a + clipLen(c)) : a + clipLen(c)
      ;(inMulti(`clip:${c.id}`) ? moving : fixed).push(a, b)
    })
    for (const o of snap.textOverlays) (inMulti(`text:${o.id}`) ? moving : fixed).push(o.inTime, o.outTime)
    for (const x of snap.shapes) (inMulti(`shape:${x.id}`) ? moving : fixed).push(x.inTime, x.outTime)
    for (const x of assembledSubs) if (subMoves.get(x.clipId)?.has(x.key)) moving.push(x.startAssembled, x.endAssembled)
    const snapDt = (raw: number) => {
      let best = raw,
        bestPx = SNAP_PX + 1
      for (const m of moving)
        for (const c of fixed) {
          const px = Math.abs(c - (m + raw)) * pxPerSec
          if (px < bestPx) {
            bestPx = px
            best = c - m
          }
        }
      return bestPx <= SNAP_PX ? best : raw
    }

    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const slop = dragSlop(e)
    let moved = false
    // A single video can also be dragged up or down onto another layer.
    const onlyKey = group.size === 1 ? [...group][0] : ''
    const layerClip = onlyKey.startsWith('clip:')
      ? snap.clips.find((c) => c.id === onlyKey.slice(5) && !c.reference)
      : undefined
    const startY = e.clientY
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) <= slop && (!layerClip || Math.abs(ev.clientY - startY) <= slop))
        return
      moved = true
      if (layerClip) {
        const row = document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => el.matches('[data-track]'))
        const track = row ? Number(row.getAttribute('data-track')) : (layerClip.track ?? 0)
        layerDrop = track === (layerClip.track ?? 0) ? null : { track, open: !isReferenceLayer(track) }
      }
      const dt = Math.max(minDt, Math.min(maxDt, snapDt((ev.clientX - startX) / pxPerSec)))
      clips = snap.clips.map((c) => {
        const lines = subMoves.get(c.id)
        if (lines) {
          const shifts = { ...(c.subtitleShifts ?? {}) }
          for (const [k, base] of lines) {
            const v = r3(base + dt)
            if (v) shifts[k] = v
            else delete shifts[k]
          }
          c = Object.keys(shifts).length
            ? { ...c, subtitleShifts: shifts }
            : (({ subtitleShifts: _, ...rest }) => rest)(c)
        }
        if ((c.track ?? 0) > 0) {
          if (!inMulti(`clip:${c.id}`)) return c
          const aIn = c.assembledInTime ?? 0
          const aOut = c.assembledOutTime ?? aIn + clipLen(c)
          return { ...c, assembledInTime: r3(aIn + dt), assembledOutTime: r3(aOut + dt) }
        }
        const sign = gapDelta.get(c.id)
        if (!sign) return c
        const gap = r3(Math.max(0, (c.gapBefore ?? 0) + sign * dt))
        const { gapBefore: _, ...rest } = c
        return gap > 0 ? { ...rest, gapBefore: gap } : rest
      })
      textOverlays = snap.textOverlays.map((o) =>
        inMulti(`text:${o.id}`) ? { ...o, inTime: r3(o.inTime + dt), outTime: r3(o.outTime + dt) } : o,
      )
      audioClips = snap.audioClips.map((a) =>
        inMulti(`audio:${a.id}`) ? { ...a, startTime: r3(a.startTime + dt) } : a,
      )
      shapes = snap.shapes.map((x) =>
        inMulti(`shape:${x.id}`) ? { ...x, inTime: r3(x.inTime + dt), outTime: r3(x.outTime + dt) } : x,
      )
    }
    const up = () => {
      timelineHold = 0
      const drop = layerDrop
      layerDrop = null
      if (moved) {
        swallowNextClick()
        settleTracks([...group])
        if (layerClip && drop) moveClipToLayer(layerClip.id, drop.track)
      }
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return true
  }

  /**
   * After a drop or trim: an item that now overlaps another on its track moves
   * up to the first track where it fits, adding a track when none does. The
   * main track never needs it, since its clips cannot overlap.
   */
  function settleTracks(keys: string[]) {
    const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] - 1e-3 && b[0] < a[1] - 1e-3
    function settle<T extends { id: string }>(
      list: T[],
      id: string,
      span: (x: T) => [number, number],
      trackOf: (x: T) => number,
      withTrack: (x: T, t: number) => T,
      closed: (t: number) => boolean = () => false,
    ): T[] {
      const me = list.find((x) => x.id === id)
      if (!me) return list
      const mine = span(me)
      let t = trackOf(me)
      while (closed(t) || list.some((o) => o.id !== id && trackOf(o) === t && overlaps(span(o), mine))) t++
      return t === trackOf(me) ? list : list.map((x) => (x.id === id ? withTrack(x, t) : x))
    }
    for (const key of keys) {
      const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
      if (kind === 'shape') {
        shapes = settle(
          shapes,
          id,
          (x) => [x.inTime, x.outTime],
          (x) => x.track ?? 0,
          (x, t) => ({ ...x, track: t }),
        )
      } else if (kind === 'text') {
        textOverlays = settle(
          textOverlays,
          id,
          (x) => [x.inTime, x.outTime],
          (x) => x.track ?? 0,
          (x, t) => ({ ...x, track: t }),
        )
      } else if (kind === 'clip') {
        const c = clips.find((x) => x.id === id)
        if (!c || (c.track ?? 0) === 0) continue
        const layers = clips.filter((x) => (x.track ?? 0) > 0)
        const next = settle(
          layers,
          id,
          (x) => [x.assembledInTime ?? 0, x.assembledOutTime ?? (x.assembledInTime ?? 0) + clipLen(x)],
          (x) => x.track ?? 1,
          (x, t) => ({ ...x, track: t }),
          // References and videos keep to layers of their own.
          (t) => layers.some((x) => x.id !== id && (x.track ?? 1) === t && !!x.reference !== !!c.reference),
        )
        const moved = next.find((x) => x.id === id)!
        if (moved.track !== c.track) clips = clips.map((x) => (x.id === id ? { ...x, track: moved.track } : x))
      }
    }
  }

  /** Click on a timeline item: a plain click selects it alone. Shift is box selection's. */
  function onItemClick(e: MouseEvent, key: string, select: () => void) {
    e.stopPropagation()
    if (swallowClick) {
      swallowClick = false
      return
    }
    if (e.shiftKey) return
    select()
  }

  let tracksEl = $state<HTMLDivElement | null>(null)
  // The box being drawn, in px relative to tracksEl.
  let marquee = $state<{ x: number; y: number; w: number; h: number } | null>(null)

  // Capture phase, so shift + press never reaches a trim handle or an item's
  // own drag: with shift held the press is always a selection.
  function startMarquee(e: PointerEvent) {
    if (!e.shiftKey || e.button !== 0 || !tracksEl) return
    e.preventDefault()
    e.stopPropagation()
    const origin = tracksEl.getBoundingClientRect()
    const sx = e.clientX - origin.left,
      sy = e.clientY - origin.top
    const startTarget = (e.target as HTMLElement).closest<HTMLElement>('[data-sel-key]')
    let drawn = false
    const move = (ev: PointerEvent) => {
      const r = tracksEl!.getBoundingClientRect()
      const cx = ev.clientX - r.left,
        cy = ev.clientY - r.top
      if (!drawn && Math.hypot(cx - sx, cy - sy) < 4) return
      drawn = true
      marquee = { x: Math.min(sx, cx), y: Math.min(sy, cy), w: Math.abs(cx - sx), h: Math.abs(cy - sy) }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!drawn) {
        // A tile of several subtitle lines carries all their keys.
        for (const key of (startTarget?.dataset.selKeys ?? startTarget?.dataset.selKey ?? '')
          .split(' ')
          .filter(Boolean))
          toggleMulti(key)
        return
      }
      const r = tracksEl!.getBoundingClientRect()
      const m = marquee!
      const box = { left: r.left + m.x, top: r.top + m.y, right: r.left + m.x + m.w, bottom: r.top + m.y + m.h }
      const hit: string[] = []
      for (const el of tracksEl!.querySelectorAll<HTMLElement>('[data-sel-key]')) {
        const b = el.getBoundingClientRect()
        if (b.right > box.left && b.left < box.right && b.bottom > box.top && b.top < box.bottom)
          hit.push(...(el.dataset.selKeys ?? el.dataset.selKey!).split(' '))
      }
      selectedClipId = null
      editingTextId = null
      multiSel = [...new Set(hit)]
      marquee = null
      swallowNextClick()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  /**
   * Picking an item on the timeline parks the needle on its leading edge —
   * clips, text, shapes, subtitles, all of them. The preview reads the needle,
   * not the selection, so landing on the first frame of what you just picked is
   * what makes the selection visible. The edge, not the middle: that frame is
   * the one a trim or a split is judged against.
   *
   * `seek: false` is for selecting from the PREVIEW, where the needle is already
   * inside the item and moving it would yank the frame out from under the drag.
   */
  function selectClip(id: string, { seek = true } = {}) {
    // Clicking the clip that is already selected leaves the playhead where it
    // is (README "Timeline behavior"): only a newly selected clip jumps to its start.
    const already = selectedClipId === id
    clearTimelineSelection()
    selectedClipId = id
    const idx = clips.findIndex((c) => c.id === id)
    if (idx < 0 || !seek || already) return
    seekAssembled(clipOffset(idx))
  }

  /**
   * A click on a clip in the timeline. Near an edge it takes the needle to that
   * edge, so a click at the start still lands on the start. Elsewhere on a clip
   * that is not selected yet it only focuses it, without moving the needle. A
   * clip that is already selected is left alone: a click never moves the needle.
   */
  function clickClip(e: MouseEvent, clip: api.EditorClip) {
    const idx = clips.indexOf(clip)
    const box = (e.currentTarget as HTMLElement | null)?.closest<HTMLElement>('[data-sel-key]')?.getBoundingClientRect()
    const focused = selectedClipId === clip.id
    if (idx < 0 || !box || !box.width) {
      selectClip(clip.id)
      return
    }
    const x = e.clientX - box.left
    const near = Math.min(28, box.width * 0.2)
    const start = clipOffset(idx)
    const end = (clip.track ?? 0) > 0 ? (clip.assembledOutTime ?? start + clipLen(clip)) : start + clipLen(clip)
    selectClip(clip.id, { seek: false })
    // Already selected: a click is only a click. The needle stays where it is.
    if (focused) return
    if (x <= near) seekAssembled(start)
    else if (x >= box.width - near) seekAssembled(end)
  }

  // Taking the needle to a clicked text or subtitle scrolls the strip, which moves the tile
  // out from under the pointer: the second click of a double click then lands elsewhere and
  // never edits anything. So the move waits out the double-click, which cancels it, and it is
  // skipped altogether when the item is already selected or the needle is already in it.
  let seekTimer: ReturnType<typeof setTimeout> | undefined
  const DOUBLE_CLICK_MS = 300
  const needleIn = (a: number, b: number) => assembledTime >= a - 1e-6 && assembledTime < b
  /** A frame inside [a, b), for putting the needle on an item without landing a frame early. */
  const timeInside = (a: number, b: number) => {
    const t = Math.ceil(a * editFps - 1e-6) / editFps
    return t < b - 1e-6 ? t : (a + b) / 2
  }

  function selectText(id: string, { seek = true } = {}) {
    const already = editingTextId === id
    clearTimelineSelection()
    editingTextId = id
    clearTimeout(seekTimer)
    const o = textOverlays.find((x) => x.id === id)
    if (o && seek && !already && !needleIn(o.inTime, o.outTime))
      seekTimer = setTimeout(() => seekAssembled(timeInside(o.inTime, o.outTime)), DOUBLE_CLICK_MS)
  }

  function selectSub(sub: AssembledSub, { seek = true } = {}) {
    const already = selectedSubId === sub.id
    clearTimelineSelection()
    selectedSubId = sub.id
    clearTimeout(seekTimer)
    if (seek && !already && !needleIn(sub.startAssembled, sub.endAssembled))
      seekTimer = setTimeout(() => seekAssembled(timeInside(sub.startAssembled, sub.endAssembled)), DOUBLE_CLICK_MS)
  }

  /**
   * Double tap on a text overlay: put the caret in it where it sits. The caret
   * goes into the preview, so the overlay has to be on screen - selecting it
   * puts the needle on its leading edge, which is enough to make it visible.
   */
  async function editTextOverlay(o: api.TextOverlay) {
    clearTimeout(seekTimer)
    selectText(o.id, { seek: false })
    // The overlay has to be on screen for the caret: the needle goes inside it, on a frame it covers.
    if (!needleIn(o.inTime, o.outTime)) seekAssembled(timeInside(o.inTime, o.outTime))
    await tick()
    const el = document.querySelector<HTMLElement>(`[data-overlay-text="${o.id}"]`)
    if (el) startInlineEdit(o, el)
  }

  /**
   * Double tap on a subtitle: put the caret in it on the frame, as for a text
   * overlay - selecting it has already put the needle on the line.
   */
  async function editSub(sub: AssembledSub) {
    // The line is on screen, so the needle is already inside it: leave it there.
    // Seeking to its start can land a frame early, and the needle leaving the
    // line ends the edit before a caret ever appears.
    clearTimeout(seekTimer)
    const inside = assembledTime >= sub.startAssembled && assembledTime <= sub.endAssembled
    selectSub(sub, { seek: false })
    if (!inside) seekAssembled(Math.min(sub.startAssembled + 0.05, (sub.startAssembled + sub.endAssembled) / 2))
    inlineSubId = sub.id
    await tick()
    const el = document.querySelector<HTMLElement>('[data-subtitle-text]')
    if (!el) {
      inlineSubId = null
      return
    }
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
  const selectedClipIdx = $derived(clips.findIndex((c) => c.id === selectedClipId))

  /** Patch the selected clip in place — mute, subtitles, anything per-clip. */
  function patchSelectedClip(patch: Partial<api.EditorClip>) {
    if (!selectedClipId) return
    clips = clips.map((c) => (c.id === selectedClipId ? { ...c, ...patch } : c))
  }

  /** The slider's value while it is being dragged; the clip changes on release. */
  let speedDraft = $state<number | null>(null)
  const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

  /**
   * Play a clip faster or slower. It keeps its footage and its start; its length
   * changes, so later main-track clips follow it. The needle stays on the frame
   * it was showing.
   */
  function setClipSpeed(clip: api.EditorClip, value: number) {
    speedDraft = null
    if (clip.reference) return
    const speed = speedOf({ speed: Math.round(value * 100) / 100 })
    if (speed === speedOf(clip)) return
    const start = clipOffset(clips.indexOf(clip))
    const inside = assembledTime - start
    const under = inside >= 0 && inside <= clipLen(clip) ? inside * speedOf(clip) : null
    if (playingAssembled) {
      stopGapClock()
      videoEl?.pause()
      playingAssembled = false
      syncBeds(false)
    }
    clips = clips.map((c) => {
      if (c.id !== clip.id) return c
      const { speed: _s, ...rest } = c
      const next: api.EditorClip = speed === 1 ? rest : { ...rest, speed }
      if ((c.track ?? 0) > 0) next.assembledOutTime = Math.round((start + clipLen(next)) * 1000) / 1000
      return next
    })
    // A slower layer clip can now run into its neighbour: it moves up a track.
    settleTracks([`clip:${clip.id}`])
    seekAssembled(under === null ? assembledTime : start + under / speed)
  }

  /** Patch one clip by id, for a control that acts on a clip it was handed. */
  function patchClip(id: string, patch: Partial<api.EditorClip>) {
    clips = clips.map((c) => (c.id === id ? { ...c, ...patch } : c))
  }

  /** The LUT a clip's own filters ask for, if it has a lut filter. */
  function clipLutOf(clip: Pick<api.EditorClip, 'filters'> | null): string | null {
    const f = clip?.filters?.find((x) => x.type === 'lut')
    return f && f.type === 'lut' ? f.lut : null
  }

  /** The crop a clip's own filters ask for, if it has a crop filter. */
  function clipCropOf(clip: api.EditorClip | null) {
    const f = clip?.filters?.find((x) => x.type === 'crop')
    return f && f.type === 'crop' ? f : null
  }

  /**
   * Replace one filter type on the selected clip, or drop it when the value is
   * null. Filters are keyed by type, so setting a clip's grade never disturbs its
   * crop, and the order of unrelated filters is preserved.
   */
  function setClipFilter(type: 'lut' | 'color' | 'crop' | 'blur' | 'outline', next: api.ClipFilter | null) {
    if (!selectedClip) return
    const kept = (selectedClip.filters ?? []).filter((f) => f.type !== type)
    const filters = next ? [...kept, next] : kept
    patchSelectedClip({ filters: filters.length ? filters : undefined })
  }

  /** How much of the clip's LUT is mixed in, 0..100. */
  function clipStrengthOf(clip: Pick<api.EditorClip, 'filters'> | null): number {
    const f = clip?.filters?.find((x) => x.type === 'lut')
    return f && f.type === 'lut' ? (f.strength ?? 100) : 100
  }

  /** The clip's moved colour sliders, or null when none is. */
  function clipColorOf(clip: Pick<api.EditorClip, 'filters'> | null): ColorAdjust | null {
    const f = clip?.filters?.find((x) => x.type === 'color')
    return f && f.type === 'color' ? normalizeColor(f) : null
  }

  /** Whether anything grades this clip: a filter at more than 0, or a slider. */
  function hasGrade(clip: Pick<api.EditorClip, 'filters'> | null): boolean {
    return (Boolean(clipLutOf(clip)) && clipStrengthOf(clip) > 0) || Boolean(clipColorOf(clip))
  }

  /** A clip's whole grade as one comparable string: [lut, strength, sliders]. */
  function gradeKeyOf(clip: Pick<api.EditorClip, 'filters'> | null): string {
    const strength = clipStrengthOf(clip)
    return JSON.stringify([strength > 0 ? clipLutOf(clip) : null, strength, clipColorOf(clip)])
  }

  /** Replace the filter or the adjustments of the layer or clip being graded; null removes them. */
  function setGrade(type: 'lut' | 'color', next: api.ClipFilter | null) {
    if (gradeTrack === null) return setClipFilter(type, next)
    const { [gradeTrack]: grade = [], ...rest } = layerGrades
    const filters = [...grade.filter((f) => f.type !== type), ...(next ? [next] : [])]
    layerGrades = filters.length ? { ...rest, [gradeTrack]: filters } : rest
  }

  function setLutStrength(value: number) {
    const lut = clipLutOf(gradeTarget)
    if (lut) setGrade('lut', { type: 'lut', lut, ...(value < 100 ? { strength: value } : {}) })
  }

  function setClipColor(key: ColorKey, value: number) {
    const next = normalizeColor({ ...clipColorOf(gradeTarget), [key]: value })
    setGrade('color', next ? { type: 'color', ...next } : null)
  }

  /**
   * The selected clip's grade (or no grade) on every clip, layers included. It may
   * come from its layer; the layers' own grades go, as every clip now has this one.
   * Only the lut and color filters are touched: each clip keeps its own crop.
   * One edit, so one undo puts every clip's grade back.
   */
  function applyGradeToAll() {
    if (!selectedClip) return
    const grade = (gradedSelectedClip?.filters ?? []).filter(isGrade)
    layerGrades = {}
    clips = clips.map((c) => {
      const kept = (c.filters ?? []).filter((f) => f.type !== 'lut' && f.type !== 'color')
      const filters = [...kept, ...grade.map((f) => ({ ...f }))]
      return { ...c, filters: filters.length ? filters : undefined }
    })
  }
  const gradedSelectedClip = $derived(selectedClip ? withLayerGrade(selectedClip, layerGrades) : null)
  /** How many other clips a grade-to-all would change. */
  const gradeDiffers = $derived(
    selectedClip
      ? clips.filter((c) => gradeKeyOf(withLayerGrade(c, layerGrades)) !== gradeKeyOf(gradedSelectedClip)).length
      : 0,
  )

  // --- Transform and crop placement -------------------------------------------
  // Two tools over the picture in the preview, both acting on the selected clip:
  //
  //   Transform — where the clip sits in the output frame, how big it is and how
  //               far it is turned. Size and position are its layout (percent of
  //               the project band, the same numbers the render composites with);
  //               the turn is `rotate`, which the render draws with qtblend.
  //   Frame     — which part of the picture the output keeps: a ratio, and where
  //               the crop box sits inside the source. The ratio is staged in a
  //               draft and only applied on a confirm, because changing it rebakes
  //               the clip's framing; the draft is what the preview shows while it
  //               is open, so the placement is chosen on the real picture.

  /** Degrees the clip's picture is turned by, clockwise. 0 when it has none. */
  function clipRotateOf(clip: api.EditorClip | null): number {
    const r = Number(clip?.rotate)
    return Number.isFinite(r) ? r : 0
  }

  /** Where a clip's crop box sits, -1..1 per axis. Centred when it has no crop. */
  function cropOffsetOf(clip: api.EditorClip | null) {
    const c = clipCropOf(clip)
    return { x: clamp1(c?.offsetX ?? 0), y: clamp1(c?.offsetY ?? 0) }
  }

  /** A clip's size (percent of the band) and the centre of its box. */
  function clipTransformOf(clip: api.EditorClip) {
    const l = ensureClipLayout(clip)
    return {
      size: Math.round(l.width * 10) / 10,
      cx: Math.round((l.x + l.width / 2) * 10) / 10,
      cy: Math.round((l.y + l.height / 2) * 10) / 10,
      rotate: Math.round(clipRotateOf(clip) * 10) / 10,
    }
  }

  /**
   * Resize the clip about its own centre. Both axes take the same percentage,
   * which is of the band's width and height in turn, so the picture keeps its
   * shape — exactly what clipLayoutGeometry does in the render.
   */
  function setClipSize(clip: api.EditorClip, size: number) {
    const t = clipTransformOf(clip)
    const next = Math.max(5, Math.min(400, size))
    updateClipLayout(clip.id, { x: t.cx - next / 2, y: t.cy - next / 2, width: next, height: next })
  }

  /** Move the clip's centre, in percent of the band. */
  function setClipCentre(clip: api.EditorClip, cx: number, cy: number) {
    const l = ensureClipLayout(clip)
    updateClipLayout(clip.id, { x: cx - l.width / 2, y: cy - l.height / 2 })
  }

  function setClipRotate(clip: api.EditorClip, deg: number) {
    const r = Math.round(deg * 10) / 10
    patchClip(clip.id, { rotate: r === 0 ? undefined : r })
  }

  /** Turn the clip by a quarter, the one move a phone user wants most. */
  function nudgeClipRotate(clip: api.EditorClip, by: number) {
    let next = clipRotateOf(clip) + by
    // Keep it in -180..180, so the slider and the readout stay where the user put them.
    while (next > 180) next -= 360
    while (next <= -180) next += 360
    setClipRotate(clip, next)
  }

  /** Back to filling the band, unturned. */
  function resetClipTransform(clip: api.EditorClip) {
    patchClip(clip.id, { layout: undefined, rotate: undefined, zoom: undefined })
  }

  /** Duplicate the selection, dropped in right after it, and follow it. */
  function duplicateSelectedClip() {
    if (selectedClipIdx < 0) return
    const copy = { ...clips[selectedClipIdx], id: `clip-${Date.now()}-dup` }
    clips = [...clips.slice(0, selectedClipIdx + 1), copy, ...clips.slice(selectedClipIdx + 1)]
    selectedClipId = copy.id
  }

  // --- Text overlays ---
  // New overlays start where the playhead is, so a text lands on the moment you
  // paused at instead of at the top of the timeline. Near the end of the clip
  // the default 5s span is clamped, and if there is no room left it backs the
  // start off so the overlay is never zero-length.
  const NEW_OVERLAY_SECONDS = 5
  async function addTextOverlay() {
    const id = `text-${Date.now()}`
    const total = totalAssembledDuration
    const start = Math.min(assembledTime, Math.max(0, total - oneFrame()))
    const end = Math.min(start + NEW_OVERLAY_SECONDS, total)
    textOverlays = [
      ...textOverlays,
      { id, text: 'New text', inTime: start, outTime: end, pos: { ...api.TEXT_POS_DEFAULT } },
    ]
    editingTextId = id

    // Spanning the playhead, the overlay is on screen already — put the caret
    // straight into it so the placeholder can be typed over without a detour
    // through the list below.
    await tick()
    const el = document.querySelector<HTMLElement>(`[data-overlay-text="${id}"]`)
    if (el) startInlineEdit({ id } as api.TextOverlay, el)
  }

  // --- Dynamic subtitles ---
  // Bring the subtitles of the clips on the current timeline in as editable
  // text overlay layers. Each subtitle starts at its clip's assembled time plus
  // its offset inside the clip (the moment the clip was split onto the
  // timeline), so a line reads at exactly the same moment it was spoken. Once
  // added the overlays behave like any text overlay: drag to move, trim edges,
  // double-click to reword. Re-running only adds lines that aren't already a
  // dynamic subtitle overlay.
  async function addDynamicSubtitles() {
    // Make sure every main-track clip's SRT is cached so its subtitles show.
    const sources = [...new Set(clips.filter((c) => (c.track ?? 0) === 0 && !c.reference).map((c) => c.source))]
    const missing = sources.filter((s) => !srtCache[s])
    if (missing.length) {
      const results = await Promise.allSettled(missing.map((src) => api.getSrt(name, src)))
      missing.forEach((src, i) => {
        if (results[i].status === 'fulfilled') srtCache[src] = parseSrt(results[i].value.content)
      })
    }

    const existing = new Set(textOverlays.map((o) => o.id))
    const next: api.TextOverlay[] = []
    for (const sub of assembledSubs) {
      const id = `dynsub-${sub.clipId}|${sub.key}`
      if (existing.has(id)) continue
      next.push({
        id,
        text: sub.text,
        inTime: sub.startAssembled,
        outTime: sub.endAssembled,
        pos: { ...api.SUBTITLE_POS_DEFAULT },
      })
      existing.add(id)
    }
    if (next.length) {
      textOverlays = [...textOverlays, ...next]
      // Select the first added subtitle so the overlay controls strip
      // shows "Edit" just like clicking any text overlay on the timeline.
      editingTextId = next[0].id
    }
  }

  function removeOverlay(id: string) {
    textOverlays = textOverlays.filter((o) => o.id !== id)
    if (editingTextId === id) editingTextId = null
    if (inlineEditId === id) inlineEditId = null
    pendingRemoveTextId = null
  }
  function addTextTrack() {
    textTrackCount = Math.max(textTrackCount, ...textOverlays.map((o) => (o.track ?? 0) + 1)) + 1
  }
  function addVideoTrack() {
    videoTrackCount = Math.max(videoTrackCount, ...clips.map((c) => (c.track ?? 0) + 1)) + 1
  }

  // A new reference goes on a track of its own at the top, over the whole of the
  // track it shows, silent and small. Drag, trim and resize it from there.
  // Only a layer with clips of its own has anything to show; a reference can't
  // show another reference.
  const referenceTargets = $derived(
    videoTracks
      .map((track) => ({
        track,
        sources: [...new Set(clips.filter((c) => !c.reference && (c.track ?? 0) === track).map((c) => c.source))],
      }))
      .filter((t) => t.sources.length),
  )
  let pickingReference = $state(false)
  function addReferenceLayer(target: number) {
    pickingReference = false
    const placed = clips.filter((c) => !c.reference && (c.track ?? 0) === target)
    if (!placed.length) return
    const spans = placed.map((c) => {
      if (target === 0) {
        const start = clipOffset(clips.indexOf(c))
        return [start, start + clipLen(c)]
      }
      const start = c.assembledInTime ?? 0
      return [start, c.assembledOutTime ?? start + clipLen(c)]
    })
    const from = Math.min(...spans.map((s) => s[0]))
    const to = Math.max(...spans.map((s) => s[1]))
    const track = Math.max(videoTrackCount, ...clips.map((c) => (c.track ?? 0) + 1))
    videoTrackCount = track + 1
    const reference: api.EditorClip = {
      id: `ref-${Date.now()}`,
      source: '',
      inTime: 0,
      outTime: to - from,
      track,
      assembledInTime: from,
      assembledOutTime: to,
      reference: { track: target },
      layout: { x: 70, y: 5, width: 25, height: 25 },
      muted: true,
    }
    clips = [...clips, reference]
    selectedClipId = reference.id
  }

  function setReferenceTrack(clipId: string, track: number) {
    clips = clips.map((c) => (c.id === clipId ? { ...c, reference: { track } } : c))
  }

  // --- Layer order: a higher video layer draws over a lower one, in the preview
  // and the render alike. Swapping two layers swaps everything that names them
  // by number: their clips, whether their picture is hidden, and the references
  // that show them. The main track (V1) plays its clips in sequence while layers
  // are placed in time, so only layers (V2 and up) trade places.
  const swapTrack = (a: number, b: number) => (t: number) => (t === a ? b : t === b ? a : t)
  function swappedClips(a: number, b: number): api.EditorClip[] {
    const map = swapTrack(a, b)
    return clips.map((c) => {
      const track = c.track ?? 0
      const moved = track === a || track === b ? { ...c, track: map(track) } : c
      return moved.reference ? { ...moved, reference: { track: map(moved.reference.track) } } : moved
    })
  }
  /** Why layers a and b cannot trade places, or null when they can. */
  function layerSwapBlocked(a: number, b: number): string | null {
    if (a < 1 || b < 1 || a === b || !videoTracks.includes(a) || !videoTracks.includes(b)) return 'No layer there'
    // A reference has to sit above the layer it shows.
    if (swappedClips(a, b).some((c) => c.reference && c.reference.track >= (c.track ?? 0)))
      return 'A reference layer has to stay above the layer it shows'
    return null
  }
  function swapLayers(a: number, b: number) {
    if (layerSwapBlocked(a, b)) return
    clips = swappedClips(a, b)
    hiddenTracks = hiddenTracks.map(swapTrack(a, b))
    layerNames = mapVideoNames(swapTrack(a, b))
    layerGrades = mapLayerGrades(layerGrades, swapTrack(a, b))
  }

  // The layer the clip in hand sits on, and why it cannot trade places with the
  // layer above or below it. The tool rail reads these; they were a pair of
  // chevrons per row in the gutter before.
  const selectedClipTrack = $derived(selectedClip?.track ?? 0)
  const layerUpWhy = $derived(layerSwapBlocked(selectedClipTrack, selectedClipTrack + 1))
  const layerDownWhy = $derived(layerSwapBlocked(selectedClipTrack, selectedClipTrack - 1))

  function toggleTrackHidden(track: number) {
    hiddenTracks = hiddenTracks.includes(track) ? hiddenTracks.filter((t) => t !== track) : [...hiddenTracks, track]
  }
  // --- Layer names ---
  type LayerKind = 'video' | 'text' | 'shape'
  const LAYER_KIND = {
    video: { letter: 'V', title: 'Video layer' },
    text: { letter: 'T', title: 'Text layer' },
    shape: { letter: 'Shape ', title: 'Layer' },
  }
  const layerName = (kind: LayerKind, track: number) => layerNames[`${kind}:${track}`] ?? ''
  /** "V2", or "V2 Webcam" once it is named. */
  const layerLabel = (kind: LayerKind, track: number) =>
    `${LAYER_KIND[kind].letter}${track + 1}${layerName(kind, track) ? ` ${layerName(kind, track)}` : ''}`
  function setLayerName(kind: LayerKind, track: number, value: string) {
    const { [`${kind}:${track}`]: _, ...rest } = layerNames
    layerNames = value.trim() ? { ...rest, [`${kind}:${track}`]: value } : rest
  }
  /** The names, with the video layers renumbered: a name stays with its layer. */
  const mapVideoNames = (to: (track: number) => number) =>
    Object.fromEntries(
      Object.entries(layerNames).map(([k, v]) =>
        k.startsWith('video:') ? [`video:${to(Number(k.slice(6)))}`, v] : [k, v],
      ),
    )
  // A layer that is gone takes its name and grade with it, so a later one does not inherit them.
  $effect(() => {
    const count = { video: videoTracks.length, text: textTracks.length, shape: shapeTracks.length }
    const kept = Object.entries(layerNames).filter(([k]) => {
      const [kind, track] = k.split(':')
      return Number(track) < (count[kind as LayerKind] ?? 0)
    })
    if (kept.length !== Object.keys(layerNames).length) layerNames = Object.fromEntries(kept)
    if (Object.keys(layerGrades).some((t) => Number(t) >= count.video))
      layerGrades = mapLayerGrades(layerGrades, (t) => (t < count.video ? t : null))
  })
  /** The layer whose panel (name, layer tools) is open. */
  let layerPanel = $state<{ kind: LayerKind; track: number } | null>(null)

  // --- Cut out silences: every pause on a video layer, found from the word
  // timings of its subtitles, moves to a new layer directly above at the moment
  // it already had ($lib/silences). Needs a transcript of every source on it.
  let silenceTrack = $state<number | null>(null)
  let silenceLoading = $state(false)
  let silenceError = $state('')
  /** Pauses shorter than this stay, seconds. */
  let silenceMin = $state(0.6)
  const speechClips = (track: number) => clips.filter((c) => (c.track ?? 0) === track && !c.reference && !isStill(c))
  const silenceMissing = $derived(
    silenceTrack === null
      ? []
      : [...new Set(speechClips(silenceTrack).map((c) => c.source))].filter((s) => !srtCache[s]),
  )
  const silencePlan = $derived(
    silenceTrack === null || silenceLoading || silenceMissing.length
      ? null
      : cutSilences(clips, {
          track: silenceTrack,
          // Words heard again on S2 are speech too.
          wordsOf: (source, clip) => [
            ...(srtCache[source] ?? []),
            ...(clip.subtitleAdded ?? []).filter((a) => a.layer).map((a) => ({ startTime: a.start, endTime: a.end })),
          ],
          minPause: silenceMin,
          fps: editFps,
          layoutOf: mainClipBox,
          skip: isStill,
          stamp: Date.now(),
        }),
  )
  /**
   * The box a main-track clip's picture fills, as a layer's layout: its own (or the
   * whole frame), and with a crop the centred box of the crop's shape inside it. A
   * layer covers its box where the main track fits a crop inside the frame.
   */
  function mainClipBox(clip: api.EditorClip): api.ClipLayout {
    const box = clip.layout ?? FULL_LAYOUT
    const crop = clipCropOf(clip)
    // A container is full whatever the crop, and the layer keeps the clip's zoom.
    if (!crop || aspectParts.container) return { ...box }
    const sc = sourceCropFor(clip.source)
    const picture = (status?.mediaAspects?.[clip.source] ?? 0) * (sc ? sc.width / sc.height : 1)
    const aspect = crop.rect
      ? picture * (crop.rect.width / crop.rect.height)
      : crop.aspectRatio
        ? (ASPECT_RATIO[crop.aspectRatio] ?? 0)
        : 0
    const c = containLayout(aspect, 1, bandAspect)
    const at = (from: number, size: number, pct: number) => from + (size * pct) / 100
    return {
      ...box,
      x: at(box.x, box.width, c.x),
      y: at(box.y, box.height, c.y),
      width: (box.width * c.width) / 100,
      height: (box.height * c.height) / 100,
    }
  }
  /** Why the tool cannot run on this layer, or null. */
  const silenceBlocked = (track: number) =>
    isReferenceLayer(track)
      ? 'A reference follows another layer; cut that layer instead'
      : speechClips(track).length
        ? null
        : 'No video clips on this layer'
  async function openSilences(track: number) {
    if (silenceBlocked(track)) return
    layerPanel = null
    silenceError = ''
    silenceTrack = track
    // A clip added since the page opened has not had its transcript read yet.
    const unread = silenceMissing
    if (!unread.length) return
    silenceLoading = true
    const results = await Promise.allSettled(unread.map((src) => api.getSrt(name, src)))
    unread.forEach((src, i) => {
      const r = results[i]
      if (r.status === 'fulfilled') srtCache[src] = parseSrt(r.value.content)
    })
    silenceLoading = false
  }
  async function createSilenceSubtitles() {
    if (silenceTrack === null) return
    silenceError = ''
    const missing = new Set(silenceMissing)
    await transcribeClips(speechClips(silenceTrack).filter((c) => missing.has(c.source)))
    const left = [...missing].filter((s) => !srtCache[s])
    if (left.length) silenceError = retrySubsError || `No subtitles came back for ${left.join(', ')}.`
  }
  function applySilences() {
    const track = silenceTrack
    const plan = silencePlan
    if (track === null || !plan?.count || !plan.kept) return
    const up = (t: number) => (t > track ? t + 1 : t)
    const named = layerName('video', track)
    playingAssembled = false
    videoEl?.pause()
    syncBeds(false)
    clearTimelineSelection()
    videoTrackCount = videoTracks.length + 1
    clips = plan.clips
    hiddenTracks = hiddenTracks.flatMap((t) => (t === track ? [t, t + 1] : [up(t)]))
    layerNames = { ...mapVideoNames(up), [`video:${track + 1}`]: named ? `${named} silences` : 'Silences' }
    // The pauses keep the look of the layer they came from.
    const grade = layerGrades[track]
    layerGrades = { ...mapLayerGrades(layerGrades, up), ...(grade ? { [track + 1]: grade } : {}) }
    silenceTrack = null
    seekAssembled(assembledTime, { snap: false })
  }

  // --- Retry a part of the subtitles: pick a stretch of the timeline and have just
  // that heard again. The words land on a row of their own, S2, and stand in for S1's
  // there, in this edit only; deleting S2 brings S1 back. The transcript never changes.
  const PART_MAX = 120 // seconds of a source, as the server allows
  let retryPart = $state<{ from: number; to: number } | null>(null)
  let partBusy = $state(false)
  let partError = $state('')
  let partPlaying = $state(false)
  /** Which subtitle row's panel is open. */
  let subPanel = $state<number | null>(null)
  /** What of V1 plays in the part, as source seconds. */
  const partSources = $derived.by(() => {
    const p = retryPart
    if (!p) return []
    return clips.flatMap((c, i) => {
      if ((c.track ?? 0) !== 0 || isStill(c)) return []
      const off = clipOffset(i)
      const a = Math.max(p.from, off),
        b = Math.min(p.to, off + clipLen(c))
      return b - a < oneFrame()
        ? []
        : [{ source: c.source, start: c.inTime + (a - off) * speedOf(c), end: c.inTime + (b - off) * speedOf(c) }]
    })
  })
  const partBlocked = $derived(
    !partSources.length
      ? 'No V1 footage in this part'
      : partSources.some((x) => x.end - x.start > PART_MAX)
        ? `Pick ${PART_MAX / 60} minutes or less`
        : null,
  )
  function startRetryPart() {
    subPanel = null
    subtitlesOpen = false
    partError = ''
    clearTimelineSelection()
    // Four seconds round the needle to start from, inside the main track.
    const from = snapToFrame(Math.max(0, Math.min(assembledTime - 2, mainDuration - 4)))
    retryPart = { from, to: snapToFrame(Math.min(mainDuration, from + 4)) }
  }
  function endRetryPart() {
    if (partPlaying) stopPart()
    retryPart = null
  }
  function startPartDrag(e: PointerEvent, edge: 'from' | 'to' | 'body') {
    const p = retryPart
    if (!p || partBusy || e.button !== 0 || !totalAssembledDuration || !timelineContentW) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const { from, to } = p
    const pxPerSec = timelineContentW / totalAssembledDuration
    const least = Math.max(oneFrame(), 0.3)
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - startX) / pxPerSec
      if (edge === 'from') retryPart = { from: snapToFrame(Math.max(0, Math.min(to - least, from + d))), to }
      else if (edge === 'to')
        retryPart = { from, to: snapToFrame(Math.min(mainDuration, Math.max(from + least, to + d))) }
      else {
        const at = snapToFrame(Math.max(0, Math.min(mainDuration - (to - from), from + d)))
        retryPart = { from: at, to: at + (to - from) }
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  function stopPart() {
    partPlaying = false
    stopGapClock()
    videoEl?.pause()
    playingAssembled = false
    syncBeds(false)
  }
  function playPart() {
    if (!retryPart) return
    if (partPlaying) {
      stopPart()
      return
    }
    seekAssembled(retryPart.from)
    playFrom(retryPart.from)
    partPlaying = true
  }
  // The part plays to its end and no further. Pausing by any other means ends it too.
  $effect(() => {
    if (!partPlaying || !retryPart) return
    if (assembledTime >= retryPart.to) untrack(stopPart)
    else if (!playingAssembled && pendingSeek === null) partPlaying = false
  })
  async function runRetryPart() {
    if (!retryPart || partBusy || partBlocked) return
    if (partPlaying) stopPart()
    partBusy = true
    partError = ''
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    try {
      let heard = 0
      for (const { source, start, end } of partSources.map((x) => ({ ...x }))) {
        const { words } = await api.subtitlePart(name, source, start, end)
        if (!words.length) continue
        heard += words.length
        const stamp = Date.now()
        const added = words.map((w, i) => ({
          id: `r${stamp}-${i}`,
          start: r3(w.start),
          end: r3(w.end),
          text: w.text,
          layer: 1,
        }))
        const inside = (a: { start: number; end: number }) =>
          (a.start + a.end) / 2 >= start && (a.start + a.end) / 2 < end
        // By source, not by clip: the timeline may have been cut while this ran.
        clips = clips.map((c) =>
          (c.track ?? 0) !== 0 || c.reference || c.source !== source || c.inTime >= end || c.outTime <= start
            ? c
            : {
                ...c,
                subtitleRetries: [...(c.subtitleRetries ?? []), { start: r3(start), end: r3(end) }],
                // Hearing a part a second time replaces what the first gave.
                subtitleAdded: [...(c.subtitleAdded ?? []).filter((a) => !(a.layer && inside(a))), ...added],
              },
        )
      }
      if (heard) {
        retryPart = null
        showSubtitles = true
      } else partError = 'No words were heard in this part. Try a shorter one that starts just before the missing word.'
    } catch (e: any) {
      partError = e?.message ?? 'Could not transcribe this part'
    } finally {
      partBusy = false
    }
  }
  let pendingRemoveS2 = $state(false)
  function removeS2() {
    pendingRemoveS2 = false
    clearTimelineSelection()
    clips = clips.map((c) => {
      if (!c.subtitleRetries && !c.subtitleAdded?.some((a) => a.layer)) return c
      const gone = new Set((c.subtitleAdded ?? []).filter((a) => a.layer).map((a) => a.id))
      const keep = <T>(r: Record<string, T> | undefined) => {
        const left = Object.entries(r ?? {}).filter(([k]) => !gone.has(k))
        return left.length ? Object.fromEntries(left) : undefined
      }
      const { subtitleRetries: _, ...rest } = c
      const added = (c.subtitleAdded ?? []).filter((a) => !a.layer)
      return {
        ...rest,
        subtitleAdded: added.length ? added : undefined,
        subtitleShifts: keep(c.subtitleShifts),
        subtitleEdits: keep(c.subtitleEdits),
      }
    })
  }

  // --- The transcript as raw .srt ($lib/SrtEditor): spelling, find and replace. It is
  // the source's file, so every edit using the source gets it; this edit's own words
  // (S2, reworded lines) get the same "replace all".
  let srtEditing = $state<{ source: string; at: number | null } | null>(null)
  let srtDirty = $state(false)
  let srtAskLeave = $state(false)
  const srtSources = $derived([
    ...new Set(track0Clips.filter((c) => !c.reference && !isStill(c) && srtCache[c.source]).map((c) => c.source)),
  ])
  function openSrt() {
    subPanel = null
    subtitlesOpen = false
    const here = resolvedMainClip
    const source = here && srtSources.includes(here.clip.source) ? here.clip.source : srtSources[0]
    if (!source) return
    srtDirty = false
    srtAskLeave = false
    srtEditing = { source, at: here?.clip.source === source ? here.sourceTime : null }
  }
  function closeSrt() {
    if (srtDirty) {
      srtAskLeave = true
      return
    }
    srtEditing = null
  }
  function srtSaved(source: string, { content, before, after, replaced }: SrtSaved) {
    srtCache[source] = parseSrt(content)
    const moved = movedKeys(before, after)
    if (!moved.size && !replaced.length) return
    const rekey = <T>(r: Record<string, T> | undefined) =>
      r && moved.size ? Object.fromEntries(Object.entries(r).map(([k, v]) => [moved.get(k) ?? k, v])) : r
    const fix = (t: string) => replaced.reduce((line, x) => replaceText(line, x.find, x.text, x.opts), t)
    clips = clips.map((c) => {
      if (c.source !== source || !(c.subtitleShifts || c.subtitleEdits || c.subtitleAdded)) return c
      const edits = rekey(c.subtitleEdits)
      return {
        ...c,
        subtitleShifts: rekey(c.subtitleShifts),
        subtitleEdits:
          edits &&
          Object.fromEntries(
            Object.entries(edits).map(([k, v]) => [k, v.text === undefined ? v : { ...v, text: fix(v.text) }]),
          ),
        subtitleAdded: c.subtitleAdded?.map((a) => ({ ...a, text: fix(a.text) })),
      }
    })
  }

  // --- Remove all gaps on a layer ($lib/gaps). Only that layer's clips move.
  const gapsBlocked = (track: number) =>
    isReferenceLayer(track)
      ? 'A reference follows another layer; close that layer instead'
      : closeGaps(clips, track) === clips
        ? 'No gaps on this layer'
        : null
  /** A whole layer changed under the preview: stop, and show the frame at the needle again. */
  function setLayers(next: api.EditorClip[]) {
    layerPanel = null
    playingAssembled = false
    videoEl?.pause()
    syncBeds(false)
    clearTimelineSelection()
    clips = next
  }
  function removeAllGaps(track: number) {
    if (gapsBlocked(track)) return
    setLayers(closeGaps(clips, track))
    seekAssembled(assembledTime)
  }

  // --- Delete a layer. The ones above come down one, with their names and hidden
  // state. V1 is always there, so it is emptied instead.
  let pendingRemoveLayer = $state<{ kind: LayerKind; track: number } | null>(null)
  const layerItems = (kind: LayerKind, track: number) =>
    kind === 'video'
      ? clips.filter((c) => (c.track ?? 0) === track).length
      : kind === 'text'
        ? textOverlays.filter((o) => (o.track ?? 0) === track).length
        : shapes.filter((x) => (x.track ?? 0) === track).length
  const layerShownBy = (kind: LayerKind, track: number) =>
    kind === 'video' ? clips.filter((c) => c.reference?.track === track).length : 0
  /** V1 with nothing on it, or the last empty text row: nothing to delete. */
  const layerUndeletable = (kind: LayerKind, track: number) =>
    !layerItems(kind, track) && ((kind === 'video' && track === 0) || (kind === 'text' && textTracks.length === 1))
  function confirmRemoveLayer(kind: LayerKind, track: number) {
    layerPanel = null
    if (!layerItems(kind, track)) {
      removeLayer(kind, track)
      return
    }
    askDelete(
      () => (pendingRemoveLayer = { kind, track }),
      () => removeLayer(kind, track),
    )
  }
  function removeLayer(kind: LayerKind, track: number) {
    pendingRemoveLayer = null
    const stays = kind === 'video' && track === 0
    const to = kind === 'video' ? trackWithout(track) : (t: number) => (t === track ? null : t > track ? t - 1 : t)
    const names: Record<string, string> = {}
    for (const [k, v] of Object.entries(layerNames)) {
      const [of, t] = k.split(':')
      const at = of === kind ? to(Number(t)) : Number(t)
      if (at !== null) names[`${of}:${at}`] = v
    }
    if (kind === 'video') {
      setLayers(deleteVideoLayer(clips, track))
      hiddenTracks = hiddenTracks.map(to).filter((t) => t !== null)
      layerGrades = mapLayerGrades(layerGrades, to)
      if (!stays) videoTrackCount = Math.max(1, videoTrackCount - 1)
    } else {
      clearTimelineSelection()
      const drop = <T extends { track?: number }>(list: T[]) =>
        list.flatMap((x) => {
          const at = to(x.track ?? 0)
          return at === null ? [] : [at === (x.track ?? 0) ? x : { ...x, track: at }]
        })
      if (kind === 'text') {
        textOverlays = drop(textOverlays)
        textTrackCount = Math.max(1, textTrackCount - 1)
      } else shapes = drop(shapes)
    }
    layerNames = names
    seekAssembled(assembledTime)
  }

  const RESIZE_HANDLES: ('nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w')[] = [
    'nw',
    'ne',
    'sw',
    'se',
    'n',
    's',
    'e',
    'w',
  ]

  const FULL_LAYOUT: api.ClipLayout = { x: 0, y: 0, width: 100, height: 100 }

  function defaultClipLayoutForTrack(track: number): api.ClipLayout {
    if (track === 0) return { ...FULL_LAYOUT }
    if (track === 1) return { x: 50, y: 0, width: 50, height: 100 }
    if (track === 2) return { x: 0, y: 0, width: 50, height: 100 }
    return { x: 25, y: 25, width: 50, height: 50 }
  }

  const isReferenceLayer = (track: number) => clips.some((c) => c.reference && (c.track ?? 0) === track)

  /** The layers a clip can go to: videos and references keep to layers of their own. */
  function layersFor(clip: api.EditorClip): number[] {
    if (!clip.reference) return videoTracks.filter((t) => !isReferenceLayer(t))
    return videoTracks.filter(
      (t) => t > clip.reference!.track && !clips.some((c) => !c.reference && (c.track ?? 0) === t),
    )
  }

  let layerMoveMsg = $state('')
  let layerMoveTimer: ReturnType<typeof setTimeout> | null = null
  function refuseLayerMove(message: string) {
    layerMoveMsg = message
    if (layerMoveTimer) clearTimeout(layerMoveTimer)
    layerMoveTimer = setTimeout(() => (layerMoveMsg = ''), 4000)
  }

  /**
   * Move a video to another layer, at the same moment on the timeline. Nothing
   * else moves: the main track's clips run one after another, so a clip leaving
   * it leaves a gap, and one joining it takes its place in the order out of the
   * gaps around it. Dropped onto another clip on a layer it moves up to the next
   * free one, as any drop does. The main track's clips cannot overlap, so a move
   * there that would is refused.
   */
  function moveClipToLayer(clipId: string, track: number): boolean {
    const idx = clips.findIndex((c) => c.id === clipId)
    const clip = clips[idx]
    if (!clip || clip.reference || (clip.track ?? 0) === track) return false
    if (isReferenceLayer(track)) {
      refuseLayerMove(`V${track + 1} holds a reference, so videos can't go on it.`)
      return false
    }
    const r3 = (t: number) => Math.round(t * 1000) / 1000
    const start = clipOffset(idx)
    const end = start + clipLen(clip)
    if (track === 0) {
      const main = clips
        .map((c, i) => ({ c, a: clipOffset(i), b: clipOffset(i) + clipLen(c) }))
        .filter(({ c }) => (c.track ?? 0) === 0)
      if (main.some((m) => m.a < end - 1e-3 && start < m.b - 1e-3)) {
        refuseLayerMove('V1 already has a clip there. Make room, or move it to a time V1 is empty.')
        return false
      }
      const next = main.find((m) => m.a >= end - 1e-3)
      const before = Math.max(0, ...main.filter((m) => m.b <= start + 1e-3).map((m) => m.b))
      const { assembledInTime: _, assembledOutTime: __, layout: ___, ...rest } = clip
      const gap = r3(start - before)
      const placed: api.EditorClip = gap > 0 ? { ...rest, track: 0, gapBefore: gap } : { ...rest, track: 0 }
      const others = clips
        .filter((c) => c !== clip)
        .map((c) => {
          if (c !== next?.c) return c
          const { gapBefore: _g, ...after } = c
          const left = r3(next.a - end)
          return left > 0 ? { ...after, gapBefore: left } : after
        })
      const at = next ? others.findIndex((c) => c.id === next.c.id) : others.length
      clips = [...others.slice(0, at), placed, ...others.slice(at)]
    } else if ((clip.track ?? 0) === 0) {
      const nextIdx = nextMainClipIdx(idx)
      const nextId = nextIdx >= 0 ? clips[nextIdx].id : null
      const span = mainSpan(clip)
      clips = clips.map((c) => {
        if (c.id === nextId) return { ...c, gapBefore: (c.gapBefore ?? 0) + span }
        if (c.id !== clipId) return c
        const { gapBefore: _, ...rest } = c
        return {
          ...rest,
          track,
          assembledInTime: start,
          assembledOutTime: end,
          layout: c.layout ?? defaultClipLayoutForTrack(track),
        }
      })
    } else {
      clips = clips.map((c) => (c.id === clipId ? { ...c, track } : c))
    }
    settleTracks([`clip:${clipId}`])
    // The preview tracks which main clip it is on, by its place in the list.
    seekAssembled(assembledTime, { snap: false })
    return true
  }

  function setClipTrack(clipId: string, track: number) {
    const clip = clips.find((c) => c.id === clipId)
    if (clip?.reference) clips = clips.map((c) => (c.id === clipId ? { ...c, track } : c))
    else moveClipToLayer(clipId, track)
  }
  function setOverlayTrack(overlayId: string, track: number) {
    textOverlays = textOverlays.map((o) => (o.id === overlayId ? { ...o, track } : o))
  }
  let pendingRemoveTextId = $state<string | null>(null)

  // --- Text overlay actions -------------------------------------------------
  // Case conversion is per overlay and reversible through undo, so it rewrites
  // the text rather than carrying a style flag the renderer would have to know
  // about. Sentence case restarts after . ! and ? so a two-line caption reads
  // the way it was typed.
  type TextCase = 'upper' | 'lower' | 'sentence' | 'title'

  function applyCase(text: string, mode: TextCase): string {
    switch (mode) {
      case 'upper':
        return text.toUpperCase()
      case 'lower':
        return text.toLowerCase()
      // An apostrophe is a boundary only at the front of a word, never inside
      // one, or "don't" comes back as "Don'T". Same for a leading quote.
      case 'title':
        return text
          .toLowerCase()
          .replace(/(^|[\s"([\-])(['"]*)(\p{L})/gu, (_m, pre, q, ch) => pre + q + ch.toUpperCase())
      case 'sentence':
        return text
          .toLowerCase()
          .replace(/(^|[.!?]\s+|\n\s*)(['"]*)(\p{L})/gu, (_m, pre, q, ch) => pre + q + ch.toUpperCase())
    }
  }

  function setOverlayCase(mode: TextCase) {
    if (selectedSub) {
      setSubCase(mode)
      return
    }
    if (!primaryText) return
    textOverlays = textOverlays.map((o) => (textTargets.has(o.id) ? { ...o, text: applyCase(o.text, mode) } : o))
    caseMenuOpen = false
  }

  let caseMenuOpen = $state(false)

  /** Whether the needle sits inside the selected overlay, with room either side. */
  const overlaySplitDisabledReason = $derived.by(() => {
    const o = selectedOverlay
    if (!o) return 'No text selected'
    if (assembledTime < o.inTime + oneFrame() - 1e-6 || assembledTime > o.outTime - oneFrame() + 1e-6)
      return 'Needle is outside this text'
    return null
  })

  /** Cut the selected overlay in two at the needle, keeping the same words. */
  function splitOverlay() {
    const o = selectedOverlay
    if (!o || overlaySplitDisabledReason) return
    const at = assembledTime
    const before = { ...o, id: `text-${Date.now()}-a`, outTime: at }
    const after = { ...o, id: `text-${Date.now()}-b`, inTime: at }
    const idx = textOverlays.findIndex((x) => x.id === o.id)
    textOverlays = [...textOverlays.slice(0, idx), before, after, ...textOverlays.slice(idx + 1)]
    editingTextId = before.id
  }

  // Assign each text overlay to a non-overlapping row (lane) for the timeline track.
  // Returns a Map from overlay id -> row index (0-based).
  const overlayRowMap = $derived.by(() => {
    const map = new Map<string, number>()
    const rowEnds: number[] = [] // tracks the latest outTime used in each row
    for (const o of textOverlays) {
      const { inTime, outTime } = overlayGhostTimes(o)
      let row = rowEnds.findIndex((end) => end <= inTime)
      if (row === -1) row = rowEnds.length
      rowEnds[row] = outTime
      map.set(o.id, row)
    }
    return map
  })
  const overlayRowCount = $derived(Math.max(1, ...Array.from(overlayRowMap.values()).map((r) => r + 1)))

  // Text overlay preview style from subtitleStyle
  const overlayPreviewStyle = $derived.by(() => {
    const s = subtitleStyle
    const parts: string[] = []
    if (s?.fontFamily) parts.push(`font-family: ${s.fontFamily}`)
    parts.push(`color: ${s?.color ?? '#ffffff'}`)
    parts.push(`text-align: ${s?.halign === 'left' ? 'left' : s?.halign === 'right' ? 'right' : 'center'}`)
    parts.push('text-shadow: 0 1px 6px #000, 0 0 12px #000')
    parts.push('background: rgba(0,0,0,0.35)')
    parts.push('padding: 4px 10px')
    parts.push('border-radius: 4px')
    return parts.join('; ')
  })

  // --- Keyboard shortcuts ---
  function onKeyDown(e: KeyboardEvent) {
    // The blur dialog handles its own keys; space and arrows are not for the timeline behind it.
    if (trackClipId) return
    if (e.key === 'Escape' && (syncPick || syncPlan)) {
      e.preventDefault()
      syncPick = null
      syncPlan = null
      return
    }
    if (e.key === 'Escape' && previewModal) {
      e.preventDefault()
      closePreview()
      return
    }
    if (e.key === 'Escape' && dragClipIdx !== null) {
      e.preventDefault()
      reorderCancelled = true
      return
    }
    if (e.key === 'Escape' && (trimDrag || overlayDrag || draggingAssembled)) {
      e.preventDefault()
      cancelAllDrags()
      return
    }
    if (e.key === 'Escape' && gapMenu) {
      e.preventDefault()
      gapMenu = null
      return
    }
    if (e.key === 'Escape' && multiSel.length) {
      e.preventDefault()
      multiSel = []
      return
    }
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return
    if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault()
      e.shiftKey ? redo() : undo()
      return
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'y' || e.key === 'Y')) {
      e.preventDefault()
      redo()
      return
    }
    if (!previewModal && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      stepFrames((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1))
      return
    }
    if (e.key === ' ') {
      e.preventDefault()
      if (previewModal) {
        previewEl ? (previewPaused ? previewEl.play() : previewEl.pause()) : null
      } else togglePlayAssembled()
    }
    if (previewModal) {
      if (e.key === 'i' || e.key === 'I') {
        e.preventDefault()
        markIn()
      }
      if (e.key === 'o' || e.key === 'O') {
        e.preventDefault()
        markOut()
      }
      if (e.key === 'Enter' && (inPoint !== null || outPoint !== null)) {
        e.preventDefault()
        addMarkedClip()
      }
    }
  }

  // --- Audio clips ---
  let audioUploadPending = $state(false)

  async function handleTimelineDrop(e: DragEvent) {
    e.preventDefault()
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => /\.(mp3|wav|aac|m4a|ogg)$/i.test(f.name))
    if (!files.length || !totalAssembledDuration || !assembledEl) return
    const rect = assembledEl.getBoundingClientRect()
    const dropPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const dropTime = dropPct * totalAssembledDuration
    audioUploadPending = true
    try {
      for (const file of files) {
        const result = await api.uploadProjectAudio(name, file)
        audioClips = [
          ...audioClips,
          {
            id: `audio-${Date.now()}`,
            filename: result.filename,
            startTime: dropTime,
            duration: result.duration,
            volume: 1,
          },
        ]
      }
    } catch (err) {
      console.error('Audio upload failed:', err)
    }
    audioUploadPending = false
  }

  // Delete on a box/shift selection: clips, text and music in the group go in one
  // step, after one confirmation. Subtitle lines in the group are left alone.
  let pendingRemoveMulti = $state(false)
  let subtitlesOpen = $state(false)
  const multiDeletable = $derived(multiSel.filter((k) => /^(clip|text|audio):/.test(k)))
  function removeMulti() {
    for (const k of multiDeletable) {
      const id = k.slice(k.indexOf(':') + 1)
      if (k.startsWith('clip:')) removeClip(id)
      else if (k.startsWith('text:')) removeOverlay(id)
      else removeAudioClip(id)
    }
    multiSel = []
    pendingRemoveMulti = false
  }

  function removeAudioClip(id: string) {
    audioClips = audioClips.filter((a) => a.id !== id)
  }

  // --- Audio drag handles ---
  let audioDrag = $state<{
    id: string
    handle: 'left' | 'right' | 'body'
    startX: number
    startStart: number
    startDuration: number
  } | null>(null)
  let audioDeltaPx = $state(0)

  function audioMouseDown(e: PointerEvent, ac: api.AudioClip, handle: 'left' | 'right' | 'body') {
    audioDrag = { id: ac.id, handle, startX: e.clientX, startStart: ac.startTime, startDuration: ac.duration }
    audioDeltaPx = 0
    e.preventDefault()
    e.stopPropagation()
  }

  function audioGhostLeft(ac: api.AudioClip): string {
    if (!totalAssembledDuration) return '0%'
    if (audioDrag?.id !== ac.id) return `${(ac.startTime / totalAssembledDuration) * 100}%`
    const dTime = pxToTime(audioDeltaPx)
    const { handle, startStart, startDuration } = audioDrag
    if (handle === 'left')
      return `${(Math.min(startStart + dTime, startStart + startDuration - oneFrame()) / totalAssembledDuration) * 100}%`
    if (handle === 'body')
      return `${(Math.min(startStart + dTime, totalAssembledDuration - startDuration) / totalAssembledDuration) * 100}%`
    return `${(ac.startTime / totalAssembledDuration) * 100}%`
  }

  function audioGhostWidth(ac: api.AudioClip): string {
    if (!totalAssembledDuration) return '10%'
    if (audioDrag?.id !== ac.id) return `${(ac.duration / totalAssembledDuration) * 100}%`
    const dTime = pxToTime(audioDeltaPx)
    const { handle, startStart, startDuration } = audioDrag
    if (handle === 'left') {
      const newStart = Math.min(startStart + dTime, startStart + startDuration - oneFrame())
      return `${((startDuration - (newStart - startStart)) / totalAssembledDuration) * 100}%`
    }
    if (handle === 'right') {
      const newDur = Math.max(oneFrame(), startDuration + dTime)
      return `${(newDur / totalAssembledDuration) * 100}%`
    }
    return `${(ac.duration / totalAssembledDuration) * 100}%`
  }

  // --- Timeline zoom (widens tracks horizontally; % positions scale with it) ---
  // 1x = whole project fits the viewport. Zooming keeps the time under the
  // gesture anchored, and the overflow container handles panning.
  let timelineZoom = $state(1)
  let timelineScrollEl = $state<HTMLDivElement | null>(null)
  const ZOOM_MIN = 1

  // Zoom keeps the needle where it is. With a centre-pinned playhead the time
  // under the middle of the screen is the only anchor that matters, so the
  // gesture's own x position is not used.
  function zoomAt(factor: number, _anchorX: number) {
    const prev = timelineZoom
    const next = Math.max(ZOOM_MIN, Math.min(zoomMax, prev * factor))
    if (next === prev) return
    timelineZoom = next
    requestAnimationFrame(() => scrollToTime(assembledTime))
  }

  const zoomCenter = (factor: number) => zoomAt(factor, (timelineScrollEl?.clientWidth ?? 0) / 2)
  const zoomIn = () => zoomCenter(1.5)
  const zoomOut = () => zoomCenter(1 / 1.5)
  function resetZoom() {
    timelineZoom = 1
    scrollToTime(assembledTime)
  }

  // --- Centre-pinned playhead ---------------------------------------------
  // The needle is a fixed line down the middle of the viewport and the strip
  // slides under it, which is the gesture the operator already has in Edits.
  // Half a viewport of empty space on each end is what lets the first and last
  // frame reach the middle, so the strip scrolls past both ends rather than
  // stopping with the needle stranded at an edge.
  let timelineViewportW = $state(0)

  $effect(() => {
    const el = timelineScrollEl
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => (timelineViewportW = el.clientWidth))
    ro.observe(el)
    timelineViewportW = el.clientWidth
    return () => ro.disconnect()
  })

  /** Width of the tracks themselves, spacers excluded. */
  const timelineContentW = $derived(timelineViewportW * timelineZoom)

  // Deep enough that one frame is FRAME_PX wide, however long the edit is.
  const FRAME_PX = 48
  const zoomMax = $derived(Math.max(8, (FRAME_PX * editFps * totalAssembledDuration) / Math.max(1, timelineViewportW)))

  // --- Subtitle tiles ---
  // A word-level transcript has lines a quarter second long: zoomed out, a
  // tile each would be a sliver, too thin to read or grab. Lines that would
  // draw narrower than SUB_TILE_PX join their neighbours in one tile until
  // zooming in gives them room; a pause wider than SUB_GAP_PX always starts
  // a new tile, so a tile is a phrase. The selected line is always a tile of
  // its own, so its handles are there to trim it.
  const SUB_TILE_PX = 36
  const SUB_GAP_PX = 6
  interface SubTile {
    lines: AssembledSub[]
    start: number
    end: number
    alone: boolean
  }
  /** The subtitle rows, top first: S2 (parts heard again) over S1. */
  const subRows = $derived(allSubs.some((x) => x.layer) ? [1, 0] : allSubs.length || retryPart ? [0] : [])
  const subTiles = $derived([0, 1].map((layer) => tilesOf(assembledSubs.filter((x) => x.layer === layer))))
  function tilesOf(list: AssembledSub[]): SubTile[] {
    const pxPerSec = totalAssembledDuration ? timelineContentW / totalAssembledDuration : 0
    const tiles: SubTile[] = []
    let cur: SubTile | null = null
    for (const sub of [...list].sort((a, b) => a.startAssembled - b.startAssembled)) {
      const alone = sub.id === selectedSubId || sub.id === inlineSubId
      if (
        cur &&
        !alone &&
        !cur.alone &&
        (sub.startAssembled - cur.end) * pxPerSec <= SUB_GAP_PX &&
        (cur.end - cur.start) * pxPerSec < SUB_TILE_PX
      ) {
        cur.lines.push(sub)
        cur.end = Math.max(cur.end, sub.endAssembled)
        continue
      }
      cur = { lines: [sub], start: sub.startAssembled, end: sub.endAssembled, alone }
      tiles.push(cur)
    }
    return tiles
  }

  /** Tap on a tile of several lines: select them all, as a group. */
  function selectSubTile(tile: SubTile) {
    clearTimelineSelection()
    multiSel = tile.lines.map((l) => `sub:${l.id}`)
  }

  /** Double tap on a tile of several lines: zoom in until they come apart. */
  function openSubTile(tile: SubTile) {
    const pxPerSec = totalAssembledDuration ? timelineContentW / totalAssembledDuration : 0
    const shortest = Math.min(...tile.lines.map((l) => l.endAssembled - l.startAssembled))
    if (!pxPerSec || !shortest) return
    seekAssembled((tile.start + tile.end) / 2)
    zoomCenter((SUB_TILE_PX * 1.2) / (shortest * pxPerSec))
  }

  // Scroll drives time and time drives scroll. Telling the two apart by a timer
  // does not work: the scroll event for a programmatic write can land a frame
  // or more later, and during playback that echo would read as the operator
  // grabbing the strip and pause on every frame. So the last written position
  // is remembered instead, and a scroll that matches it is the echo.
  let lastWrittenScrollLeft = -1
  // Where the strip is scrolled to, so the ruler draws only the ticks in view.
  let timelineScrollLeft = $state(0)

  function scrollToTime(t: number) {
    const el = timelineScrollEl
    if (!el || !totalAssembledDuration || !timelineContentW) return
    const target = (t / totalAssembledDuration) * timelineContentW + negPx
    if (Math.abs(el.scrollLeft - target) < 0.5) return
    lastWrittenScrollLeft = target
    el.scrollLeft = target
    timelineScrollLeft = target
  }

  function onTimelineScroll() {
    const el = timelineScrollEl
    if (!el || !totalAssembledDuration || !timelineContentW) return
    if (Math.abs(el.scrollLeft - lastWrittenScrollLeft) < 1.5) return
    // Past that, the strip moved because a hand moved it, so playback yields.
    if (playingAssembled) {
      stopGapClock()
      videoEl?.pause()
      playingAssembled = false
    }
    const t = ((el.scrollLeft - negPx) / timelineContentW) * totalAssembledDuration
    lastWrittenScrollLeft = el.scrollLeft
    timelineScrollLeft = el.scrollLeft
    seekAssembled(Math.min(totalAssembledDuration, t), { snap: false })
  }

  // Once a scroll comes to rest the needle settles on the frame under it.
  $effect(() => {
    const el = timelineScrollEl
    if (!el) return
    const settle = () => {
      if (!playingAssembled && !draggingAssembled) seekAssembled(assembledTime)
    }
    el.addEventListener('scrollend', settle)
    return () => el.removeEventListener('scrollend', settle)
  })

  // --- Dragging the needle (its head, or anywhere on the ruler) ---
  // The needle follows the pointer frame by frame and the preview seeks to it;
  // on release the strip scrolls that frame back under the centre pin. A press
  // on the ruler first puts the needle on the frame under the pointer.
  let headDragPx = $state<number | null>(null)
  function startScrub(e: PointerEvent, pressAt: number | null = null) {
    if (!totalAssembledDuration || !timelineContentW) return
    e.preventDefault()
    e.stopPropagation()
    if (playingAssembled) {
      stopGapClock()
      videoEl?.pause()
      playingAssembled = false
      syncBeds(false)
    }
    draggingAssembled = true
    const startX = e.clientX
    const startTime = assembledTime
    const pxPerSec = timelineContentW / totalAssembledDuration
    const half = timelineViewportW / 2
    const origin = pressAt ?? startTime
    const to = (clientX: number) => {
      const dx = Math.max(-half, Math.min(half, (origin - startTime) * pxPerSec + clientX - startX))
      const t = snapToFrame(Math.max(Math.min(0, autoIn), Math.min(totalAssembledDuration, startTime + dx / pxPerSec)))
      headDragPx = (t - startTime) * pxPerSec
      seekAssembled(t)
    }
    to(startX)
    const move = (ev: PointerEvent) => to(ev.clientX)
    const up = () => {
      headDragPx = null
      draggingAssembled = false
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const startHeadDrag = (e: PointerEvent) => startScrub(e)
  /** A press on the ruler: the time under the pointer, from the ruler's own box. */
  function startRulerScrub(e: PointerEvent) {
    if (e.button !== 0 || !totalAssembledDuration) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    startScrub(e, ((e.clientX - r.left) / r.width) * totalAssembledDuration)
  }

  // Follow the needle while it plays, and after a seek from anywhere else.
  // It moves a whole frame at a time, the frame on screen, never to the time
  // between two. While playing, each step eases over a short glide so a frame
  // wide enough to see still reads as motion, not a jump.
  let glideRaf = 0
  function glideTo(target: number, ms: number) {
    const el = timelineScrollEl
    if (!el) return
    cancelAnimationFrame(glideRaf)
    const from = el.scrollLeft
    if (Math.abs(target - from) < 0.5 || ms <= 0) {
      scrollToTime(shownFrame / editFps)
      return
    }
    const t0 = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms)
      const x = from + (target - from) * (1 - (1 - k) ** 3)
      lastWrittenScrollLeft = x
      el.scrollLeft = x
      timelineScrollLeft = x
      if (k < 1) glideRaf = requestAnimationFrame(step)
    }
    glideRaf = requestAnimationFrame(step)
  }
  $effect(() => {
    const f = shownFrame
    void timelineContentW
    void negPx
    if (draggingAssembled || trimDrag) return
    const t = f / editFps
    if (!playingAssembled || !totalAssembledDuration) {
      cancelAnimationFrame(glideRaf)
      scrollToTime(t)
      return
    }
    glideTo((t / totalAssembledDuration) * timelineContentW + negPx, Math.min(60, 700 / editFps))
  })

  // --- Time ruler -----------------------------------------------------------
  // One label per tick, at whatever spacing keeps them ~64px apart at the
  // current zoom: minutes far out, single frames all the way in. Steps are
  // counted in frames so they land exactly on frames. Only the ticks in view
  // (and a screen either side) are drawn; at frame level a long edit has tens
  // of thousands.
  // --- Render range: In and Out. The render covers In to Out; by default In is the
  // earliest start (0, or earlier when an overlay hangs before 0:00) and Out the
  // end of the timeline, and both follow as items are added. Dragging one pins it;
  // dropping it back on its automatic place makes it follow again.
  const autoIn = $derived(
    Math.min(
      0,
      ...clips.filter((c) => (c.track ?? 0) > 0 && !c.reference).map((c) => c.assembledInTime ?? 0),
      ...textOverlays.map((o) => o.inTime),
      ...shapes.map((x) => x.inTime),
      ...audioClips.map((a) => a.startTime),
    ),
  )
  const effIn = $derived(renderIn ?? autoIn)
  // The strip scrolls into the time before 0:00: the left spacer is half a viewport
  // (so 0:00 can reach the centre) plus the earliest overhang. It is held while an
  // item is being dragged, so the strip does not reflow under the pointer.
  let negHold = $state(0)
  const padSec = $derived(timelineHold ? negHold : -autoIn)
  const negPx = $derived(totalAssembledDuration ? (padSec * timelineContentW) / totalAssembledDuration : 0)
  const leftPadPx = $derived(timelineViewportW / 2 + negPx)
  const effOut = $derived(renderOut === null ? totalAssembledDuration : Math.min(renderOut, totalAssembledDuration))
  /** What the timeline says between In and Out, as an .srt; empty when nothing is said. */
  const exportedSrt = $derived(subPanel === null ? '' : timelineSrt(assembledSubs, effIn, effOut))
  function exportSrt() {
    const url = URL.createObjectURL(new Blob([exportedSrt], { type: 'application/x-subrip' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${editSavedName || name}.srt`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    subPanel = null
  }
  const rangeCustom = $derived(renderIn !== null || renderOut !== null)
  const signedTimecode = (t: number) => (t < -1e-6 ? '-' : '') + formatTimecode(Math.abs(t))
  function setRange(edge: 'in' | 'out', t: number) {
    const half = oneFrame() / 2
    t = snapToFrame(t)
    if (edge === 'in') {
      t = Math.min(t, effOut - oneFrame())
      renderIn = Math.abs(t - autoIn) < half ? null : t
    } else {
      t = Math.min(totalAssembledDuration, Math.max(t, effIn + oneFrame()))
      renderOut = Math.abs(t - totalAssembledDuration) < half ? null : t
    }
  }
  function startRangeDrag(e: PointerEvent, edge: 'in' | 'out') {
    if (e.button !== 0 || !totalAssembledDuration || !timelineContentW) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const start = edge === 'in' ? effIn : effOut
    const pxPerSec = timelineContentW / totalAssembledDuration
    const move = (ev: PointerEvent) => setRange(edge, start + (ev.clientX - startX) / pxPerSec)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const TICK_FRAMES = [1, 2, 5, 10, 15]
  const TICK_SECONDS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
  const rulerTicks = $derived.by(() => {
    if (!totalAssembledDuration || !timelineContentW) return [] as { t: number; label: string; major: boolean }[]
    const pxPerFrame = timelineContentW / totalAssembledDuration / editFps
    const perSec = Math.round(editFps)
    const steps = [...TICK_FRAMES.filter((f) => f < perSec), ...TICK_SECONDS.map((s) => s * perSec)]
    const step = steps.find((f) => f * pxPerFrame >= 64) ?? steps[steps.length - 1]
    const vw = timelineViewportW
    const padFrames = Math.ceil(padSec * editFps)
    const firstF = Math.max(
      -Math.ceil(padFrames / step) * step,
      Math.floor((timelineScrollLeft - negPx - vw * 1.5) / pxPerFrame / step) * step,
    )
    const lastF = Math.min(
      frameAt(totalAssembledDuration),
      Math.ceil((timelineScrollLeft - negPx + vw * 1.5) / pxPerFrame),
    )
    const ticks: { t: number; label: string; major: boolean }[] = []
    for (let f = firstF; f <= lastF; f += step) {
      const sign = f < 0 ? '-' : ''
      const af = Math.abs(f)
      const sec = Math.floor(af / perSec)
      const inSec = af % perSec
      const clock = `${sign}${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
      ticks.push({ t: f / editFps, label: inSec === 0 ? clock : `${sign}${inSec}f`, major: inSec === 0 })
    }
    return ticks
  })

  // Trackpad pinch (ctrl+wheel) and two-finger touch pinch.
  $effect(() => {
    const el = timelineScrollEl
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      // Pinch on a trackpad arrives as ctrl+wheel; ⌘+wheel zooms with a mouse.
      if (!e.ctrlKey && !e.metaKey) return // plain wheel keeps scrolling/panning
      e.preventDefault()
      const anchorX = e.clientX - el.getBoundingClientRect().left
      zoomAt(Math.exp(-e.deltaY / 180), anchorX)
    }

    let pinchDist = 0
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinchDist = dist(e.touches)
    }
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinchDist) return
      e.preventDefault()
      const d = dist(e.touches)
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2
      zoomAt(d / pinchDist, midX - el.getBoundingClientRect().left)
      pinchDist = d
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinchDist = 0
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  })

  // --- Source panel (collapsed by default on small screens) ---
  let sourceOpen = $state(false)

  // Below md the tools live in a bottom sheet instead of an inline toolbar, so
  // the deck needs to know which layout it is in rather than relying on CSS alone.
  let isNarrow = $state(false)
  $effect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => (isNarrow = mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  })
  let toolsDockOpen = $state(false)
  const toggleTools = () => (isNarrow ? (toolsDockOpen = !toolsDockOpen) : (toolsOpen = !toolsOpen))

  // --- Tools panel ---
  let toolsOpen = $state(false)
  let reorderMode = $state(false)
  let dragClipIdx = $state<number | null>(null)
  let dropClipIdx = $state<number | null>(null)

  let reorderCancelled = $state(false)

  function onClipDragStart(idx: number) {
    dragClipIdx = idx
    reorderCancelled = false
  }

  function onClipDragOver(e: DragEvent, idx: number) {
    e.preventDefault()
    dropClipIdx = idx
  }

  function onClipDragEnd() {
    if (!reorderCancelled && dragClipIdx !== null && dropClipIdx !== null && dragClipIdx !== dropClipIdx) {
      const next = [...clips]
      const [moved] = next.splice(dragClipIdx, 1)
      next.splice(dropClipIdx, 0, moved)
      clips = next
    }
    dragClipIdx = null
    dropClipIdx = null
    reorderCancelled = false
  }

  const splitDisabledReason = $derived.by(() => {
    if (!clips.length || !totalAssembledDuration) return 'No clips in timeline'
    // With a clip selected, that clip is what gets cut, on whichever layer it is.
    if (selectedClip) {
      const from = clipOffset(clips.indexOf(selectedClip))
      const to = from + clipLen(selectedClip)
      if (assembledTime < from || assembledTime > to) return 'Needle is outside the selected clip'
      if (assembledTime < from + oneFrame() - 1e-6 || assembledTime > to - oneFrame() + 1e-6)
        return 'Needle is at a clip edge'
      return null
    }
    const resolved = resolveAssembled(assembledTime)
    if (!resolved || resolved.gap) return 'No clip at needle'
    const from = clipOffset(resolved.clipIdx)
    if (!spans(assembledTime, from, from + clipLen(resolved.clip))) return 'Needle is at a clip edge'
    return null
  })

  let splitTooltipVisible = $state(false)

  /**
   * Cut a layer clip in two at the needle, where it is on the timeline. Each half
   * of a reference keeps following the layer it shows, so has no source time.
   */
  function splitLayerClip(clip: api.EditorClip) {
    const from = clip.assembledInTime ?? 0
    const to = clip.assembledOutTime ?? from + clipLen(clip)
    const at = assembledTime
    const cut = clip.reference ? at - from : clip.inTime + (at - from) * speedOf(clip)
    const tail = clip.reference ? to - at : clip.outTime
    const stamp = Date.now()
    const before = { ...clip, id: `${clip.reference ? 'ref' : 'clip'}-${stamp}-a`, outTime: cut, assembledOutTime: at }
    const after = {
      ...clip,
      id: `${clip.reference ? 'ref' : 'clip'}-${stamp}-b`,
      inTime: clip.reference ? 0 : cut,
      outTime: tail,
      assembledInTime: at,
    }
    const idx = clips.indexOf(clip)
    clips = [...clips.slice(0, idx), before, after, ...clips.slice(idx + 1)]
    selectedClipId = before.id
  }

  // --- Cut all layers: one blade through everything under the needle. The main
  // clip, every video layer and reference, text and shape spanning the needle
  // become two pieces each, timings unchanged. Music is left whole: an audio
  // clip has no in-point in its file, so its second half would restart the song.
  // A cut must leave at least one frame on each side.
  const spans = (at: number, from: number, to: number) => at >= from + oneFrame() - 1e-6 && at <= to - oneFrame() + 1e-6
  const layerSpan = (c: api.EditorClip): [number, number] => {
    const from = c.assembledInTime ?? 0
    return [from, c.assembledOutTime ?? from + clipLen(c)]
  }
  /** How many elements a cut at the needle would split. */
  const cutAllCount = $derived.by(() => {
    const at = assembledTime
    let n = 0
    const main = resolveAssembled(at)
    if (main && !main.gap && spans(at, clipOffset(main.clipIdx), clipOffset(main.clipIdx) + clipLen(main.clip))) n++
    n += clips.filter((c) => (c.track ?? 0) > 0 && spans(at, ...layerSpan(c))).length
    n += textOverlays.filter((o) => spans(at, o.inTime, o.outTime)).length
    n += shapes.filter((x) => spans(at, x.inTime, x.outTime)).length
    return n
  })
  function cutAllLayers() {
    if (!cutAllCount) return
    const at = assembledTime
    const stamp = Date.now()
    let next = clips
    const main = resolveAssembled(at)
    if (main && !main.gap && spans(at, clipOffset(main.clipIdx), clipOffset(main.clipIdx) + clipLen(main.clip))) {
      const { clip, clipIdx, sourceTime } = main
      const { gapBefore: _gap, ...rest } = clip
      next = [
        ...next.slice(0, clipIdx),
        { ...clip, id: `clip-${stamp}-a`, outTime: sourceTime },
        { ...rest, id: `clip-${stamp}-b`, inTime: sourceTime },
        ...next.slice(clipIdx + 1),
      ]
    }
    next = next.flatMap((c, i) => {
      if ((c.track ?? 0) === 0) return [c]
      const [from, to] = layerSpan(c)
      if (!spans(at, from, to)) return [c]
      const kind = c.reference ? 'ref' : 'clip'
      const cut = c.reference ? at - from : c.inTime + (at - from) * speedOf(c)
      return [
        { ...c, id: `${kind}-${stamp}-${i}-a`, outTime: cut, assembledOutTime: at },
        {
          ...c,
          id: `${kind}-${stamp}-${i}-b`,
          inTime: c.reference ? 0 : cut,
          outTime: c.reference ? to - at : c.outTime,
          assembledInTime: at,
        },
      ]
    })
    clips = next
    textOverlays = textOverlays.flatMap((o, i) =>
      spans(at, o.inTime, o.outTime)
        ? [
            { ...o, id: `text-${stamp}-${i}-a`, outTime: at },
            { ...o, id: `text-${stamp}-${i}-b`, inTime: at },
          ]
        : [o],
    )
    shapes = shapes.flatMap((x, i) =>
      spans(at, x.inTime, x.outTime)
        ? [
            { ...x, id: `shape-${stamp}-${i}-a`, outTime: at },
            { ...x, id: `shape-${stamp}-${i}-b`, inTime: at },
          ]
        : [x],
    )
    clearTimelineSelection()
  }

  // --- Sync layers: line a second recording (a screencast) up with a first one
  // that is already cut (the webcam). Pick a clip on each layer; the server
  // works out how their clocks differ (sound, or start times; no model). The
  // second layer is then rebuilt to mirror every cut on the first, with gaps
  // where it has no footage. Only the second layer changes, after a confirm.
  let syncPick = $state<{ first: api.EditorClip | null } | null>(null)
  let syncBusy = $state(false)
  let syncError = $state('')
  let syncPlan = $state<{
    follow: number
    align: api.EditorClip
    offsets: { source: string; offset: number; method: string; how: string[] }[]
    skipped: string[]
    next: api.EditorClip[]
    replaced: number
    gaps: number
  } | null>(null)

  function startSyncPick() {
    syncError = ''
    syncPlan = null
    clearTimelineSelection()
    syncPick = { first: null }
  }
  /** Where a clip starts on the assembled timeline. */
  const timelineStart = (c: api.EditorClip) =>
    (c.track ?? 0) === 0 ? clipOffset(clips.indexOf(c)) : (c.assembledInTime ?? 0)

  async function pickSyncClip(clip: api.EditorClip) {
    if (!syncPick) return
    if (clip.reference) {
      syncError = 'Pick a clip with its own footage, not a reference layer.'
      return
    }
    if (!syncPick.first) {
      syncPick = { first: clip }
      syncError = ''
      return
    }
    const first = syncPick.first
    const follow = first.track ?? 0
    const alignTrack = clip.track ?? 0
    if (alignTrack === follow) {
      syncError = 'Pick the second clip on a different layer.'
      return
    }
    if (alignTrack === 0) {
      syncError =
        'The layer to line up has to be above V1: V1 plays in sequence and keeps its own cuts. Pick V1 first, then the layer.'
      return
    }
    syncPick = null
    syncBusy = true
    try {
      const followClips = clips.filter((c) => !c.reference && (c.track ?? 0) === follow)
      const sources = [...new Set(followClips.map((c) => c.source))]
      const offsets: NonNullable<typeof syncPlan>['offsets'] = []
      const skipped: string[] = []
      for (const src of sources) {
        try {
          const r = await api.getSourceOffset(name, src, clip.source)
          offsets.push({ source: src, ...r })
        } catch (e: any) {
          skipped.push(`${src}: ${e.message}`)
        }
      }
      if (!offsets.length) {
        syncError = skipped.join('\n') || 'Cannot sync these two recordings.'
        return
      }
      const off = new Map(offsets.map((o) => [o.source, o.offset]))
      const end = mediaDur(clip.source) ?? Infinity
      // Every clip on the followed layer, in timeline order, becomes a clip of
      // the second recording at the same place and the same moment.
      const next: api.EditorClip[] = []
      let gaps = 0
      const {
        id: _id,
        inTime: _in,
        outTime: _out,
        assembledInTime: _ai,
        assembledOutTime: _ao,
        gapBefore: _gb,
        speed: _sp,
        ...look
      } = clip
      ;[...followClips]
        .sort((a, b) => timelineStart(a) - timelineStart(b))
        .forEach((c, i) => {
          const o = off.get(c.source)
          if (o === undefined) return
          const wantIn = c.inTime + o
          const inTime = Math.max(0, wantIn)
          const outTime = Math.min(end, c.outTime + o)
          if (outTime - inTime < oneFrame() - 1e-6) {
            gaps++
            return
          }
          const speed = speedOf(c) // in step with the clip it follows
          const at = timelineStart(c) + (inTime - wantIn) / speed
          next.push({
            ...look,
            id: `clip-${Date.now()}-sync-${i}`,
            track: alignTrack,
            inTime,
            outTime,
            assembledInTime: at,
            assembledOutTime: at + (outTime - inTime) / speed,
            ...(speed !== 1 ? { speed } : {}),
          })
        })
      const replaced = clips.filter(
        (c) => !c.reference && (c.track ?? 0) === alignTrack && c.source === clip.source,
      ).length
      syncPlan = { follow, align: clip, offsets, skipped, next, replaced, gaps }
    } finally {
      syncBusy = false
    }
  }
  function applySyncPlan() {
    const p = syncPlan
    if (!p) return
    const track = p.align.track ?? 0
    clips = [...clips.filter((c) => c.reference || (c.track ?? 0) !== track || c.source !== p.align.source), ...p.next]
    syncPlan = null
  }

  function splitClip() {
    if (splitDisabledReason) return
    if (selectedClip && (selectedClip.track ?? 0) > 0) {
      splitLayerClip(selectedClip)
      return
    }
    const resolved = resolveAssembled(assembledTime)
    if (!resolved) return
    const { clip, clipIdx, sourceTime } = resolved
    const before = { ...clip, id: `clip-${Date.now()}-a`, outTime: sourceTime }
    const { gapBefore: _gap, ...rest } = clip
    const after = { ...rest, id: `clip-${Date.now()}-b`, inTime: sourceTime }
    clips = [...clips.slice(0, clipIdx), before, after, ...clips.slice(clipIdx + 1)]
    // Keep a selection after the cut, on the half the needle is leaving, so the
    // toolbar stays in clip context instead of snapping back to the root.
    if (selectedClipId === clip.id) selectedClipId = before.id
  }

  // --- Track object: what was picked goes on a layer of its own, see-through apart from it ---
  let trackClipId = $state<string | null>(null)
  const trackClip = $derived(clips.find((c) => c.id === trackClipId) ?? null)

  let finerTracking = $state<ReturnType<typeof FinerTracking> | null>(null)
  let refining = $state(false)
  // A finished finer outline, open in the dialog.
  let finerReview = $state<{
    quick: string
    cutout: string
    track: api.Track
    drawn: api.TrackSeed[]
    seeds: api.TrackSeed[]
    lost: [number, number][]
  } | null>(null)

  async function reviewFiner(finer: Finer & { cutout: string }) {
    try {
      const made = await api.getCutout(name, finer.cutout)
      // The clip it was tracked on: the one that kept the quick tracking, else one of the same footage.
      const base =
        clips.find((c) => !c.cutout && c.tracking?.includes(finer.quick)) ??
        clips.find((c) => !c.cutout && c.source === made.source)
      if (!base) throw new Error('The clip it was tracked on is gone')
      finerReview = {
        quick: finer.quick,
        cutout: finer.cutout,
        track: made.track,
        drawn: made.seeds,
        seeds: finer.seeds,
        lost: finer.lost ?? [],
      }
      trackClipId = base.id
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e))
    }
  }

  function closeTracking() {
    trackClipId = null
    finerReview = null
  }

  /**
   * Note what was tracked on the clip, for later use, and with `toLayer` put the
   * object on its own layer. A finer outline takes the place of the quick one.
   */
  function keepTracking(base: api.EditorClip, cutout: string, toLayer: boolean, replaces?: string) {
    if (toLayer) addCutoutLayer(base, cutout)
    // The same selection tracked again has the same id: listed once.
    clips = clips.map((c) => {
      if (c.id !== base.id) return c
      const kept = (c.tracking ?? []).filter((id) => id !== replaces)
      return { ...c, tracking: [...new Set([...kept, cutout])] }
    })
  }

  /** The tracked object of `base`, on a new top layer, exactly over it and at the same moment. */
  function addCutoutLayer(base: api.EditorClip, cutout: string) {
    const at = clipOffset(clips.indexOf(base))
    const filters = withLayerGrade(base, layerGrades).filters?.filter((f) => f.type === 'crop' || isGrade(f))
    const layer: api.EditorClip = {
      id: `clip-${Date.now()}-object`,
      source: base.source,
      inTime: base.inTime,
      outTime: base.outTime,
      speed: base.speed,
      track: Math.max(0, ...videoTracks) + 1,
      assembledInTime: at,
      assembledOutTime: at + clipLen(base),
      // A main clip with a shape of its own sits in a box inside the band: the
      // object goes in the same box, or it would not land on itself.
      layout:
        base.layout ??
        (base.id === playheadClip?.id
          ? { x: contentPct.left, y: contentPct.top, width: contentPct.width, height: contentPct.height }
          : { ...FULL_LAYOUT }),
      rotate: base.rotate,
      zoom: base.zoom,
      ...(filters?.length ? { filters: filters.map((f) => ({ ...f })) } : {}),
      // The clip under it is heard and captioned already.
      muted: true,
      hideSubtitles: true,
      cutout: { id: cutout },
      // Kept so the layer's tools know it was tracked: its blur can be widened.
      origin: { kind: 'tracking', clip: base.id, tracking: cutout },
    }
    clips = [...clips, layer]
    selectedClipId = layer.id
    clipSheetAnchor = null
    clipTab = 'effects'
    clipFilterMenu = 'sheet'
  }

  // What each cutout layer shows, fetched once.
  let cutouts = $state<Record<string, api.Cutout>>({})
  const askedCutouts = new Set<string>()
  $effect(() => {
    for (const { cutout } of clips) {
      if (!cutout || askedCutouts.has(cutout.id)) continue
      askedCutouts.add(cutout.id)
      api
        .getCutout(name, cutout.id)
        .then((found) => (cutouts = { ...cutouts, [cutout.id]: found }))
        .catch(() => askedCutouts.delete(cutout.id))
    }
  })
  /** The outline effect's path on each cutout layer, by clip id. */
  let cutoutLines = $state<Record<string, SVGSVGElement | null>>({})
  // Without `object-view-box` (Safari) a layer's picture is not cropped in the preview.
  const canViewBox = typeof CSS !== 'undefined' && CSS.supports('object-view-box', 'inset(0)')

  /** A clip's blur and outline filters. */
  const blurOf = (clip: api.EditorClip | null) => clip?.filters?.find((f) => f.type === 'blur')
  const outlineOf = (clip: api.EditorClip | null) => clip?.filters?.find((f) => f.type === 'outline')
  /** Whether a layer was made by tracking, so that its blur has an area to widen. */
  const isTracked = (clip: api.EditorClip) => clip.origin?.kind === 'tracking' || Boolean(clip.cutout)
  const blurAreaOf = (clip: api.EditorClip) => {
    const f = blurOf(clip)
    return f?.type === 'blur' && isTracked(clip) ? (f.area ?? 0) : 0
  }
  /** A blur strength (px at 1080 lines) as CSS on the preview's frame, as the render scales it. */
  const blurStyle = (clip: api.EditorClip | null) => {
    const f = blurOf(clip)
    return f?.type === 'blur' ? `filter:blur(${(f.strength / 10.8).toFixed(3)}cqmin);` : ''
  }
  const outlineStyle = (clip: api.EditorClip | null) => {
    const f = outlineOf(clip)
    return f?.type === 'outline' ? `box-shadow:inset 0 0 0 ${(f.width / 10.8).toFixed(3)}cqmin #${f.color};` : ''
  }
  const OUTLINE_COLORS = ['ff3b30', 'ffffff', 'ffd60a', '000000']

  // --- Freeze: hold the frame at the needle for a few seconds ---
  const FREEZE_SECONDS = 3
  let freezing = $state(false)
  let freezeMsg = $state('')
  /** Video clips only (main track or a video layer): text, shapes, audio and references have no frame to hold. */
  const freezeDisabledReason = $derived.by(() => {
    if (freezing) return 'Freezing...'
    if (!selectedClip) return 'Select a video clip to freeze its frame'
    if (selectedClip.reference) return 'A reference follows another layer; freeze that layer instead'
    return splitDisabledReason // the needle must sit inside the clip, off its edges, as for a split
  })
  /**
   * Cut the selected clip at the needle and put a 3 s still of that frame between
   * the halves. The still is a short video the server makes from the source, so
   * it plays and renders like any clip, and it carries the clip's layout and
   * filters so it looks like the footage around it.
   */
  async function freezeClip() {
    const clip = selectedClip
    if (freezeDisabledReason || !clip) return
    const onLayer = (clip.track ?? 0) > 0
    const from = onLayer ? (clip.assembledInTime ?? 0) : clipOffset(clips.indexOf(clip))
    const at = assembledTime
    const sourceTime = clip.inTime + (at - from) * speedOf(clip)
    freezing = true
    freezeMsg = ''
    try {
      const f = await api.freezeFrame(name, clip.source, sourceTime, FREEZE_SECONDS)
      // The clip may have been edited while the frame was made: cut what is there now.
      const idx = clips.findIndex((c) => c.id === clip.id)
      if (idx < 0) return
      const cur = clips[idx]
      const stamp = Date.now()
      const len = f.duration || FREEZE_SECONDS
      const { gapBefore: _gap, ...rest } = cur
      const { speed: _speed, ...unsped } = rest // the still plays once, at normal speed
      const before = { ...cur, id: `clip-${stamp}-a`, outTime: sourceTime }
      const still: api.EditorClip = {
        ...unsped,
        id: `clip-${stamp}-f`,
        source: f.filename,
        inTime: 0,
        outTime: len,
        still: true,
      }
      const after: api.EditorClip = { ...rest, id: `clip-${stamp}-b`, inTime: sourceTime }
      if (onLayer) {
        const to = cur.assembledOutTime ?? from + clipLen(cur)
        before.assembledOutTime = at
        still.assembledInTime = at
        still.assembledOutTime = at + len
        after.assembledInTime = at + len
        after.assembledOutTime = to + len
      }
      clips = [...clips.slice(0, idx), before, still, after, ...clips.slice(idx + 1)]
      selectedClipId = still.id
      // The new file is a source now; the editor's lists follow the project's status.
      try {
        status = await api.getStatus(name)
      } catch {}
    } catch (e: any) {
      freezeMsg = e?.message ?? 'Could not freeze that frame'
    } finally {
      freezing = false
    }
  }

  // --- Edit settings (gear) and Export ---
  // The gear holds settings that live in the edit JSON (aspect ratio, how a
  // ratio change re-fits boxes, render quality). Export queues the edit for
  // baking and the Melt render; if it has unsaved changes it asks to save first.
  let optionsOpen = $state(false)
  let exportAskSave = $state(false)
  let exportAfterSave = false
  function requestExport() {
    if (rendering || !clips.length) return
    if (editId === null || isDirty) exportAskSave = true
    else doRender()
  }
  async function exportSaveFirst() {
    exportAskSave = false
    if (editId) {
      await saveEditOverwrite()
      await doRender()
    } else {
      exportAfterSave = true
      saveAsNew()
    }
  }
  function exportUnsaved() {
    exportAskSave = false
    doRender()
  }
  /** The band's size in px for a ratio: the ratio fitted into that ratio's frame. */
  function bandPx(aspect: string | null | undefined) {
    const f = frameForAspect(aspect || DEFAULT_ASPECT)
    const r = ASPECT_RATIO[aspect || DEFAULT_ASPECT] ?? ASPECT_RATIO[DEFAULT_ASPECT]
    let w = f.width,
      h = f.width / r
    if (h > f.height) {
      h = f.height
      w = f.height * r
    }
    return { width: w, height: h }
  }
  // What a ratio change does to the boxes: 'crop' drops the black bars (the centre
  // strip becomes the whole band), 'fit' keeps every box's shape and shrinks it.
  // A choice for the change being made, not stored in the edit.
  let exportRatioMode = $state<'crop' | 'fit'>('crop')
  function setEditAspect(aspect: string) {
    if (aspectNow === aspect) return
    const from = bandPx(aspectNow),
      to = bandPx(aspect)
    // Boxes are percent of the band: re-fit them so none is stretched by the new shape.
    const place = exportRatioMode === 'crop' ? cropBars : relayout
    clips = clips.map((c) => (c.layout ? { ...c, layout: place(c.layout, from, to) } : c))
    shapes = shapes.map((sh) => (sh.layout ? { ...sh, layout: place(sh.layout, from, to) } : sh))
    editAspect = aspect
    frame = frameForAspect(aspect)
  }

  // --- Render ---
  async function doRender() {
    rendering = true
    renderMsg = ''
    try {
      const currentState = {
        clips,
        textOverlays,
        shapes,
        audioClips,
        showSubtitles,
        hiddenTracks,
        layerNames: savedLayerNames,
        layerGrades: savedLayerGrades,
        renderIn: renderIn ?? undefined,
        renderOut: renderOut ?? undefined,
        subtitlePos,
        subtitleShadow,
        subtitleBackground,
        subtitleOutline,
        videoVolume,
        selectedLut,
        defaultFont,
        defaultFontWeight,
        defaultFontItalic,
        aspectRatio: aspectNow,
        quality: editQuality,
      }
      const result = await api.renderEditor(name, currentState, editId, editQuality)
      renderMsg =
        result.position > 0 ? `Render queued (${result.position} ahead)` : 'Render queued, it runs in the background'
    } catch (e: any) {
      renderMsg = e.message ?? 'Render failed'
    } finally {
      rendering = false
    }
  }
</script>

{#if syncError}
  <div
    role="alert"
    class="flex gap-3 rounded-lg border border-destructive/40 bg-card px-3 py-2.5 text-destructive fixed bottom-24 left-1/2 z-[96] w-[min(92vw,34rem)] -translate-x-1/2 items-start text-xs shadow-xl"
  >
    <span class="whitespace-pre-line">{syncError}</span>
    <Button variant="ghost" size="xs" onclick={() => (syncError = '')} aria-label="Dismiss"><X size={12} /></Button>
  </div>
{/if}

{#if syncPlan}
  {@const p = syncPlan}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) {
        syncPlan = null
      }
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-lg p-5" aria-label="Sync layers">
      <h3 class="mb-2 text-sm font-semibold">
        Line up V{(p.align.track ?? 0) + 1} ({p.align.source}) with V{p.follow + 1}?
      </h3>
      <ul class="mb-3 space-y-2 text-xs">
        {#each p.offsets as o (o.source)}
          <li>
            <span class="font-mono">{o.source}</span>: {p.align.source} = this +
            <span class="font-mono font-semibold">{o.offset >= 0 ? '+' : ''}{o.offset.toFixed(2)} s</span>
            <span class="text-muted-foreground">
              ({o.method === 'audio' ? 'matched by sound' : 'from start times'})
            </span>
            <div class="text-[0.6875rem] text-muted-foreground">{o.how.join(' · ')}</div>
          </li>
        {/each}
      </ul>
      {#if p.skipped.length}
        <p class="mb-3 whitespace-pre-line text-xs text-warning">
          Not synced (clips from these stay without {p.align.source}):{'\n'}{p.skipped.join('\n')}
        </p>
      {/if}
      <p class="mb-4 text-xs text-muted-foreground">
        V{(p.align.track ?? 0) + 1}'s {p.replaced} {p.align.source} clip{p.replaced === 1 ? '' : 's'} will be replaced
        by {p.next.length} that follow every cut on V{p.follow + 1}{p.gaps
          ? `, with ${p.gaps} gap${p.gaps === 1 ? '' : 's'} where it has no footage`
          : ''}. V{p.follow + 1} and other layers do not change. Undo reverts it.
      </p>
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (syncPlan = null)}>Cancel</Button>
        <Button onclick={applySyncPlan} disabled={!p.next.length}><GitCompareArrows size={14} /> Sync</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet dontAskToggle()}
  <label class="mb-4 flex items-center justify-between gap-3 text-sm">
    Don't ask again
    <Switch bind:checked={dontAskAgain} />
  </label>
{/snippet}
{#if layerPanel}
  {@const { kind, track } = layerPanel}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) layerPanel = null
    }}
  >
    <!-- The name is not focused on opening: on a phone that brings the keyboard up. -->
    <Dialog.Content
      drawer
      showCloseButton={false}
      class="block sm:max-w-sm p-5"
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        document.querySelector<HTMLElement>('[data-slot="dialog-content"]')?.focus()
      }}
    >
      <Dialog.Title class="mb-3 text-sm font-semibold">
        {LAYER_KIND[kind].title} {LAYER_KIND[kind].letter}{track + 1}
      </Dialog.Title>
      <label class="mb-4 block text-xs text-muted-foreground">
        Name
        <Input
          class="mt-1"
          maxlength={40}
          placeholder="{LAYER_KIND[kind].letter}{track + 1}"
          value={layerName(kind, track)}
          oninput={(e) => setLayerName(kind, track, e.currentTarget.value)}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              layerPanel = null
            }
          }}
        />
      </label>
      {#if kind === 'video'}
        <Button
          variant="outline"
          class="mb-4 w-full"
          title="One filter and one set of adjustments for every clip on this layer"
          onclick={() => confirmGradeLayer(track)}
        >
          <Contrast size={14} /> Grade layer
        </Button>
        <Button
          variant="outline"
          class="mb-4 w-full"
          disabled={!!silenceBlocked(track)}
          title={silenceBlocked(track) ?? 'Move every pause on this layer to a new layer above it'}
          onclick={() => openSilences(track)}
        >
          <Scissors size={14} /> Cut out silences
        </Button>
        <Button
          variant="outline"
          class="mb-4 w-full"
          disabled={!!gapsBlocked(track)}
          title={gapsBlocked(track) ?? 'Close every empty gap on this layer'}
          onclick={() => removeAllGaps(track)}
        >
          <FoldHorizontal size={14} /> Remove all gaps
        </Button>
      {/if}
      <div class="flex justify-between gap-2">
        <Button
          variant="ghost"
          class="text-destructive"
          disabled={layerUndeletable(kind, track)}
          onclick={() => confirmRemoveLayer(kind, track)}
        >
          <Trash2 size={14} /> {kind === 'video' && track === 0 ? 'Delete all clips' : 'Delete layer'}
        </Button>
        <Button onclick={() => (layerPanel = null)}>Done</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if confirmLayerApply && layerApply && selectedClip}
  {@const own = layerApply.own}
  {@const what = SETTING_NAMES[clipTab as keyof typeof SETTING_NAMES]}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) confirmLayerApply = false
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
      <Dialog.Title class="mb-2 text-sm font-semibold">
        Apply this {what} to all of {layerLabel('video', selectedClip.track ?? 0)}?
      </Dialog.Title>
      <p class="mb-4 text-xs text-muted-foreground">
        {own === 1 ? '1 clip on this layer has its' : `${own} clips on this layer have their`} own {what}. This clip's
        will replace it. Undo reverts it.
      </p>
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (confirmLayerApply = false)}>Cancel</Button>
        <Button onclick={applyToLayer}>Replace and apply</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if pendingGradeTrack !== null}
  {@const track = pendingGradeTrack}
  {@const count = gradedClips(clips, track).length}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) pendingGradeTrack = null
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
      <Dialog.Title class="mb-2 text-sm font-semibold">Grade all of {layerLabel('video', track)}?</Dialog.Title>
      <p class="mb-4 text-xs text-muted-foreground">
        {count === 1 ? '1 clip on this layer has its' : `${count} clips on this layer have their`} own filter or
        adjustments. {count === 1 ? 'That' : 'Those'} will be removed so the layer's grade applies to every clip. The
        clips, their crops and their effects stay. Undo reverts it.
      </p>
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (pendingGradeTrack = null)}>Cancel</Button>
        <Button onclick={() => openLayerGrade(track)}>Remove and grade layer</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if silenceTrack !== null}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) silenceTrack = null
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-md p-5">
      <Dialog.Title class="mb-2 text-sm font-semibold">
        Cut out silences on {layerLabel('video', silenceTrack)}
      </Dialog.Title>
      {#if silenceLoading}
        <p class="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner class="size-3.5" /> Reading the subtitles
        </p>
      {:else if silenceMissing.length}
        <p class="mb-2 text-xs text-muted-foreground">
          Create subtitles first. Silences are found from the time of each spoken word, and
          {silenceMissing.length === 1 ? 'this source has' : 'these sources have'} no subtitles yet:
        </p>
        <ul class="mb-4 text-xs">
          {#each silenceMissing as s (s)}<li class="truncate font-mono">{s}</li>{/each}
        </ul>
        {#if silenceError}<p role="alert" class="mb-4 text-xs text-destructive">{silenceError}</p>{/if}
      {:else if silencePlan}
        <label class="mb-3 flex items-center gap-3 text-xs text-muted-foreground">
          Keep pauses under
          <Range
            class="flex-1"
            min={0.5}
            max={3}
            step={0.1}
            bind:value={silenceMin}
            aria-label="Keep pauses under, seconds"
          />
          <span class="w-10 text-right font-mono text-foreground">{silenceMin.toFixed(1)}s</span>
        </label>
        <p class="mb-4 text-xs text-muted-foreground">
          {#if !silencePlan.kept}
            No speech was found on this layer, so there is nothing to keep.
          {:else if !silencePlan.count}
            No silences that long on this layer.
          {:else}
            {silencePlan.count} silence{silencePlan.count === 1 ? '' : 's'} ({silencePlan.seconds.toFixed(1)}s) will
            move to a new layer above this one, at the same moment on the timeline. This layer keeps a gap where each
            one was. Undo reverts it.
          {/if}
        </p>
      {/if}
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (silenceTrack = null)}>Cancel</Button>
        {#if silenceMissing.length && !silenceLoading}
          <Button onclick={createSilenceSubtitles} disabled={!!retryingSubs}>
            {#if retryingSubs}
              <Spinner class="size-3.5" /> Transcribing {retryingSubs}
            {:else}
              <Captions size={14} /> Create subtitles
            {/if}
          </Button>
        {:else}
          <Button onclick={applySilences} disabled={!silencePlan?.count || !silencePlan.kept}>
            <Scissors size={14} /> Cut out silences
          </Button>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if subPanel !== null}
  {@const row = subPanel}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) subPanel = null
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
      <Dialog.Title class="mb-1 text-sm font-semibold">Subtitles S{row + 1}</Dialog.Title>
      <p class="mb-4 text-xs text-muted-foreground">
        {row
          ? 'Words from the parts you retried. They stand in for S1 there, in this edit only.'
          : 'The words of the V1 footage, from its transcript.'}
      </p>
      <Button variant="outline" class="mb-2 w-full" onclick={startRetryPart}>
        <RefreshCw size={14} /> Retry a part
      </Button>
      {#if !row}
        <Button variant="outline" class="mb-2 w-full" disabled={!srtSources.length} onclick={openSrt}>
          <Pencil size={14} /> Edit transcript (.srt)
        </Button>
      {/if}
      <Button
        variant="outline"
        class="mb-2 w-full"
        disabled={!exportedSrt}
        title={
          exportedSrt
            ? 'Download an .srt of only what is on the timeline, timed to the exported video'
            : 'No subtitles on the timeline'
        }
        onclick={exportSrt}
      >
        <Download size={14} /> Export Subtitles in timeline
      </Button>
      <Button
        variant="outline"
        class="mb-4 w-full"
        onclick={() => {
          subPanel = null
          subtitlesOpen = true
        }}
      >
        <Captions size={14} /> Style, position and more
      </Button>
      <div class="flex justify-between gap-2">
        {#if row}
          <Button
            variant="ghost"
            class="text-destructive"
            onclick={() => {
              subPanel = null
              askDelete(() => (pendingRemoveS2 = true), removeS2)
            }}
          >
            <Trash2 size={14} /> Delete S2
          </Button>
        {:else}
          <span></span>
        {/if}
        <Button onclick={() => (subPanel = null)}>Done</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if srtEditing}
  {@const editing = srtEditing}
  <!-- Bound, not just `open`: with unsaved changes the close is refused, and it has to stay up. -->
  <Dialog.Root
    bind:open={
      () => true,
      (open) => {
        if (!open) closeSrt()
      }
    }
  >
    <!-- Keys stay in here: the timeline's shortcuts (space, arrows, undo) would act on the edit behind. -->
    <Dialog.Content
      showCloseButton={false}
      class="flex h-[88dvh] flex-col gap-2 p-3 sm:max-w-2xl sm:p-4"
      aria-label="Edit transcript"
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        document.querySelector<HTMLElement>('[data-slot="dialog-content"]')?.focus()
      }}
      onkeydown={(e) => {
        if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation()
      }}
    >
      <div class="flex items-center gap-2">
        <Dialog.Title class="shrink-0 text-sm font-semibold">Transcript</Dialog.Title>
        {#if srtSources.length > 1}
          <NativeSelect
            size="sm"
            class="min-w-0 flex-1"
            value={editing.source}
            disabled={srtDirty}
            title={srtDirty ? 'Save first to open another source' : 'Source'}
            aria-label="Source"
            onchange={(e) => (srtEditing = { source: e.currentTarget.value, at: null })}
          >
            {#each srtSources as src (src)}<option value={src}>{src}</option>{/each}
          </NativeSelect>
        {:else}
          <span class="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{editing.source}</span>
        {/if}
        <Button variant="ghost" size="icon-xs" onclick={closeSrt} aria-label="Close"><X size={14} /></Button>
      </div>
      <p class="text-xs text-muted-foreground">
        Changes every edit that uses this video. The editor's Undo does not cover it.
      </p>
      {#if srtAskLeave}
        <div
          class="flex flex-wrap items-center gap-2 rounded-lg border border-warning/50 px-3 py-2 text-xs"
          role="alert"
        >
          <span class="flex-1">Close without saving your changes?</span>
          <Button variant="ghost" size="xs" onclick={() => (srtAskLeave = false)}>Keep editing</Button>
          <Button
            variant="ghost"
            size="xs"
            class="text-destructive"
            onclick={() => {
              srtDirty = false
              srtEditing = null
            }}
          >
            Close without saving
          </Button>
        </div>
      {/if}
      <div class="min-h-0 flex-1">
        {#key editing.source}
          {#await import('$lib/SrtEditor.svelte')}
            <div class="grid h-full place-items-center"><Spinner class="size-5" /></div>
          {:then { default: SrtEditor }}
            <SrtEditor
              project={name}
              video={editing.source}
              at={editing.at}
              bind:dirty={srtDirty}
              onsaved={(r) => srtSaved(editing.source, r)}
            />
          {:catch}
            <p role="alert" class="text-xs text-destructive">
              Could not open the transcript editor. Reload the page and try again.
            </p>
          {/await}
        {/key}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if pendingRemoveS2}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) pendingRemoveS2 = false
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
      <Dialog.Title class="mb-2 text-sm font-semibold">Delete S2?</Dialog.Title>
      <p class="mb-4 text-xs text-muted-foreground">
        The retried words go, and S1's come back in their place. Undo brings S2 back.
      </p>
      {@render dontAskToggle()}
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (pendingRemoveS2 = false)}><X size={14} /> Cancel</Button>
        <Button variant="destructive" onclick={() => confirmedDelete(removeS2)}><Trash2 size={14} /> Delete</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if pendingRemoveLayer}
  {@const { kind, track } = pendingRemoveLayer}
  {@const count = layerItems(kind, track)}
  {@const shown = layerShownBy(kind, track)}
  {@const main = kind === 'video' && track === 0}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) pendingRemoveLayer = null
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
      <Dialog.Title class="mb-2 text-sm font-semibold">
        {main ? 'Delete everything on' : 'Delete layer'} {layerLabel(kind, track)}?
      </Dialog.Title>
      <p class="mb-4 text-xs text-muted-foreground">
        Its {count} item{count === 1 ? '' : 's'} will be removed{shown
          ? `, with the ${shown === 1 ? 'reference' : `${shown} references`} showing it`
          : ''}. {main ? 'V1 itself stays. ' : ''}Undo brings it back.
      </p>
      {@render dontAskToggle()}
      <div class="flex justify-end gap-2">
        <Button variant="ghost" onclick={() => (pendingRemoveLayer = null)}><X size={14} /> Cancel</Button>
        <Button variant="destructive" onclick={() => confirmedDelete(() => removeLayer(kind, track))}>
          <Trash2 size={14} /> Delete
        </Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if clipHover}
  <!-- Hover readout for a video clip (showClipHover). -->
  <div
    class="pointer-events-none fixed z-[95] -translate-x-1/2 -translate-y-full rounded-md border border-border bg-background/95 px-2 py-1 font-mono text-[0.65625rem] leading-tight text-foreground shadow-lg"
    style="left:{clipHover.x}px; top:{clipHover.y - 6}px"
  >
    <div class="max-w-56 truncate text-muted-foreground">{clipHover.label}</div>
    <div>In clip: {hmsc(clipHover.inClip)}</div>
    {#if clipHover.source !== null}<div>Source: {hmsc(clipHover.source)}</div>{/if}
  </div>
{/if}

{#if gapMenu}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    class="fixed inset-0 z-[90]"
    onclick={() => (gapMenu = null)}
    oncontextmenu={(e) => {
      e.preventDefault()
      gapMenu = null
    }}
  ></div>
  <div
    class="fixed z-[91] w-48 rounded-lg border border-border bg-card p-1 shadow-lg"
    style="left:{gapMenu.x}px; top:{gapMenu.y}px"
  >
    <Button variant="ghost" size="sm" class="w-full justify-start" onclick={() => removeGap(gapMenu!.clipId)}>
      <FoldHorizontal size={14} /> Remove gap ({gapMenu.length.toFixed(1)}s)
    </Button>
  </div>
{/if}

<svelte:window
  onpointermove={onWindowMouseMove}
  onpointerup={onWindowMouseUp}
  onpointercancel={onWindowMouseUp}
  onkeydown={onKeyDown}
  onbeforeunload={(e) => {
    if (isDirty) {
      e.preventDefault()
      return ''
    }
  }}
/>

<!-- Phone: one column, the tool rail at the bottom where a thumb is. Desktop:
     the same rail stands down the left beside the preview and the timeline. -->
<div
  class="flex flex-col h-full overflow-hidden text-sm bg-background md:grid md:grid-cols-[76px_minmax(0,1fr)] md:grid-rows-[auto_auto_minmax(0,1fr)_auto_auto]"
>
  <!-- Header: back to the project, its name, undo/redo in the middle, and the
	     edit's own actions on the right. -->
  <div
    class="relative flex items-center gap-0.5 border-b border-border bg-card px-1.5 md:gap-2 md:px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] shrink-0 md:col-span-2 md:row-start-1"
  >
    <Button
      variant="ghost"
      size="icon"
      href="/project/{encodeURIComponent(name)}"
      aria-label="Back to project"
      title="Back to project"
    >
      <ChevronLeft size={18} aria-hidden="true" />
    </Button>
    <div class="flex min-w-0 flex-col leading-tight">
      <span class="truncate text-[0.84375rem] font-[650] tracking-[-.01em]">
        {editSavedName || name.replace(/^\d{4}-\d{2}-\d{2}-/, '')}
      </span>
      <span class="truncate text-[0.65625rem] text-muted-foreground">{editSavedName ? name : 'Working timeline'}</span>
    </div>
    {#if isDirty}<Badge variant="warning" class="h-4 px-1.5 text-[0.625rem]">Unsaved</Badge>{/if}
    {#if saving}<Spinner class="size-3.5" />{/if}
    <!-- Undo / redo, centred over the preview as in a desktop editor. -->
    <div class="pointer-events-none absolute inset-x-0 hidden justify-center md:flex">
      <div class="pointer-events-auto flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
        <Button variant="ghost" size="icon-xs" onclick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (⌘Z)">
          <Undo2 size={15} aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon-xs" onclick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (⇧⌘Z)">
          <Redo2 size={15} aria-hidden="true" />
        </Button>
      </div>
    </div>
    <span class="flex-1"></span>
    {#if multiSel.length > 0}
      <Badge
        variant="outline"
        title="Shift + drag on the timeline to box-select. Drag any of them to move them together. Esc clears."
      >
        {multiSel.length} selected
      </Badge>
    {/if}
    {#if renderMsg}
      <span class="max-w-[38vw] truncate text-[0.6875rem] text-success" title={renderMsg}>{renderMsg}</span>
    {/if}
    {#if saveEditMsg}
      <span class="max-w-[38vw] truncate text-[0.6875rem] text-success" title={saveEditMsg}>{saveEditMsg}</span>
    {/if}
    <FullscreenButton />
    {#if aiEnabled()}
      <Button
        variant={chatOpen ? 'default' : 'ghost'}
        class="max-sm:px-2"
        onclick={() => (chatOpen = !chatOpen)}
        title="{chatBackend}{chatBaseUrl ? ' @ ' + chatBaseUrl : ''}{!chatAvailable ? ' (offline)' : ''}"
      >
        <Sparkles size={14} /><span class="max-sm:sr-only">AI Edit</span>
        {#if !chatAvailable}<span class="size-1.5 rounded-full bg-warning"></span>{/if}
      </Button>
    {/if}
    <Button
      variant={sourceOpen ? 'secondary' : 'ghost'}
      class="max-sm:px-2"
      onclick={() => (sourceOpen = !sourceOpen)}
      aria-expanded={sourceOpen}
      title="{sourceOpen ? 'Hide' : 'Show'} source videos"
      aria-label="Source videos"
    >
      <Film size={14} /><span class="max-sm:sr-only">Source</span>
    </Button>
    <Button
      variant="ghost"
      class="hidden md:inline-flex"
      onclick={doSaveEdit}
      disabled={saveDisabled}
      title={saveTitle}
    >
      <Save size={14} /> Save
    </Button>
    {#if editId}
      <Button
        variant="ghost"
        size="icon"
        class="hidden md:inline-flex"
        onclick={saveAsNew}
        disabled={!clips.length}
        aria-label="Save as a new edit"
        title="Save as a new edit"
      >
        <FilePlus size={14} />
      </Button>
    {/if}
    <Button
      variant={optionsOpen ? 'secondary' : 'ghost'}
      size="icon"
      class="hidden md:inline-flex"
      onclick={() => (optionsOpen = !optionsOpen)}
      aria-label="Edit settings"
      title="Edit settings (aspect ratio, quality)"
    >
      <Settings size={14} />
    </Button>
    <!-- The edit's quality, as a chip that opens its settings: a phone has no
		     Settings button up here. -->
    <Button
      variant="ghost"
      size="xs"
      class="md:hidden"
      onclick={() => (optionsOpen = true)}
      aria-label="Edit settings: quality {editQuality === 'max' ? 'Max' : 'Standard'}"
      title="Edit settings (aspect ratio, quality)"
    >
      {editQuality === 'max' ? 'Max' : 'Std'}
    </Button>
    <Button
      variant="secondary"
      class="rounded-full"
      onclick={requestExport}
      disabled={rendering || !clips.length}
      title="Queue this edit for baking and rendering"
    >
      {#if rendering}<Spinner class="size-3.5" />{:else}<Upload size={14} class="md:inline max-md:hidden" />{/if}
      Export
    </Button>
  </div>

  {#if editPrompt}
    <!-- The request this edit was made from, carried in the snapshot. -->
    <div
      class="flex shrink-0 items-center gap-1.5 border-b border-border bg-card px-3 py-1 md:col-start-2 md:row-start-2"
      title={editPrompt}
    >
      <span class="shrink-0 text-[0.625rem] font-bold tracking-wider text-muted-foreground/80 uppercase">Prompt</span>
      <span class="min-w-0 truncate text-[0.71875rem] text-muted-foreground">“{editPrompt}”</span>
    </div>
  {/if}

  {#if chatOpen}
    <!-- GenAI chat drawer -->
    <div class="fixed right-0 top-[52px] bottom-0 w-80 bg-card border-l border-border z-40 flex flex-col shadow-xl">
      <div class="flex items-center justify-between px-3 py-2 border-b border-border">
        <span class="font-[650] text-[0.8125rem]">Ask the editor</span>
        <Button variant="ghost" size="xs" onclick={() => (chatOpen = false)}><X size={14} /></Button>
      </div>
      <div class="flex-1 overflow-y-auto p-3 space-y-3">
        {#if !chatMessages.length}
          <div class="text-[0.71875rem] text-muted-foreground space-y-2">
            {#if !chatAvailable}
              <p class="text-warning">
                AI editor offline. Make sure the AVE server is running, the genai-editor CLI exists, and the model
                backend ({chatBackend} at {chatBaseUrl || 'default'}) is up.
              </p>
            {/if}
            <p>
              Backend: <span class="font-mono">{chatBackend}</span>{#if chatBaseUrl}@ {chatBaseUrl}{/if} — model:
              <span class="font-mono">{chatModel || 'default'}</span>
            </p>
            <p>Describe the video you want. Examples:</p>
            <ul class="list-disc pl-4 space-y-1">
              {#each EXAMPLE_PROMPTS as p}
                <li>
                  <button class="cursor-pointer hover:text-primary text-left" onclick={() => (chatInput = p)}>
                    {p}
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {:else}
          {#each chatMessages as m}
            <div class="flex {m.role === 'user' ? 'justify-end' : 'justify-start'}">
              <div
                class="max-w-[90%] rounded-lg px-2.5 py-1.5 text-[0.75rem] {m.role === 'user'
                  ? 'bg-primary text-primary-foreground'
                  : m.role === 'status'
                    ? 'bg-muted text-muted-foreground italic'
                    : 'bg-muted text-foreground'}"
              >
                <div class="whitespace-pre-line">{m.text}</div>
                {#if m.editFilename}
                  {@const editFilename = m.editFilename}
                  <Button size="xs" class="mt-2 w-full" onclick={() => openEditGuarded(editFilename)}>
                    <FolderOpen size={12} /> Load edit
                  </Button>
                {/if}
                {#if m.saveAction && isDirty}
                  <Button size="xs" class="mt-2 w-full" onclick={doSaveEdit}><Save size={12} /> Save this edit</Button>
                {/if}
              </div>
            </div>
          {/each}
        {/if}
      </div>
      <form
        class="p-3 border-t border-border"
        onsubmit={(e) => {
          e.preventDefault()
          sendChat()
        }}
      >
        <div class="flex gap-2">
          <Input
            class="flex-1"
            bind:value={chatInput}
            placeholder={chatBusy ? 'Send any message to stop the current edit...' : 'Make a 45-second reel...'}
          />
          <Button
            variant={chatBusy ? 'destructive' : 'default'}
            type="submit"
            disabled={!chatBusy && !chatInput.trim()}
          >
            {#if chatBusy}<Square size={12} />{:else}<Send size={12} />{/if} {chatBusy ? 'Stop' : 'Send'}
          </Button>
        </div>
        {#if chatBusy}<Spinner class="size-3.5 mt-2" />{/if}
      </form>
    </div>
  {/if}

  <!-- Source selector -->
  <!-- Main area: assembled preview (left) + segments panel (right) -->
  <div class="relative flex-1 min-h-0 flex overflow-hidden md:col-start-2 md:row-start-3">
    <!-- Assembled video preview (hidden when no clips; used for assembled playback) -->
    <div class="relative flex-1 min-w-0 flex flex-col items-center justify-center bg-muted overflow-hidden">
      {#if cropDraft && clipTab === 'crop' && clipFilterMenu && selectedClip && cropDraft.clipId === selectedClip.id}
        <CropStage
          src={previewUrl(selectedClip.source)}
          sourceCrop={sourceCropFor(selectedClip.source)}
          time={cropStageTime(selectedClip)}
          label={selectedClip.source}
          box={draftBox}
          lock={!cropDraft.free}
          canApply={cropDraftDirty}
          onchange={setDraftBox}
          onmeta={(d) => {
            const real = useProxies ? readyProxies.get(selectedClip!.source) : null
            const sc = sourceCropFor(selectedClip!.source)
            stagePic = { w: (real?.width ?? d.w) * (sc?.width ?? 1), h: (real?.height ?? d.h) * (sc?.height ?? 1) }
          }}
          onapply={applyCropDraft}
          oncancel={cancelCropDraft}
        />
      {/if}
      {#if videoUrl}
        <!-- The preview is the output frame, not the source: it holds the
				     render's aspect ratio so subtitle placement is WYSIWYG. -->
        <div class="flex min-h-0 w-full flex-1 items-center justify-center p-2 md:p-4">
          <!-- Clipped to the output frame, because that is all the render has:
				     a clip scaled or moved past an edge is cut off there, and
				     without this the preview drew it over the editor's own UI. -->
          <div
            bind:this={previewFrameEl}
            class="relative overflow-hidden bg-black"
            style="aspect-ratio:{frameAspect};max-height:100%;max-width:100%;height:100%;container-type:size"
          >
            <!-- The band: the project's ratio, centred, exactly as the render
					     places it. A clip's own crop does not move the band; it changes
					     the picture fitted inside it. -->
            <div
              class="absolute overflow-hidden bg-black"
              style="top:{mainBoxPct.top}%;height:{mainBoxPct.height}%;left:{mainBoxPct.left}%;width:{mainBoxPct.width}%;{resolvedMainClip?.gap ||
              coverTrack > 0 ||
              hiddenTracks.includes(0)
                ? 'visibility:hidden;'
                : ''}"
            >
              <!-- The content box: the clip's ratio, centred in the band. It is the
						     whole band when the clip takes the project ratio, and a smaller
						     box (letterboxed/pillarboxed by the black band behind it) when the
						     clip asks for its own frame. -->
              <div
                class="absolute overflow-hidden {selectedClipId === playheadClip?.id ? 'ring-2 ring-info' : ''}"
                style="top:{contentPct.top}%;height:{contentPct.height}%;left:{contentPct.left}%;width:{contentPct.width}%;opacity:{mainOpacity};{clipRotateOf(
                  playheadClip,
                )
                  ? `transform:rotate(${clipRotateOf(playheadClip)}deg);`
                  : ''}"
                onpointerdown={(e) => {
                  if (!playheadClip) return
                  // Dragging the crop box: the box handles it, not the clip.
                  if (cropEditing) return
                  // A selected main clip moves like a layer; the first press only selects it.
                  if (selectedClipId === playheadClip.id) {
                    // With a container, or zoomed in place, a drag moves the picture inside its box.
                    if (inContainer(playheadClip) || (zoomOf(playheadClip) && !playheadClip.layout))
                      startPan(e, playheadClip)
                    else startOverlayLayoutMove(e, playheadClip)
                  } else selectClip(playheadClip.id, { seek: false })
                }}
                role="button"
                tabindex="0"
                aria-label="Main video layer"
              >
                <!-- svelte-ignore a11y_media_has_caption -->
                <video
                  bind:this={videoEl}
                  src={videoUrl}
                  ontimeupdate={onTimeUpdate}
                  onloadedmetadata={onLoadedMetadata}
                  onseeked={releaseHeldFrame}
                  oncanplay={releaseHeldFrame}
                  onwaiting={() => (mainWaiting = true)}
                  onplaying={() => (mainWaiting = false)}
                  onemptied={() => (mainWaiting = true)}
                  onpause={onPause}
                  onplay={onPlay}
                  playsinline
                  controls={false}
                  class="w-full h-full {bandFit}"
                  style="{blurStyle(playheadClip)}{viewBoxStyle(previewSourceCrop)}{fillsBand && !stretching
                    ? previewCropPosition
                    : ''}{lutData && previewLut && !comparing && lutCanvasOk ? 'visibility:hidden;' : ''}"
                ></video>
                <!-- The outgoing source's last frame, over the video while the next
							     one loads (see switchSource). The graded canvas keeps its own
							     last frame, so this only shows over the plain video. -->
                <canvas
                  bind:this={holdCanvas}
                  class="absolute inset-0 w-full h-full pointer-events-none {bandFit}"
                  style={
                    holdingFrame && !(lutData && previewLut && !comparing && lutCanvasOk) ? '' : 'visibility:hidden;'
                  }
                ></canvas>
                {#if lutData && previewLut && videoEl}
                  <div
                    class="absolute inset-0 pointer-events-none"
                    style="{blurStyle(playheadClip)}{comparing ? 'visibility:hidden;' : ''}"
                  >
                    <!-- LutCanvas takes a new grade in place. It is rebuilt when the
									     framing changes, or the crop it made to the source at mount
									     is the wrong one. -->
                    {#key
                      `${contentAspectKey}:${contentAspect.toFixed(4)}:${stretching}:${JSON.stringify(previewSourceCrop)}:${previewCropOffset.x},${previewCropOffset.y}`
                    }
                      <LutCanvas
                        {videoEl}
                        {lutSize}
                        {lutData}
                        aspect={fillsBand ? contentAspect : null}
                        stretch={stretching}
                        sourceCrop={previewSourceCrop}
                        offset={previewCropOffset}
                        onstatus={(ok) => (lutCanvasOk = ok)}
                      />
                    {/key}
                  </div>
                {/if}
                {#if outlineOf(playheadClip)}
                  <div class="pointer-events-none absolute inset-0" style={outlineStyle(playheadClip)}></div>
                {/if}
                {#if comparing}
                  <div class="absolute inset-x-0 top-0 flex justify-center p-1 pointer-events-none">
                    <span class="rounded bg-black/70 px-2 py-0.5 text-[0.625rem] text-white/80">Original</span>
                  </div>
                {/if}
                {#if lutData && previewLut && !lutCanvasOk}
                  <!-- WebGL2 is unavailable (common in Android WebViews / some PWAs), so
								     the graded canvas cannot draw. Say so, rather than showing an
								     ungraded picture with no explanation. -->
                  <div class="absolute inset-x-0 bottom-0 flex justify-center p-1 pointer-events-none">
                    <span class="rounded bg-black/70 px-2 py-0.5 text-[0.625rem] text-white/80">
                      Grade preview unavailable on this device
                    </span>
                  </div>
                {/if}
              </div>
            </div>

            <!-- No grab handles on the picture: a selected clip is outlined in the
					     accent colour and sized, placed and turned from the Transform
					     sheet, or dragged straight on the preview. -->

            <!-- Multi-track layer previews -->
            {#each layerElements as { clip, sourceTime, upcoming } (clip.id)}
              <!-- A reference's pieces all move and resize the reference itself. -->
              {@const owner = clips.find((c) => c.id === clip.referenceId) ?? clip}
              {@const selected = selectedClipId === owner.id && !upcoming}
              <div
                class="absolute overflow-hidden z-30 group {clip.cutout ? '' : 'bg-black'} {selected
                  ? 'ring-2 ring-info'
                  : 'hover:ring-1 hover:ring-info/50'}"
                class:cursor-move={selected}
                style="{clipLayoutStyle(clip)}{upcoming
                  ? 'visibility:hidden;pointer-events:none;'
                  : (clip.track ?? 0) < coverTrack || hiddenTracks.includes(clip.track ?? 0)
                    ? 'visibility:hidden;'
                    : `opacity:${layerOpacity(clip, assembledTime)};`}"
                onpointerdown={(e) => startOverlayLayoutMove(e, owner)}
                role="button"
                tabindex={upcoming ? -1 : 0}
                aria-hidden={upcoming}
                aria-label="Overlay video layer track {clip.track}"
              >
                <video
                  use:registerOverlayVideo={clip.id}
                  use:maybeCutout={
                    clip.cutout && {
                      cutout: cutouts[clip.cutout.id] ?? null,
                      region: canViewBox ? layerViewCrop(clip, true) : null,
                      stretch: Boolean(clipCropOf(clip)?.stretch),
                      area: blurAreaOf(clip),
                      line: cutoutLines[clip.id] ?? null,
                    }
                  }
                  src={previewUrl(clip.source)}
                  class="w-full h-full {clipCropOf(clip)?.stretch ? 'object-fill' : 'object-cover'}"
                  style="{blurStyle(clip)}{viewBoxStyle(layerViewCrop(clip, true))}{clipRotateOf(owner)
                    ? `transform:rotate(${clipRotateOf(owner)}deg);`
                    : ''}"
                  playsinline
                  controls={false}
                  muted={!!clip.muted}
                  preload="auto"
                  onloadedmetadata={(e) => {
                    e.currentTarget.currentTime = sourceTime
                    // A layer that moved to its proxy mid-playback was stopped by the reload.
                    if (playingAssembled && !mainWaiting && !upcoming) e.currentTarget.play().catch(() => {})
                  }}
                ></video>
                {#if outlineOf(clip) && clip.cutout}
                  {@const line = outlineOf(clip) as Extract<api.ClipFilter, { type: 'outline' }>}
                  <!-- The outer half of a doubled stroke: what is inside the shape is masked
									     off, so a widened shape's inner edges are not drawn. -->
                  <svg
                    bind:this={cutoutLines[clip.id]}
                    class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                    style={clipRotateOf(owner) ? `transform:rotate(${clipRotateOf(owner)}deg);` : ''}
                    aria-hidden="true"
                  >
                    <mask
                      id="outside-{clip.id}"
                      maskUnits="userSpaceOnUse"
                      x="-50%"
                      y="-50%"
                      width="200%"
                      height="200%"
                    >
                      <rect x="-50%" y="-50%" width="200%" height="200%" fill="white" />
                      <path data-shape fill="black" />
                    </mask>
                    <path
                      data-shape
                      mask="url(#outside-{clip.id})"
                      fill="none"
                      stroke="#{line.color}"
                      stroke-linejoin="round"
                      style="stroke-width:{(line.width / 5.4).toFixed(3)}cqmin"
                    />
                  </svg>
                {:else if outlineOf(clip)}
                  <div
                    class="pointer-events-none absolute inset-0"
                    style="{outlineStyle(clip)}{clipRotateOf(owner)
                      ? `transform:rotate(${clipRotateOf(owner)}deg);`
                      : ''}"
                  ></div>
                {/if}
                <!-- Track badge so it is obvious which layer is which -->
                <div
                  class="absolute top-0.5 left-0.5 px-1 py-0.5 rounded text-[0.5625rem] font-bold leading-none bg-black/60 text-white/90 pointer-events-none select-none"
                >
                  Track {clip.track}
                </div>
              </div>
            {/each}

            <!-- Shapes: above the video layers (z-30), below text and subtitles
					     (z-35), as in the render. backdrop-filter blurs whatever is under
					     the shape; the strength is px at 1080 lines, scaled to this frame
					     with cqh so it matches the render at any preview size. -->
            {#each activeShapes as sh (sh.id)}
              {@const sel = selectedShapeId === sh.id}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="absolute z-[33] {sel
                  ? 'cursor-move outline-2 outline-primary outline-dashed'
                  : 'cursor-pointer'}"
                style={layoutFrameStyle(sh.layout)}
                onpointerdown={(e) => {
                  if (sel) startLayoutMove(e, shapeTarget(sh))
                  else {
                    e.stopPropagation()
                    selectShape(sh.id, { seek: false })
                  }
                }}
              >
                <div
                  class="absolute inset-0 overflow-hidden {sh.shape === 'ellipse' ? 'rounded-[50%]' : ''}"
                  style="backdrop-filter:blur({(sh.blur / 10.8).toFixed(3)}cqh); -webkit-backdrop-filter:blur({(
                    sh.blur / 10.8
                  ).toFixed(3)}cqh); background:{sh.color
                    ? `color-mix(in srgb, ${sh.color} ${Math.round(sh.opacity * 100)}%, transparent)`
                    : 'transparent'};"
                ></div>
                {#if sel}
                  {#each RESIZE_HANDLES as handle (handle)}
                    <div
                      class="bg-primary border border-white rounded-sm z-40"
                      style={resizeHandleStyle(handle)}
                      onpointerdown={(e) => startLayoutResize(e, shapeTarget(sh), handle)}
                      role="slider"
                      tabindex="0"
                      aria-label="Resize shape {handle}"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      aria-valuenow={Math.round(sh.layout.width)}
                    ></div>
                  {/each}
                {/if}
              </div>
            {/each}

            {#each textOverlays.filter((o) => assembledTime >= o.inTime && assembledTime <= o.outTime) as o (o.id)}
              <!-- Each overlay carries its own placement and is dragged directly.
						     Above the video layers (z-30), as the render burns text in on top
						     of every layer. The holder runs to the bottom of the frame, so it
						     lets clicks through to the layers and only the text catches them. -->
              <div
                class="absolute z-[35] flex pointer-events-none *:pointer-events-auto {alignClass(
                  overlayPos(o).halign,
                )}"
                style="top:{clampToBand(overlayPos(o).top, overlayPos(o).size)}%;left:{overlayPos(o)
                  .margin}%;right:{overlayPos(o).margin}%;bottom:0;align-items:flex-start;cursor:{draggingSub
                  ? 'grabbing'
                  : 'grab'};touch-action:none"
                onpointerdown={(e) => startOverlayDrag(e, o)}
                role="slider"
                tabindex="0"
                aria-label="Text overlay vertical position"
                aria-valuemin="0"
                aria-valuemax="95"
                aria-valuenow={Math.round(overlayPos(o).top)}
                onkeydown={(e) => onOverlayKey(e, o)}
              >
                <!-- Double-click edits the text where it sits, so what you type is
							     laid out in the same box the render will use. -->
                <!-- Rebuilt when an edit starts or ends: typing leaves text nodes Svelte
							     does not know about, which would otherwise stay beside the committed
							     text and show a line twice. -->
                {#key inlineEditId === o.id}
                  <span
                    class="whitespace-pre-wrap"
                    data-overlay-text={o.id}
                    contenteditable={inlineEditId === o.id}
                    spellcheck="false"
                    role="textbox"
                    tabindex="-1"
                    aria-label="Overlay text"
                    ondblclick={(e) => startInlineEdit(o, e.currentTarget as HTMLElement)}
                    onblur={(e) => commitInlineEdit(o, e.currentTarget as HTMLElement)}
                    onkeydown={(e) => {
                      if (inlineEditId !== o.id) return
                      e.stopPropagation()
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        ;(e.currentTarget as HTMLElement).blur()
                      }
                    }}
                    style="{overlayPreviewStyle};{o.color ? ` color:${o.color};` : ''} background:{overlayBackground(
                      o,
                    )}; font-weight:{o.fontWeight ?? 400}; font-style:{o.italic
                      ? 'italic'
                      : 'normal'}; font-synthesis:style; font-family:'{o.font ??
                    defaultFont ??
                    BUILTIN_FONT}', system-ui, sans-serif; font-size:{previewFontSize(fittedSize(o))};{o.outline
                      ? ` -webkit-text-stroke:${((2 * o.outline) / frame.height) * 100}cqh #000; paint-order:stroke fill;`
                      : ''}{o.shadow?.enabled
                      ? ` text-shadow:${api.shadowCss(o.shadow, frame.height)};`
                      : ''} text-align:{textAlign(overlayPos(o).halign)}; outline:{inlineEditId === o.id
                      ? '1px solid var(--color-primary)'
                      : editingTextId === o.id
                        ? '1px dashed var(--color-primary)'
                        : 'none'}; cursor:{inlineEditId === o.id ? 'text' : 'inherit'};"
                  >
                    {o.text}
                  </span>
                {/key}
              </div>
            {/each}
            {#if showSubtitles && assembledSubs.length > 0}
              <!-- Mirrors the MLT subtitle box: top edge and side margins as
						     percentages of the frame, text pinned to the top of the box.
						     Drag it to place it; the strip below sets exact numbers.
						     Always mounted while subtitles are on, so it stays grabbable
						     between lines — it shows a placeholder when none is active. -->
              <div
                class="absolute z-[35] flex pointer-events-none *:pointer-events-auto {subAlignClass}"
                style="top:{clampToBand(
                  subtitlePos.top,
                  subtitlePos.size,
                )}%;left:{subtitlePos.margin}%;right:{subtitlePos.margin}%;bottom:0;align-items:flex-start;cursor:{draggingSub
                  ? 'grabbing'
                  : 'grab'};touch-action:none"
                onpointerdown={startSubDrag}
                role="slider"
                tabindex="0"
                aria-label="Subtitle vertical position"
                aria-valuemin="0"
                aria-valuemax="95"
                aria-valuenow={Math.round(subtitlePos.top)}
                onkeydown={onSubKey}
              >
                <!-- Rebuilt when an edit starts or ends. Typing leaves text nodes in the
							     element that Svelte does not know about, which would otherwise stay
							     on the frame in front of every line after this one. -->
                {#key inlineSubId}
                  <span
                    class="whitespace-pre-wrap text-white"
                    class:italic={currentSourceSubs.length === 0}
                    class:opacity-55={currentSourceSubs.length === 0}
                    data-subtitle-text
                    contenteditable={!!typingSub}
                    spellcheck="false"
                    role="textbox"
                    tabindex="-1"
                    aria-label="Subtitle text"
                    onpointerdown={(e) => {
                      if (typingSub) e.stopPropagation()
                    }}
                    onpointerup={subTap}
                    ondblclick={(e) => {
                      const sub = currentSourceSubs[0]
                      if (sub && !typingSub) {
                        e.stopPropagation()
                        editSub(sub)
                      }
                    }}
                    onblur={(e) => {
                      if (typingSub) commitSubInline(e.currentTarget as HTMLElement)
                    }}
                    onkeydown={(e) => {
                      if (!typingSub) return
                      e.stopPropagation()
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        ;(e.currentTarget as HTMLElement).blur()
                      }
                    }}
                    style="font-family:'{defaultFont ??
                    BUILTIN_FONT}', system-ui, sans-serif; font-weight:{defaultFontWeight ??
                    400}; font-style:{defaultFontItalic
                      ? 'italic'
                      : 'normal'}; font-synthesis:style; font-size:{subPreviewFontSize};text-shadow: {subtitleShadow?.enabled
                      ? api.shadowCss(subtitleShadow, frame.height)
                      : subtitleOutline != null
                        ? 'none'
                        : '0 1px 6px #000, 0 0 12px #000'};{subtitleOutline
                      ? ` -webkit-text-stroke:${((2 * subtitleOutline) / frame.height) * 100}cqh #000; paint-order:stroke fill;`
                      : ''} background: {draggingSub
                      ? 'rgba(0,0,0,0.5)'
                      : api.backgroundCss(
                          subtitleBackground,
                        )}; padding: 3px 10px; border-radius: 4px; text-align: {subTextAlign}; outline:{typingSub
                      ? '1px solid var(--color-primary)'
                      : draggingSub
                        ? '1px dashed var(--color-primary)'
                        : selectedSub && currentSourceSubs.some((x) => x.id === selectedSubId)
                          ? '1px dashed var(--color-primary)'
                          : 'none'}; cursor:{typingSub ? 'text' : 'inherit'};"
                  >
                    {typingSub
                      ? typingSub.text
                      : currentSourceSubs.length
                        ? currentSourceSubs.map((s) => s.text).join('\n')
                        : 'Subtitle position'}
                  </span>
                {/key}
              </div>
            {/if}
          </div>
        </div>
        {@render transport()}
        <!-- Shape and layout strips sit below the frame, not in it: inside it the
				     video layers (z-30) cover them. -->
        <!-- The selected shape has one dialog, the Shape sheet (form, blur, fill,
			     opacity, delete). The strip is only the way in; drag the shape on
			     the frame to place it. -->
        {#if selectedShape}
          <div
            class="flex w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border bg-card px-2.5 py-1.5"
          >
            <span class="text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase">Shape</span>
            <Button
              variant={shapeSheetOpen ? 'default' : 'outline'}
              size="xs"
              aria-pressed={shapeSheetOpen}
              onclick={(e) => {
                shapeSheetAnchor = (e.currentTarget as HTMLElement).getBoundingClientRect()
                shapeSheetOpen = !shapeSheetOpen
              }}
              title="Form, blur, fill and opacity of this shape"
            >
              <Square size={12} /> Shape style
            </Button>
          </div>
        {/if}
        {#if selectedAudio}
          <div
            class="flex w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border bg-card px-2.5 py-1.5"
          >
            <span class="text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase">Audio</span>
            <Button
              variant={audioSheetOpen ? 'default' : 'outline'}
              size="xs"
              aria-pressed={audioSheetOpen}
              onclick={(e) => {
                audioSheetAnchor = (e.currentTarget as HTMLElement).getBoundingClientRect()
                audioSheetOpen = !audioSheetOpen
              }}
              title="Volume of this audio clip"
            >
              <Volume1 size={12} /> Volume {Math.round((selectedAudio.volume ?? 1) * 100)}%
            </Button>
          </div>
        {/if}
        <!-- Exact numbers for what the drag does roughly. Percentages of the
				     frame, so they hold if the output resolution changes. Available
				     before subtitles exist, so placement can be set up front. -->
        {#if primaryText?.pos}
          <!-- A text layer has one dialog, the Text sheet: font, size, outline,
					     shadow, box and layout (case, align, position, "All", saved
					     styles). The strip is only the way in. The text itself is edited
					     on the frame by double-clicking it. -->
          <div
            class="flex w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border bg-card px-2.5 py-1.5"
          >
            <span class="m-0 text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase">Text</span>
            {#if selectedTextIds.size > 1}
              <Badge title="Changes here apply to every selected text">{selectedTextIds.size} selected</Badge>
            {/if}
            <Button
              variant={subStyleOpen && styleFor === 'text' ? 'default' : 'outline'}
              size="xs"
              aria-pressed={subStyleOpen && styleFor === 'text'}
              onclick={(e) => openTextStyle(e, 'text')}
              title="Font, size, outline, shadow, box and layout of this text"
            >
              <Type size={12} /> Text style
            </Button>
            <Button
              variant="outline"
              size="xs"
              onclick={() => {
                editingTextId = null
                multiSel = multiSel.filter((k) => !k.startsWith('text:'))
                subStyleOpen = false
              }}
              title="Done with this text"
            >
              <Check size={12} /> Done
            </Button>
          </div>
        {/if}
      {:else if !status}
        <!-- Status has not come back yet: not the same as an empty project. -->
        <Spinner class="size-6 text-muted-foreground" aria-label="Loading project" />
      {:else}
        <div class="w-full max-w-sm p-4">
          <EmptyState
            icon={Film}
            title="No videos in this project"
            description="Upload footage on the project page, then come back to cut it."
          >
            <Button href="/project/{name}"><Upload size={14} /> Upload videos</Button>
          </EmptyState>
        </div>
      {/if}
    </div>

    <!-- Source panel: closed by default, slides in from the right over the
		     editor. A slim tab on the right edge opens it, as does Source above. -->
    {#if !sourceOpen}
      <button
        class="absolute top-1/2 right-0 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-l-md border border-r-0 border-border bg-card px-1 py-3 text-muted-foreground shadow-sm hover:text-primary"
        onclick={() => (sourceOpen = true)}
        aria-label="Show source videos"
        title="Show source videos"
      >
        <ChevronLeft size={14} /><span
          class="text-[0.625rem] font-semibold tracking-wider uppercase [writing-mode:vertical-rl]"
        >
          Source
        </span>
      </button>
    {/if}
    <div
      class="absolute inset-y-0 right-0 z-30 flex w-80 max-w-[85vw] flex-col overflow-hidden border-l border-border bg-card shadow-xl transition-transform duration-200 {sourceOpen
        ? 'translate-x-0'
        : 'pointer-events-none translate-x-full'}"
      aria-hidden={!sourceOpen}
      inert={!sourceOpen}
    >
      <div class="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <span class="flex-1 text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase">Source</span>
        {#if (status?.videos ?? []).some((v) => v.segments?.length)}
          <span class="text-[0.6875rem] text-muted-foreground/80">
            {(status?.videos ?? []).reduce((n, v) => n + (v.segments?.length ?? 0), 0)} moments
          </span>
        {/if}
        <Button
          variant="ghost"
          size="icon-xs"
          onclick={() => (sourceOpen = false)}
          aria-label="Hide source videos"
          title="Hide source videos"
        >
          <ChevronRight size={14} />
        </Button>
      </div>
      <div class="flex-1 overflow-y-auto p-2">
        <div class="grid grid-cols-2 gap-2">
          {#each status?.videos ?? [] as v (v.name)}
            {@const dur = videoDurations[v.name] ?? status?.mediaDurations?.[v.name]}
            <!-- The whole video: its first frame, name and length -->
            <div class="group relative aspect-square overflow-hidden rounded-md border border-border bg-muted">
              <img
                class="absolute inset-0 size-full object-cover"
                src={api.publicFilePosterUrl(name, v.name)}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <div
                class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 pt-4 pb-1 text-white"
              >
                <div class="truncate font-mono text-[0.65625rem] font-semibold" title={v.name}>
                  {v.name.replace(/\.[^.]+$/, '')}
                </div>
                {#if dur}<div class="text-[0.625rem] opacity-75">{formatTime(dur)}</div>{/if}
              </div>
              <Button
                variant="secondary"
                size="icon-xs"
                class="rounded-full absolute top-1 right-1 border-0 bg-black/55 text-white hover:bg-black/75"
                onclick={() => openPreview(v.name)}
                aria-label="Preview {v.name}"
                title="Preview"
              >
                <Eye size={12} />
              </Button>
              {#if dur}
                <Button
                  variant="secondary"
                  size="icon-xs"
                  class="rounded-full absolute top-1 left-1 border-0 bg-black/55 text-white hover:bg-primary"
                  onclick={() => addClipFromSegment(v.name, 0, dur)}
                  aria-label="Add the whole video"
                  title="Add the whole video"
                >
                  <Plus size={12} />
                </Button>
              {/if}
            </div>
            <!-- Its key moments -->
            {#each v.segments ?? [] as seg (seg.start)}
              <div
                class="relative flex aspect-square flex-col overflow-hidden rounded-md border border-border bg-card p-1.5 hover:border-input"
              >
                <div class="flex items-center gap-1 pr-6 text-[0.625rem] text-muted-foreground">
                  <span class="font-mono">{formatTime(seg.start)}</span><span aria-hidden="true">·</span><span>
                    {(seg.end - seg.start).toFixed(1)}s
                  </span>
                </div>
                <p class="mt-1 line-clamp-5 flex-1 text-[0.6875rem] leading-snug">{seg.preview || seg.text}</p>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  class="rounded-full absolute top-1 right-1"
                  onclick={() => openPreview(v.name, seg.start)}
                  aria-label="Preview this moment"
                  title="Preview"
                >
                  <Eye size={12} />
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  class="self-start px-1"
                  onclick={() => addClipFromSegment(v.name, seg.start, seg.end)}
                  title="Add to timeline"
                >
                  <Plus size={12} /> Add
                </Button>
              </div>
            {/each}
          {/each}
        </div>
        {#if !status}
          <div class="flex justify-center py-6">
            <Spinner class="size-5 text-muted-foreground" aria-label="Loading sources" />
          </div>
        {:else if !status.videos?.length}
          <EmptyState
            compact
            icon={Film}
            title="No source videos"
            description="Videos you upload to this project are listed here."
          />
        {/if}
      </div>
    </div>
  </div>

  <!-- The Text sheet's Layout tab: case, alignment, position and "All" for the
	     text layer being edited. -->
  {#snippet textLayout()}
    {#if primaryText?.pos}
      {@const target = primaryText.pos}
      <div class="flex flex-col gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex gap-1">
            {#each
              [
                ['left', AlignLeft],
                ['centre', AlignCenter],
                ['right', AlignRight],
              ] as const as [val, AlignIcon] (val)
            }
              <Button
                variant={target.halign === val ? 'default' : 'outline'}
                size="xs"
                onclick={() => {
                  target.halign = val as 'left' | 'centre' | 'right'
                  applyPosToAll()
                }}
                title="Align {val}"
                aria-label="Align {val}"
              >
                <AlignIcon size={12} />
              </Button>
            {/each}
          </div>
          <div class="flex gap-1">
            <Button
              variant="outline"
              size="xs"
              onclick={() => setOverlayCase('upper')}
              title="CAPITALIZE"
              aria-label="Capitalize"
            >
              <CaseUpper size={14} />
            </Button>
            <Button
              variant="outline"
              size="xs"
              onclick={() => setOverlayCase('lower')}
              title="small"
              aria-label="Small"
            >
              <CaseLower size={14} />
            </Button>
            <Button
              variant="outline"
              size="xs"
              onclick={() => setOverlayCase('sentence')}
              title="Sentence case"
              aria-label="Sentence case"
            >
              <TextInitial size={14} />
            </Button>
            <Button
              variant="outline"
              size="xs"
              onclick={() => setOverlayCase('title')}
              title="Title Case"
              aria-label="Title Case"
            >
              <CaseSensitive size={14} />
            </Button>
          </div>
          <label
            class={buttonVariants({ variant: 'outline', size: 'xs' })}
            title="Apply changes to every text overlay, not just the selected ones"
          >
            <Checkbox bind:checked={applyOverlayToAll} />
            All
          </label>
          <Button
            variant="outline"
            size="xs"
            onclick={() => {
              Object.assign(target, api.TEXT_POS_DEFAULT)
              applyPosToAll()
            }}
          >
            <RotateCcw size={12} /> Reset
          </Button>
        </div>
        <RulerSlider
          label="Y"
          value={target.top}
          min={0}
          max={95}
          step={0.5}
          tick={5}
          pxPerUnit={3}
          format={(v) => `${v.toFixed(1)}%`}
          onchange={(v) => {
            target.top = v
            applyPosToAll()
          }}
        />
        <RulerSlider
          label="Inset"
          value={target.margin}
          min={0}
          max={40}
          step={1}
          tick={5}
          pxPerUnit={3}
          format={(v) => `${Math.round(v)}%`}
          onchange={(v) => {
            target.margin = v
            applyPosToAll()
          }}
        />
      </div>
    {/if}
  {/snippet}

  <!-- Picking a text style: one picker for the subtitles and the text layers. -->
  {#snippet stylePicker(apply: (p: api.TextPreset) => void, label: string)}
    {#if textStyles.length}
      <NativeSelect
        bind:value={() => '', () => {}}
        size="sm"
        class="w-auto max-w-[140px]"
        aria-label={label}
        title={label}
        onchange={(e) => {
          const p = textStyles.find((x) => x.id === e.currentTarget.value)
          if (p) apply(p)
          e.currentTarget.value = ''
        }}
      >
        <option value="">Style…</option>
        {#each textStyles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
      </NativeSelect>
    {/if}
  {/snippet}

  <!-- Transport, under the preview: a frame back, play, a frame on. -->
  <!-- A layer's name on its row: it stays at the left edge as the timeline scrolls. -->
  {#snippet layerChip(kind: LayerKind, track: number)}
    {#if layerName(kind, track)}
      <span
        data-layer-name="{kind}:{track}"
        class="pointer-events-none sticky left-1 z-30 -mt-1.5 block w-fit max-w-40 truncate rounded bg-muted px-1 text-[0.5625rem] leading-3 font-medium text-foreground/90"
      >
        {layerName(kind, track)}
      </span>
    {/if}
  {/snippet}
  {#snippet trackVisibility(track: number)}
    {@const hidden = hiddenTracks.includes(track)}
    <button
      class="grid size-6 shrink-0 place-items-center rounded-md hover:bg-muted/50 {hidden
        ? 'text-primary'
        : 'text-muted-foreground'}"
      onclick={() => toggleTrackHidden(track)}
      aria-pressed={hidden}
      aria-label="{hidden ? 'Show' : 'Hide'} video layer {track + 1}"
      title="{hidden
        ? 'Show'
        : 'Hide'} this layer's picture. Its sound keeps playing, and a reference can still show it."
    >
      {#if hidden}<EyeOff size={15} />{:else}<Eye size={15} />{/if}
    </button>
  {/snippet}
  {#snippet transport()}
    <div class="relative flex w-full shrink-0 items-center justify-center gap-1 px-3 pb-1.5 md:pb-2">
      <Button
        variant="ghost"
        size="icon"
        onclick={() => stepFrames(-1)}
        disabled={!clips.length}
        aria-label="Previous frame"
        title="Previous frame (←)"
      >
        <StepBack size={16} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-lg"
        class="rounded-full"
        onclick={togglePlayAssembled}
        disabled={!clips.length}
        aria-label={playingAssembled ? 'Pause' : 'Play'}
        title="{playingAssembled ? 'Pause' : 'Play'} (space)"
      >
        {#if playingAssembled}
          <Pause size={22} aria-hidden="true" />
        {:else}
          <Play size={22} aria-hidden="true" />
        {/if}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onclick={() => stepFrames(1)}
        disabled={!clips.length}
        aria-label="Next frame"
        title="Next frame (→)"
      >
        <StepForward size={16} aria-hidden="true" />
      </Button>
      <!-- Undo and redo sit with the transport on a phone, where Edits has them;
			     the desktop keeps them in the header. -->
      <div class="absolute right-3 top-0 flex items-center md:hidden">
        <Button variant="ghost" size="icon" onclick={undo} disabled={!canUndo} aria-label="Undo" title="Undo">
          <Undo2 size={18} aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" onclick={redo} disabled={!canRedo} aria-label="Redo" title="Redo">
          <Redo2 size={18} aria-hidden="true" />
        </Button>
      </div>
    </div>
  {/snippet}

  <!-- Tools. One body, two shells: an inline toolbar on desktop, a bottom sheet
	     below md so the tracks keep the vertical space. -->
  {#snippet toolsBody(dropUp: boolean)}
    <!-- Project default font. Subtitles always use it; a text overlay uses
				     it unless that overlay sets its own. -->
    <div class="flex items-center gap-2">
      <span
        class="m-0 flex items-center justify-between gap-2 text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase"
      >
        Font
      </span>
      <FontPicker
        value={defaultFont}
        {fonts}
        direction={dropUp ? 'top' : 'bottom'}
        inheritLabel={BUILTIN_FONT}
        inheritFont={BUILTIN_FONT}
        onchange={(f) => (defaultFont = f)}
      />
      <!-- The subtitles' weight and slant, and the fallback for a text
					     overlay that sets neither. A face picked as Bold above is
					     already bold; this is for a family that only offers a weight. -->
      <Button
        variant={defaultBold ? 'default' : 'outline'}
        size="xs"
        onclick={() => (defaultFontWeight = defaultBold ? null : 700)}
        aria-pressed={defaultBold}
        aria-label="Bold subtitles"
        title="Bold subtitles"
      >
        <Bold size={12} />
      </Button>
      <Button
        variant={defaultFontItalic ? 'default' : 'outline'}
        size="xs"
        onclick={() => (defaultFontItalic = !defaultFontItalic)}
        aria-pressed={defaultFontItalic}
        aria-label="Italic subtitles"
        title="Italic subtitles"
      >
        <Italic size={12} />
      </Button>
    </div>

    <!-- There is no edit-wide grade any more: a LUT belongs to a clip, so an
				     untouched clip renders as its source looks. What is left here is the
				     switch for whether the preview draws the grade the clip does carry. -->
    <div class="flex items-center gap-2">
      {#if lutData}
        <label class="flex items-center gap-1 cursor-pointer select-none text-xs text-muted-foreground shrink-0">
          <Checkbox bind:checked={previewLut} />
          Preview grade
        </label>
      {/if}
    </div>

    <!-- Video track volume: lives here on mobile, in the timeline header on desktop. -->
    <label class="flex items-center gap-2.5 border-t border-border py-2 md:hidden w-full">
      <span
        class="m-0 w-[52px] shrink-0 flex items-center justify-between gap-2 text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase"
      >
        Volume
      </span>
      <Range class="flex-1" min="0" max="1" step="0.05" bind:value={videoVolume} title="Video track volume" />
      <span class="font-mono text-[0.6875rem] text-muted-foreground w-[34px] text-right">
        {Math.round(videoVolume * 100)}%
      </span>
    </label>
  {/snippet}

  {#if toolsDockOpen && isNarrow}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="fixed inset-0 z-50 bg-black/60" role="presentation" onclick={() => (toolsDockOpen = false)}></div>
    <div
      class="fixed inset-x-0 bottom-0 z-60 max-h-[80dvh] overflow-y-auto rounded-t-xl border-t border-border bg-card px-3.5 pt-1.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-2xl"
      role="dialog"
      aria-label="Tools"
      use:swipeDismiss={{ onclose: () => (toolsDockOpen = false) }}
    >
      <div class="mx-auto my-1 h-1 w-10 rounded-full bg-foreground/20"></div>
      <div class="flex items-center gap-2 flex-wrap">
        {@render toolsBody(false)}
      </div>
      <Button variant="ghost" class="w-full justify-center mt-3" onclick={() => (toolsDockOpen = false)}>
        <Check size={14} /> Done
      </Button>
    </div>
  {/if}

  <!-- Shape: form, blur, fill and opacity in one sheet. -->
  {#snippet shapeSheetFooter()}
    {#if selectedShape}
      {@const sid = selectedShape.id}
      <Button
        variant="ghost"
        size="xs"
        class="text-destructive"
        onclick={() => {
          removeShape(sid)
          shapeSheetOpen = false
        }}
      >
        <Trash2 size={12} /> Delete
      </Button>
    {/if}
  {/snippet}
  <ExtrasSheet open={extrasOpen} project={name} onadd={addExtraToTimeline} onclose={() => (extrasOpen = false)} />
  <Sheet
    open={audioSheetOpen && Boolean(selectedAudio)}
    anchor={audioSheetAnchor}
    label="Audio settings"
    title="Audio"
    onclose={() => (audioSheetOpen = false)}
  >
    {#if selectedAudio}
      {@const aid = selectedAudio.id}
      <RulerSlider
        label="Volume"
        value={Math.round((selectedAudio.volume ?? 1) * 100)}
        min={0}
        max={200}
        step={5}
        tick={10}
        pxPerUnit={1.8}
        format={(v) => `${Math.round(v)}%`}
        onchange={(v) => {
          audioClips = audioClips.map((a) => (a.id === aid ? { ...a, volume: v / 100 } : a))
        }}
      />
    {/if}
  </Sheet>
  <Sheet
    open={shapeSheetOpen && Boolean(selectedShape)}
    anchor={shapeSheetAnchor}
    label="Shape settings"
    tabs={[
      ['form', 'Form'],
      ['blur', 'Blur'],
      ['fill', 'Fill'],
    ]}
    bind:tab={shapeTab}
    onclose={() => (shapeSheetOpen = false)}
    footer={shapeSheetFooter}
  >
    {#if selectedShape}
      {@const sh = selectedShape}
      {#if shapeTab === 'form'}
        <ButtonGroup class="py-3">
          <Button
            variant={sh.shape === 'rect' ? 'default' : 'ghost'}
            size="xs"
            onclick={() => updateShape(sh.id, { shape: 'rect' })}
          >
            <Square size={12} /> Rect
          </Button>
          <Button
            variant={sh.shape === 'ellipse' ? 'default' : 'ghost'}
            size="xs"
            onclick={() => updateShape(sh.id, { shape: 'ellipse' })}
          >
            <Circle size={12} /> Ellipse
          </Button>
        </ButtonGroup>
      {:else if shapeTab === 'blur'}
        <RulerSlider
          label="Blur"
          value={sh.blur}
          min={0}
          max={100}
          step={1}
          tick={5}
          pxPerUnit={2}
          onchange={(v) => updateShape(sh.id, { blur: v })}
        />
      {:else}
        <label class="flex items-center gap-2 py-2 text-xs text-muted-foreground">
          <Switch
            size="sm"
            checked={sh.color !== null}
            onCheckedChange={(v) => updateShape(sh.id, { color: v ? '#000000' : null })}
          />
          Fill
          <ColorInput
            class="h-6 w-9"
            value={sh.color ?? '#000000'}
            disabled={sh.color === null}
            oninput={(e) => updateShape(sh.id, { color: e.currentTarget.value })}
          />
        </label>
        {#if sh.color !== null}
          <RulerSlider
            label="Opacity"
            value={Math.round(sh.opacity * 100)}
            min={0}
            max={100}
            step={5}
            tick={5}
            pxPerUnit={1.8}
            format={(v) => `${Math.round(v)}%`}
            onchange={(v) => updateShape(sh.id, { opacity: v / 100 })}
          />
        {/if}
      {/if}
    {/if}
  </Sheet>

  <!-- Text style: the same sheet styles the subtitles (project-wide, so only
	     while no clip is selected) or the text layers being edited (the
	     selection, or every one with "All"). -->
  <TextStyleSheet
    open={textStyleOpen}
    anchor={subStyleAnchor}
    value={textStyleValue}
    {fonts}
    what={styleFor === 'text' ? 'text' : 'subtitles'}
    inheritLabel={styleFor === 'text' ? 'Project default' : BUILTIN_FONT}
    inheritFont={styleFor === 'text' ? (defaultFont ?? BUILTIN_FONT) : BUILTIN_FONT}
    defaultSize={styleFor === 'text' ? api.TEXT_POS_DEFAULT.size : api.SUBTITLE_POS_DEFAULT.size}
    autoOutline={styleFor === 'text' ? 'a 3px outline' : 'a soft shadow'}
    message={styleMsg}
    bind:tab={subStyleTab}
    presets={textStyles}
    onpreset={styleFor === 'text' ? applyTextStyleToOverlays : applyTextStyle}
    layout={styleFor === 'text' ? textLayout : undefined}
    onchange={setTextStyle}
    onsave={saveCurrentTextStyle}
    onclose={() => (subStyleOpen = false)}
  />

  <!-- Edit settings: the gear. Saved in the edit JSON. -->
  {#if optionsOpen}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="fixed inset-0 z-50 bg-black/50" role="presentation" onclick={() => (optionsOpen = false)}></div>
    <div
      class="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-60 max-h-[70dvh] overflow-y-auto rounded-2xl border border-border bg-card px-3.5 pt-2 pb-3 shadow-2xl md:inset-x-auto md:left-auto md:right-4 md:top-12 md:bottom-auto md:w-80 md:rounded-xl"
      role="dialog"
      aria-label="Edit settings"
      use:swipeDismiss={{
        onclose: () => (optionsOpen = false),
        enabled: window.matchMedia('(max-width: 767px)').matches,
      }}
      onkeydown={(e) => {
        if (e.key === 'Escape') optionsOpen = false
      }}
    >
      <div class="mx-auto my-1 h-1 w-10 rounded-full bg-foreground/20 md:hidden"></div>
      <div class="mb-2 flex items-center justify-between">
        <span class="text-[0.6875rem] font-bold tracking-wider text-muted-foreground uppercase">Edit settings</span>
        <Button variant="ghost" size="xs" onclick={() => (optionsOpen = false)}>Done</Button>
      </div>
      <div class="mb-1 text-[0.6875rem] text-muted-foreground">Aspect ratio</div>
      <div class="flex flex-wrap gap-1.5">
        {#each Object.keys(RATIOS) as ratio (ratio)}
          <Button
            variant={aspectParts.frame === ratio ? 'default' : 'outline'}
            size="xs"
            aria-pressed={aspectParts.frame === ratio}
            onclick={() => setEditAspect(joinAspect(ratio, aspectParts.container))}
          >
            {ratio}
          </Button>
        {/each}
      </div>
      {#if containersFor(aspectParts.frame).length}
        <div class="mt-3 mb-1 text-[0.6875rem] text-muted-foreground">Content container</div>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Content container">
          <Button
            variant={!aspectParts.container ? 'default' : 'outline'}
            size="xs"
            aria-pressed={!aspectParts.container}
            onclick={() => setEditAspect(aspectParts.frame)}
          >
            Same as aspect ratio
          </Button>
          {#each containersFor(aspectParts.frame) as ratio (ratio)}
            <Button
              variant={aspectParts.container === ratio ? 'default' : 'outline'}
              size="xs"
              aria-pressed={aspectParts.container === ratio}
              onclick={() => setEditAspect(joinAspect(aspectParts.frame, ratio))}
            >
              {ratio}
            </Button>
          {/each}
        </div>
        <div class="mt-1 text-[0.6875rem] text-muted-foreground">
          The box the video sits in, always full width. Zoom and crop never change its shape.
        </div>
      {/if}
      <div class="mt-3 mb-1 text-[0.6875rem] text-muted-foreground">Going to a narrower ratio</div>
      <div class="flex flex-wrap gap-1.5">
        <Button
          variant={exportRatioMode === 'crop' ? 'default' : 'outline'}
          size="xs"
          onclick={() => (exportRatioMode = 'crop')}
        >
          Remove black bars
        </Button>
        <Button
          variant={exportRatioMode === 'fit' ? 'default' : 'outline'}
          size="xs"
          onclick={() => (exportRatioMode = 'fit')}
        >
          Shrink to fit
        </Button>
      </div>
      <div class="mt-1 text-[0.6875rem] text-muted-foreground">
        {exportRatioMode === 'crop'
          ? 'The centre of the picture fills the new frame; the side bars go.'
          : 'Everything stays whole and gets smaller.'}
      </div>
      <div class="mt-3 mb-1 text-[0.6875rem] text-muted-foreground">Quality</div>
      <div class="flex flex-wrap gap-1.5">
        <Button
          variant={editQuality === 'standard' ? 'default' : 'outline'}
          size="xs"
          onclick={() => (editQuality = 'standard')}
        >
          Standard
        </Button>
        <Button variant={editQuality === 'max' ? 'default' : 'outline'} size="xs" onclick={() => (editQuality = 'max')}>
          Max bitrate
        </Button>
      </div>
      {#if editQuality === 'max'}
        <div class="mt-1 text-[0.6875rem] text-muted-foreground">
          CRF 14, slow preset, 320k audio: bigger files, slower renders
        </div>
      {/if}
      <div class="mt-3 text-[0.6875rem] text-muted-foreground">Saved with the edit. Export uses these.</div>
      <label class="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3 text-xs">
        <span>Ask before deleting <span class="text-muted-foreground">(this device)</span></span>
        <Switch checked={confirmDeletes} onCheckedChange={setConfirmDeletes} />
      </label>
    </div>
  {/if}

  <Sheet
    open={proxySheetOpen}
    anchor={proxyAnchor}
    label="Proxies"
    title="Proxies"
    onclose={() => (proxySheetOpen = false)}
  >
    <p class="text-xs leading-snug text-muted-foreground">
      Small copies of your sources, so the preview plays and scrubs smoothly. Exports use the originals.
    </p>
    <label class="mt-3 flex items-center justify-between gap-3 text-sm">
      Use proxies on this device
      <Switch checked={useProxies} onCheckedChange={setUseProxies} />
    </label>
    {#if proxyError}<p class="mt-2 text-xs text-destructive">{proxyError}</p>{/if}
    {#if proxiesBusy}
      <Button variant="outline" class="mt-3 w-full" onclick={() => runProxies(api.stopProxies)}>
        <Square size={14} /> Stop
      </Button>
    {:else if proxiesMissing}
      <Button class="mt-3 w-full" onclick={() => runProxies(api.startProxies)}>
        <Zap size={14} /> Make {proxiesMissing} {proxiesMissing === 1 ? 'proxy' : 'proxies'}
      </Button>
    {/if}
    {#if canKeep}
      {#if download}
        <Button variant="outline" class="mt-2 w-full" onclick={() => download?.abort.abort()}>
          <Square size={14} /> Stop download
        </Button>
      {:else if proxiesToKeep.length}
        <Button variant="outline" class="mt-2 w-full" onclick={downloadProxies}>
          <Download size={14} /> Download to this device · {mb(proxiesToKeep)}
        </Button>
      {/if}
      {#if proxiesOnDevice.length && !download}
        <Button variant="ghost" class="mt-2 w-full text-destructive" onclick={removeFromDevice}>
          <Trash2 size={14} /> Remove from this device · {mb(proxiesOnDevice)}
        </Button>
      {/if}
    {:else if readyProxies.size}
      <p class="mt-2 text-xs text-muted-foreground">
        To download proxies to this device, open ave over HTTPS or on localhost in a current browser.
      </p>
    {/if}
    <ul class="mt-3 flex flex-col gap-2">
      {#each proxies as p (p.file)}
        <li class="text-xs">
          <div class="flex items-center gap-2">
            <span class="min-w-0 flex-1 truncate font-mono">{p.file}</span>
            <span
              class="shrink-0 {p.state === 'failed'
                ? 'text-destructive'
                : p.state === 'ready'
                  ? 'text-success'
                  : 'text-muted-foreground'}"
              title={p.error}
            >
              {p.state === 'ready'
                ? `${onDevice(p) ? 'On device' : 'Ready'} · ${((p.bytes ?? 0) / 1e6).toFixed(1)} MB`
                : p.state === 'running'
                  ? `${Math.round((p.progress ?? 0) * 100)}%`
                  : p.state === 'queued'
                    ? 'Waiting'
                    : p.state === 'failed'
                      ? 'Failed'
                      : 'No proxy'}
            </span>
          </div>
          {#if p.state === 'running'}<Progress class="mt-1.5" value={(p.progress ?? 0) * 100} />{/if}
          {#if download?.file === p.file}
            <Progress class="mt-1.5" value={download.done * 100} aria-label="Downloading {p.file}" />
          {/if}
        </li>
      {:else}
        <li class="text-xs text-muted-foreground">
          {#if proxiesLoaded}
            No videos in this project yet.
          {:else}
            <Spinner class="size-3.5" aria-label="Loading proxies" />
          {/if}
        </li>
      {/each}
    </ul>
  </Sheet>

  <!-- Export with unsaved changes -->
  {#if exportAskSave}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) exportAskSave = false
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block p-5" aria-label="Save before exporting">
        <h3 class="mb-1 text-sm font-semibold">Save before exporting?</h3>
        <p class="mb-4 text-xs text-muted-foreground">
          {editId ? 'This edit has unsaved changes.' : 'This edit has not been saved yet.'}
        </p>
        <div class="flex justify-end gap-2">
          <Button variant="ghost" onclick={() => (exportAskSave = false)}>Cancel</Button>
          <Button variant="ghost" onclick={exportUnsaved}>Export without saving</Button>
          <Button onclick={exportSaveFirst}>Save and export</Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Filter and Adjust, for the selected clip or a whole layer (gradeTarget). -->
  {#snippet gradeButtons(tab: string, graded: boolean)}
    {@const filterTab = tab === 'filter'}
    <Button
      variant="ghost"
      class="h-11 text-muted-foreground"
      disabled={filterTab ? !clipLutOf(gradeTarget) : !clipColorOf(gradeTarget)}
      onclick={() => setGrade(filterTab ? 'lut' : 'color', null)}
    >
      Reset
    </Button>
    <button
      type="button"
      class="h-11 flex-1 touch-none select-none rounded-md bg-muted px-2 text-xs font-medium disabled:opacity-40"
      data-no-swipe
      disabled={!graded}
      onpointerdown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        comparing = true
      }}
      onpointerup={() => (comparing = false)}
      onpointercancel={() => (comparing = false)}
      onlostpointercapture={() => (comparing = false)}
      onkeydown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') comparing = true
      }}
      onkeyup={() => (comparing = false)}
      oncontextmenu={(e) => e.preventDefault()}
    >
      Hold to compare
    </button>
  {/snippet}
  {#snippet gradeControls(tab: string)}
    {#if tab === 'filter'}
      {@const clipLut = clipLutOf(gradeTarget)}
      <!-- One swipeable strip on a phone, a grid on a wide screen. -->
      <div
        class="flex w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] md:max-h-56 md:flex-wrap md:overflow-y-auto"
        data-no-swipe
      >
        <button
          type="button"
          class="flex w-[4.5rem] shrink-0 flex-col items-center gap-1"
          aria-pressed={!clipLut}
          onclick={() => setGrade('lut', null)}
        >
          <span
            class="flex h-14 w-full items-center justify-center rounded-lg border-2 bg-muted {!clipLut
              ? 'border-primary'
              : 'border-transparent'}"
          >
            <X size={18} aria-hidden="true" />
          </span>
          <span class="text-[0.625rem] leading-tight">None</span>
        </button>
        {#if !lutLibrary.length}
          <p class="min-w-48 flex-1 self-center text-xs text-muted-foreground">
            No LUTs installed. Clone a pack of .cube files from GitHub into the server's luts folder; the README says
            how.
          </p>
        {/if}
        {#each lutCategories as cat (cat)}
          <span
            class="shrink-0 rotate-180 self-center text-[0.5625rem] font-bold tracking-wider text-muted-foreground uppercase [writing-mode:vertical-rl] md:w-full md:rotate-0 md:self-start md:[writing-mode:horizontal-tb]"
          >
            {cat}
          </span>
          {#each lutLibrary.filter((l) => l.category === cat) as lut (lut.id)}
            <button
              type="button"
              class="flex w-[4.5rem] shrink-0 flex-col items-center gap-1"
              aria-pressed={clipLut === lut.id}
              title={lut.name}
              onclick={() => {
                if (clipLut !== lut.id) setGrade('lut', { type: 'lut', lut: lut.id })
              }}
            >
              <span
                class="flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border-2 bg-muted {clipLut ===
                lut.id
                  ? 'border-primary'
                  : 'border-transparent'}"
              >
                {#if lut.thumbnail}
                  <img src={lut.thumbnail} alt="" loading="lazy" class="h-full w-full object-cover" />
                {:else}
                  <Contrast size={18} class="text-muted-foreground" aria-hidden="true" />
                {/if}
              </span>
              <span class="line-clamp-2 w-full text-center text-[0.625rem] leading-tight break-words">
                {lut.name}
              </span>
            </button>
          {/each}
        {/each}
      </div>
      {#if clipLut}
        <RulerSlider
          label="Strength"
          value={clipStrengthOf(gradeTarget)}
          min={0}
          max={100}
          step={1}
          tick={5}
          pxPerUnit={2.4}
          format={(v) => `${Math.round(v)}%`}
          onchange={setLutStrength}
        />
      {/if}
    {:else}
      {@const color = clipColorOf(gradeTarget)}
      <div class="flex w-full gap-1 overflow-x-auto [scrollbar-width:none] md:flex-wrap" data-no-swipe>
        {#each COLOR_KEYS as key (key)}
          {@const v = color?.[key] ?? 0}
          <button
            type="button"
            class="flex h-12 min-w-[4.75rem] shrink-0 flex-col items-center justify-center rounded-lg px-1.5 {adjustKey ===
            key
              ? 'bg-muted'
              : ''}"
            aria-pressed={adjustKey === key}
            onclick={() => (adjustKey = key)}
          >
            <span class="text-xs">{COLOR_LABELS[key]}</span>
            <span class="font-mono text-[0.6875rem] {v ? 'text-primary' : 'text-muted-foreground'}">
              {v > 0 ? '+' : ''}{v}
            </span>
          </button>
        {/each}
      </div>
      <RulerSlider
        label={COLOR_LABELS[adjustKey]}
        value={color?.[adjustKey] ?? 0}
        min={-100}
        max={100}
        step={1}
        tick={5}
        pxPerUnit={1.8}
        onchange={(v) => setClipColor(adjustKey, v)}
      />
    {/if}
  {/snippet}
  {#snippet layerGradeFooter()}
    {@render gradeButtons(layerGradeTab, hasGrade(gradeTarget))}
  {/snippet}
  <Sheet
    open={gradeTrack !== null}
    label="Layer grade"
    tabs={[
      ['filter', 'Filter'],
      ['adjust', 'Adjust'],
    ]}
    bind:tab={layerGradeTab}
    onclose={() => (gradeTrack = null)}
    footer={layerGradeFooter}
  >
    {#if gradeTrack !== null}
      <p class="mb-2 text-[0.6875rem] leading-snug text-muted-foreground">
        For every clip on {layerLabel('video', gradeTrack)}.
        {#if gradeTrack > 0}A layer's grade shows in the render, not in this preview.{/if}
      </p>
      {@render gradeControls(layerGradeTab)}
    {/if}
  </Sheet>

  <!-- One dialog for a video clip: Scale, Rotation, Position, Crop, Filter and Adjust as
	     tabs of the same sheet (a 30% drawer on a phone). Everything here writes
	     to the selected clip only. -->
  {#snippet layerApplyButton(clip: api.EditorClip)}
    {#if layerApply && clips.some((c) => c.id !== clip.id && (c.track ?? 0) === (clip.track ?? 0))}
      {@const count = layerApply.targets.length}
      {@const layer = `V${(clip.track ?? 0) + 1}`}
      <Button
        variant="outline"
        class="ml-auto"
        disabled={!count}
        title="Give every clip on this layer this clip's {SETTING_NAMES[clipTab as keyof typeof SETTING_NAMES]}"
        onclick={() => (layerApply.own ? (confirmLayerApply = true) : applyToLayer())}
      >
        {count ? `Apply to ${layer} (${count})` : `Same on ${layer}`}
      </Button>
    {/if}
  {/snippet}
  {#snippet clipSheetFooter()}
    {#if clipTab === 'crop'}
      <Button variant="secondary" class="flex-1" onclick={cancelCropDraft}>Cancel</Button>
      <Button class="flex-1" disabled={!cropDraftDirty} onclick={applyCropDraft}><Check size={14} /> Apply crop</Button>
      {#if selectedClip}{@render layerApplyButton(selectedClip)}{/if}
    {:else if (clipTab === 'filter' || clipTab === 'adjust') && selectedClip}
      {@render gradeButtons(clipTab, hasGrade(gradedSelectedClip))}
      {#if clips.length > 1}
        <Button
          variant="outline"
          class="h-11"
          onclick={applyGradeToAll}
          disabled={!gradeDiffers}
          title="Give every clip this clip's filter and adjustments; crops stay as they are"
        >
          {gradeDiffers ? `Apply to all (${gradeDiffers})` : 'All the same'}
        </Button>
      {/if}
    {:else if selectedClip}
      {@const rc = selectedClip}
      <Button variant="ghost" size="xs" class="text-muted-foreground" onclick={() => resetClipTransform(rc)}>
        Reset
      </Button>
      {@render layerApplyButton(rc)}
    {/if}
  {/snippet}
  <Sheet
    open={Boolean(selectedClip && clipFilterMenu) && !confirmLayerApply}
    anchor={clipSheetAnchor}
    label="Clip settings"
    tabs={clipTabs}
    bind:tab={clipTab}
    backdrop={clipTab !== 'crop'}
    onclose={() => {
      if (cropDraft) {
        if (cropDraftDirty) applyCropDraft()
        else cancelCropDraft()
      } else clipFilterMenu = null
    }}
    footer={clipTab === 'speed' ? undefined : clipSheetFooter}
  >
    {#if selectedClip}
      {@const clip = selectedClip}
      {@const t = clipTransformOf(clip)}
      {#if clipTab === 'crop'}
        {@const draft = cropDraft}
        {#if draft}
          <div class="flex flex-wrap gap-1.5">
            {#each Object.keys(CROP_PRESETS).filter((x) => !inContainer(clip) || x === aspectParts.container) as ratio}
              <Button
                variant={draft.aspectRatio === ratio && !draft.free ? 'default' : 'outline'}
                size="xs"
                onclick={() =>
                  (cropDraft = {
                    ...draft,
                    aspectRatio: ratio,
                    free: false,
                    rect: null,
                    stretch: false,
                    offsetX: 0,
                    offsetY: 0,
                  })
                }
              >
                {ratio}
              </Button>
            {/each}
            {#if !inContainer(clip)}
              <Button
                variant={draft.free ? 'default' : 'outline'}
                size="xs"
                title="Drag any edge or corner to crop to any shape"
                onclick={chooseFreeCrop}
              >
                Free
              </Button>
            {/if}
          </div>
          {#if !draft.aspectRatio}
            <p class="mt-2 text-[0.6875rem] leading-snug text-muted-foreground">
              Pick a shape to crop to. The box appears on the picture straight away.
            </p>
          {/if}
          {#if inContainer(clip)}
            <p class="mt-2 text-[0.6875rem] leading-snug text-muted-foreground">
              The crop keeps the {aspectParts.container} container's shape, so the picture always fills it.
            </p>
          {/if}
          {#if draft.aspectRatio && !draft.free && !draft.rect && (!inContainer(clip) || draft.stretch)}
            <label class="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox checked={draft.stretch} onCheckedChange={(v) => (cropDraft = { ...draft, stretch: v })} />
              Stretch to fill (distorts instead of cropping)
            </label>
          {/if}
          {#if draftBox}
            {@const pic = picDims()}
            <p class="mt-3 text-[0.6875rem] leading-snug text-muted-foreground">
              Drag the box or its handles on the picture.
              {draft.free ? 'Free keeps no shape.' : 'The ratio is kept; pick Free to change the shape.'}
            </p>
            <div class="mt-1 flex items-center gap-2 text-[0.6875rem] text-muted-foreground">
              {#if pic.w}
                <span class="font-mono">
                  {Math.round(draftBox.width * pic.w)} × {Math.round(draftBox.height * pic.h)} px
                </span>
              {/if}
              <Button variant="ghost" size="xs" class="ml-auto text-muted-foreground" onclick={resetCropBox}>
                Reset box
              </Button>
            </div>
          {/if}
          {#if draft.aspectRatio}
            <Button
              variant="ghost"
              size="xs"
              class="mt-1 text-muted-foreground"
              onclick={() =>
                (cropDraft = {
                  ...draft,
                  aspectRatio: null,
                  free: false,
                  rect: null,
                  stretch: false,
                  offsetX: 0,
                  offsetY: 0,
                })
              }
            >
              No crop
            </Button>
          {/if}
          {#if draft.aspectRatio && !draft.stretch && !draft.free && !draft.rect}
            <!-- Fine placement, for a box at the preset's own size. -->
            <RulerSlider
              label="X axis"
              value={draft.offsetX * 100}
              min={-100}
              max={100}
              step={1}
              tick={5}
              pxPerUnit={1.8}
              onchange={(v) => (cropDraft = { ...draft, offsetX: v / 100 })}
            />
            <RulerSlider
              label="Y axis"
              value={draft.offsetY * 100}
              min={-100}
              max={100}
              step={1}
              tick={5}
              pxPerUnit={1.8}
              onchange={(v) => (cropDraft = { ...draft, offsetY: v / 100 })}
            />
            <Button
              variant="ghost"
              size="xs"
              class="mt-1 text-muted-foreground"
              onclick={() => (cropDraft = { ...draft, offsetX: 0, offsetY: 0 })}
            >
              Centre the crop
            </Button>
          {/if}
          <p class="mt-2 text-[0.6875rem] leading-snug text-muted-foreground">
            It is saved when you apply, to this clip or to every clip on its layer.
          </p>
        {/if}
      {:else if clipTab === 'filter' || clipTab === 'adjust'}
        {#if (clip.track ?? 0) > 0}
          <p class="mb-2 text-[0.6875rem] leading-snug text-muted-foreground">
            A layer's grade shows in the render, not in this preview.
          </p>
        {/if}
        {#if layerGrades[clip.track ?? 0] && !clip.filters?.some(isGrade)}
          <p class="mb-2 text-[0.6875rem] leading-snug text-muted-foreground">
            {layerLabel('video', clip.track ?? 0)} has a grade. A filter or adjustment here replaces it on this clip.
          </p>
        {/if}
        {@render gradeControls(clipTab)}
      {:else}
        {#if clipTab === 'zoom'}
          {@const z = zoomOf(clip)}
          {#if zoomBlocked(clip)}
            <p class="text-[0.6875rem] leading-snug text-muted-foreground">
              A stretched picture cannot be zoomed. Turn Stretch off in Crop first.
            </p>
          {:else}
            <RulerSlider
              label="Zoom"
              value={(z?.scale ?? 1) * 100}
              min={100}
              max={MAX_ZOOM * 100}
              step={1}
              tick={5}
              pxPerUnit={1.6}
              format={(v) => `${Math.round(v)}%`}
              onchange={(v) => setClipZoom(clip, { scale: v / 100 })}
            />
            <RulerSlider
              label="X axis"
              value={(z?.x ?? 0) * 100}
              min={-100}
              max={100}
              step={1}
              tick={5}
              pxPerUnit={1.8}
              onchange={(v) => setClipZoom(clip, { x: v / 100 })}
            />
            <RulerSlider
              label="Y axis"
              value={(z?.y ?? 0) * 100}
              min={-100}
              max={100}
              step={1}
              tick={5}
              pxPerUnit={1.8}
              onchange={(v) => setClipZoom(clip, { y: v / 100 })}
            />
            <p class="mt-2 text-[0.6875rem] leading-snug text-muted-foreground">
              Zooms the picture inside its box; the box stays the same size.{(clip.track ?? 0) === 0
                ? ' Drag the picture to choose what shows.'
                : ''}
            </p>
            {#if inContainer(clip) && clip.layout}
              <Button
                variant="outline"
                size="xs"
                class="mt-1"
                onclick={() => patchClip(clip.id, { layout: undefined })}
              >
                Fill the container
              </Button>
            {/if}
          {/if}
        {:else if clipTab === 'scale'}
          <RulerSlider
            label="Scale"
            value={t.size}
            min={10}
            max={300}
            step={1}
            tick={5}
            pxPerUnit={1.6}
            format={(v) => `${Math.round(v)}%`}
            onchange={(v) => setClipSize(clip, v)}
          />
        {:else if clipTab === 'effects'}
          {@const blur = blurOf(clip)}
          {@const line = outlineOf(clip)}
          <div class="flex items-center gap-3">
            <Button
              variant={blur ? 'default' : 'outline'}
              size="xs"
              class="w-20"
              aria-pressed={Boolean(blur)}
              onclick={() => setClipFilter('blur', blur ? null : { type: 'blur', strength: 30 })}
            >
              Blur
            </Button>
            {#if blur?.type === 'blur'}
              <Range
                min={5}
                max={80}
                step={1}
                value={blur.strength}
                aria-label="Blur strength"
                oninput={(e) => setClipFilter('blur', { ...blur, strength: Number(e.currentTarget.value) })}
              />
            {/if}
          </div>
          {#if blur?.type === 'blur' && isTracked(clip)}
            <div class="mt-3 flex items-center gap-3">
              <span class="w-20 text-center text-xs">Area</span>
              <Range
                min={0}
                max={100}
                step={1}
                value={blur.area ?? 0}
                aria-label="Blur area"
                oninput={(e) => setClipFilter('blur', { ...blur, area: Number(e.currentTarget.value) || undefined })}
              />
            </div>
          {/if}
          <div class="mt-3 flex items-center gap-3">
            <Button
              variant={line ? 'default' : 'outline'}
              size="xs"
              class="w-20"
              aria-pressed={Boolean(line)}
              onclick={() =>
                setClipFilter('outline', line ? null : { type: 'outline', width: 8, color: OUTLINE_COLORS[0] })
              }
            >
              Outline
            </Button>
            {#if line?.type === 'outline'}
              <Range
                min={2}
                max={30}
                step={1}
                value={line.width}
                aria-label="Outline width"
                oninput={(e) => setClipFilter('outline', { ...line, width: Number(e.currentTarget.value) })}
              />
            {/if}
          </div>
          {#if line?.type === 'outline'}
            <div class="mt-3 flex gap-2 pl-[5.75rem]">
              {#each OUTLINE_COLORS as color (color)}
                <button
                  type="button"
                  class="size-7 rounded-full border-2 {line.color === color ? 'border-primary' : 'border-border'}"
                  style="background:#{color}"
                  aria-label="Outline colour #{color}"
                  aria-pressed={line.color === color}
                  onclick={() => setClipFilter('outline', { ...line, color })}
                ></button>
              {/each}
            </div>
          {/if}
          {#if isTracked(clip)}
            <p class="mt-3 text-[0.6875rem] leading-snug text-muted-foreground">
              This layer is one tracked object, so these apply to it only. Area widens the blur around it.
            </p>
          {/if}
        {:else if clipTab === 'speed'}
          {@const shown = speedDraft ?? speedOf(clip)}
          <div class="flex flex-wrap gap-1.5">
            {#each SPEED_PRESETS as p (p)}
              <Button
                variant={shown === p ? 'default' : 'outline'}
                size="xs"
                aria-pressed={shown === p}
                onclick={() => setClipSpeed(clip, p)}
              >
                {speedLabel(p)}
              </Button>
            {/each}
          </div>
          <label class="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
            Fine
            <Range
              min={SPEED_MIN}
              max={SPEED_MAX}
              step={0.05}
              value={shown}
              aria-label="Speed"
              oninput={(e) => (speedDraft = Number(e.currentTarget.value))}
              onchange={(e) => setClipSpeed(clip, Number(e.currentTarget.value))}
            />
            <span class="w-10 shrink-0 text-right font-mono text-foreground">{speedLabel(shown)}</span>
          </label>
          <p class="mt-2 text-[0.6875rem] leading-snug text-muted-foreground">
            Plays for {((clip.outTime - clip.inTime) / shown).toFixed(1)}s. Voices keep their pitch.
          </p>
        {:else if clipTab === 'rotation'}
          <RulerSlider
            label="Rotation"
            value={t.rotate}
            min={-180}
            max={180}
            step={1}
            tick={5}
            pxPerUnit={1.8}
            format={(v) => `${Math.round(v)}°`}
            onchange={(v) => setClipRotate(clip, v)}
          />
          <div class="mt-1 flex gap-1.5">
            <Button variant="outline" size="xs" onclick={() => nudgeClipRotate(clip, -90)}>
              <RotateCcw size={12} /> 90&deg; left
            </Button>
            <Button variant="outline" size="xs" onclick={() => nudgeClipRotate(clip, 90)}>90&deg; right</Button>
          </div>
        {:else}
          <RulerSlider
            label="X axis"
            value={t.cx - 50}
            min={-100}
            max={100}
            step={0.5}
            tick={5}
            pxPerUnit={1.8}
            onchange={(v) => setClipCentre(clip, 50 + v, t.cy)}
          />
          <RulerSlider
            label="Y axis"
            value={t.cy - 50}
            min={-100}
            max={100}
            step={0.5}
            tick={5}
            pxPerUnit={1.8}
            onchange={(v) => setClipCentre(clip, t.cx, 50 + v)}
          />
        {/if}
      {/if}
    {/if}
  </Sheet>

  <!-- Timeline (text overlays + clips tracks) -->
  <div class="shrink-0 bg-card border-t border-border md:col-start-2 md:row-start-4">
    <!-- Toolbar: what to add on the left, the clock in the middle, zoom on the
		     right. What to do to the item in hand lives in the tool rail below. -->
    <div class="flex items-center gap-1 border-b border-border px-2 py-1 md:px-3">
      <Popover.Root bind:open={addOpen}>
        <Popover.Trigger class={buttonVariants({ size: 'xs' })} aria-label="Add">
          <Plus size={12} aria-hidden="true" />
          <span class="hidden sm:inline">Add</span>
        </Popover.Trigger>
        <Popover.Content align="start" class="w-48 gap-0.5 p-1">
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              showAddClipsModal = true
              addOpen = false
            }}
          >
            <Film size={14} /> Clips
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              addTextOverlay()
              addOpen = false
            }}
            disabled={totalAssembledDuration === 0}
          >
            <Type size={14} /> Text
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              addDynamicSubtitles()
              addOpen = false
            }}
            disabled={totalAssembledDuration === 0}
            title="Bring each timeline clip's subtitles in as editable text layers"
          >
            <Captions size={14} /> Dynamic subtitles
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              addShape()
              addOpen = false
            }}
            disabled={totalAssembledDuration === 0}
            title="A rectangle or ellipse that blurs or fills what is under it"
          >
            <Shapes size={14} /> Shape
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              extrasOpen = true
              addOpen = false
            }}
          >
            <Smile size={14} /> Memes &amp; sounds
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              addVideoTrack()
              addOpen = false
            }}
          >
            <Video size={14} /> Video layer
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              pickingReference = true
              addOpen = false
            }}
            disabled={!referenceTargets.length}
            title="Show a lower layer again in a box of its own, following its cuts"
          >
            <Link2 size={14} /> Reference layer
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="w-full justify-start"
            onclick={() => {
              addTextTrack()
              addOpen = false
            }}
          >
            <CaseSensitive size={14} /> Text layer
          </Button>
        </Popover.Content>
      </Popover.Root>
      {#if syncPick}
        <span class="ml-1 truncate text-[0.6875rem] text-primary">
          {syncPick.first
            ? `Now click a clip on the layer to line up with V${(syncPick.first.track ?? 0) + 1}`
            : 'Sync: click a clip on the layer to follow (it keeps its cuts)'}
        </span>
        <Button variant="ghost" size="xs" onclick={() => (syncPick = null)}>Cancel</Button>
      {/if}
      {#if chatBusy}
        <Badge class="animate-pulse ml-1">
          <Spinner class="size-3.5" />
          AI editing…
        </Badge>
      {/if}
      <!-- The clock, in frames: timecode, then the frame number. -->
      <div class="flex flex-1 items-baseline justify-center gap-1.5 font-mono tabular-nums" data-testid="timecode">
        {#if clockEditing}
          <!-- svelte-ignore a11y_autofocus -->
          <Input
            class="h-6 px-2 text-xs md:text-xs w-[92px] text-center font-mono text-[0.78125rem]"
            aria-label="Go to time or frame"
            bind:value={clockText}
            autofocus
            onkeydown={(e) => {
              if (e.key === 'Enter') commitClock()
              else if (e.key === 'Escape') clockEditing = false
            }}
            onblur={() => (clockEditing = false)}
          />
        {:else}
          <button
            class="rounded px-1 text-[0.78125rem] font-semibold hover:bg-muted"
            title="Go to a time or frame (type 00:03:10 or f100)"
            onclick={() => {
              clockText = formatTimecode(Math.max(0, assembledTime))
              clockEditing = true
            }}
          >
            {signedTimecode(assembledTime)}
          </button>
        {/if}
        <span class="text-[0.6875rem] text-muted-foreground/80">/ {formatTimecode(totalAssembledDuration)}</span>
        <span
          class="ml-2 hidden items-center gap-1 sm:flex"
          data-testid="render-range"
          title="The part of the timeline that is rendered"
        >
          <button
            class="rounded px-1 text-[0.65625rem] {renderIn !== null
              ? 'text-primary'
              : 'text-muted-foreground/80'} hover:bg-muted"
            title="Set In to the needle"
            onclick={() => setRange('in', assembledTime)}
          >
            In {signedTimecode(effIn)}
          </button>
          <button
            class="rounded px-1 text-[0.65625rem] {renderOut !== null
              ? 'text-primary'
              : 'text-muted-foreground/80'} hover:bg-muted"
            title="Set Out to the needle"
            onclick={() => setRange('out', assembledTime)}
          >
            Out {signedTimecode(effOut)}
          </button>
          {#if rangeCustom}
            <button
              class="rounded px-1 text-[0.65625rem] text-muted-foreground hover:bg-muted"
              title="Render the whole timeline again"
              onclick={() => {
                renderIn = null
                renderOut = null
              }}
            >
              Reset
            </button>
          {/if}
        </span>
        <span
          class="hidden text-[0.65625rem] text-muted-foreground/80 sm:inline"
          title="Frame at {editFps.toFixed(2).replace(/\.?0+$/, '')} fps"
        >
          f{shownFrame}
        </span>
      </div>
      <label
        class="hidden lg:flex items-center gap-1 text-xs shrink-0 text-muted-foreground mr-1"
        title="Video track volume"
      >
        <Volume1 size={12} aria-hidden="true" />
        <Range class="w-14" min="0" max="1" step="0.05" bind:value={videoVolume} />
      </label>
      <Button
        variant="ghost"
        size="icon-xs"
        class="disabled:opacity-30"
        onclick={zoomOut}
        disabled={timelineZoom <= ZOOM_MIN}
        aria-label="Zoom out timeline"
        title="Zoom out (⌘ scroll or pinch)"
      >
        <Minus size={14} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        class="disabled:opacity-30"
        onclick={zoomIn}
        disabled={timelineZoom >= zoomMax}
        aria-label="Zoom in timeline"
        title="Zoom in (⌘ scroll or pinch)"
      >
        <Plus size={14} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        class="disabled:opacity-30"
        onclick={resetZoom}
        disabled={timelineZoom === 1}
        aria-label="Fit whole project"
        title="Fit the whole edit"
      >
        <FoldHorizontal size={14} aria-hidden="true" />
      </Button>
    </div>

    {#if retryPart}
      <div
        class="flex flex-wrap items-center gap-2 border-b border-border px-2 py-1.5 md:px-3"
        role="group"
        aria-label="Retry a part of the subtitles"
      >
        <span
          class="min-w-0 flex-1 text-xs {partError ? 'text-destructive' : 'text-muted-foreground'}"
          role={partError ? 'alert' : undefined}
        >
          {#if partError}
            {partError}
          {:else if partBusy}
            Listening to {(retryPart.to - retryPart.from).toFixed(1)}s again. This can take a minute.
          {:else if partBlocked}
            {partBlocked}
          {:else}
            Drag the yellow handles over the part with missing words ({(retryPart.to - retryPart.from).toFixed(1)}s)
          {/if}
        </span>
        <Button variant="outline" size="xs" onclick={playPart} disabled={partBusy}>
          {#if partPlaying}<Pause size={12} /> Stop{:else}<Play size={12} /> Play part{/if}
        </Button>
        <Button size="xs" onclick={runRetryPart} disabled={partBusy || !!partBlocked}>
          {#if partBusy}<Spinner class="size-3.5" /> Retrying{:else}<RefreshCw size={12} /> Retry{/if}
        </Button>
        <Button variant="ghost" size="xs" onclick={endRetryPart} disabled={partBusy}>Cancel</Button>
      </div>
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      class="relative flex items-start gap-2 md:gap-3 px-2 md:px-4 py-2"
      onpointerdowncapture={(e) => (pressedEmpty = isEmptyTimeline(e.target))}
      onclick={clearIfEmpty}
    >
      <!-- Left gutter: one head per row, the same heights and gaps as the rows
			     beside it, so each control sits level with its track. One icon per
			     row and no more: a row says what it is, and its single control is
			     the one that belongs to the row rather than to a clip. Per-clip
			     actions (mute, subtitles, split) live in the tool rail, where the
			     clip in hand is the subject. Every cell carries a min height as
			     well as a height, so an icon is never squeezed out of sight. -->
      <div class="flex w-7 shrink-0 flex-col items-center gap-1.5 text-muted-foreground/80">
        <div class="h-[18px] min-h-[18px] shrink-0"></div>
        {#each shapeTracks.slice().reverse() as track (track)}
          <button
            class="flex h-7 min-h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-background"
            onclick={() => (layerPanel = { kind: 'shape', track })}
            aria-label="Shape layer {track + 1} options"
            title="{layerLabel('shape', track)}: name this layer"
          >
            <Square size={12} aria-hidden="true" />
          </button>
        {/each}
        {#each textTracks as track (track)}
          <button
            class="flex h-7 min-h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-background"
            onclick={() => (layerPanel = { kind: 'text', track })}
            aria-label="Text layer {track + 1} options"
            title="{layerLabel('text', track)}: name this layer"
          >
            <Type size={12} aria-hidden="true" />
          </button>
        {/each}
        {#each subRows as row (row)}
          <div class="flex {row ? 'h-7 min-h-7' : 'h-11 min-h-11'} shrink-0 flex-col items-center justify-center">
            {#if !row}
              <button
                class="grid h-6 w-7 shrink-0 place-items-center rounded hover:bg-background"
                onclick={() => (showSubtitles = !showSubtitles)}
                aria-label="{showSubtitles ? 'Hide' : 'Show'} subtitles"
                title="{showSubtitles ? 'Hide' : 'Show'} subtitles in render"
              >
                {#if showSubtitles}
                  <Eye size={14} class="text-blue-400" aria-hidden="true" />
                {:else}
                  <EyeOff size={14} class="text-muted-foreground/60" aria-hidden="true" />
                {/if}
              </button>
            {/if}
            <button
              class="flex h-5 w-7 shrink-0 items-center justify-center rounded text-[0.625rem] font-semibold hover:bg-background"
              onclick={() => (subPanel = row)}
              aria-label="Subtitle layer {row + 1} options"
              title="S{row + 1}: retry a part of the subtitles{row ? ', or delete this row' : ''}"
            >
              S{row + 1}
            </button>
          </div>
        {/each}
        <!-- Every video row reads the same: the eye for that layer's picture, and
				     its number, which opens what belongs to the whole layer. -->
        {#each videoTracks.slice().reverse() as track (track)}
          {@const thin = hiddenTracks.includes(track)}
          <div class="flex {thin ? 'h-6 min-h-6' : 'h-14 min-h-14'} shrink-0 flex-col items-center justify-center">
            {@render trackVisibility(track)}
            {#if !thin}
              <button
                class="flex h-6 w-7 items-center justify-center rounded text-[0.625rem] font-semibold hover:bg-background"
                onclick={() => (layerPanel = { kind: 'video', track })}
                aria-label="Video layer {track + 1} options"
                title="{layerLabel('video', track)}: name this layer, cut out silences, remove gaps, delete it"
              >
                V{track + 1}
              </button>
            {/if}
          </div>
        {/each}
        <div class="flex h-8 min-h-8 shrink-0 items-center justify-center" title="Music and sound">
          <Music size={13} aria-hidden="true" />
        </div>
      </div>

      <!-- Right: stacked tracks sharing the same width. Half a viewport of
			     empty space at each end lets the first and last frame reach the
			     centre pin, which is what makes the strip scroll past both ends. -->
      <div class="relative flex-1 min-w-0">
        <div
          bind:this={timelineScrollEl}
          data-testid="timeline-scroll"
          onscroll={onTimelineScroll}
          class="overflow-x-auto overflow-y-hidden overscroll-x-contain"
          style="padding-top:6px;margin-top:-6px;padding-bottom:6px;margin-bottom:-6px;touch-action:pan-x"
        >
          <div class="flex items-stretch" style="width:max-content">
            <div class="shrink-0" style="width:{leftPadPx}px"></div>
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div
              class="relative flex flex-col gap-1.5 shrink-0"
              style="width:{timelineContentW || timelineViewportW}px"
              bind:this={tracksEl}
              onpointerdowncapture={startMarquee}
            >
              {#if totalAssembledDuration && renderIn !== null}
                <div
                  class="pointer-events-none absolute bottom-0 top-[24px] z-30 bg-black/50"
                  style="left:{-leftPadPx}px;width:calc({(effIn / totalAssembledDuration) * 100}% + {leftPadPx}px)"
                ></div>
              {/if}
              {#if totalAssembledDuration && renderOut !== null}
                <div
                  class="pointer-events-none absolute bottom-0 top-[24px] z-30 bg-black/50"
                  style="left:{(effOut / totalAssembledDuration) * 100}%;width:calc({100 -
                  (effOut / totalAssembledDuration) * 100}% + {timelineViewportW / 2}px)"
                ></div>
              {/if}
              {#if marquee}
                <div
                  class="pointer-events-none absolute z-50 rounded-sm border border-primary bg-primary/15"
                  style="left:{marquee.x}px;top:{marquee.y}px;width:{marquee.w}px;height:{marquee.h}px"
                ></div>
              {/if}
              <!-- Time ruler. Press or drag on it to put the needle on a frame. -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="relative h-[18px] shrink-0 cursor-pointer touch-none"
                data-testid="ruler"
                onpointerdown={startRulerScrub}
              >
                {#if totalAssembledDuration}
                  {#each
                    [
                      ['in', effIn],
                      ['out', effOut],
                    ] as [edge, t] (edge)
                  }
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                      class="absolute inset-y-0 z-20 w-3 cursor-ew-resize touch-none {edge === 'in'
                        ? ''
                        : '-translate-x-full'}"
                      style="left:{(Number(t) / totalAssembledDuration) * 100}%"
                      title={edge === 'in' ? 'In: the render starts here' : 'Out: the render ends here'}
                      onpointerdown={(e) => startRangeDrag(e, edge as 'in' | 'out')}
                    >
                      <span class="absolute inset-y-0 {edge === 'in' ? 'left-0' : 'right-0'} w-0.5 bg-primary"></span>
                      <span
                        class="absolute top-0 {edge === 'in'
                          ? 'left-0.5 rounded-r-sm'
                          : 'right-0.5 rounded-l-sm'} bg-primary px-0.5 text-[0.5rem] font-bold leading-[10px] text-primary-foreground"
                      >
                        {edge === 'in' ? 'I' : 'O'}
                      </span>
                    </div>
                  {/each}
                {/if}
                {#each rulerTicks as tick (tick.t)}
                  <div
                    class="pointer-events-none absolute top-0 bottom-0 flex -translate-x-1/2 flex-col items-center gap-0.5"
                    style="left:{totalAssembledDuration ? (tick.t / totalAssembledDuration) * 100 : 0}%"
                  >
                    <i class="block w-px {tick.major ? 'h-[7px] bg-foreground/35' : 'h-[4px] bg-foreground/15'}"></i
                    ><span
                      class="whitespace-nowrap font-mono text-[0.5625rem] leading-none {tick.major
                        ? 'text-muted-foreground'
                        : 'text-muted-foreground/60'}"
                    >
                      {tick.label}
                    </span>
                  </div>
                {/each}
              </div>
              <!-- Shapes: blur / fill regions, one row per shape track, the top row
				     drawn on top. A shape dropped onto another moves up a row. -->
              {#each shapeTracks.slice().reverse() as track (track)}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <div
                  class="relative bg-background rounded overflow-visible select-none"
                  style="height:28px;"
                  data-shape-track={track}
                >
                  {@render outsideBars()}
                  {@render layerChip('shape', track)}
                  {#each shapes.filter((x) => (x.track ?? 0) === track) as sh (sh.id)}
                    {@const key = `shape:${sh.id}`}
                    {@const sel = selectedShapeId === sh.id || inMulti(key)}
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                      data-sel-key={key}
                      class="absolute flex items-stretch rounded border {sel
                        ? 'outline outline-2 outline-primary z-20'
                        : 'border-info/40'}"
                      style="left:{(sh.inTime / totalAssembledDuration) * 100}%; width:{((sh.outTime - sh.inTime) /
                        totalAssembledDuration) *
                      100}%; min-width:24px; top:2px; height:24px; background:color-mix(in oklab, var(--color-info) 45%, transparent);"
                    >
                      {@render grip('left', selectedShapeId === sh.id, false, (e) => startShapeTimeDrag(e, sh, 'left'))}
                      <!-- svelte-ignore a11y_click_events_have_key_events -->
                      <div
                        class="flex min-w-0 flex-1 cursor-grab touch-none items-center justify-center gap-1 overflow-hidden"
                        onpointerdown={(e) => {
                          if (!maybeStartGroupDrag(e, key) && !e.shiftKey && e.button === 0)
                            startTimeDrag(e, new Set([key]))
                        }}
                        onclick={(e) => onItemClick(e, key, () => selectShape(sh.id))}
                      >
                        <span
                          class="inline-block size-2.5 shrink-0 border border-white/80 {sh.shape === 'ellipse'
                            ? 'rounded-full'
                            : 'rounded-[2px]'}"
                          style="background:{sh.color ?? 'transparent'}"
                        ></span>
                        <span class="truncate text-[0.625rem] text-white/90">
                          {sh.blur ? `blur ${sh.blur}` : ''}{sh.blur && sh.color ? ' + ' : ''}{sh.color ? 'fill' : ''}
                        </span>
                      </div>
                      {@render grip('right', selectedShapeId === sh.id, false, (e) =>
                        startShapeTimeDrag(e, sh, 'right'),
                      )}
                      <!-- Only once selected: on a short shape the button sits over the right
								     trim handle and takes the press meant for it. -->
                      {#if !isNarrow && selectedShapeId === sh.id}
                        <RemoveButton zClass="z-10" title="Remove shape" onremove={() => removeShape(sh.id)} />
                      {/if}
                    </div>
                  {/each}
                </div>
              {/each}
              <!-- Text overlay tracks -->
              {#each textTracks as track}
                {@const trackOverlays = textOverlays.filter((o) => (o.track ?? 0) === track)}
                {@const rowH = 28}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <div class="relative bg-background rounded overflow-visible select-none" style="height:{rowH}px;">
                  {@render outsideBars()}
                  {@render layerChip('text', track)}
                  {#if trackOverlays.length === 0}
                    <span
                      class="absolute inset-0 flex items-center justify-center text-[0.625rem] text-muted-foreground/60"
                    >
                      Text layer {track + 1}
                    </span>
                  {/if}
                  {#each trackOverlays as o (o.id)}
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                      data-sel-key="text:{o.id}"
                      class="absolute bg-violet-500/90 rounded-md flex items-stretch border {editingTextId === o.id ||
                      inMulti(`text:${o.id}`)
                        ? 'outline outline-2 outline-white/80 z-20'
                        : 'border-violet-300/25'}"
                      style="left:{overlayGhostLeft(o)}; width:{overlayGhostWidth(
                        o,
                      )}; min-width:24px; top:2px; height:{rowH - 4}px;"
                    >
                      {@render grip(
                        'left',
                        editingTextId === o.id || overlayDrag?.id === o.id,
                        overlayDrag?.id === o.id && overlayDrag.handle === 'left',
                        (e) => overlayMouseDown(e, o, 'left'),
                      )}
                      <!-- svelte-ignore a11y_click_events_have_key_events -->
                      <div
                        class="touch-none flex-1 min-w-0 flex items-center justify-center overflow-hidden cursor-pointer"
                        onpointerdown={(e) => {
                          if (!maybeStartGroupDrag(e, `text:${o.id}`) && !e.shiftKey) overlayMouseDown(e, o, 'body')
                        }}
                        onclick={(e) => onItemClick(e, `text:${o.id}`, () => selectText(o.id))}
                        ondblclick={(e) => {
                          e.stopPropagation()
                          editTextOverlay(o)
                        }}
                      >
                        <span class="flex min-w-0 items-center gap-1 truncate text-[0.65625rem] font-medium text-white">
                          <Type size={10} class="shrink-0 opacity-80" aria-hidden="true" /><span class="truncate">
                            {o.text.split('\n')[0]}
                          </span>
                        </span>
                      </div>
                      {@render grip(
                        'right',
                        editingTextId === o.id || overlayDrag?.id === o.id,
                        overlayDrag?.id === o.id && overlayDrag.handle === 'right',
                        (e) => overlayMouseDown(e, o, 'right'),
                      )}
                      {#if !isNarrow}
                        <RemoveButton zClass="z-10" title="Remove text" onremove={() => removeOverlay(o.id)} />
                      {/if}
                    </div>
                  {/each}
                </div>
              {/each}

              <!-- Subtitles track (above clips) -->
              {#each subRows as row (row)}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <div
                  data-sub-row={row}
                  class="relative {row ? 'h-7' : 'h-11'} rounded overflow-visible select-none {showSubtitles
                    ? 'bg-background'
                    : 'bg-background/40'}"
                >
                  {@render outsideBars()}
                  {#if !showSubtitles}
                    <div class="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                      <div class="w-full h-px bg-foreground/20"></div>
                    </div>
                  {/if}
                  <!-- Each line edits as a text overlay does: the body moves it, an
						     edge trims it, double tap types into it on the frame. Lines
						     too short to draw apart share a tile (subTiles). -->
                  {#if !row && totalAssembledDuration}
                    <!-- S1's own words where S2 stands in for them: greyed, out of the way. -->
                    {#each allSubs.filter((x) => x.replaced) as sub (sub.id)}
                      <div
                        class="pointer-events-none absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded bg-foreground/10 px-1"
                        title="Replaced by S2"
                        style="left:{(sub.startAssembled / totalAssembledDuration) * 100}%; width:{((sub.endAssembled -
                          sub.startAssembled) /
                          totalAssembledDuration) *
                        100}%;"
                      >
                        <span class="truncate text-foreground/35 line-through" style="font-size:9px;">{sub.text}</span>
                      </div>
                    {/each}
                    {#if retryPart}
                      {@const p = retryPart}
                      <div
                        data-retry-part
                        class="absolute -inset-y-0.5 z-30 cursor-grab touch-none rounded border-2 border-warning bg-warning/25 {partBusy
                          ? 'animate-pulse'
                          : ''}"
                        style="left:{(p.from / totalAssembledDuration) * 100}%; width:{((p.to - p.from) /
                          totalAssembledDuration) *
                        100}%;"
                        onpointerdown={(e) => startPartDrag(e, 'body')}
                      >
                        {#each ['from', 'to'] as const as edge (edge)}
                          <div
                            class="absolute -inset-y-0.5 z-10 flex w-5 cursor-ew-resize touch-none items-center justify-center bg-warning {edge ===
                            'from'
                              ? '-left-5 rounded-l-md'
                              : '-right-5 rounded-r-md'}"
                            role="slider"
                            tabindex="-1"
                            aria-label={edge === 'from' ? 'Start of the part' : 'End of the part'}
                            aria-valuenow={p[edge]}
                            aria-valuemin="0"
                            aria-valuemax={mainDuration}
                            onpointerdown={(e) => startPartDrag(e, edge)}
                          >
                            <i class="h-4 w-0.5 rounded-full bg-black/60"></i>
                          </div>
                        {/each}
                      </div>
                    {/if}
                  {/if}
                  {#each subTiles[row] as tile (tile.lines[0].id)}
                    {#if totalAssembledDuration > 0}
                      {#if tile.lines.length === 1}
                        {@const sub = tile.lines[0]}
                        {@const subKey = `sub:${sub.id}`}
                        <div
                          data-sel-key={subKey}
                          class="absolute top-0.5 bottom-0.5 flex items-stretch rounded {selectedSubId === sub.id ||
                          inMulti(subKey)
                            ? 'outline outline-2 -outline-offset-2 outline-white/80 z-20'
                            : ''} {showSubtitles
                            ? 'bg-blue-500/80 hover:bg-blue-500'
                            : 'bg-blue-500/20 hover:bg-blue-500/35'}"
                          style="left:{(sub.startAssembled / totalAssembledDuration) *
                          100}%; width:{((sub.endAssembled - sub.startAssembled) / totalAssembledDuration) *
                          100}%; min-width:{selectedSubId === sub.id ? 32 : 3}px;"
                        >
                          {#if selectedSubId === sub.id}
                            {@render grip('left', true, false, (e) => startSubTrim(e, sub, 'start'))}
                          {/if}
                          <!-- svelte-ignore a11y_click_events_have_key_events -->
                          <div
                            class="touch-none flex min-w-0 flex-1 cursor-pointer items-center overflow-hidden px-1"
                            onpointerdown={(e) => {
                              if (!maybeStartGroupDrag(e, subKey) && !e.shiftKey) startTimeDrag(e, new Set([subKey]))
                            }}
                            onclick={(e) => onItemClick(e, subKey, () => selectSub(sub))}
                            ondblclick={(e) => {
                              e.stopPropagation()
                              editSub(sub)
                            }}
                          >
                            <span
                              class="{showSubtitles ? 'text-white' : 'text-white/35 line-through'} truncate"
                              style="font-size:9px;"
                            >
                              {sub.text.split('\n')[0]}
                            </span>
                          </div>
                          {#if selectedSubId === sub.id}
                            {@render grip('right', true, false, (e) => startSubTrim(e, sub, 'end'))}
                            {#if !isNarrow}
                              <RemoveButton zClass="z-10" title="Remove subtitle" onremove={() => removeSub(sub)} />
                            {/if}
                          {/if}
                        </div>
                      {:else}
                        {@const keys = tile.lines.map((l) => `sub:${l.id}`)}
                        <!-- svelte-ignore a11y_click_events_have_key_events -->
                        <div
                          data-sel-key={keys[0]}
                          data-sel-keys={keys.join(' ')}
                          data-sub-group={tile.lines.length}
                          class="absolute top-0.5 bottom-0.5 flex touch-none cursor-pointer items-center overflow-hidden rounded px-1 {keys.every(
                            inMulti,
                          )
                            ? 'outline outline-2 -outline-offset-2 outline-white/80 z-20'
                            : ''} {showSubtitles
                            ? 'bg-blue-500/80 hover:bg-blue-500'
                            : 'bg-blue-500/20 hover:bg-blue-500/35'}"
                          style="left:{(tile.start / totalAssembledDuration) * 100}%; width:{((tile.end - tile.start) /
                            totalAssembledDuration) *
                          100}%; min-width:3px;"
                          title="{tile.lines.length} lines - double tap to zoom in on them"
                          onpointerdown={(e) => {
                            if (!maybeStartGroupDrag(e, keys[0]) && !e.shiftKey) startTimeDrag(e, new Set(keys))
                          }}
                          onclick={(e) => onItemClick(e, keys[0], () => selectSubTile(tile))}
                          ondblclick={(e) => {
                            e.stopPropagation()
                            openSubTile(tile)
                          }}
                        >
                          <span
                            class="{showSubtitles ? 'text-white' : 'text-white/35 line-through'} truncate"
                            style="font-size:9px;"
                          >
                            {tile.lines.map((l) => l.text.split('\n')[0]).join(' ')}
                          </span>
                        </div>
                      {/if}
                    {/if}
                  {/each}
                </div>
              {/each}

              <!-- Clips tracks. Clicking bare track deselects; the rail's back chevron
				     is the keyboard-reachable way to do the same thing. -->
              <!-- Render video tracks with the highest-numbered track at the top so the
				     timeline stack matches the preview/render stack: top track = top layer. -->
              {#each videoTracks.slice().reverse() as track}
                {@const trackClips = clips.filter((c) => (c.track ?? 0) === track)}
                <!-- A hidden layer is a thin row of plain blocks, hard to hit by accident; showing
				     it again brings back its height and pictures. -->
                {@const thin = hiddenTracks.includes(track)}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <div
                  class="relative {thin
                    ? 'h-6 opacity-60'
                    : 'h-14'} bg-background rounded overflow-visible select-none {reorderMode
                    ? 'cursor-grab'
                    : 'cursor-pointer'} {layerDrop?.track === track
                    ? layerDrop.open
                      ? 'ring-2 ring-primary'
                      : 'ring-2 ring-destructive'
                    : ''}"
                  data-track={track}
                  bind:this={assembledEl}
                >
                  {@render outsideBars()}
                  {@render layerChip('video', track)}
                  {#if track === 0 && clips.length === 0}
                    <span class="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground/60">
                      Add clips to build your timeline
                    </span>
                  {:else}
                    {#if track === 0 && totalAssembledDuration}
                      {#each mainGaps as gap (gap.clipId)}
                        <!-- svelte-ignore a11y_no_static_element_interactions -->
                        <div
                          class="absolute top-1 bottom-1 rounded border border-dashed border-warning/60 cursor-context-menu"
                          style="left:{(gap.start / totalAssembledDuration) * 100}%; width:{((gap.end - gap.start) /
                            totalAssembledDuration) *
                          100}%; background:repeating-linear-gradient(135deg, color-mix(in oklab, var(--color-warning) 25%, transparent) 0 6px, transparent 6px 12px)"
                          title="Gap {(gap.end - gap.start).toFixed(1)}s - right-click to remove"
                          oncontextmenu={(e) => openGapMenu(e, gap)}
                        ></div>
                      {/each}
                    {/if}
                    {#each trackClips as clip, ti (clip.id)}
                      {@const i = clips.indexOf(clip)}
                      {@const isTrimming = trimDrag?.clipId === clip.id}
                      {@const startPct = totalAssembledDuration ? (clipOffset(i) / totalAssembledDuration) * 100 : 0}
                      {@const widthPct = totalAssembledDuration ? (clipLen(clip) / totalAssembledDuration) * 100 : 0}
                      {@const ghostDeltaPct = isTrimming
                        ? (trimDeltaPx / (assembledEl?.getBoundingClientRect().width ?? 1)) * 100
                        : 0}
                      {@const leftShift =
                        isTrimming && trimDrag!.edge === 'in'
                          ? clampTrimPct(clip, 'in', ghostDeltaPct, startPct, widthPct)
                          : 0}
                      {@const rightShift =
                        isTrimming && trimDrag!.edge === 'out'
                          ? clampTrimPct(clip, 'out', ghostDeltaPct, startPct, widthPct)
                          : 0}
                      <!-- svelte-ignore a11y_no_static_element_interactions -->
                      <div
                        class="absolute top-1 bottom-1 rounded flex items-stretch overflow-visible transition-opacity {dragClipIdx ===
                        i
                          ? 'opacity-40'
                          : ''} {selectedClipId === clip.id || inMulti(`clip:${clip.id}`)
                          ? 'outline outline-2 z-20'
                          : ''}"
                        data-clip-id={clip.id}
                        onpointerdowncapture={(e) => {
                          if (syncPick) {
                            e.stopPropagation()
                            e.preventDefault()
                          }
                        }}
                        onclickcapture={(e) => {
                          if (syncPick) {
                            e.stopPropagation()
                            e.preventDefault()
                            pickSyncClip(clip)
                          }
                        }}
                        onpointermove={(e) => showClipHover(e, clip)}
                        onpointerleave={() => (clipHover = null)}
                        data-sel-key="clip:{clip.id}"
                        style="left:{startPct + leftShift}%; width:{widthPct -
                        leftShift +
                        rightShift}%; background:{clipColor(i)}; min-width:4px; outline:{selectedClipId === clip.id ||
                        inMulti(`clip:${clip.id}`)
                          ? `2px solid ${SEL_YELLOW}`
                          : '1px solid rgba(150,170,255,.16)'};"
                        draggable={reorderMode}
                        ondragstart={reorderMode ? () => onClipDragStart(i) : undefined}
                        ondragover={reorderMode ? (e) => onClipDragOver(e, i) : undefined}
                        ondragleave={
                          reorderMode
                            ? () => {
                                if (dropClipIdx === i) dropClipIdx = null
                              }
                            : undefined
                        }
                        ondragend={reorderMode ? onClipDragEnd : undefined}
                      >
                        {#if !thin}{@render filmstrip(clip, widthPct - leftShift + rightShift)}{/if}
                        {#if thin}
                          <!-- Too thin for a badge. -->
                        {:else if selectedClipId === clip.id}
                          <!-- Length of the selection, where the reference puts it. -->
                          <span
                            class="pointer-events-none absolute top-[3px] left-1.5 z-20 rounded-md bg-black/60 px-1.5 py-px text-[0.59375rem] leading-normal text-white font-mono"
                          >
                            {clipLen(clip).toFixed(1)}s{#if speedOf(clip) !== 1}
                              <span class="ml-1 text-primary-foreground/80">{speedLabel(speedOf(clip))}</span>
                            {/if}
                          </span>
                        {:else if speedOf(clip) !== 1}
                          <span
                            class="pointer-events-none absolute top-[3px] left-1.5 z-20 rounded-md bg-black/60 px-1.5 py-px text-[0.59375rem] leading-normal text-white font-mono"
                          >
                            {speedLabel(speedOf(clip))}
                          </span>
                        {/if}
                        <!-- The grabbers sit wholly OUTSIDE the clip box, flush against its
								     edges and never over them: the clip keeps its full width and two
								     neighbouring clips still butt up against each other.
								     They belong to the selection: an unselected clip shows none, so a
								     run of clips reads as one strip until you pick one to trim. -->
                        {#if selectedClipId === clip.id || isTrimming}
                          {@const more = hasMoreFootage(clip, 'in', leftShift, startPct, widthPct)}
                          <div
                            data-trim="in"
                            class="absolute -inset-y-0.5 rounded-l-md {more
                              ? 'before:hidden'
                              : ''} -left-[15px] w-[15px] touch-none md:-left-2 md:w-2 before:absolute before:top-1/2 before:left-1/2 before:h-3.5 before:w-0.5 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-white/80 before:content-[''] {reorderMode
                              ? 'cursor-grab'
                              : 'cursor-ew-resize'} {selectedClipId === clip.id ? 'z-30' : 'z-10'} {isTrimming &&
                            trimDrag!.edge === 'in'
                              ? 'bg-white/50'
                              : selectedClipId === clip.id
                                ? 'bg-yellow-400 before:!bg-black/70'
                                : 'bg-black/30 hover:bg-black/50'}"
                            onpointerdown={reorderMode ? undefined : (e) => trimMouseDown(e, clip, i, 'in')}
                          >
                            {#if more}
                              <span
                                data-more="in"
                                class="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-black/70"
                              >
                                <ChevronLeft size={12} strokeWidth={3} aria-hidden="true" />
                              </span>
                            {/if}
                          </div>
                        {/if}
                        <!-- svelte-ignore a11y_click_events_have_key_events -->
                        <div
                          class="relative z-[1] flex-1 min-w-0 flex flex-col items-center justify-center overflow-hidden px-1.5 gap-0.5 [text-shadow:0_1px_2px_rgba(0,0,0,.9)]"
                          onpointerdown={
                            reorderMode
                              ? undefined
                              : (e) => {
                                  if (!maybeStartGroupDrag(e, `clip:${clip.id}`) && !e.shiftKey && e.button === 0)
                                    startTimeDrag(e, new Set([`clip:${clip.id}`]))
                                }
                          }
                          onclick={(e) => {
                            if (!reorderMode) onItemClick(e, `clip:${clip.id}`, () => clickClip(e, clip))
                          }}
                        >
                          <div class="flex min-w-0 max-w-full items-center gap-1">
                            {#if reorderMode}
                              <ArrowUpDown size={10} class="text-white/60" />
                            {/if}
                            <!-- The source file's name: the timeline says which file a clip is
										     cut from, it does not need to show what is in it. -->
                            <span
                              class="{clip.muted && !clip.reference
                                ? 'text-white/50 line-through'
                                : 'text-white/85'} {!clip.reference && mediaDur(clip.source)
                                ? 'sr-only'
                                : ''} truncate font-medium text-[0.625rem]"
                              title={
                                clip.reference
                                  ? `Shows video layer ${clip.reference.track + 1}, following its cuts`
                                  : clip.source
                              }
                            >
                              {#if clip.reference}
                                <Link2 size={10} class="mr-0.5 inline" />Reference: V{clip.reference.track + 1}
                              {:else}
                                {clip.source}
                              {/if}
                            </span>
                          </div>
                          <!-- State that used to sit on tap-sized chips here now reads as
									     icons only; the controls themselves live in the left gutter. -->
                          <div class="flex items-center gap-1 pointer-events-none" style="color:rgba(255,255,255,.45)">
                            {#if clip.muted}
                              <VolumeX size={10} aria-hidden="true" />
                            {/if}
                            {#if clip.hideSubtitles}
                              <EyeOff size={10} aria-hidden="true" />
                            {/if}
                          </div>
                        </div>
                        {#if selectedClipId === clip.id || isTrimming}
                          {@const more = hasMoreFootage(clip, 'out', rightShift, startPct, widthPct)}
                          <div
                            data-trim="out"
                            class="absolute -inset-y-0.5 rounded-r-md {more
                              ? 'before:hidden'
                              : ''} -right-[15px] w-[15px] touch-none md:-right-2 md:w-2 before:absolute before:top-1/2 before:left-1/2 before:h-3.5 before:w-0.5 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-white/80 before:content-[''] {reorderMode
                              ? 'cursor-grab'
                              : 'cursor-ew-resize'} {selectedClipId === clip.id ? 'z-30' : 'z-10'} {isTrimming &&
                            trimDrag!.edge === 'out'
                              ? 'bg-white/50'
                              : selectedClipId === clip.id
                                ? 'bg-yellow-400 before:!bg-black/70'
                                : 'bg-black/30 hover:bg-black/50'}"
                            onpointerdown={reorderMode ? undefined : (e) => trimMouseDown(e, clip, i, 'out')}
                          >
                            {#if more}
                              <span
                                data-more="out"
                                class="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-black/70"
                              >
                                <ChevronRight size={12} strokeWidth={3} aria-hidden="true" />
                              </span>
                            {/if}
                          </div>
                        {/if}
                        {#if !reorderMode && !isNarrow && !thin}
                          <RemoveButton title="Remove clip" zClass="z-40" onremove={() => confirmRemoveClip(clip.id)} />
                        {/if}
                      </div>
                    {/each}

                    {#if
                      reorderMode &&
                      dropClipIdx !== null &&
                      dragClipIdx !== null &&
                      dropClipIdx !== dragClipIdx &&
                      totalAssembledDuration > 0
                    }
                      {@const dropLeft = (clipOffset(dropClipIdx) / totalAssembledDuration) * 100}
                      <div
                        class="absolute top-0 bottom-0 w-0.5 pointer-events-none z-40"
                        style="left:{dropLeft}%; background:var(--color-primary)"
                      >
                        <div
                          class="absolute -top-2 left-1/2 -translate-x-1/2 leading-none pointer-events-none text-primary"
                        >
                          <Triangle size={10} fill="currentColor" class="rotate-180" />
                        </div>
                      </div>
                    {/if}
                  {/if}
                </div>
              {/each}

              <!-- Audio track -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <div
                class="relative h-8 bg-background/60 rounded overflow-visible select-none border border-dashed border-input"
                ondragover={(e) => {
                  if (
                    [...(e.dataTransfer?.items ?? [])].some(
                      (i) => i.type.startsWith('audio/') || /\.(mp3|wav|aac|m4a|ogg)$/i.test((i as any).name ?? ''),
                    )
                  )
                    e.preventDefault()
                  else e.preventDefault()
                }}
                ondrop={handleTimelineDrop}
              >
                {@render outsideBars()}
                {#if audioClips.length === 0 && !audioUploadPending}
                  <span
                    class="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground/60 pointer-events-none"
                  >
                    Drop MP3 / audio files here
                  </span>
                {/if}
                {#if audioUploadPending}
                  <span
                    class="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground/80 pointer-events-none"
                  >
                    <Spinner class="size-3.5 mr-1" /> Uploading…
                  </span>
                {/if}
                {#each audioClips as ac (ac.id)}
                  {#if totalAssembledDuration > 0}
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                      class="absolute top-1 bottom-1 rounded flex items-stretch overflow-visible"
                      data-sel-key="audio:{ac.id}"
                      style="left:{audioGhostLeft(ac)}; width:{audioGhostWidth(
                        ac,
                      )}; background:color-mix(in oklab, #c026d3 88%, transparent); min-width:6px; outline:{inMulti(
                        `audio:${ac.id}`,
                      )
                        ? '2px solid white'
                        : '1px solid rgba(240,171,252,.35)'};"
                    >
                      {@render grip(
                        'left',
                        selectedAudioId === ac.id || audioDrag?.id === ac.id,
                        audioDrag?.id === ac.id && audioDrag.handle === 'left',
                        (e) => audioMouseDown(e, ac, 'left'),
                      )}
                      <!-- svelte-ignore a11y_click_events_have_key_events -->
                      <div
                        class="touch-none flex-1 min-w-0 flex flex-col items-center justify-center overflow-hidden px-1 cursor-grab gap-0.5"
                        onpointerdown={(e) => {
                          if (!maybeStartGroupDrag(e, `audio:${ac.id}`) && !e.shiftKey) audioMouseDown(e, ac, 'body')
                        }}
                        onclick={(e) =>
                          onItemClick(e, `audio:${ac.id}`, () => {
                            clearTimelineSelection()
                            selectedAudioId = ac.id
                          })
                        }
                      >
                        <div class="flex items-center gap-1 w-full justify-center">
                          <Music size={9} class="shrink-0 opacity-70 text-white" aria-hidden="true" />
                          <span class="text-white/80 truncate text-[0.5625rem]">
                            {ac.filename.replace(/\.[^.]+$/, '')}
                          </span>
                        </div>
                      </div>
                      {@render grip(
                        'right',
                        selectedAudioId === ac.id || audioDrag?.id === ac.id,
                        audioDrag?.id === ac.id && audioDrag.handle === 'right',
                        (e) => audioMouseDown(e, ac, 'right'),
                      )}
                      {#if !isNarrow}
                        <RemoveButton title="Remove audio" onremove={() => removeAudioClip(ac.id)} />
                      {/if}
                    </div>
                  {/if}
                {/each}
              </div>
            </div>
            <div class="shrink-0" style="width:{timelineViewportW / 2}px"></div>
          </div>
        </div>
        <!-- The needle. Fixed at the middle; the strip is what moves. Its head can
			     be dragged to a time, and the strip recentres on release. -->
        <div
          class="pointer-events-none absolute top-0 bottom-0 z-40 w-0.5 rounded-full bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
          style="left:calc(50% - 1px + {headDragPx ?? 0}px)"
        >
          <div
            class="pointer-events-auto absolute -top-[3px] left-1/2 h-[9px] w-[9px] -translate-x-1/2 cursor-ew-resize touch-none rounded-sm bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] after:absolute after:-inset-2 after:content-['']"
            data-testid="needle-head"
            onpointerdown={startHeadDrag}
            role="slider"
            tabindex="0"
            aria-label="Playhead"
            aria-valuemin="0"
            aria-valuemax={Math.round(totalAssembledDuration)}
            aria-valuenow={Math.round(assembledTime)}
          ></div>
        </div>
      </div>
    </div>
  </div>

  <!-- The full tool set, still a flat panel on a wide screen. Below md the same
	     body is a bottom sheet, opened from the rail's "More". -->
  {#if toolsOpen && !isNarrow}
    <div
      class="shrink-0 px-4 pb-3 pt-2 flex items-center gap-2 flex-wrap bg-card border-t border-border md:col-start-2 md:row-start-5"
    >
      {@render toolsBody(true)}
    </div>
  {/if}

  <!-- A clip's picture on the timeline: thumbnails of what it plays, as many as
	     fit at this zoom, each at its own place in the clip. Behind everything
	     else in the clip; it takes no taps. -->
  <!-- Grey track stubs either side of a row: the time before 0:00 and after the end. -->
  {#snippet outsideBars()}
    <div
      class="pointer-events-none absolute inset-y-0 right-full rounded-l bg-muted/60"
      style="width:{leftPadPx}px"
    ></div>
    <div
      class="pointer-events-none absolute inset-y-0 left-full rounded-r bg-muted/60"
      style="width:{timelineViewportW / 2}px"
    ></div>
  {/snippet}

  {#snippet filmstrip(clip: api.EditorClip, widthPct: number)}
    {@const srcDur = clip.reference ? null : mediaDur(clip.source)}
    {@const fullAspect = clip.reference ? null : (status?.mediaAspects?.[clip.source] ?? null)}
    {@const view = fullAspect ? layerViewCrop(clip) : null}
    {@const aspect = fullAspect ? filmTileAspect(fullAspect, view) : null}
    {@const still = isStill(clip)}
    {#if aspect && (still || (srcDur && srcDur > 0 && clip.outTime > clip.inTime))}
      <!-- Thumbnails of the clip's picture as it plays, at its own shape (a crop narrows it):
			     as many as fit the clip's width, each a different frame, so zooming in adds frames
			     instead of enlarging them. A still is one frame, repeated. They come in pieces of
			     FILM_CHUNK, fetched as they scroll into view. -->
      {@const clipPx = Math.max(1, (widthPct / 100) * (timelineContentW || 1))}
      {@const tileW = Math.max(6, FILM_PICTURE_H * aspect)}
      {@const tiles = Math.max(1, Math.ceil(clipPx / tileW))}
      {@const secPerTile = still ? 0.04 : (clip.outTime - clip.inTime) / (clipPx / tileW)}
      {@const step = filmStep(secPerTile)}
      <div class="pointer-events-none absolute inset-0 z-0 flex overflow-hidden rounded" aria-hidden="true">
        {#each Array.from({ length: Math.ceil(tiles / FILM_CHUNK) }, (_, c) => c) as c (c)}
          {@const n = Math.min(FILM_CHUNK, tiles - c * FILM_CHUNK)}
          {@const first = still ? 0.1 : Math.round((clip.inTime + (c * FILM_CHUNK + 0.5) * secPerTile) * 10) / 10}
          <div
            class="h-full shrink-0 bg-no-repeat"
            use:lazyBackground={api.publicFileFilmChunkUrl(
              name,
              clip.source,
              Math.min(first, Math.max(0, (srcDur ?? 1) - 0.05)),
              step,
              n,
              view,
            )}
            style="aspect-ratio:{n * aspect};background-size:100% 100%"
          ></div>
        {/each}
      </div>
    {:else if srcDur && srcDur > 0 && clip.outTime > clip.inTime}
      {@const _zoom = timelineZoom}
      {@const frames = api.filmstripFrames(srcDur)}
      {@const url = api.publicFileFilmstripUrl(name, clip.source, frames)}
      {@const tiles = Math.max(1, Math.min(60, Math.round(((widthPct / 100) * tlWidth()) / FILM_TILE_PX)))}
      <div class="pointer-events-none absolute inset-0 z-0 flex overflow-hidden rounded" aria-hidden="true">
        {#each Array.from({ length: tiles }, (_, i) => i) as i (i)}
          {@const t = clip.inTime + ((i + 0.5) * clipLen(clip)) / tiles}
          {@const f = Math.max(0, Math.min(frames - 1, Math.floor((t / srcDur) * frames)))}
          <div
            class="h-full flex-1"
            style="background-image:url('{url}');background-size:{frames * 100}% 100%;background-position:{frames > 1
              ? (f / (frames - 1)) * 100
              : 0}% 0"
          ></div>
        {/each}
      </div>
    {/if}
  {/snippet}

  {#snippet grip(side: 'left' | 'right', show: boolean, dragging: boolean, down: (e: PointerEvent) => void)}
    <!-- The video clip's grabber, for every layer: wholly outside the box, flush
		     against its edge, and only on the selected item. -->
    {#if show}
      <div
        data-trim={side === 'left' ? 'in' : 'out'}
        class="absolute inset-y-0 z-30 w-[15px] touch-none cursor-ew-resize md:w-2 before:absolute before:top-1/2 before:left-1/2 before:h-3.5 before:w-0.5 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-white/80 before:content-[''] {side ===
        'left'
          ? '-left-[15px] rounded-l-md md:-left-2'
          : '-right-[15px] rounded-r-md md:-right-2'} {dragging ? 'bg-white/50' : 'bg-primary'}"
        onpointerdown={down}
      ></div>
    {/if}
  {/snippet}

  {#snippet layerTools(compact: boolean = false)}
    <button
      class="flex {compact
        ? 'w-9 py-1.5'
        : 'w-16 py-2'} shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 {compact
        ? '[&>svg]:size-[17px]'
        : '[&>svg]:size-[21px]'}"
      onclick={cutAllLayers}
      disabled={!cutAllCount}
      aria-label="Cut all layers at the needle"
      title={
        cutAllCount
          ? `Cut all layers at the needle (${cutAllCount} piece${cutAllCount === 1 ? '' : 's'}; music stays whole)`
          : 'Nothing under the needle to cut'
      }
    >
      <Slice />
      <span
        class="{compact ? 'sr-only' : 'max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground'}"
      >
        Cut all
      </span>
    </button>
    <button
      class="flex {compact
        ? 'w-9 py-1.5'
        : 'w-16 py-2'} shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 {compact
        ? '[&>svg]:size-[17px]'
        : '[&>svg]:size-[21px]'} {syncPick ? 'text-primary' : ''}"
      onclick={() => (syncPick ? (syncPick = null) : startSyncPick())}
      disabled={syncBusy || clips.filter((c) => !c.reference).length < 2}
      aria-label="Sync two layers"
      title="Sync layers: line a second recording up with a cut one"
    >
      {#if syncBusy}<Spinner class="size-3.5" />{:else}<GitCompareArrows />{/if}
      <span
        class="{compact ? 'sr-only' : 'max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground'}"
      >
        Sync
      </span>
    </button>
  {/snippet}

  <!-- Tool rail. Bottom-most, thumb-height: the tools for the item in hand
	     (split, remove, crop, case...) first, then the general ones, in one row. -->
  <div
    class="flex items-stretch gap-0.5 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shrink-0 relative md:col-start-1 md:row-start-2 md:row-span-4 md:flex-col md:border-t-0 md:border-r md:pb-0 md:pt-1"
  >
    <div
      class="flex min-w-0 flex-1 items-stretch gap-0.5 overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [-webkit-overflow-scrolling:touch] md:flex-col md:items-center md:overflow-x-hidden md:overflow-y-auto md:min-h-0"
    >
      <!-- What to do to the item in hand (split, remove, crop, case...) sits in
				     this row, ahead of the general tools. -->
      {#if selectedClip || multiSel.length || selectedOverlay || selectedSub}
        <!-- What to do to the item in hand, by the kind of item and its layer. -->
        <div class="contents">
          <!-- Case submenu. Rises out of its tool rather than opening a sheet, so the
		     text stays visible while the case is being chosen. -->
          {#if caseMenuOpen && (selectedOverlay || selectedSub)}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div class="fixed inset-0 z-40" role="presentation" onclick={() => (caseMenuOpen = false)}></div>
            <div
              class="absolute bottom-[calc(100%+4px)] left-2 z-50 md:top-2 md:bottom-auto md:left-[calc(100%+4px)] flex min-w-[168px] flex-col gap-px rounded-xl border border-border bg-muted p-1 shadow-xl"
            >
              <button
                class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.78125rem] text-foreground hover:bg-muted/50 active:bg-muted"
                onclick={() => setOverlayCase('upper')}
              >
                <CaseUpper size={16} class="shrink-0 text-muted-foreground" aria-hidden="true" />Capitalize
              </button>
              <button
                class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.78125rem] text-foreground hover:bg-muted/50 active:bg-muted"
                onclick={() => setOverlayCase('lower')}
              >
                <CaseLower size={16} class="shrink-0 text-muted-foreground" aria-hidden="true" />Small
              </button>
              <button
                class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.78125rem] text-foreground hover:bg-muted/50 active:bg-muted"
                onclick={() => setOverlayCase('sentence')}
              >
                <TextInitial size={16} class="shrink-0 text-muted-foreground" aria-hidden="true" />Sentence case
              </button>
              <button
                class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.78125rem] text-foreground hover:bg-muted/50 active:bg-muted"
                onclick={() => setOverlayCase('title')}
              >
                <CaseSensitive size={16} class="shrink-0 text-muted-foreground" aria-hidden="true" />Title Case
              </button>
            </div>
          {/if}
          {#if selectedClip}
            <button
              class="flex w-8 shrink-0 items-center justify-center border-r border-border text-foreground"
              onclick={clearTimelineSelection}
              aria-label="Back to all tools"
              title="Back to all tools"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div class="contents">
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={splitClip}
                disabled={!!splitDisabledReason}
                title={splitDisabledReason ?? 'Split at the needle'}
              >
                <SquareSplitHorizontal aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Split</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] text-destructive"
                onclick={() => (multiDeletable.length > 1 ? confirmRemoveMulti() : confirmRemoveClip(selectedClip!.id))}
                title={
                  multiDeletable.length > 1 ? `Delete the ${multiDeletable.length} selected items` : 'Delete this clip'
                }
              >
                <Trash2 aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Delete</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={duplicateSelectedClip}
                title="Duplicate this clip"
              >
                <Copy aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                  Duplicate
                </span>
              </button>
              {#if !selectedClip.reference}
                <button
                  class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {speedOf(
                    selectedClip,
                  ) !== 1
                    ? 'text-info'
                    : ''}"
                  onclick={(e) => openClipSheet(e, 'speed')}
                  title="Play this clip faster or slower"
                >
                  <Gauge aria-hidden="true" />
                  <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                    {speedOf(selectedClip) !== 1 ? speedLabel(speedOf(selectedClip)) : 'Speed'}
                  </span>
                </button>
              {/if}
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {selectedClip.muted
                  ? 'text-primary'
                  : ''}"
                onclick={() => patchSelectedClip({ muted: !selectedClip!.muted })}
                title={selectedClip.muted ? 'Unmute this clip' : 'Mute this clip'}
              >
                {#if selectedClip.muted}
                  <VolumeX aria-hidden="true" />
                  <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Muted</span>
                {:else}
                  <Volume1 aria-hidden="true" />
                  <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Volume</span>
                {/if}
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {clipCropOf(
                  selectedClip,
                )
                  ? 'text-info'
                  : ''}"
                onclick={(e) => openClipSheet(e, 'crop')}
                title="Crop this clip"
              >
                <Crop aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Crop</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {selectedClip.layout ||
                clipRotateOf(selectedClip)
                  ? 'text-info'
                  : ''}"
                onclick={(e) => openClipSheet(e, 'scale')}
                title="Place, scale and rotate this clip"
              >
                <Move aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                  Transform
                </span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {clipLutOf(
                  selectedClip,
                )
                  ? 'text-primary'
                  : ''}"
                onclick={(e) => openClipSheet(e, 'filter')}
                title="Put a filter on just this clip"
              >
                <Contrast aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Filter</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {clipColorOf(
                  selectedClip,
                )
                  ? 'text-primary'
                  : ''}"
                onclick={(e) => openClipSheet(e, 'adjust')}
                title="Exposure, contrast and colour for just this clip"
              >
                <SlidersHorizontal aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Adjust</span>
              </button>
              {#if !selectedClip.reference && !selectedClip.cutout && !isStill(selectedClip)}
                <button
                  class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                  onclick={() => {
                    if (playingAssembled) togglePlayAssembled()
                    clipFilterMenu = null
                    trackClipId = selectedClip!.id
                  }}
                  title="Track something that moves"
                >
                  <ScanSearch aria-hidden="true" />
                  <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                    Track object
                  </span>
                </button>
              {/if}
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {blurOf(
                  selectedClip,
                ) || outlineOf(selectedClip)
                  ? 'text-primary'
                  : ''}"
                onclick={(e) => openClipSheet(e, 'effects')}
                title="Blur or outline this layer"
              >
                <Sparkles aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Effects</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={freezeClip}
                disabled={!!freezeDisabledReason}
                title={freezeMsg || freezeDisabledReason || `Split here and hold this frame for ${FREEZE_SECONDS} s`}
                aria-label="Freeze frame"
              >
                <Snowflake aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                  {freezing ? 'Freezing' : 'Freeze'}
                </span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={() => openSilences(selectedClipTrack)}
                disabled={!!silenceBlocked(selectedClipTrack)}
                aria-label="Cut out silences"
                title={
                  silenceBlocked(selectedClipTrack) ??
                  `Cut out the silences on all of ${layerLabel('video', selectedClipTrack)}`
                }
              >
                <Scissors aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Silences</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={() => removeAllGaps(selectedClipTrack)}
                disabled={!!gapsBlocked(selectedClipTrack)}
                aria-label="Remove all gaps"
                title={
                  gapsBlocked(selectedClipTrack) ?? `Close every empty gap on ${layerLabel('video', selectedClipTrack)}`
                }
              >
                <FoldHorizontal aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Gaps</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {selectedClip.hideSubtitles
                  ? 'text-primary'
                  : ''}"
                onclick={() => patchSelectedClip({ hideSubtitles: !selectedClip!.hideSubtitles })}
                title={selectedClip.hideSubtitles ? 'Show subtitles on this clip' : 'Hide subtitles on this clip'}
              >
                <Captions aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                  {selectedClip.hideSubtitles ? 'Subs off' : 'Subs'}
                </span>
              </button>
              <!-- Layer order. It used to be a pair of chevrons in the gutter, one
				     set per row; it belongs with the clip in hand, which is what says
				     which layer is being moved. V1 has nothing to trade with. -->
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={() => swapLayers(selectedClipTrack, selectedClipTrack + 1)}
                disabled={!!layerUpWhy}
                aria-label="Move layer V{selectedClipTrack + 1} up"
                title={
                  layerUpWhy && layerUpWhy !== 'No layer there'
                    ? layerUpWhy
                    : `Move up: draw V${selectedClipTrack + 1} in front of V${selectedClipTrack + 2}`
                }
              >
                <ChevronUp />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Layer up</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={() => swapLayers(selectedClipTrack, selectedClipTrack - 1)}
                disabled={!!layerDownWhy}
                aria-label="Move layer V{selectedClipTrack + 1} down"
                title={
                  layerDownWhy && layerDownWhy !== 'No layer there'
                    ? layerDownWhy
                    : `Move down: draw V${selectedClipTrack + 1} behind V${selectedClipTrack}`
                }
              >
                <ChevronDown />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                  Layer down
                </span>
              </button>
              {@render layerTools()}
              <div class="flex shrink-0 items-center px-1">
                <NativeSelect
                  size="sm"
                  bind:value={() => selectedClip?.track ?? 0, () => {}}
                  onchange={(e) => {
                    const el = e.currentTarget as HTMLSelectElement
                    setClipTrack(selectedClip!.id, Number(el.value))
                    el.value = String(selectedClip!.track ?? 0)
                  }}
                  title="Video layer"
                >
                  {#each [...new Set([selectedClip.track ?? 0, ...layersFor(selectedClip)])].sort((a, b) => a - b) as t}
                    <option value={t}>{layerLabel('video', t)}</option>
                  {/each}
                </NativeSelect>
              </div>
              {#if selectedClip.reference}
                <label
                  class="flex shrink-0 items-center gap-1 px-1 text-[0.65625rem] whitespace-nowrap text-muted-foreground"
                >
                  Shows
                  <NativeSelect
                    size="sm"
                    value={selectedClip.reference.track}
                    aria-label="Video layer this reference shows"
                    onchange={(e) => setReferenceTrack(selectedClip!.id, Number(e.currentTarget.value))}
                  >
                    {#each videoTracks.filter((t) => t < (selectedClip!.track ?? 0)) as t}
                      <option value={t}>{layerLabel('video', t)}</option>
                    {/each}
                  </NativeSelect>
                </label>
              {/if}
            </div>
          {:else if multiSel.length}
            <button
              class="flex w-8 shrink-0 items-center justify-center border-r border-border text-foreground"
              onclick={clearTimelineSelection}
              aria-label="Back to all tools"
              title="Back to all tools"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div class="contents">
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] text-destructive"
                onclick={confirmRemoveMulti}
                disabled={!multiDeletable.length}
                title="Delete the {multiDeletable.length} selected items"
              >
                <Trash2 />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
                  Delete {multiDeletable.length}
                </span>
              </button>
              {@render layerTools()}
            </div>
          {:else if selectedOverlay}
            <button
              class="flex w-8 shrink-0 items-center justify-center border-r border-border text-foreground"
              onclick={clearTimelineSelection}
              aria-label="Back to all tools"
              title="Back to all tools"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div class="contents">
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={splitOverlay}
                disabled={!!overlaySplitDisabledReason}
                title={overlaySplitDisabledReason ?? 'Split at the needle'}
              >
                <SquareSplitHorizontal aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Split</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] text-destructive"
                onclick={() => confirmRemoveText(selectedOverlay!.id)}
                title="Delete this text"
              >
                <Trash2 aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Delete</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={() => editTextOverlay(selectedOverlay!)}
                title="Edit the words"
              >
                <Pencil aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Edit</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {caseMenuOpen
                  ? 'text-primary'
                  : ''}"
                onclick={() => (caseMenuOpen = !caseMenuOpen)}
                title="Change case"
              >
                <CaseSensitive aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Case</span>
              </button>
              <div class="flex shrink-0 items-center px-1">
                <NativeSelect
                  size="sm"
                  value={selectedOverlay.track ?? 0}
                  onchange={(e) =>
                    setOverlayTrack(selectedOverlay!.id, Number((e.currentTarget as HTMLSelectElement).value))
                  }
                  title="Text layer"
                >
                  {#each textTracks as t}<option value={t}>{layerLabel('text', t)}</option>{/each}
                </NativeSelect>
              </div>
            </div>
          {:else if selectedSub}
            <button
              class="flex w-8 shrink-0 items-center justify-center border-r border-border text-foreground"
              onclick={clearTimelineSelection}
              aria-label="Back to all tools"
              title="Back to all tools"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div class="contents">
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={splitSub}
                disabled={!!subSplitDisabledReason}
                title={subSplitDisabledReason ?? 'Split at the needle'}
              >
                <SquareSplitHorizontal aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Split</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] text-destructive"
                onclick={() => removeSub(selectedSub!)}
                title="Delete this subtitle"
              >
                <Trash2 aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Delete</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
                onclick={() => editSub(selectedSub!)}
                title="Edit the words"
              >
                <Pencil aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Edit</span>
              </button>
              <button
                class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {caseMenuOpen
                  ? 'text-primary'
                  : ''}"
                onclick={() => (caseMenuOpen = !caseMenuOpen)}
                title="Change case"
              >
                <CaseSensitive aria-hidden="true" />
                <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Case</span>
              </button>
            </div>
          {/if}
        </div>
        <span class="mx-1 w-px shrink-0 self-stretch bg-muted md:mx-0 md:my-1 md:h-px md:w-10 md:self-auto"></span>
      {/if}
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px]"
        onclick={addTextOverlay}
        disabled={!clips.length}
        title="Add a text overlay at the needle"
      >
        <Type aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Text</span>
      </button>
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {showSubtitles
          ? 'text-primary'
          : ''}"
        onclick={() => (subtitlesOpen = true)}
        aria-label="Subtitles"
        title="Subtitles: show, style, position, reset, retry"
      >
        <ClosedCaption aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Subtitles</span>
      </button>
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {useProxies &&
        readyProxies.size
          ? 'text-primary'
          : ''}"
        onclick={openProxySheet}
        title="Proxies: small copies of the sources for a smooth preview"
      >
        {#if proxiesBusy}<Spinner />{:else}<Zap aria-hidden="true" />{/if}
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
          {proxiesBusy ? `${proxyPct}%` : 'Proxies'}
        </span>
      </button>
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {reorderMode
          ? 'text-primary'
          : ''}"
        onclick={() => (reorderMode = !reorderMode)}
        disabled={clips.length < 2}
        title="Drag clips to reorder them"
      >
        <ArrowLeftRight aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
          {reorderMode ? 'Done' : 'Reorder'}
        </span>
      </button>
      {@render layerTools()}
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] md:hidden"
        onclick={undo}
        disabled={!canUndo}
        title="Undo (⌘Z)"
      >
        <Undo2 aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Undo</span>
      </button>
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] md:hidden"
        onclick={redo}
        disabled={!canRedo}
        title="Redo (⇧⌘Z)"
      >
        <Redo2 aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Redo</span>
      </button>
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] md:hidden"
        onclick={doSaveEdit}
        disabled={saveDisabled}
        title={saveTitle}
      >
        <Save aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Save</span>
      </button>
      {#if editId}
        <button
          class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] md:hidden"
          onclick={saveAsNew}
          disabled={!clips.length}
          title="Save as a new edit"
        >
          <FilePlus /><span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
            Save new
          </span>
        </button>
      {/if}
      <button
        class="flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] md:hidden"
        onclick={requestExport}
        disabled={rendering || !clips.length}
        title="Render this edit"
      >
        {#if rendering}
          <Spinner class="size-3.5" />
        {:else}
          <Clapperboard aria-hidden="true" />
        {/if}
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">
          {rendering ? 'Rendering' : 'Render'}
        </span>
      </button>
      <button
        class="flex md:hidden w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted [&>svg]:size-[21px] {optionsOpen
          ? 'text-primary'
          : ''}"
        onclick={() => (optionsOpen = !optionsOpen)}
        aria-label="Edit settings"
        title="Edit settings (aspect ratio, quality)"
      >
        <Settings />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">Settings</span>
      </button>
      <button
        class="flex md:hidden w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-foreground hover:bg-muted/50 active:bg-muted disabled:opacity-30 [&>svg]:size-[21px] {(
          isNarrow ? toolsDockOpen : toolsOpen
        )
          ? 'text-primary'
          : ''}"
        onclick={toggleTools}
        title="Font, LUT, and the rest"
      >
        <Ellipsis aria-hidden="true" />
        <span class="max-w-[62px] truncate text-[0.65625rem] leading-none text-muted-foreground">More</span>
      </button>
    </div>
  </div>

  <!-- Source preview modal -->
  {#if previewModal}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          closePreview()
        }
      }}
    >
      <Dialog.Content
        drawer
        showCloseButton={false}
        class="block sm:max-w-2xl p-0 overflow-hidden"
        aria-label="Source preview"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={previewEl}
          src={previewUrl(previewModal.source)}
          ontimeupdate={() => {
            if (previewEl) previewTime = previewEl.currentTime
          }}
          onloadedmetadata={() => {
            if (!previewEl) return
            previewDuration = previewEl.duration
            videoDurations = { ...videoDurations, [previewModal!.source]: previewEl.duration }
            if (previewModal?.startAt !== undefined) previewEl.currentTime = previewModal.startAt
          }}
          onpause={() => (previewPaused = true)}
          onplay={() => (previewPaused = false)}
          class="w-full max-h-[60dvh] bg-black"
          playsinline
          controls={false}
          autoplay
        ></video>
        <div class="px-3 py-2 bg-muted flex flex-col gap-2">
          <!-- Scrubber -->
          <div class="flex items-center gap-2">
            <Button
              variant="ghost"
              class="shrink-0"
              onclick={() => previewEl && (previewPaused ? previewEl.play() : previewEl.pause())}
            >
              {#if previewPaused}
                <Play size={10} aria-hidden="true" />
              {:else}
                <Pause size={10} aria-hidden="true" />
              {/if}
            </Button>
            <Range
              class="flex-1"
              min="0"
              max={previewDuration || 0}
              step="0.05"
              value={previewTime}
              oninput={(e) => {
                if (previewEl) previewEl.currentTime = Number((e.target as HTMLInputElement).value)
              }}
            />
            <span class="text-xs font-mono text-muted-foreground shrink-0">
              {formatTime(previewTime)} / {formatTime(previewDuration)}
            </span>
          </div>
          <!-- In / Out / Add -->
          <div class="flex items-center gap-2 flex-wrap">
            <Button variant={inPoint !== null ? 'default' : 'ghost'} onclick={markIn} title="Mark In (I)">
              <ArrowRightFromLine size={14} /> In {inPoint !== null ? formatTime(inPoint) : '--:--'}
            </Button>
            <Button variant={outPoint !== null ? 'default' : 'ghost'} onclick={markOut} title="Mark Out (O)">
              <ArrowLeftFromLine size={14} /> Out {outPoint !== null ? formatTime(outPoint) : '--:--'}
            </Button>
            <Button
              onclick={addMarkedClip}
              disabled={
                !previewDuration ||
                (inPoint === null && outPoint === null) ||
                (inPoint !== null && outPoint !== null && outPoint <= inPoint)
              }
              title="Add clip (Enter)"
            >
              <Plus size={14} /> Add clip
            </Button>
            {#if inPoint !== null || outPoint !== null}
              <Button
                variant="ghost"
                onclick={() => {
                  inPoint = null
                  outPoint = null
                }}
              >
                <X size={14} />
              </Button>
            {/if}
            <Button variant="ghost" class="ml-auto" onclick={closePreview}><X size={14} /> Close</Button>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Add clips modal -->
  {#if showAddClipsModal}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          showAddClipsModal = false
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-lg max-h-[70dvh] overflow-y-auto p-5">
        <div class="flex items-center justify-between mb-3">
          <Dialog.Title class="font-semibold text-sm">Add clips from source</Dialog.Title>
          <Button variant="ghost" size="xs" onclick={() => (showAddClipsModal = false)}><X size={14} /></Button>
        </div>
        {#each status?.videos ?? [] as v}
          <div class="mb-4">
            <div class="text-xs font-medium text-muted-foreground mb-1">{v.name.replace(/\.[^.]+$/, '')}</div>
            <div class="flex items-center gap-2 mb-1">
              {#if videoDurations[v.name]}
                <Button
                  variant="ghost"
                  onclick={() => {
                    addClipFromSegment(v.name, 0, videoDurations[v.name])
                  }}
                >
                  <Plus size={14} /> Add full video ({formatTime(videoDurations[v.name])})
                </Button>
              {:else}
                <span class="text-xs text-muted-foreground/80 italic">
                  Select this video in the player first to add it
                </span>
              {/if}
            </div>
            {#if v.segments && v.segments.length > 0}
              <div class="space-y-1">
                {#each v.segments as seg}
                  <div class="flex items-center gap-2 rounded px-2 py-1 hover:bg-accent">
                    <span class="text-xs text-muted-foreground font-mono shrink-0">
                      {formatTime(seg.start)}-{formatTime(seg.end)}
                    </span>
                    <span class="text-xs flex-1 truncate">{seg.text}</span>
                    <Button
                      class="shrink-0"
                      onclick={() => {
                        addClipFromSegment(v.name, seg.start, seg.end)
                      }}
                    >
                      <Plus size={14} /> Add
                    </Button>
                  </div>
                {/each}
              </div>
            {:else}
              <p class="text-xs text-muted-foreground/80 italic px-2">
                No key moments — use Mark In/Out on the player, or add the full video above.
              </p>
            {/if}
          </div>
        {/each}
        {#if !status}
          <div class="flex justify-center py-6">
            <Spinner class="size-5 text-muted-foreground" aria-label="Loading sources" />
          </div>
        {:else if !status.videos?.length}
          <EmptyState
            compact
            icon={Film}
            title="No source videos"
            description="Upload footage on the project page to have something to add."
          >
            <Button variant="outline" size="sm" href="/project/{name}"><Upload size={14} /> Upload videos</Button>
          </EmptyState>
        {/if}
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Remove clip confirmation modal -->
  {#if subtitlesOpen}
    {@const target = subtitlePos}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          subtitlesOpen = false
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-md p-5">
        <div class="mb-3 flex items-center justify-between">
          <Dialog.Title class="flex items-center gap-1.5 text-sm font-semibold">
            <Captions size={14} /> Subtitles
          </Dialog.Title>
          <Button variant="ghost" size="icon-xs" onclick={() => (subtitlesOpen = false)} aria-label="Close">
            <X size={14} />
          </Button>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            variant={showSubtitles ? 'default' : 'outline'}
            size="xs"
            onclick={() => (showSubtitles = !showSubtitles)}
            title="{showSubtitles ? 'Hide' : 'Show'} subtitles in render"
          >
            <Captions size={12} /> Subtitles
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={!subtitlesEdited}
            onclick={() => (pendingSubtitleReset = true)}
            title={
              selectedClip
                ? "Put this clip's subtitles back to its source transcript"
                : 'Put every clip\u2019s subtitles back to its source transcript'
            }
          >
            <RotateCcw size={12} /> Reset subtitles
          </Button>
          <Button
            variant="outline"
            size="xs"
            class={retrySubsError ? 'text-destructive' : ''}
            disabled={Boolean(retryingSubs) || !clips.length}
            onclick={retrySubtitles}
            title={
              retrySubsError ||
              (selectedClip
                ? "Transcribe this clip's subtitles again, only for the part of the source it plays"
                : 'Transcribe every clip\u2019s subtitles again, only for the parts of the sources they play')
            }
          >
            {#if retryingSubs}
              <Spinner class="size-3.5" /> Transcribing {retryingSubs}
            {:else}
              <RefreshCw size={12} /> Retry subtitles
            {/if}
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={!clips.length}
            onclick={startRetryPart}
            title="Pick a part of the timeline and hear just that again, on a row of its own"
          >
            <RefreshCw size={12} /> Retry a part
          </Button>
          <!-- Text style: font, size, shadow and the box behind, as one look.
							     Project-wide, so hidden while a clip is selected: the bar is
							     then about that clip's subtitles (reset, retry). -->
          {#if !selectedClip}
            {@render stylePicker(applyTextStyle, 'Apply a text style (font, size, shadow, box) to the subtitles')}
            <Button
              variant={subStyleOpen && styleFor === 'subs' ? 'default' : 'outline'}
              size="xs"
              aria-pressed={subStyleOpen && styleFor === 'subs'}
              onclick={(e) => {
                subtitlesOpen = false
                openTextStyle(e, 'subs')
              }}
              title="Font, size, outline and box of the subtitles"
            >
              <Type size={12} /> Text style
            </Button>
          {/if}
          {#if showSubtitles && !selectedClip}
            <label class="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
              <span>Y</span>
              <Range
                class="w-[92px]"
                min="0"
                max="95"
                step="0.5"
                value={target.top}
                oninput={(e) => {
                  target.top = +e.currentTarget.value
                  applyPosToAll()
                }}
              />
              <span class="min-w-[38px] font-mono text-[0.65625rem] text-muted-foreground/80">
                {target.top.toFixed(1)}%
              </span>
            </label>
            <label class="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
              <span>Inset</span>
              <Range
                class="w-[92px]"
                min="0"
                max="40"
                step="1"
                value={target.margin}
                oninput={(e) => {
                  target.margin = +e.currentTarget.value
                  applyPosToAll()
                }}
              />
              <span class="min-w-[38px] font-mono text-[0.65625rem] text-muted-foreground/80">{target.margin}%</span>
            </label>
            <div class="flex gap-1">
              {#each
                [
                  ['left', AlignLeft],
                  ['centre', AlignCenter],
                  ['right', AlignRight],
                ] as const as [val, AlignIcon] (val)
              }
                <Button
                  variant={target.halign === val ? 'default' : 'outline'}
                  size="xs"
                  onclick={() => {
                    target.halign = val as 'left' | 'centre' | 'right'
                    applyPosToAll()
                  }}
                  title="Align {val}"
                  aria-label="Align {val}"
                >
                  <AlignIcon size={12} />
                </Button>
              {/each}
            </div>
            <Button
              variant="outline"
              size="xs"
              onclick={() => {
                Object.assign(target, api.SUBTITLE_POS_DEFAULT)
                applyPosToAll()
              }}
            >
              <RotateCcw size={12} /> Reset
            </Button>
          {/if}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  {#if pendingRemoveMulti}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          pendingRemoveMulti = false
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
        <Dialog.Title class="font-semibold text-sm mb-2">Remove {multiDeletable.length} items?</Dialog.Title>
        <p class="text-xs text-muted-foreground mb-4">
          Remove the selected clips, text and music from the timeline? Undo brings it back.
        </p>
        {@render dontAskToggle()}
        <div class="flex gap-2 justify-end">
          <Button variant="ghost" onclick={() => (pendingRemoveMulti = false)}><X size={14} /> Cancel</Button>
          <Button variant="destructive" onclick={() => confirmedDelete(removeMulti)}>
            <Trash2 size={14} /> Remove
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  {#if pendingRemoveClipId !== null}
    {@const clipToRemove = clips.find((c) => c.id === pendingRemoveClipId)}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          pendingRemoveClipId = null
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
        <Dialog.Title class="font-semibold text-sm mb-2">Remove clip?</Dialog.Title>
        <p class="text-xs text-muted-foreground mb-4">
          Remove
          <span class="font-mono text-foreground">
            {clipToRemove?.reference ? 'this reference' : (clipToRemove?.source.replace(/\.[^.]+$/, '') ?? '')}
          </span>
          from the timeline? Undo brings it back.
        </p>
        {@render dontAskToggle()}
        <div class="flex gap-2 justify-end">
          <Button variant="ghost" onclick={() => (pendingRemoveClipId = null)}><X size={14} /> Cancel</Button>
          <Button variant="destructive" onclick={() => confirmedDelete(() => removeClip(pendingRemoveClipId!))}>
            <Trash2 size={14} /> Remove
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Resetting subtitles throws away every move, trim and reword on the clips
	     it covers, so it asks first, like a delete. -->
  {#if pendingSubtitleReset}
    {@const targets = subtitleResetTargets}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          pendingSubtitleReset = false
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
        <Dialog.Title class="mb-2 text-sm font-semibold">Reset subtitles from the source?</Dialog.Title>
        <p class="mb-4 text-xs leading-relaxed text-muted-foreground">
          {#if selectedClip}
            The selected clip's subtitles go back to the lines in its own transcript.
          {:else}
            Every clip's subtitles go back to the lines in its own transcript.
          {/if}
          Moves, trims, rewordings, removals and split lines on {targets.length === 1 ? 'it' : 'them'} are lost. The
          transcript files themselves are not touched.
        </p>
        <div class="flex justify-end gap-2">
          <Button variant="ghost" onclick={() => (pendingSubtitleReset = false)}><X size={14} /> Cancel</Button>
          <Button variant="outline" onclick={() => resetSubtitlesFromSource(targets)}>
            <RotateCcw size={14} /> Reset
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Remove text confirmation. Same guard the clips get: on a phone the rail
	     puts Delete a thumb-width from Split. -->
  {#if pendingRemoveTextId !== null}
    {@const textToRemove = textOverlays.find((o) => o.id === pendingRemoveTextId)}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          pendingRemoveTextId = null
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
        <Dialog.Title class="font-semibold text-sm mb-2">Remove text?</Dialog.Title>
        <p class="text-xs text-muted-foreground mb-4">
          Remove <span class="text-foreground">“{textToRemove?.text.split('\n')[0] ?? ''}”</span> from the timeline?
        </p>
        {@render dontAskToggle()}
        <div class="flex gap-2 justify-end">
          <Button variant="ghost" onclick={() => (pendingRemoveTextId = null)}><X size={14} /> Cancel</Button>
          <Button variant="destructive" onclick={() => confirmedDelete(() => removeOverlay(pendingRemoveTextId!))}>
            <Trash2 size={14} /> Remove
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Save as modal (new edit or unnamed overwrite) -->
  {#if layerMoveMsg}
    <div class="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2" role="status">
      <div class="rounded-lg border border-warning/40 bg-card px-3 py-2 text-xs text-warning shadow-lg">
        {layerMoveMsg}
      </div>
    </div>
  {/if}

  {#if pickingReference}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          pickingReference = false
        }
      }}
    >
      <Dialog.Content
        drawer
        showCloseButton={false}
        class="block sm:max-w-sm p-5"
        aria-label="Choose a layer to reference"
      >
        <h3 class="font-semibold text-sm mb-1">Which layer should this reference show?</h3>
        <p class="text-xs text-muted-foreground mb-3">
          It goes on a new layer on top, and follows the cuts on the layer you choose.
        </p>
        <div class="flex flex-col gap-1.5">
          {#each referenceTargets as target (target.track)}
            <Button
              variant="outline"
              class="h-auto min-h-9 justify-start py-1.5 text-left font-normal"
              onclick={() => addReferenceLayer(target.track)}
            >
              <span class="font-mono text-xs font-semibold">V{target.track + 1}</span>
              <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">{target.sources.join(', ')}</span>
            </Button>
          {/each}
        </div>
        <div class="mt-3 flex justify-end">
          <Button variant="ghost" onclick={() => (pickingReference = false)}><X size={14} /> Cancel</Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Leaving with unsaved changes -->
  {#if showUnsavedModal}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          showUnsavedModal = false
          pendingLeave = null
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5" aria-label="Unsaved changes">
        <h3 class="font-semibold text-sm mb-2">Save this edit before leaving?</h3>
        <p class="text-xs text-muted-foreground mb-4">
          {editSavedName
            ? `Changes since you last saved ${editSavedName} are not in the saved edit yet.`
            : 'This edit has never been saved. Leaving keeps the working state but no saved edit.'}
        </p>
        <div class="flex gap-2 justify-end flex-wrap">
          <Button
            variant="ghost"
            onclick={() => {
              showUnsavedModal = false
              pendingLeave = null
            }}
          >
            <Pencil size={14} /> Keep editing
          </Button>
          <Button variant="ghost" onclick={discardAndLeave}><LogOut size={14} /> Leave anyway</Button>
          <Button onclick={saveAndLeave}><Save size={14} /> Save and leave</Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  {#if showSaveAsModal}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          showSaveAsModal = false
          exportAfterSave = false
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-sm p-5">
        <Dialog.Title class="font-semibold text-sm mb-3">Save edit</Dialog.Title>
        <Input
          class="w-full mb-4"
          placeholder="Edit name (optional)"
          bind:value={pendingSaveName}
          onkeydown={(e) => {
            if (e.key === 'Enter') confirmSaveAs()
          }}
        />
        <div class="flex gap-2 justify-end">
          <Button
            variant="ghost"
            onclick={() => {
              showSaveAsModal = false
              exportAfterSave = false
            }}
          >
            <X size={14} /> Cancel
          </Button>
          <Button onclick={confirmSaveAs}><Save size={14} /> Save</Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  {#key name}
    <FinerTracking bind:this={finerTracking} bind:busy={refining} project={name} onreview={reviewFiner} />
  {/key}
  {#if trackClip}
    <TrackObjectModal
      project={name}
      clip={trackClip}
      srcOf={previewUrl}
      onclose={closeTracking}
      ondone={(cutout, toLayer) => {
        keepTracking(trackClip!, cutout, toLayer, finerReview?.quick)
        if (finerReview) finerTracking?.clear()
      }}
      onrefine={(cutout, seeds) => {
        keepTracking(trackClip!, cutout, false)
        finerTracking?.start(cutout, seeds)
      }}
      {refining}
      review={finerReview ?? undefined}
    />
  {/if}

  <!-- Overwrite confirmation modal -->
</div>
