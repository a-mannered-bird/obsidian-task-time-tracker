import { NOTICE_ICON } from 'core/model/noticeText'
import {
	formatClockMinutes,
	formatLocalDate,
	getMinutesBetween,
} from 'core/model/time'
import { addDays } from 'core/notes/dailyNotes'

/** Which end of the day a bound is. */
export type BoundMark = 'start' | 'end'

/**
 * A start or end of day set in the Plan tab, in minutes after the midnight of
 * its day (`YYYY-MM-DD`). Saved in the settings, synced: never in the note,
 * where a guess would pass for the start or end the day had.
 */
export type PlannedBound = {
	day: string
	mark: BoundMark
	minutes: number
	/** The note's own start or end of day when this one was set, in minutes. */
	noteMinutes: number | null
}

type NoteBounds = { date: Date; dayStart: Date | null; dayEnd: Date | null }

function noteMinutesOf(
	{ date, dayStart, dayEnd }: NoteBounds,
	mark: BoundMark
): number | null {
	const at = mark === 'start' ? dayStart : dayEnd
	return at && getMinutesBetween(date, at)
}

/** What the tab set for a day, null where it set nothing. */
export type BoundOverrides = {
	startOverride: number | null
	endOverride: number | null
}

export const NO_OVERRIDES: BoundOverrides = {
	startOverride: null,
	endOverride: null,
}

/**
 * The start and end set for the note's day. Each gives way to one written in
 * the note since: the day has begun, or is done.
 */
export function plannedBoundsOf(
	bounds: readonly PlannedBound[],
	note: NoteBounds
): BoundOverrides {
	const day = formatLocalDate(note.date)
	const override = (mark: BoundMark) => {
		const planned = boundOn(bounds, day, mark)
		return planned && planned.noteMinutes === noteMinutesOf(note, mark)
			? planned.minutes
			: null
	}
	return { startOverride: override('start'), endOverride: override('end') }
}

/**
 * The bounds once the note's day has this start or end, or none (null). Days
 * done are dropped; yesterday's stay, as its day can go on past midnight.
 */
export function withPlannedBound(
	bounds: readonly PlannedBound[],
	note: NoteBounds,
	mark: BoundMark,
	minutes: number | null,
	now: Date
): PlannedBound[] {
	const day = formatLocalDate(note.date)
	const yesterday = formatLocalDate(addDays(now, -1))
	const others = without(bounds, day, mark).filter(
		(bound) => bound.day >= yesterday
	)
	return minutes === null
		? others
		: [
				...others,
				{ day, mark, minutes, noteMinutes: noteMinutesOf(note, mark) },
			]
}

/** What setting or taking back a start or end did to the entry of its day. */
export type PlannedBoundChange = {
	day: string
	mark: BoundMark
	before: PlannedBound | null
	after: PlannedBound | null
}

const boundOn = (
	bounds: readonly PlannedBound[],
	day: string,
	mark: BoundMark
) => bounds.find((bound) => bound.day === day && bound.mark === mark) ?? null

const without = (
	bounds: readonly PlannedBound[],
	day: string,
	mark: BoundMark
) => bounds.filter((bound) => bound.day !== day || bound.mark !== mark)

const isSameBound = (a: PlannedBound | null, b: PlannedBound | null) =>
	a?.minutes === b?.minutes && a?.noteMinutes === b?.noteMinutes

/** Null when the day's entry is the same in both. */
export function plannedBoundChange(
	before: readonly PlannedBound[],
	after: readonly PlannedBound[],
	date: Date,
	mark: BoundMark
): PlannedBoundChange | null {
	const day = formatLocalDate(date)
	const change = {
		day,
		mark,
		before: boundOn(before, day, mark),
		after: boundOn(after, day, mark),
	}
	return isSameBound(change.before, change.after) ? null : change
}

/**
 * The bounds with the change undone or done again; null when its day no
 * longer has what the change left there (set on another device since).
 */
export function applyPlannedBoundChange(
	bounds: readonly PlannedBound[],
	{ day, mark, before, after }: PlannedBoundChange,
	direction: 'forward' | 'reverse'
): PlannedBound[] | null {
	const [from, to] = direction === 'forward' ? [before, after] : [after, before]
	if (!isSameBound(boundOn(bounds, day, mark), from)) return null
	const others = without(bounds, day, mark)
	return to ? [...others, to] : others
}

/** `start of day`, `end of day`. */
export function boundName(mark: BoundMark): string {
	return `${mark} of day`
}

/** The notice, and the history's label, of one set or taken back (null). */
export function describePlannedBound(
	mark: BoundMark,
	minutes: number | null
): string {
	const icon = mark === 'start' ? NOTICE_ICON.dayStart : NOTICE_ICON.dayEnd
	if (minutes === null) return `${icon} Planned ${boundName(mark)} reset.`
	const label = mark === 'start' ? 'Start' : 'End'
	return `${icon} ${label} of day planned at ${formatClockMinutes(minutes)}.`
}

export function isPlannedBound(value: unknown): value is PlannedBound {
	return (
		typeof value === 'object' &&
		value !== null &&
		'day' in value &&
		'mark' in value &&
		'minutes' in value &&
		'noteMinutes' in value &&
		typeof value.day === 'string' &&
		(value.mark === 'start' || value.mark === 'end') &&
		typeof value.minutes === 'number' &&
		(value.noteMinutes === null || typeof value.noteMinutes === 'number')
	)
}
