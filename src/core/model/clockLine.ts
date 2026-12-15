import type { ClockTimes, Interval } from 'core/model/types/tasks'
import { formatLocalDate, toEpochMinute } from './time'

export const CLOCK_KEY = 'clock'

const RUNNING = 'now'
const TIME = String.raw`(?:(\d{4})-(\d{2})-(\d{2})[ T]\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?`
// Keyboards turn a typed hyphen, or two, into a longer dash.
const SEPARATOR = String.raw`\s*[-–—]\s*`
const CLOCK = new RegExp(`^${TIME}${SEPARATOR}(?:(${RUNNING})|${TIME})$`, 'i')
const WITHOUT_END = new RegExp(`^${TIME}(?:${SEPARATOR})?$`)

export const CLOCK_SYNTAX_PROBLEM =
	'Write it as 09:00 - 10:15, or 09:00 - now while it runs'
export const CLOCK_WITHOUT_END_PROBLEM = 'Add its end, or "now" while it runs'

export const PLAN_KEY = 'plan'

export const PLAN_SYNTAX_PROBLEM = 'Write it as 09:00 - 10:30'
export const PLAN_WITHOUT_END_PROBLEM = 'Add its end, as in 09:00 - 10:30'
export const PLAN_LENGTH_PROBLEM = 'Its end is not after its start'

/** A time as written: its day only when it names one. */
type WrittenTime = { day: Date | null; seconds: number | null; at: TimeOfDay }
type TimeOfDay = { hours: number; minutes: number }

/**
 * Read what a `clock:` line holds, in a note of `noteDay`. A time without a
 * date is on that day; an end without one is on the start's day, or on the
 * next when its time of day is earlier. Both are compared by the minute, so
 * `09:00:45 - 09:00` ends as it starts rather than a day later.
 */
export function parseClock(
	text: string,
	noteDay: Date
): ClockTimes | { problem: string } {
	const trimmed = text.trim()
	const match = CLOCK.exec(trimmed)
	if (!match) {
		return {
			problem: WITHOUT_END.test(trimmed)
				? CLOCK_WITHOUT_END_PROBLEM
				: CLOCK_SYNTAX_PROBLEM,
		}
	}
	const writtenStart = readTime(match.slice(1, 7))
	if (!writtenStart) return { problem: CLOCK_SYNTAX_PROBLEM }
	const start = onDay(writtenStart.day ?? noteDay, writtenStart)
	if (match[7] !== undefined) return { start, end: null }

	const writtenEnd = readTime(match.slice(8, 14))
	if (!writtenEnd) return { problem: CLOCK_SYNTAX_PROBLEM }
	if (writtenEnd.day) return { start, end: onDay(writtenEnd.day, writtenEnd) }
	const end = endAfter(start, writtenEnd)
	const inStartMinute = toEpochMinute(end) === toEpochMinute(start)
	return {
		start,
		end: inStartMinute && writtenEnd.seconds === null ? start : end,
	}
}

/**
 * Read what a `plan:` line holds, in a note of `noteDay`: a clock's grammar
 * (see parseClock), with an end after its start and never "now".
 */
export function parsePlan(
	text: string,
	noteDay: Date
): Interval | { problem: string } {
	const times = parseClock(text, noteDay)
	if ('problem' in times) {
		return {
			problem:
				times.problem === CLOCK_WITHOUT_END_PROBLEM
					? PLAN_WITHOUT_END_PROBLEM
					: PLAN_SYNTAX_PROBLEM,
		}
	}
	const { start, end } = times
	if (!end) return { problem: PLAN_WITHOUT_END_PROBLEM }
	return toEpochMinute(end) > toEpochMinute(start)
		? { start, end }
		: { problem: PLAN_LENGTH_PROBLEM }
}

function readTime(groups: (string | undefined)[]): WrittenTime | null {
	const [year, month, date, hours, minutes, seconds] = groups.map((group) =>
		group === undefined ? null : Number(group)
	)
	if (hours! > 23 || minutes! > 59 || (seconds ?? 0) > 59) return null
	const day = year === null ? null : new Date(year!, month! - 1, date!)
	// The Date constructor would take February 31 for a day of March.
	if (day && (day.getMonth() !== month! - 1 || day.getDate() !== date)) {
		return null
	}
	return {
		day,
		seconds: seconds ?? null,
		at: { hours: hours!, minutes: minutes! },
	}
}

function onDay(day: Date, { at, seconds }: Omit<WrittenTime, 'day'>): Date {
	return new Date(
		day.getFullYear(),
		day.getMonth(),
		day.getDate(),
		at.hours,
		at.minutes,
		seconds ?? 0
	)
}

/** The first time of day `written` not before the minute of `start`. */
function endAfter(start: Date, written: Omit<WrittenTime, 'day'>): Date {
	const { hours, minutes } = written.at
	const earlier =
		hours * 60 + minutes < start.getHours() * 60 + start.getMinutes()
	const day = new Date(
		start.getFullYear(),
		start.getMonth(),
		start.getDate() + (earlier ? 1 : 0)
	)
	return onDay(day, written)
}

/**
 * What a `clock:` line of a note of `noteDay` holds for these times: dates
 * only where the line would read otherwise, seconds only when there are some
 * (see settleSeconds).
 */
export function formatClock({ start, end }: ClockTimes, noteDay: Date): string {
	const startDate = isSameDate(start, noteDay)
		? ''
		: `${formatLocalDate(start)} `
	const from = `${startDate}${formatTime(start)}`
	if (!end) return `${from} - ${RUNNING}`
	const implied = endAfter(start, {
		at: { hours: end.getHours(), minutes: end.getMinutes() },
		seconds: end.getSeconds(),
	})
	const endDate = isSameDate(implied, end) ? '' : `${formatLocalDate(end)} `
	return `${from} - ${endDate}${formatTime(end)}`
}

function isSameDate(a: Date, b: Date): boolean {
	return formatLocalDate(a) === formatLocalDate(b)
}

function formatTime(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0')
	const seconds = date.getSeconds()
	return `${pad(date.getHours())}:${pad(date.getMinutes())}${seconds ? `:${pad(seconds)}` : ''}`
}

/**
 * The times as a note holds them: whole minutes, with seconds only where
 * they tell something apart. That is a start in the same minute as another
 * clock's of the task (`otherStarts`), since a clock is found again by its
 * start, and an end in its start's minute.
 */
export function settleSeconds(
	{ start, end }: ClockTimes,
	otherStarts: readonly Date[]
): ClockTimes {
	const collides = otherStarts.some(
		(other) => toEpochMinute(other) === toEpochMinute(start)
	)
	return settleEnd(collides ? wholeSecond(start) : wholeMinute(start), end)
}

/** The times of a planned slot as a note holds them: whole minutes. */
export function settleSlot({ start, end }: Interval): Interval {
	return { start: wholeMinute(start), end: wholeMinute(end) }
}

/** settleSeconds for a clock whose start is in the note already, kept as is. */
export function settleEnd(start: Date, end: Date | null): ClockTimes {
	if (!end) return { start, end }
	if (toEpochMinute(end) !== toEpochMinute(start)) {
		return { start, end: wholeMinute(end) }
	}
	const settled = wholeSecond(end)
	return { start, end: settled < start ? start : settled }
}

function wholeMinute(date: Date): Date {
	return new Date(toEpochMinute(date) * 60_000)
}

function wholeSecond(date: Date): Date {
	return new Date(Math.floor(date.valueOf() / 1000) * 1000)
}
