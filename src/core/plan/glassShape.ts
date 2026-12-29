import type { DayCapacity } from './capacity'
import { SMALL_SLICE_HEIGHT } from './hourglass'

/** Pixels of the hourglass that do not grow with the zoom. */
export const NECK_HEIGHT = 52
export const CAP_HEIGHT = 16

/**
 * The compressed time gone: a line for it, over the one of the now mark. This
 * row and the others leave their labels a margin.
 */
const GONE_ROW = 48
/**
 * The same with a single line to tell: what was not done of a day that is
 * over, or what does not fit in one still to come.
 */
const SINGLE_ROW = 30
/** The compressed free time, between the now line and the sand. */
const FREE_ROW = 26
/** The compressed time left, over the pile: with the neck, room for its line. */
const LEFT_ROW = 32
/**
 * The fewest minutes the compressed sand is drawn for: a few alone, early in
 * the day, would fill the whole glass.
 */
const FEWEST_MINUTES = 60

/** The minutes the hourglass is drawn from. */
export type GlassAmounts = Pick<DayCapacity, 'gone' | 'left'> & {
	/** What is left of the estimates. */
	need: number
	/** The day is over. */
	ended: boolean
	/** The day is still to come: nothing is gone, and there is no now line. */
	ahead: boolean
}

/** The size of the glass, in pixels. */
export type GlassShape = {
	/** The heights of the bulbs. */
	top: number
	bottom: number
	/** The height of a minute of sand, the same in both bulbs. */
	scale: number
	/** Where the now line stands, from the top of the glass. */
	now: number
	/**
	 * What the bulbs hold, from the top: the time gone, the free time and the
	 * estimates in the top one, the time left and that spent in the bottom one.
	 */
	regions: readonly [number, number, number, number, number]
}

/** What of the two bulbs is not to scale, and the minutes sharing the rest. */
function sharing(
	{ gone, left, need, ended, ahead }: GlassAmounts,
	compressed: boolean
) {
	if (!compressed)
		return { goneRow: 0, freeRow: 0, leftRow: 0, minutes: 2 * (gone + left) }
	const aheadRow = need > left ? SINGLE_ROW : 0
	return {
		goneRow: ahead ? aheadRow : ended ? SINGLE_ROW : GONE_ROW,
		freeRow: left > need ? FREE_ROW : 0,
		leftRow: ended ? 0 : LEFT_ROW,
		minutes: Math.max(FEWEST_MINUTES, need + gone),
	}
}

/**
 * The glass with bulbs of this height, zoom included. Compressed, the time
 * gone, the free time and the time left take a row each, and the sand all the
 * rest: the bulbs then differ in height, together as tall as two of `bulb`.
 */
export function glassShape(
	amounts: GlassAmounts,
	bulb: number,
	compressed: boolean
): GlassShape {
	const { goneRow, freeRow, leftRow, minutes } = sharing(amounts, compressed)
	const { gone, left, need } = amounts
	const rows = goneRow + freeRow + leftRow
	const scale = (2 * bulb - rows) / Math.max(1, minutes)
	const spent = gone * scale
	const bottom = compressed ? leftRow + spent : bulb
	const top = 2 * bulb - bottom
	const now = freeRow > 0 ? goneRow : Math.max(0, top - left * scale)
	const sand = Math.min(need, compressed ? need : left) * scale
	return {
		top,
		bottom,
		scale,
		now,
		regions: [now, top - now - sand, sand, bottom - spent, spent],
	}
}

/**
 * Where the now line stands with this much left of the estimates, which a drag
 * changes before the glass: the sand pushes the line up until it no longer
 * fits in the time left, then goes past it.
 */
export function nowLine(
	{ top, scale, now }: GlassShape,
	{ left, need }: Pick<GlassAmounts, 'left' | 'need'>
): number {
	const y = need > left ? top - left * scale : Math.min(now, top - need * scale)
	return Math.max(0, y)
}

/** The height of a bulb at zoom 1, the hourglass filling the room it has. */
export function bulbHeight(room: number): number {
	return Math.max(120, (room - 2 * NECK_HEIGHT - 2 * CAP_HEIGHT - 24) / 2)
}

/** The parts of the hourglass from its top, the foot aside. */
function partsOf({ regions }: GlassShape): number[] {
	const [gone, free, planned, left, spent] = regions
	return [CAP_HEIGHT, gone, free, planned, 2 * NECK_HEIGHT, left, spent]
}

/**
 * Where a point of the hourglass, from its top, is once the glass has another
 * shape: as far into the same part of it.
 */
export function resizedOffset(
	y: number,
	from: GlassShape,
	to: GlassShape
): number {
	const target = partsOf(to)
	let before = 0
	let after = 0
	for (const [index, height] of partsOf(from).entries()) {
		const resized = target[index] ?? 0
		if (y < before + height) return after + ((y - before) / height) * resized
		before += height
		after += resized
	}
	return after + y - before
}

/** The height of the bulbs scroll positions are saved for. */
const SAVED_BULB = 1000

/**
 * A scroll position as saved: whatever the zoom, the view's height and
 * whether the hourglass is compressed.
 */
export function savedOffset(
	scrollTop: number,
	amounts: GlassAmounts,
	shape: GlassShape
): number {
	const saved = glassShape(amounts, SAVED_BULB, false)
	return resizedOffset(scrollTop, shape, saved)
}

/** Where a saved scroll position is in a glass of this shape. */
export function restoredOffset(
	saved: number,
	amounts: GlassAmounts,
	shape: GlassShape
): number {
	return resizedOffset(saved, glassShape(amounts, SAVED_BULB, false), shape)
}

export const MIN_ZOOM = 0.6
/** How much a press of the zoom buttons zooms by. */
export const ZOOM_STEP = 1.25

/** The zoom that gives a minute of sand this height in pixels. */
export function zoomForScale(
	scale: number,
	amounts: GlassAmounts,
	bulb: number,
	compressed: boolean
): number {
	const { goneRow, freeRow, leftRow, minutes } = sharing(amounts, compressed)
	return (scale * minutes + goneRow + freeRow + leftRow) / (2 * bulb)
}

/**
 * How far the hourglass zooms in: until a slice of a minute shows its name,
 * however long the day and short the view, and at least 4 times.
 */
export function maxZoom(
	amounts: GlassAmounts,
	bulb: number,
	compressed: boolean
): number {
	// A pixel over, so that rounding never leaves the slice just short.
	const needed = SMALL_SLICE_HEIGHT + 1
	return Math.max(4, zoomForScale(needed, amounts, bulb, compressed))
}

export function clampZoom(zoom: number, max: number): number {
	return Math.min(max, Math.max(MIN_ZOOM, zoom))
}
