import { moment } from 'obsidian'
import { addDays, isSameDay } from './dailyNotes'

/**
 * A day other than today: `yesterday`, `tomorrow`, a weekday within a week,
 * else the date.
 */
export function describeDay(date: Date, today: Date): string {
	return nearDayName(date, today) ?? moment(date).format('LL')
}

/** Heading over a note's tasks: `Today`, `Yesterday`, `Monday`, the date. */
export function noteDayHeading(date: Date, today: Date): string {
	if (isSameDay(date, today)) return 'Today'
	const day = describeDay(date, today)
	return day.charAt(0).toUpperCase() + day.slice(1)
}

/** The same in a word or two, for a button: `today`, `Thursday`, `Tue 5 Jan`. */
export function shortDayName(date: Date, today: Date): string {
	if (isSameDay(date, today)) return 'today'
	return nearDayName(date, today) ?? shortDate(date)
}

/** After a verb: `tomorrow`, `on Thursday`, `on Tue 5 Jan`. */
export function onDay(date: Date, today: Date): string {
	const name = shortDayName(date, today)
	return /^(today|yesterday|tomorrow)$/.test(name) ? name : `on ${name}`
}

/** `tomorrow, Wed 30 Dec`, `Thursday, 31 Dec`, then only the date. */
export function dayWithDate(date: Date, today: Date): string {
	const near = nearDayName(date, today)
	if (near === null) return shortDate(date)
	const isWeekday = near === moment(date).format('dddd')
	return `${near}, ${isWeekday ? moment(date).format('D MMM') : shortDate(date)}`
}

function shortDate(date: Date): string {
	return moment(date).format('ddd D MMM')
}

function nearDayName(date: Date, today: Date): string | null {
	if (isSameDay(date, addDays(today, -1))) return 'yesterday'
	if (isSameDay(date, addDays(today, 1))) return 'tomorrow'
	return date > addDays(today, -7) && date < addDays(today, 7)
		? moment(date).format('dddd')
		: null
}

/** Why a control of a note made ahead cannot be used yet. */
export const NOT_BEFORE_ITS_DAY = 'Only once the day has come'
