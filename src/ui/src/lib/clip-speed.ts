import type { EditorClip } from './api';

// A clip's inTime/outTime are seconds of its source; `speed` says how fast they
// play, so on the timeline the clip is (outTime - inTime) / speed long. The
// render reads it the same way (src/server/lib/clip-speed.js).

export const SPEED_MIN = 0.25;
export const SPEED_MAX = 4;

/** How fast a clip plays: 2 is twice as fast. Omitted or invalid = 1. */
export function speedOf(clip: Pick<EditorClip, 'speed'>): number {
	const s = Number(clip.speed);
	return Number.isFinite(s) && s > 0 ? Math.max(SPEED_MIN, Math.min(SPEED_MAX, s)) : 1;
}

/** Seconds a clip takes on the timeline. */
export function clipLen(clip: Pick<EditorClip, 'inTime' | 'outTime' | 'speed'>): number {
	return (clip.outTime - clip.inTime) / speedOf(clip);
}

export const speedLabel = (speed: number) => `${Number(speed.toFixed(2))}x`;
