import type { TFile } from 'obsidian'
import {
	describeMarkChanges,
	endDayWithLastClock,
} from 'core/tracking/dayBoundaries'
import { recordWrites, rewriteNote } from 'core/history/noteRewrite'
import type { OvernightClock } from 'core/tracking/overnight'
import { describeRetime } from 'core/tracking/handOff'
import { retimeClock } from 'core/tracking/timeline'
import { describeStart, parseEndTime } from 'core/tracking/typedTime'
import type { ClockKey } from 'core/model/types/tasks'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import { noteIo, stopContext, wrote } from 'app/vault/target'
import { showUndoNotice } from 'app/vault/editHistory'

/** End a clock left running in an earlier note. */
export function stopOvernightClock(
	plugin: TaskTimeTracker,
	file: TFile,
	clock: OvernightClock,
	at: Date
): Promise<boolean> {
	const { taskName, start } = clock
	return endClockAt(plugin, file, { taskName, start, end: null }, at)
}

/**
 * Give the clock `key` the end `at`. Once no clock of the note runs, its
 * end of day becomes the end of its last clock, in the same write: the
 * notice's Undo restores both, its Change moves both.
 */
async function endClockAt(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey,
	at: Date
): Promise<boolean> {
	const times = { start: key.start, end: at }
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	const outcome = await rewriteNote(recorder.io, (content) => {
		const next = retimeClock(content, key, times)
		if (next === null) return null
		return endDayWithLastClock(next)?.content ?? next
	})
	const write = recorder.written()
	if (!wrote(outcome) || !write) return outcome === 'unchanged'
	const message = [
		describeRetime(key, times, stopContext(plugin, file.path, write.after)),
		...describeMarkChanges(write.before, write.after, new Date()),
	].join('\n')
	const ended = { ...key, end: at }
	showUndoNotice(plugin, edit, message, [
		{ label: 'Change', run: () => void promptEnd(plugin, file, ended) },
	])
	return true
}

/** Ask when a clock left running ended, then end it there. */
export function promptOvernightStop(
	plugin: TaskTimeTracker,
	file: TFile,
	clock: OvernightClock
): Promise<void> {
	const { taskName, start } = clock
	return promptEnd(plugin, file, { taskName, start, end: null })
}

/** Ask when the clock ended (a running one: when it stopped), then end it there. */
async function promptEnd(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey
): Promise<void> {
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
	})
	if (at) await endClockAt(plugin, file, key, at)
}
