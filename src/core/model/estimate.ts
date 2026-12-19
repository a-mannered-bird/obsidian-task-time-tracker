import type { EstimateLine } from 'core/model/types/tasks'
import { formatGoalMinutes, parseGoalDuration } from './goals'

/**
 * The `estimate:` line of a task: how long the user expects it to take on
 * the note's day, tracked time included. A prediction, never judged, unlike
 * a goal (see the Plan tab decision).
 */
export const ESTIMATE_KEY = 'estimate'

/** The Lucide icon of an estimate, on its line and in the Plan tab. */
export const ESTIMATE_ICON = 'hourglass'

/**
 * Minutes of an estimate written like a time goal's value (`45m`, `2h`,
 * `1h30m`), null when it does not read as one: no `<` or `>`, no period,
 * never zero.
 */
export function parseEstimate(text: string): number | null {
	if (text.startsWith('>')) return null
	const duration = parseGoalDuration(text.trim())
	if (!duration || duration.atMost || duration.minutes <= 0) return null
	return duration.minutes
}

export function formatEstimateLine(minutes: number, indent: string): string {
	return `${indent}${ESTIMATE_KEY}: ${formatGoalMinutes(minutes)}`
}

/**
 * A task's estimate on a day: the sum of its readable `estimate:` lines,
 * over every line of the task in the note; null without any.
 */
export function sumEstimates(
	lines: readonly Pick<EstimateLine, 'minutes'>[]
): number | null {
	const readable = lines.flatMap(({ minutes }) =>
		minutes === null ? [] : [minutes]
	)
	return readable.length === 0 ? null : readable.reduce((a, b) => a + b, 0)
}
