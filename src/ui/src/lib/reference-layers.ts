// A reference clip shows, over its stretch of the timeline, whatever a lower video
// track shows at the same moment, in a box of its own. It stores no cuts: they are
// read off the referenced track every time, so a cut made there is already here.
//
// `expandReferences` turns each one into ordinary layer clips, one per stretch of
// the referenced track it overlaps, so the preview draws them like any layer.
// src/server/lib/reference-layers.js is the same function for the render.
import type { ClipFilter, EditorClip } from './api'
import { clipLen, speedOf } from './clip-speed'

declare module './api' {
  interface EditorClip {
    /** Set on a reference clip: the lower video track it shows. Its `source` is empty. */
    reference?: { track: number }
    /** Set on an expanded piece: the id of the reference clip it came from. */
    referenceId?: string
  }
  interface EditorState {
    /** Video tracks whose picture is hidden. Their sound plays, and they can be referenced. */
    hiddenTracks?: number[]
  }
}

const track = (clip: EditorClip) => clip.track ?? 0
const span = clipLen

/**
 * A piece's filters: the source clip's grade, so the picture matches, and the
 * reference's own crop. A LUT on the reference replaces the source clip's. Fades
 * are left out, as they would dip the picture at every cut inside the reference.
 */
function pieceFilters(source: EditorClip, reference: EditorClip): ClipFilter[] | undefined {
  const own = (reference.filters ?? []).filter((f) => f?.type === 'crop' || f?.type === 'lut' || f?.type === 'color')
  const grade = (source.filters ?? []).filter((f) => f?.type === 'lut' || f?.type === 'color')
  const filters = [...(own.some((f) => f.type === 'lut' || f.type === 'color') ? [] : grade), ...own]
  return filters.length ? filters : undefined
}

/** The clips with every reference replaced by the layer clips it stands for. */
export function expandReferences(clips: EditorClip[]): EditorClip[] {
  const plain = clips.filter((c) => !c.reference)
  if (plain.length === clips.length) return clips

  // Where each clip sits: main-track clips run one after another, layers say.
  let mainEnd = 0
  const placed = plain.map((clip) => {
    if (track(clip) > 0) {
      const start = clip.assembledInTime ?? 0
      return { clip, start, end: clip.assembledOutTime ?? start + span(clip) }
    }
    const start = mainEnd + (clip.gapBefore ?? 0)
    mainEnd = start + span(clip)
    return { clip, start, end: mainEnd }
  })

  const pieces = clips
    .filter((c) => c.reference)
    .flatMap((reference) => {
      // Only a lower track can be referenced.
      if (reference.reference!.track >= track(reference)) return []
      const from = reference.assembledInTime ?? 0
      const to = reference.assembledOutTime ?? from + span(reference)
      return placed
        .filter(({ clip, start, end }) => track(clip) === reference.reference!.track && start < to && end > from)
        .sort((a, b) => a.start - b.start)
        .map(({ clip, start, end }) => {
          const pieceStart = Math.max(start, from)
          const pieceEnd = Math.min(end, to)
          return {
            id: `${reference.id}@${clip.id}`,
            referenceId: reference.id,
            source: clip.source,
            inTime: clip.inTime + (pieceStart - start) * speedOf(clip),
            outTime: clip.inTime + (pieceEnd - start) * speedOf(clip),
            speed: clip.speed,
            track: track(reference),
            assembledInTime: pieceStart,
            assembledOutTime: pieceEnd,
            layout: reference.layout,
            ...(reference.zoom ? { zoom: reference.zoom } : {}),
            muted: !!reference.muted,
            filters: pieceFilters(clip, reference),
          }
        })
    })
  return [...plain, ...pieces]
}
