import type { ClockKey, ClockTimes, Task } from 'core/model/types/tasks'
import { taskMinutes } from 'core/model/aggregate'
import { isSameDay } from 'core/notes/dailyNotes'
import { TaskNote } from 'core/model/note'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { describeDay } from 'core/notes/dayNames'
import { formatHoursMinutes, getMinutesBetween } from 'core/model/time'
import { describeClockEdit, formatTimeOfDay } from './timeline'
import { atTime } from './typedTime'

/**
 * What one tracker action did to the clocks: those it stopped (with the
 * time they stopped at) and those it started. Fixing that time afterwards
 * moves both, so a switch stays a clean hand-off.
 */
export type HandOff = {
	stopped: (ClockKey & { end: Date })[]
	started: ClockKey[]
}

const clockId = (taskName: string, start: Date) =>
	`${taskName}|${start.valueOf()}`

/**
 * The clocks running in `before` and closed in `after`, and the new running
 * ones. A running clock moved to another task (migrated) keeps its start:
 * it is no new start.
 */
export function clockChanges(before: Task[], after: Task[]): HandOff {
	const runningBefore = new Set(
		before.flatMap((task) =>
			task.clocks
				.filter((clock) => clock.end === null)
				.map((clock) => clockId(task.name, clock.start))
		)
	)
	const known = new Set(
		before.flatMap((task) =>
			task.clocks.map((clock) => clockId(task.name, clock.start))
		)
	)
	const kept = new Set(
		after.flatMap((task) =>
			task.clocks.map((clock) => clockId(task.name, clock.start))
		)
	)
	const vanishedStarts = new Set(
		before.flatMap((task) =>
			task.clocks
				.filter((clock) => !kept.has(clockId(task.name, clock.start)))
				.map((clock) => clock.start.valueOf())
		)
	)
	const stopped: HandOff['stopped'] = []
	const started: ClockKey[] = []
	for (const task of after) {
		for (const { start, end } of task.clocks) {
			const id = clockId(task.name, start)
			if (end && runningBefore.has(id)) {
				stopped.push({ taskName: task.name, start, end })
			} else if (
				!end &&
				!known.has(id) &&
				!vanishedStarts.has(start.valueOf())
			) {
				started.push({ taskName: task.name, start, end: null })
			}
		}
	}
	return { stopped, started }
}

/** The note a stop happened in, as the write left it. */
export type StopContext = { tasks: Task[]; day: Date; now: Date }

/**
 * One line per clock: `⏹️ Stopped "Chores" (25m / 1h 10m) at 10:42` (`✅
 * Finished` when the stop ticked it), then
 * `▶️ Started "Email" at 10:42`; null when no clock started or stopped. A
 * stopped clock tells how long it ran out of its task's time that day.
 */
export function describeHandOff(
	handOff: HandOff,
	context: StopContext
): string | null {
	const lines = [
		...handOff.stopped.map((clock) => stopLine(clock, context)),
		...handOff.started.map(
			(clock) =>
				`${NOTICE_ICON.start} Started ${noticeTask(clock.taskName)} at ${formatTimeOfDay(clock.start)}`
		),
	]
	return lines.length > 0 ? lines.join('\n') : null
}

/**
 * What the prompt changing a hand-off's time recalls: between which tasks
 * it happened and when, without the notice's durations, which the change
 * makes wrong. A single stopped clock also says when it started, the
 * earliest the hand-off can move to.
 */
export function describeHandOffChange(handOff: HandOff, now: Date): string {
	const { stopped, started } = handOff
	const at = stopped[0]?.end ?? started[0]?.start
	if (!at) return ''
	const when = atTime(at, now)
	const stoppedNames = quotedNames(stopped)
	const startedNames = quotedNames(started)
	const what =
		stopped.length === 0
			? `Started ${startedNames} ${when}.`
			: started.length === 0
				? `Stopped ${stoppedNames} ${when}.`
				: `Switched from ${stoppedNames} to ${startedNames} ${when}.`
	const [only] = stopped
	return stopped.length === 1 && only
		? `${what} "${only.taskName}" started ${atTime(only.start, now)}.`
		: what
}

