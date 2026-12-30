export type Point = { x: number; y: number }

/**
 * The path through the points. Smooth, it uses monotone cubic curves
 * (Fritsch-Carlson): between two points the curve never goes above or below
 * both, so it shows no value that was not there.
 */
export function linePath(points: Point[], smooth: boolean): string {
	const [first, ...rest] = points
	if (!first) return ''
	const start = `M${coordinates(first)}`
	if (!smooth || points.length < 3)
		return [start, ...rest.map((point) => `L${coordinates(point)}`)].join('')

	const slopes = points
		.slice(1)
		.map((p, i) => (p.y - points[i]!.y) / (p.x - points[i]!.x))
	const tangents = points.map((_, i) => {
		const before = slopes[i - 1]
		const after = slopes[i]
		if (before === undefined) return after ?? 0
		if (after === undefined) return before
		if (before * after <= 0) return 0
		const mean = (before + after) / 2
		const limit = 3 * Math.min(Math.abs(before), Math.abs(after))
		return Math.sign(mean) * Math.min(Math.abs(mean), limit)
	})
	const curves = rest.map((point, i) => {
		const from = points[i]!
		const third = (point.x - from.x) / 3
		return [
			`C${coordinates({ x: from.x + third, y: from.y + tangents[i]! * third })}`,
			coordinates({
				x: point.x - third,
				y: point.y - tangents[i + 1]! * third,
			}),
			coordinates(point),
		].join(' ')
	})
	return [start, ...curves].join('')
}

function coordinates({ x, y }: Point): string {
	return `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`
}

/** The stretches of a line with a value on each step; a gap cuts it. */
export function runsOf<T>(
	values: (T | null)[]
): { index: number; value: T }[][] {
	const runs: { index: number; value: T }[][] = []
	let run: { index: number; value: T }[] = []
	for (const [index, value] of values.entries()) {
		if (value !== null) run.push({ index, value })
		else if (run.length) {
			runs.push(run)
			run = []
		}
	}
	return run.length ? [...runs, run] : runs
}
