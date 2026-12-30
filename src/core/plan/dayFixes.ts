import { formatClockMinutes, formatHoursMinutes } from 'core/model/time'
import { NOTICE_ICON } from 'core/model/noticeText'
import type { DayCapacity } from './capacity'
import { describePlannedBound } from './plannedBounds'
import type { PlanTask } from './planTasks'

/** A way to make a day too short for its estimates fit them again. */
export type DayFix =
	| {
			kind: 'shorten'
			/** The new estimates, of the tasks whose estimate changes. */
			estimates: { name: string; minutes: number }[]
			/** Minutes taken off them in all. */
			by: number
	  }
	| {
			kind: 'end-later'
			/** The new end of day, in minutes after the note's midnight. */
			end: number
	  }

/** Free time a fix leaves, or the next minute would make the day short again. */
const SPARE_MINUTES = 5

/** The fixes that can be done; none when the estimates fit. */
export function dayFixes(
	tasks: readonly PlanTask[],
	capacity: Pick<DayCapacity, 'start' | 'gone' | 'left'>
): DayFix[] {
	const open = tasks.filter(({ remaining }) => remaining > 0)
	const need = open.reduce((sum, { remaining }) => sum + remaining, 0)
	if (need <= capacity.left) return []
	return [
		...shorten(open, need, capacity.left - SPARE_MINUTES),
		...endLater(capacity, need + SPARE_MINUTES),
	]
}

/**
 * Take the same share off what is left of each estimate, to add up to `room`.
 * Each keeps at least a minute, or its task would leave the plan: without
 * the room for that, there is no such fix.
 */
function shorten(
	open: readonly PlanTask[],
	need: number,
	room: number
): DayFix[] {
	if (room < open.length) return []
	// Smallest first, each its share of the room not given out yet: the parts
	// add up to the minute, and the larger ones make up for a minute kept.
	const kept = new Map<string, number>()
	let roomLeft = room
	let needLeft = need
	for (const { name, remaining } of [...open].sort(
		(a, b) => a.remaining - b.remaining
	)) {
		const minutes = Math.max(1, Math.round((remaining * roomLeft) / needLeft))
		kept.set(name, minutes)
		roomLeft -= minutes
		needLeft -= remaining
	}
	const estimates = open.flatMap(({ name, spent, remaining }) => {
		const minutes = kept.get(name) ?? remaining
		return minutes === remaining ? [] : [{ name, minutes: spent + minutes }]
	})
	return [{ kind: 'shorten', estimates, by: need - room }]
}

/** An end is a time of day: a day of over 24 hours cannot be told by one. */
function endLater(
	{ start, gone }: Pick<DayCapacity, 'start' | 'gone'>,
	ahead: number
): DayFix[] {
	const length = gone + ahead
	return length > 24 * 60
		? []
		: [{ kind: 'end-later', end: start.minutes + length }]
}

/**
 * The fixes' names on a notice's buttons, which stay as they are while the
 * figures follow the time.
 */
export const DAY_FIX_LABEL: Record<DayFix['kind'], string> = {
	shorten: 'Shorten estimates',
	'end-later': 'End day later',
}

/** The button of a fix in the Plan tab, with what it does. */
export function describeDayFix(fix: DayFix): string {
	const label = DAY_FIX_LABEL[fix.kind]
	return fix.kind === 'shorten'
		? `${label} by ${formatHoursMinutes(fix.by)}`
		: `${label}, at ${formatClockMinutes(fix.end)}`
}

/** The notice once a fix is done. */
export function describeDayFixed(fix: DayFix): string {
	if (fix.kind === 'end-later') return describePlannedBound('end', fix.end)
	const count = fix.estimates.length
	return `${NOTICE_ICON.edit} Shortened ${count} ${count === 1 ? 'estimate' : 'estimates'} by ${formatHoursMinutes(fix.by)}${count === 1 ? '' : ' in all'}.`
}

/** When time passed since the notice showed took the fix away. */
export function describeNoFix(kind: DayFix['kind']): string {
	return kind === 'shorten'
		? `${NOTICE_ICON.warning} Too little time is left in the day to shorten your estimates.`
		: `${NOTICE_ICON.warning} Your day would be longer than 24 hours.`
}