/** `"A"`, `"A" and "B"`, `"A", "B" and "C"`. */
function quotedNames(clocks: ClockKey[]): string {
	const names = clocks.map((clock) => `"${clock.taskName}"`)
	const last = names.pop()
	return names.length > 0 ? `${names.join(', ')} and ${last}` : (last ?? '')
}

/** `⏹️ Stopped "Chores" (25m / 1h 10m) at 10:42`, one line each; null for none. */
export function describeStops(
	stopped: HandOff['stopped'],
	context: StopContext
): string | null {
	return describeHandOff({ stopped, started: [] }, context)
}

function stopLine(
	clock: ClockKey & { end: Date },
	context: StopContext
): string {
	const task = context.tasks.find((other) => other.name === clock.taskName)
	return task?.ticked
		? describeFinish(clock, context)
		: `${NOTICE_ICON.stop} Stopped ${stoppedAt(clock, context)}`
}

/** `✅ Finished "Chores" (42m / 1h 12m) at 10:42`: stopped as it was ticked. */
export function describeFinish(
	clock: ClockKey & { end: Date },
	context: StopContext
): string {
	return `${NOTICE_ICON.done} Finished ${stoppedAt(clock, context)}`
}

function stoppedAt(
	clock: ClockKey & { end: Date },
	context: StopContext
): string {
	return `${describeStoppedClock(clock, context)} at ${formatTimeOfDay(clock.end)}`
}

/**
 * `"Chores" (25m / 1h 10m)`: the clock's length, then its task's day, named
 * when it is not today.
 */
export function describeStoppedClock(
	clock: ClockKey & { end: Date },
	context: StopContext
): string {
	const task = context.tasks.find((other) => other.name === clock.taskName)
	const total = task ? taskMinutes(task, context.now) : 0
	const lasted = getMinutesBetween(clock.start, clock.end)
	const day = dayPhrase(context.day, context.now)
	return `${noticeTask(clock.taskName)} (${formatHoursMinutes(lasted)} / ${formatHoursMinutes(total)}${day ? ` ${day}` : ''})`
}

function dayPhrase(day: Date, now: Date): string | null {
	if (isSameDay(day, now)) return null
	const described = describeDay(day, now)
	return /^(yesterday|tomorrow)$/.test(described)
		? described
		: `on ${described}`
}

/** A running clock given an end reads as its stop; other edits show both ranges. */
export function describeRetime(
	key: ClockKey,
	times: ClockTimes,
	context: StopContext
): string {
	if (key.end !== null || times.end === null) {
		return describeClockEdit(key.taskName, key, times)
	}
	const clock = { taskName: key.taskName, start: times.start, end: times.end }
	return stopLine(clock, context)
}

/**
 * The note with the hand-off moved to `at`: the stopped clocks end there,
 * the started ones begin there. `moved` is the hand-off as the note now
 * holds it. Null when one of its clocks is gone or no longer as the action
 * left it.
 */
export function moveHandOff(
	content: string,
	day: Date,
	handOff: HandOff,
	at: Date
): { content: string; moved: HandOff } | null {
	const note = new TaskNote(content, day)
	const moved: HandOff = { stopped: [], started: [] }
	for (const key of handOff.stopped) {
		const clock = note.findClock(key)
		if (!clock) return null
		const times = note.setClockTimes(clock, { start: clock.start, end: at })
		moved.stopped.push({ ...key, ...times, end: times.end ?? at })
	}
	for (const key of handOff.started) {
		const clock = note.findClock(key)
		if (!clock) return null
		const times = note.setClockTimes(clock, { start: at, end: null })
		moved.started.push({ ...key, ...times })
	}
	return { content: note.toString(), moved }
}
