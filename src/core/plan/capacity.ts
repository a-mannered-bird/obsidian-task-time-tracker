import { median } from 'core/model/aggregate'
import { formatClockMinutes, getMinutesBetween } from 'core/model/time'
import { startOfDay } from 'core/notes/dailyNotes'

/** Start and end of day when neither the note nor its weekday's history says. */
export const DEFAULT_DAY_START = 9 * 60
export const DEFAULT_DAY_END = 18 * 60

/** What a day begun after its usual end, or found past the default one, gets. */
export const LATE_DAY_LENGTH = 2 * 60

/** How many earlier notes of the same weekday the plan learns from. */
export const WEEKDAY_HISTORY = 8

/** What the plan reads of an earlier note to suggest a start or end of day. */
export type BoundsDay = {
	date: Date
	dayStart: Date | null
	dayEnd: Date | null
}

/** The notes before `day` falling on its weekday, latest first. */
export function sameWeekdayBefore<T extends { date: Date }>(
	days: readonly T[],
	day: Date
): T[] {
	return days
		.filter(
			(other) =>
				other.date.getDay() === day.getDay() &&
				other.date.valueOf() < day.valueOf()
		)
		.sort((a, b) => b.date.valueOf() - a.date.valueOf())
}

/**
 * What the days gone by tell of the weekday of `day`: the same, without
 * today's note nor those planned ahead, whose days are not over. For today or
 * an earlier day it changes nothing.
 */
export function weekdayHistory<T extends { date: Date }>(
	days: readonly T[],
	day: Date,
	now: Date
): T[] {
	const over = daysBefore(days, now)
	return sameWeekdayBefore(over, day)
}

/** The notes of the days before today. */
export function daysBefore<T extends { date: Date }>(
	days: readonly T[],
	now: Date
): T[] {
	const today = startOfDay(now)
	return days.filter(({ date }) => date < today)
}

/**
 * The usual start or end of day, in minutes after the note's midnight (an
 * end past midnight is over 24h): the median of the latest notes that hold
 * one, a long day moving it less than an average would. Null without any.
 * `history` is latest first (see sameWeekdayBefore).
 */
export function usualBound(
	history: readonly BoundsDay[],
	mark: 'start' | 'end'
): number | null {
	const values = history
		.flatMap((day) => {
			const at = mark === 'start' ? day.dayStart : day.dayEnd
			return at ? [getMinutesBetween(day.date, at)] : []
		})
		.slice(0, WEEKDAY_HISTORY)
	return values.length === 0 ? null : Math.round(median(values))
}

/**
 * A start or end of day, in minutes after the note's midnight:
 * - `note`: written in the note;
 * - `usual`: the weekday's median (see usualBound), or the default without
 *   history; an end the day begins after is moved past it (see
 *   expectedEnd);
 * - `override`: set in the Plan tab for this day only, never written in the
 *   note (see plannedBounds).
 */
export type DayBound = {
	minutes: number
	source: 'note' | 'usual' | 'override'
}

export type DayCapacity = {
	start: DayBound
	end: DayBound
	/** Minutes from the start to the end of day, or to `now` once past it. */
	capacity: number
	/** Minutes of the capacity behind `now`. */
	gone: number
	/** Minutes of the capacity still ahead. */
	left: number
}

/**
 * The end of day when the note has none: the usual one, or two hours after
 * the day begins (`from`) when that is later, or it would have no time.
 * Without history, an end kept for the day (see endToExtend) replaces the
 * default one.
 */
function expectedEnd(
	history: readonly BoundsDay[],
	extendedEnd: number | null,
	from: number
): number {
	const usual = usualBound(history, 'end') ?? extendedEnd ?? DEFAULT_DAY_END
	return usual > from ? usual : from + LATE_DAY_LENGTH
}

/**
 * The time the day has, from its start and end, and how much of it is gone
 * at `now`. An end of day set in the tab replaces the note's or the usual
 * one, until the note's has come: that one ends the day for good. Any other
 * is only an estimate, and time goes on past it. A start set in the tab does
 * the same, until the note's has come.
 */
export function dayCapacity(input: {
	day: Date
	dayStart: Date | null
	dayEnd: Date | null
	/** The start of the day's first clock: it has begun, start written or not. */
	firstClock: Date | null
	history: readonly BoundsDay[]
	startOverride: number | null
	endOverride: number | null
	/** See extendedEndOf. */
	extendedEnd: number | null
	now: Date
}): DayCapacity {
	const { day, history, now } = input
	const writtenStart: DayBound = input.dayStart
		? { minutes: getMinutesBetween(day, input.dayStart), source: 'note' }
		: {
				minutes: usualBound(history, 'start') ?? DEFAULT_DAY_START,
				source: 'usual',
			}
	const begun =
		writtenStart.source === 'note' &&
		getMinutesBetween(day, now) >= writtenStart.minutes
	const start: DayBound =
		input.startOverride !== null && !begun
			? { minutes: input.startOverride, source: 'override' }
			: writtenStart
	// A start only guessed says nothing of when the day begins: with its first
	// clock, or not before now.
	const from =
		writtenStart.source === 'note'
			? start.minutes
			: Math.max(start.minutes, getMinutesBetween(day, input.firstClock ?? now))
	const written: DayBound = input.dayEnd
		? { minutes: getMinutesBetween(day, input.dayEnd), source: 'note' }
		: {
				minutes: expectedEnd(history, input.extendedEnd, from),
				source: 'usual',
			}
	const ended = hasDayEnded({ end: written }, day, now)
	const end: DayBound =
		input.endOverride !== null && !ended
			? { minutes: input.endOverride, source: 'override' }
			: written
	const expected = Math.max(0, end.minutes - start.minutes)
	const elapsed = Math.max(0, getMinutesBetween(day, now) - start.minutes)
	const gone = ended ? Math.min(elapsed, expected) : elapsed
	const capacity = Math.max(expected, gone)
	return { start, end, capacity, gone, left: capacity - gone }
}

/**
 * The end of day typed as a time of day (`HH:mm`), in minutes after the
 * note's midnight: a time not after the start of day is the next day's.
 * Null when it cannot be read.
 */
export function typedEndOfDay(text: string, start: number): number | null {
	const minutes = typedTimeOfDay(text)
	if (minutes === null) return null
	return minutes > start ? minutes : minutes + 24 * 60
}

/**
 * The start of day typed the same way, or why it cannot be: a day starts
 * before its end. A usual end does not hold it back, moving past a late start
 * (see expectedEnd). Null when it cannot be read.
 */
export function typedStartOfDay(
	text: string,
	end: DayBound
): { minutes: number } | { error: string } | null {
	const minutes = typedTimeOfDay(text)
	if (minutes === null) return null
	if (end.source !== 'usual' && minutes >= end.minutes)
		return {
			error: `The day can't start after its end, ${formatClockMinutes(end.minutes)}`,
		}
	return { minutes }
}

/** A time of day (`HH:mm`), in minutes. */
function typedTimeOfDay(text: string): number | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim())
	return match && Number(match[1]) * 60 + Number(match[2])
}

/**
 * Whether the day is over at `now`: the end written in its note has come. A
 * usual end, or one set in the tab, is an estimate the day may outlast.
 */
export function hasDayEnded(
	{ end }: Pick<DayCapacity, 'end'>,
	day: Date,
	now: Date
): boolean {
	return end.source === 'note' && getMinutesBetween(day, now) >= end.minutes
}
