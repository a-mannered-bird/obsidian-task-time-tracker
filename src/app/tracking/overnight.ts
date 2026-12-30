import type { DailyLog } from 'core/notes/dailyLogs'
import { lacksDayEnd } from 'core/tracking/dayBoundaries'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import type { OvernightClock } from 'core/tracking/overnight'
import { settleEnd } from 'core/model/clockLine'
import { describeRetime } from 'core/tracking/handOff'
import { retimeClock } from 'core/tracking/timeline'
import { staleStopDefault } from 'core/tracking/tracker'
import { describeStart, parseEndTime } from 'core/tracking/typedTime'
import type { ClockKey } from 'core/model/types/tasks'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import { noteIo, readNoteContent, stopContext, wrote } from 'app/vault/target'
import { promptDayMark } from './frontmatterTime'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { isTrackerInView } from 'app/vault/trackerInView'

/**
 * End a clock left running in an earlier note, then ask for the note's end
 * of day when it was the last running clock.
 */
export async function stopOvernightClock(
	plugin: TaskTimeTracker,
	log: DailyLog,
	clock: OvernightClock,
	at: Date
): Promise<boolean> {
	const { taskName, start } = clock
	const key = { taskName, start, end: null }
	const stopped = await endClockAt(plugin, log, key, at)
	if (stopped) await promptDayEndWhenOver(plugin, log)
	return stopped
}

/** Give the clock `key` the end `at`: the notice's Undo restores it, its Change moves it. */
async function endClockAt(
	plugin: TaskTimeTracker,
	log: DailyLog,
	key: ClockKey,
	at: Date,
	{ notify = true }: { notify?: boolean } = {}
): Promise<boolean> {
	// As the note will hold them: Change finds the clock again by its times.
	const times = settleEnd(key.start, at)
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, log.file, edit))
	const outcome = await rewriteNote(recorder.io, (content, day) =>
		retimeClock(content, day, key, times)
	)
	const write = recorder.written()
	if (!wrote(outcome) || !write) return outcome === 'unchanged'
	const message = describeRetime(
		key,
		times,
		stopContext(plugin, log.file.path, write.after)
	)
	if (!notify) {
		commitSilently(plugin, edit, message)
		return true
	}
	const ended = { ...key, ...times }
	showUndoNotice(plugin, edit, message, [
		{ label: 'Change', run: () => void promptEnd(plugin, log, ended) },
	])
	return true
}

/**
 * After a stop on a day that is over: when no clock of the note runs any
 * more and it has no end of day, ask for it.
 */
export async function promptDayEndWhenOver(
	plugin: TaskTimeTracker,
	log: DailyLog
): Promise<void> {
	const content = await readNoteContent(plugin, log.file)
	if (!lacksDayEnd(content, log.date)) return
	const { date, file } = log
	await promptDayMark(plugin, { date, path: file.path, file }, 'end', {
		past: true,
		endingDay: true,
	})
}

/**
 * Ask when a clock left running ended and end it there, then ask for the
 * note's end of day when it was the last running clock. Only this first
 * stop asks: the notice's Change moves the clock alone.
 */
export async function promptOvernightStop(
	plugin: TaskTimeTracker,
	log: DailyLog,
	clock: OvernightClock
): Promise<void> {
	const { taskName, start } = clock
	const key = { taskName, start, end: null }
	if (await promptEnd(plugin, log, key, clock.dayEnd)) {
		await promptDayEndWhenOver(plugin, log)
	}
}

/**
 * Ask when the clock ended (a running one: when it stopped), then end it
 * there. True once it ended.
 */
async function promptEnd(
	plugin: TaskTimeTracker,
	log: DailyLog,
	key: ClockKey,
	dayEnd: Date | null = null
): Promise<boolean> {
	const running = key.end === null
	const confirmText = running ? 'Stop' : 'Change'
	const at = await promptTime(plugin.app, {
		title: running
			? `Stop ${key.taskName}`
			: `Change when ${key.taskName} stopped`,
		description: describeStart(key.start, new Date()),
		verb: 'Stops',
		parse: (text, now) => parseEndTime(text, key.start, now),
		confirmText,
		// Minutes before now mean nothing for a clock of an earlier day.
		timeOnly: running ? staleStopDefault(key.start, dayEnd) : undefined,
	})
	if (!at) return false
	// The tab lists the clock whatever the note it shows.
	return endClockAt(plugin, log, key, at, { notify: !isTrackerInView() })
}
