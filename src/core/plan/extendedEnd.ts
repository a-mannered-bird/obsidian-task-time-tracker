import { formatLocalDate, getMinutesBetween } from 'core/model/time'
import {
	LATE_DAY_LENGTH,
	usualBound,
	type BoundsDay,
	type DayCapacity,
} from './capacity'

/**
 * The end of a day found past the default one, in minutes after the midnight
 * of its day (`YYYY-MM-DD`). Kept in the settings, synced: worked out again
 * each minute, it would never come.
 */
export type ExtendedEnd = { day: string; minutes: number }

export function extendedEndOf(
	saved: ExtendedEnd | null,
	day: Date
): number | null {
	return saved?.day === formatLocalDate(day) ? saved.minutes : null
}

/**
 * The end to keep for a day already past an end that no note backs up: two
 * hours from now, once a day. Null when there is nothing to extend: an end
 * written, set in the tab or usual on the weekday holds, however late it is.
 */
export function endToExtend(input: {
	day: Date
	now: Date
	history: readonly BoundsDay[]
	capacity: Pick<DayCapacity, 'end'>
	extendedEnd: number | null
}): number | null {
	const { end } = input.capacity
	const at = getMinutesBetween(input.day, input.now)
	const isGuess =
		end.source === 'usual' && usualBound(input.history, 'end') === null
	return isGuess && input.extendedEnd === null && at >= end.minutes
		? at + LATE_DAY_LENGTH
		: null
}

export function isExtendedEnd(value: unknown): value is ExtendedEnd {
	return (
		typeof value === 'object' &&
		value !== null &&
		'day' in value &&
		'minutes' in value &&
		typeof value.day === 'string' &&
		typeof value.minutes === 'number'
	)
}
