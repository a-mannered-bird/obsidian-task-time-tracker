import type { GoalPeriod } from 'core/model/types/goals'
import { addDays, startOfDay } from './dailyNotes'

/** The day a week starts on, a setting shared by period goals and the stats. */
export type WeekStart = 'monday' | 'sunday' | 'saturday'

export const WEEK_STARTS: readonly WeekStart[] = [
	'monday',
	'sunday',
	'saturday',
]

export const DEFAULT_WEEK_START: WeekStart = 'monday'

export const WEEK_START_NAMES: Record<WeekStart, string> = {
	monday: 'Monday',
	sunday: 'Sunday',
	saturday: 'Saturday',
}

export function isWeekStart(value: unknown): value is WeekStart {
	return WEEK_STARTS.some((start) => start === value)
}

/** `Date.getDay()` of each start. */
const START_DAY: Record<WeekStart, number> = {
	sunday: 0,
	monday: 1,
	saturday: 6,
}

/** The first day of the week holding `date`, at midnight. */
export function startOfWeek(date: Date, weekStart: WeekStart): Date {
	const day = startOfDay(date)
	return addDays(day, -((day.getDay() - START_DAY[weekStart] + 7) % 7))
}

/** Calendar days, both bounds at local midnight. */
export type PeriodSpan = { start: Date; end: Date }

/** The day, week, calendar month or calendar year holding `date`. */
export function periodOf(
	date: Date,
	period: GoalPeriod,
	weekStart: WeekStart
): PeriodSpan {
	const day = startOfDay(date)
	switch (period) {
		case 'day':
			return { start: day, end: day }
		case 'week': {
			const start = startOfWeek(day, weekStart)
			return { start, end: addDays(start, 6) }
		}
		case 'month':
			return {
				start: new Date(day.getFullYear(), day.getMonth(), 1),
				end: new Date(day.getFullYear(), day.getMonth() + 1, 0),
			}
		case 'year':
			return {
				start: new Date(day.getFullYear(), 0, 1),
				end: new Date(day.getFullYear(), 11, 31),
			}
	}
}

/** The number of calendar days of the span, both bounds included. */
export function spanDays(span: PeriodSpan): number {
	// Rounded: a day across a daylight saving change is 23 or 25 hours long.
	return Math.round((span.end.valueOf() - span.start.valueOf()) / 86400000) + 1
}

/**
 * The entries of the span, from its start through `through` (its end when
 * later): the days a period has so far on that day.
 */
export function daysThrough<T extends { date: Date }>(
	entries: T[],
	span: PeriodSpan,
	through: Date
): T[] {
	const last = startOfDay(through) < span.end ? startOfDay(through) : span.end
	return entries.filter((entry) => {
		const day = startOfDay(entry.date)
		return day >= span.start && day <= last
	})
}
