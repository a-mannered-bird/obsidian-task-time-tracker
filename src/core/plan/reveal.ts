import {
	CAP_HEIGHT,
	NECK_HEIGHT,
	clampZoom,
	glassShape,
	zoomForScale,
	type GlassAmounts,
} from './glassShape'
import { FULL_SLICE_HEIGHT, type HourglassLayout } from './hourglass'

/** Neighboring layers of a bulb, in minutes of sand up from its floor. */
export type Stretch = {
	bulb: 'top' | 'bottom'
	from: number
	to: number
	/** Minutes of its thinnest layer looked for. */
	thinnest: number
}

/**
 * Where the tasks' layers lie, those between them included: what is left of
 * their estimates, or the time spent when nothing is left of any.
 */
export function stretchOf(
	layout: Pick<HourglassLayout, 'top' | 'bottom'>,
	names: readonly string[]
): Stretch | null {
	for (const bulb of ['top', 'bottom'] as const) {
		let floor = 0
		const found: { from: number; to: number }[] = []
		for (const { task, minutes } of layout[bulb]) {
			if (task && minutes > 0 && names.includes(task.name))
				found.push({ from: floor, to: floor + minutes })
			floor += minutes
		}
		const [lowest] = found
		const highest = found.at(-1)
		if (!lowest || !highest) continue
		return {
			bulb,
			from: lowest.from,
			to: highest.to,
			thinnest: Math.min(...found.map(({ from, to }) => to - from)),
		}
	}
	return null
}

/** Pixels kept free over and under what is revealed. */
const MARGIN = 12

export type HourglassView = { zoom: number; scrollTop: number }

type Room = {
	/** The height of a bulb at zoom 1. */
	bulb: number
	amounts: GlassAmounts
	/** The time gone, free and left take a row each (see glassShape). */
	compressed: boolean
	maxZoom: number
	/** The height in sight, without what a sheet covers at the bottom. */
	visible: number
}

/**
 * The view showing a stretch whole: zoomed in until its thinnest layer has
 * its name and controls, but out as far as it takes to fit. The view stays
 * as it is when it already does.
 */
export function revealStretch(
	stretch: Stretch,
	view: HourglassView,
	{ bulb, amounts, compressed, maxZoom, visible }: Room
): HourglassView {
	// A bulb clips the sand it has no room for.
	const whole = glassShape(amounts, bulb, compressed)
	const to = Math.min(stretch.to, whole[stretch.bulb] / whole.scale)
	const from = Math.min(stretch.from, to)
	/** The zoom giving some minutes a height in pixels. */
	const zoomFor = (minutes: number, height: number) =>
		zoomForScale(height / Math.max(1, minutes), amounts, bulb, compressed)
	// A pixel over, so that rounding never leaves the layer just short.
	const readable = zoomFor(stretch.thinnest, FULL_SLICE_HEIGHT + 1)
	const fitting = zoomFor(to - from, visible - 2 * MARGIN)
	const zoom = clampZoom(
		Math.min(Math.max(view.zoom, readable), fitting),
		maxZoom
	)

	const zoomed = glassShape(amounts, bulb * zoom, compressed)
	const floor =
		CAP_HEIGHT +
		zoomed.top +
		(stretch.bulb === 'top' ? 0 : 2 * NECK_HEIGHT + zoomed.bottom)
	const top = floor - to * zoomed.scale
	const bottom = floor - from * zoomed.scale
	const inSight = top >= view.scrollTop && bottom <= view.scrollTop + visible
	if (zoom === view.zoom && inSight) return view
	const above = Math.max(MARGIN, (visible - (bottom - top)) / 2)
	return { zoom, scrollTop: Math.max(0, top - above) }
}
