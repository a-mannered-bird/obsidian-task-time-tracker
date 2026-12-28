import { NOTICE_ICON } from 'core/model/noticeText'
import {
	formatClockMinutes,
	formatLocalDate,
	getMinutesBetween,
} from 'core/model/time'
import { addDays } from 'core/notes/dailyNotes'

/**
 * An end of day set in the Plan tab, in minutes after the midnight of its
 * day (`YYYY-MM-DD`). Saved in the settings, synced: never in the note,
 * where a guess would pass for the end the day had.
 */
export type PlannedEnd = {
	day: string
	minutes: number
	/** The note's own end of day when this one was set, in minutes. */
	noteEnd: number | null
}

type DayEnd = { date: Date; dayEnd: Date | null }

function noteEndOf({ date, dayEnd }: DayEnd): number | null {
	return dayEnd && getMinutesBetween(date, dayEnd)
}

/**
 * The end set for the note's day, null without one. It gives way to an end
 * of day written in the note since: the day is done.
 */
export function plannedEndOf(
	ends: readonly PlannedEnd[],
	note: DayEnd
): number | null {
	const day = formatLocalDate(note.date)
	const planned = ends.find((end) => end.day === day)
	return planned && planned.noteEnd === noteEndOf(note) ? planned.minutes : null
}

/**
 * The ends once the note's day has this one, or none (null). Days done are
 * dropped; yesterday's stays, as its day can go on past midnight.
 */
export function withPlannedEnd(
	ends: readonly PlannedEnd[],
	note: DayEnd,
	minutes: number | null,
	now: Date
): PlannedEnd[] {
	const day = formatLocalDate(note.date)
	const yesterday = formatLocalDate(addDays(now, -1))
	const others = ends.filter((end) => end.day !== day && end.day >= yesterday)
	return minutes === null
		? others
		: [...others, { day, minutes, noteEnd: noteEndOf(note) }]
}

/** What setting or taking back an end did to the entry of its day. */
export type PlannedEndChange = {
	day: string
	before: PlannedEnd | null
	after: PlannedEnd | null
}

const endOn = (ends: readonly PlannedEnd[], day: string) =>
	ends.find((end) => end.day === day) ?? null

const isSameEnd = (a: PlannedEnd | null, b: PlannedEnd | null) =>
	a?.minutes === b?.minutes && a?.noteEnd === b?.noteEnd

/** Null when the day's entry is the same in both. */
export function plannedEndChange(
	before: readonly PlannedEnd[],
	after: readonly PlannedEnd[],
	date: Date
): PlannedEndChange | null {
	const day = formatLocalDate(date)
	const change = { day, before: endOn(before, day), after: endOn(after, day) }
	return isSameEnd(change.before, change.after) ? null : change
}

/**
 * The ends with the change undone or done again; null when its day no longer
 * has the end the change left there (set on another device since).
 */
export function applyPlannedEndChange(
	ends: readonly PlannedEnd[],
	{ day, before, after }: PlannedEndChange,
	direction: 'forward' | 'reverse'
): PlannedEnd[] | null {
	const [from, to] = direction === 'forward' ? [before, after] : [after, before]
	if (!isSameEnd(endOn(ends, day), from)) return null
	const others = ends.filter((end) => end.day !== day)
	return to ? [...others, to] : others
}

/** The notice, and the history's label, of an end set or taken back (null). */
export function describePlannedEnd(minutes: number | null): string {
	return minutes === null
		? `${NOTICE_ICON.dayEnd} Planned end of day reset.`
		: `${NOTICE_ICON.dayEnd} End of day planned at ${formatClockMinutes(minutes)}.`
}

export function isPlannedEnd(value: unknown): value is PlannedEnd {
	return (
		typeof value === 'object' &&
		value !== null &&
		'day' in value &&
		'minutes' in value &&
		'noteEnd' in value &&
		typeof value.day === 'string' &&
		typeof value.minutes === 'number' &&
		(value.noteEnd === null || typeof value.noteEnd === 'number')
	)
}
