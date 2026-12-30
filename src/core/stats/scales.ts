import type { Unit } from './units'

export type Scale = { from: number; to: number; ticks: number[] }

/** A round step giving about `count` intervals over `span`. */
function niceStep(span: number, count: number, candidates: number[]): number {
	const rough = span / count
	const found = candidates.find((step) => step >= rough)
	return (
		found ??
		Math.ceil(rough / candidates[candidates.length - 1]!) *
			candidates[candidates.length - 1]!
	)
}

const DURATION_STEPS = [
	5, 10, 15, 30, 60, 120, 180, 240, 360, 480, 600, 720, 1200, 1440, 2400, 3000,
	6000,
]
const CLOCK_STEPS = [15, 30, 60, 120, 180, 240]

function decimalSteps(span: number): number[] {
	const magnitude = 10 ** Math.floor(Math.log10(span || 1) - 1)
	return [1, 2, 5, 10, 20, 50, 100].map((step) => step * magnitude)
}

function ticksBetween(from: number, to: number, step: number): number[] {
	const ticks: number[] = []
	for (let i = 0; from + i * step <= to + step / 1000; i++)
		ticks.push(Number((from + i * step).toFixed(6)))
	return ticks
}

const INTERVALS = 4

/**
 * The scale of the series sharing a unit: from zero to a round value over
 * their highest, or the ends the block sets. Times of day start near the
 * earliest one instead: from midnight, every day would look the same.
 */
export function scaleOf(
	unit: Unit,
	values: number[],
	chosen: { from: number; to: number } | null
): Scale {
	const steps =
		unit.kind === 'duration'
			? DURATION_STEPS
			: unit.kind === 'clock'
				? CLOCK_STEPS
				: null
	if (chosen) {
		const span = chosen.to - chosen.from
		const step = niceStep(span, INTERVALS, steps ?? decimalSteps(span))
		return { ...chosen, ticks: ticksBetween(chosen.from, chosen.to, step) }
	}
	const highest = Math.max(...values, 0)
	const lowest = Math.min(...values, unit.kind === 'clock' ? Infinity : 0)
	if (unit.kind === 'clock') {
		const start = Number.isFinite(lowest) ? lowest : 0
		const step = niceStep(
			Math.max(highest - start, 60),
			INTERVALS - 1,
			CLOCK_STEPS
		)
		const from = Math.floor(start / step) * step
		const to = Math.max(Math.ceil(highest / step) * step, from + step)
		return { from, to, ticks: ticksBetween(from, to, step) }
	}
	const least =
		unit.kind === 'duration' ? 60 : unit.kind === 'percent' ? 100 : 1
	const span = Math.max(highest - lowest, least)
	const raw = niceStep(span, INTERVALS, steps ?? decimalSteps(span))
	const step = unit.kind === 'count' ? Math.max(1, Math.ceil(raw)) : raw
	const from = Math.floor(lowest / step) * step
	const to = Math.ceil((lowest + span) / step) * step
	return { from, to, ticks: ticksBetween(from, to, step) }
}

/** Where a value stands on its scale, 0 at the bottom and 1 at the top. */
export function positionOn({ from, to }: Scale, value: number): number {
	return Math.min(1, Math.max(0, (value - from) / (to - from)))
}
