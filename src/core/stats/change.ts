import type { CompareMode } from './blockOptions'
import { formatValue, type Unit } from './units'

/** How a figure moved: `▲ 3h 20m · +18%`, and whether a goal calls it good. */
export type Change = { text: string; tone: 'good' | 'neutral' }

/** The direction a goal declares better; null without one. */
export type Direction = 'more' | 'less' | null

export const COMPARED_WITH: Record<Exclude<CompareMode, 'none'>, string> = {
	previous: 'previous',
	usual: 'usual',
	'last-year': 'last year',
}

/**
 * The change from `before` to `current`. Changes are neutral unless a goal
 * says which way is better. Times of day read earlier or later; shares move
 * by points, a percentage of a percentage being easily misread.
 */
export function describeChange(
	unit: Unit,
	current: number,
	before: number,
	better: Direction
): Change {
	const change = current - before
	const tone =
		(better === 'more' && change > 0) || (better === 'less' && change < 0)
			? 'good'
			: 'neutral'
	if (unit.kind === 'clock') {
		const minutes = Math.round(change)
		if (minutes === 0) return { text: 'Same time', tone: 'neutral' }
		const amount = formatValue({ kind: 'duration' }, Math.abs(minutes))
		return { text: `${amount} ${minutes < 0 ? 'earlier' : 'later'}`, tone }
	}
	const amount =
		unit.kind === 'percent'
			? `${Math.abs(Math.round(change))} pts`
			: formatValue(unit, Math.abs(change))
	const none = formatValue(unit, 0)
	if (formatValue(unit, Math.abs(change)) === none)
		return { text: 'No change', tone: 'neutral' }
	const arrow = change > 0 ? '▲' : '▼'
	const share =
		unit.kind === 'percent' || before <= 0
			? ''
			: ` · ${change > 0 ? '+' : '−'}${Math.abs(Math.round((change / before) * 100))}%`
	return { text: `${arrow} ${amount}${share}`, tone }
}
