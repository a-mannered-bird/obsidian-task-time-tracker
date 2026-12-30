import { formatGoalNumber } from 'core/goals/goalEdits'
import { parseGoalDuration } from 'core/model/goals'
import { plural } from 'core/model/plural'
import { formatClockMinutes, formatHoursMinutes } from 'core/model/time'
import type { GoalPeriod } from 'core/model/types/goals'

/** What a value counts, hence how it is written and which scale it shares. */
export type Unit =
	/** Minutes. */
	| { kind: 'duration' }
	/** Minutes since the day's midnight. */
	| { kind: 'clock' }
	| { kind: 'percent' }
	/** Days, or the periods of a weekly, monthly or yearly goal. */
	| { kind: 'count'; noun: GoalPeriod }
	/** A goal's own unit, as written; empty without one. */
	| { kind: 'number'; name: string; decimalComma: boolean }
	/** A goal's results per hour of tracked time. */
	| { kind: 'speed'; name: string; decimalComma: boolean }

export const DURATION: Unit = { kind: 'duration' }

/** Series with the same key share one scale. */
export function unitKey(unit: Unit): string {
	switch (unit.kind) {
		case 'count':
			return `count ${unit.noun}`
		case 'number':
		case 'speed':
			return `${unit.kind} ${unit.name}`
		default:
			return unit.kind
	}
}

function rounded(value: number, decimalComma: boolean): string {
	const decimals = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2
	return formatGoalNumber(Number(value.toFixed(decimals)), decimalComma)
}

/** `3h 20m`, `07:10`, `82%`, `5 days`, `31.5 km`, `60 cards/h`. */
export function formatValue(unit: Unit, value: number | null): string {
	if (value === null) return '–'
	switch (unit.kind) {
		case 'duration':
			return value < 0
				? `−${formatHoursMinutes(-value)}`
				: formatHoursMinutes(value)
		case 'clock':
			return formatClockMinutes(value)
		case 'percent':
			return `${Math.round(value)}%`
		case 'count':
			return plural(Number(value.toFixed(1)), unit.noun)
		case 'number':
			return [rounded(value, unit.decimalComma), unit.name]
				.filter(Boolean)
				.join(' ')
		case 'speed':
			return `${rounded(value, unit.decimalComma)} ${unit.name}/h`
	}
}

/** The same without its unit where the axis is narrow: `3h`, `1.5h`, `20`. */
export function formatTick(unit: Unit, value: number): string {
	switch (unit.kind) {
		case 'duration':
			return value < 60 && value > 0
				? `${Math.round(value)}m`
				: `${Math.round((value / 60) * 10) / 10}h`
		case 'clock':
		case 'percent':
			return formatValue(unit, value)
		case 'count':
			return String(value)
		case 'number':
		case 'speed':
			return rounded(value, unit.decimalComma)
	}
}

/** The unit as an axis names it; null where its ticks already say it. */
export function axisName(unit: Unit): string | null {
	switch (unit.kind) {
		case 'count':
			return `${unit.noun}s`
		case 'number':
			return unit.name || null
		case 'speed':
			return `${unit.name}/h`
		default:
			return null
	}
}

const TIME_OF_DAY = /^(\d{1,2}):(\d{2})$/

/**
 * One end of a `scale`, read by the unit it is for: `3h`, `45m` or `0` for a
 * duration, `22:00` for a time of day, a plain number otherwise. Null when it
 * does not read as one.
 */
export function parseScaleEnd(unit: Unit, text: string): number | null {
	const trimmed = text.trim()
	if (unit.kind === 'clock') {
		const match = TIME_OF_DAY.exec(trimmed)
		return match ? Number(match[1]) * 60 + Number(match[2]) : null
	}
	if (unit.kind === 'duration') {
		if (/^0+$/.test(trimmed)) return 0
		const duration = parseGoalDuration(trimmed)
		return duration && !duration.atMost ? duration.minutes : null
	}
	const number = /^-?\d+(?:[.,]\d+)?%?$/.test(trimmed)
		? Number(trimmed.replace(',', '.').replace('%', ''))
		: NaN
	return Number.isFinite(number) ? number : null
}

/** Both ends of `0..3h`; null when either does not fit the unit. */
export function parseScale(
	unit: Unit,
	text: string
): { from: number; to: number } | null {
	const ends = text.split('..')
	if (ends.length !== 2) return null
	const from = parseScaleEnd(unit, ends[0]!)
	const to = parseScaleEnd(unit, ends[1]!)
	return from === null || to === null || to <= from ? null : { from, to }
}
