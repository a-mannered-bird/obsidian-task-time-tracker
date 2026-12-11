import type { Task } from 'core/model/types/tasks'
import { isRunning } from 'core/model/note'
import { parseTasks } from 'core/model/parser'
import {
	readFrontmatterValue,
	setFrontmatterValue,
} from 'core/model/frontmatter'
import {
	DAY_END_PROPERTY,
	DAY_START_PROPERTY,
	formatLocalDateTime,
	readFrontmatterTime,
} from 'core/model/time'
import {
	atTime,
	clearOfDayStart,
	formatFullDay,
	pastDayEndDefault,
} from './typedTime'
import { addDays, isSameDay, startOfDay } from 'core/notes/dailyNotes'
import { formatTimeOfDay } from './timeline'
import type { IndexedNote } from 'core/index/vaultTaskIndex'
import { NOTICE_ICON } from 'core/model/noticeText'

export type DayMark = 'start' | 'end'

/**
 * The title of the start or end of day prompt, naming the note's day when
 * it is not today's: the time fields alone do not say which day they set.
 */
export function dayMarkQuestion(
	mark: DayMark,
	noteDay: Date,
	today: Date
): string {
	const period = isSameDay(noteDay, today)
		? 'the tracking period'
		: `the tracking period of ${formatFullDay(noteDay, today)}`
	return `When does ${period} ${mark}?`
}

/** A note with a start or end of day the plugin recorded on its own. */
export type RecordedMark = { content: string; mark: DayMark; at: Date }

/** The frontmatter property holding each mark. */
export const DAY_MARK_PROPERTY: Record<DayMark, string> = {
	start: DAY_START_PROPERTY,
	end: DAY_END_PROPERTY,
}

const LABEL: Record<DayMark, string> = {
	start: `${NOTICE_ICON.dayStart} Start of day`,
	end: `${NOTICE_ICON.dayEnd} End of day`,
}

function tasksOf(content: string): Task[] {
	return parseTasks(content.split('\n'))
}

function markOf(content: string, mark: DayMark): Date | null {
	return readFrontmatterTime(
		readFrontmatterValue(content, DAY_MARK_PROPERTY[mark])
	)
}

function withMark(content: string, mark: DayMark, at: Date): RecordedMark {
	return {
		content: setFrontmatterValue(
			content,
			DAY_MARK_PROPERTY[mark],
			formatLocalDateTime(at)
		),
		mark,
		at,
	}
}

/**
 * The day starts with its first clock: when a write turns a note without
 * clocks into one with some, and no start of day is recorded, the earliest
 * clock's start, which the start of day may not come after. Null when the
 * write does not start the day.
 */
export function firstClockOfDay(before: string, after: string): Date | null {
	if (markOf(after, 'start')) return null
	if (tasksOf(before).some((task) => task.clocks.length > 0)) return null
	return firstClockStart(after)
}

/** `content` with its start of day set to `at`. */
export function withDayStart(content: string, at: Date): string {
	return withMark(content, 'start', at).content
}

/**
 * Whether a note whose clocks all stopped still needs its end of day: no
 * clock runs and none is recorded.
 */
export function lacksDayEnd(content: string): boolean {
	return !tasksOf(content).some(isRunning) && markOf(content, 'end') === null
}

function firstClockStart(content: string): Date | null {
	const starts = tasksOf(content).flatMap((task) =>
		task.clocks.map((clock) => clock.start.valueOf())
	)
	return starts.length > 0 ? new Date(Math.min(...starts)) : null
}

/**
 * A start of day set by the first clock follows it when that clock moves:
 * `after` with its start of day moved along, when `before` had it on its
 * first clock's start.
 */
export function keepDayStartOnFirstClock(
	before: string,
	after: string
): string {
	const dayStart = markOf(before, 'start')
	const first = firstClockStart(before)
	if (!dayStart || !first || dayStart.valueOf() !== first.valueOf()) {
		return after
	}
	const moved = firstClockStart(after)
	if (!moved || moved.valueOf() === dayStart.valueOf()) return after
	return withMark(after, 'start', moved).content
}

/**
 * The day takes in a clock written at `start`: when the note has no start
 * of day, or one after `start`, it moves to the earliest clock's start, so
 * no clock is left before it.
 */
export function dayStartTakingIn(content: string, start: Date): string {
	const dayStart = markOf(content, 'start')
	if (dayStart && dayStart <= start) return content
	const first = firstClockStart(content)
	if (!first) return content
	return withMark(content, 'start', first).content
}

