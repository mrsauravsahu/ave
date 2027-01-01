/**
 * Encoder settings per render quality. `standard` is CRF 18, not x264's default
 * 23: exports are uploaded to sites that compress them again, so what is lost
 * here is lost twice. `max` spends the bitrate: a near-transparent CRF,
 * a slower preset that keeps more detail per bit, and 320k audio. (Max also
 * bakes sources near-lossless with their LUTs; see BAKE_X264 in routes/editor.js.)
 *
 * melt is run with `-consumer avformat:<file>` on the command line, which
 * replaces the <consumer> in config.mlt, so these must be passed there too
 * (consumerArgs): left in the XML alone they never reach the encoder.
 */
export const RENDER_QUALITIES = {
  standard: { crf: 18 },
  max: { crf: 14, preset: 'slow', ab: '320k' },
}

export function renderQualityOf(q) {
  return typeof q === 'string' && Object.hasOwn(RENDER_QUALITIES, q) ? q : 'standard'
}

/**
 * How much melt holds at once. A 4K frame is tens of MB, and by default melt queues
 * 25 of them and x264 one set per core: 5.5 GB for a few seconds on 12 cores. With
 * these it is 3.4 GB, no slower, and the video is the same to the bit.
 */
const MEMORY = ['threads=4', 'buffer=2']

/** `key=value` properties for melt's `-consumer avformat:<file>` at `quality`. */
export function consumerArgs(quality) {
  return [
    'vcodec=libx264',
    ...MEMORY,
    ...Object.entries(RENDER_QUALITIES[renderQualityOf(quality)]).map(([k, v]) => `${k}=${v}`),
  ]
}