/** What a write did to the start and end of day, one sentence each. */
export function describeMarkChanges(
	before: string,
	after: string,
	now: Date
): string[] {
	const marks: DayMark[] = ['start', 'end']
	return marks.flatMap((mark) => {
		const at = markOf(after, mark)
		if (!at || markOf(before, mark)?.valueOf() === at.valueOf()) return []
		return [describeMarkSet(mark, at, now)]
	})
}

/** `🌅 Start of day set to 07:05.`, `🌇 End of day set to yesterday at 23:40.` */
export function describeMarkSet(mark: DayMark, at: Date, now: Date): string {
	const when = atTime(at, now)
	return `${LABEL[mark]} set to ${when.startsWith('at ') ? when.slice(3) : when}.`
}

/**
 * The note whose end of day the first clock of `day` asks for: the latest
 * earlier note with clocks, when it has no end of day. One with a clock
 * still running is left to its own card, whose stop asks for the end.
 */
export function previousDayToEnd<
	Note extends Pick<IndexedNote, 'date' | 'tasks' | 'dayEnd'>,
>(notes: Note[], day: Date): Note | null {
	const before = startOfDay(day)
	let latest: Note | null = null
	for (const note of notes) {
		if (note.date >= before) continue
		if (!note.tasks.some((task) => task.clocks.length > 0)) continue
		if (!latest || note.date > latest.date) latest = note
	}
	if (!latest || latest.dayEnd || latest.tasks.some(isRunning)) return null
	return latest
}

/** The title and text of the prompt asking for that end of day. */
export function previousDayEndQuestion(
	noteDay: Date,
	today: Date
): { title: string; description: string } {
	return {
		title: `${formatFullDay(noteDay, today)} has no end of day`,
		description:
			"When did that day end? Until it has an end, the statistics will ignore some of this day's data.",
	}
}

/**
 * What a past day's start or end prompt opens on, said in words: the first
 * task and when it started, or the last one and when it ended. Null without
 * a clock to name.
 */
export function dayMarkReminder(
	tasks: Task[],
	mark: DayMark,
	noteDay: Date
): string | null {
	let found: { name: string; at: Date } | null = null
	for (const task of tasks) {
		for (const clock of task.clocks) {
			const at = mark === 'start' ? clock.start : clock.end
			if (!at) continue
			const better =
				mark === 'start' ? at < (found?.at ?? at) : at > (found?.at ?? at)
			if (!found || better) found = { name: task.name, at }
		}
	}
	if (!found) return null
	const [which, verb] =
		mark === 'start' ? ['first', 'started'] : ['last', 'ended']
	return `The ${which} task, "${found.name}", ${verb} ${whenOnDay(found.at, noteDay)}.`
}

/** `at 21:00`, `at 02:27 the next day`, relative to the note's day. */
function whenOnDay(at: Date, noteDay: Date): string {
	const time = `at ${formatTimeOfDay(at)}`
	if (isSameDay(at, noteDay)) return time
	if (isSameDay(at, addDays(noteDay, 1))) return `${time} the next day`
	if (isSameDay(at, addDays(noteDay, -1))) return `${time} the day before`
	return `on ${formatFullDay(at, noteDay)} ${time}`
}

/** Where a past day starts when nothing says otherwise. */
const PAST_DAY_START_HOUR = 8

/**
 * The time a past day's start or end prompt opens on, as only a time of day
 * is asked there: the mark already set; else, for the start, the first
 * clock's start or 08:00, and for the end, `pastDayEndDefault`. End day
 * (`endingDay`) always opens on that default, ending the day afresh.
 */
export function pastDayMarkDefault(
	mark: DayMark,
	tasks: Task[],
	day: Date,
	marks: { dayStart: Date | null; dayEnd: Date | null },
	endingDay = false
): Date {
	const { dayStart, dayEnd } = marks
	if (mark === 'end') {
		return dayEnd && !endingDay
			? clearOfDayStart(dayEnd, dayStart)
			: pastDayEndDefault(tasks, day, dayStart)
	}
	if (dayStart) return dayStart
	let first: Date | null = null
	for (const task of tasks) {
		for (const { start } of task.clocks) {
			if (!first || start < first) first = start
		}
	}
	return (
		first ??
		new Date(
			day.getFullYear(),
			day.getMonth(),
			day.getDate(),
			PAST_DAY_START_HOUR
		)
	)
}
