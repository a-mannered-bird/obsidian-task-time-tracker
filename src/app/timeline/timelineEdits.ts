import { type TFile } from 'obsidian'
import { describeFinish, describeRetime } from 'core/tracking/handOff'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import {
	addClock,
	describeClockAdded,
	describeClockDeleted,
	describeClockDuplicated,
	duplicateTargets,
	finishClock,
	formatTimeOfDay,
	removeClock,
	retimeClock,
	type ClockTarget,
} from 'core/tracking/timeline'
import type {
	ClockKey,
	ClockTimes,
	FinishedClockTimes,
} from 'core/model/types/tasks'
import type TaskTimeTracker from 'main'
import { noteIo, readTaskNote, stopContext, wrote } from 'app/vault/target'
import { pickNoteTask } from 'app/vault/notePicker'
import { showUndoNotice } from 'app/vault/editHistory'

/**
 * Write new times to one clock line, found by what it held when the
 * timeline read it. True when the note now holds the new times.
 */
export function retimeClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey,
	times: ClockTimes
): Promise<boolean> {
	return writeClockLine(
		plugin,
		file,
		(content) => retimeClock(content, key, times),
		(after) => describeRetime(key, times, stopContext(plugin, file.path, after))
	)
}

/**
 * End the running clock `key` at `end` and tick its task, in one write
 * undone at once. True when the note now holds both.
 */
export function finishClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey,
	end: Date
): Promise<boolean> {
	return writeClockLine(
		plugin,
		file,
		(content) => finishClock(content, key, end),
		(after) =>
			describeFinish({ ...key, end }, stopContext(plugin, file.path, after))
	)
}

async function writeClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	transform: (content: string) => string | null,
	describe: (after: string) => string
): Promise<boolean> {
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	const outcome = await rewriteNote(recorder.io, transform)
	const write = recorder.written()
	if (!wrote(outcome) || !write) return outcome === 'unchanged'
	showUndoNotice(plugin, edit, describe(write.after))
	return true
}

/**
 * Ask which task the drawn times belong to, then add the clock to it (and
 * the task to the note when it is new). True when the clock was written.
 */
export async function addClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	times: FinishedClockTimes
): Promise<boolean> {
	const note = await readTaskNote(plugin, file)
	const picked = await pickNoteTask(plugin, file.path, note, {
		choices: (version) => version.tasks,
		placeholder: `Task for ${formatTimeOfDay(times.start)}–${formatTimeOfDay(times.end)}`,
		includeVault: true,
	})
	if (!picked) return false
	return addClockTo(plugin, file, picked, times)
}

/**
 * Give the task a clock with these times (adding the task to the note when
 * it is new), with Undo. True when the clock was written.
 */
export function addClockTo(
	plugin: TaskTimeTracker,
	file: TFile,
	target: ClockTarget,
	times: FinishedClockTimes
): Promise<boolean> {
	return writeNewClock(
		plugin,
		file,
		target,
		times,
		describeClockAdded(target.name, times)
	)
}

/**
 * Ask for another task, then give it a clock with the times of `key`'s
 * (adding the task to the note when it is new); the original stays. True
 * when the copy was written.
 */
export async function duplicateClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey & FinishedClockTimes
): Promise<boolean> {
	const note = await readTaskNote(plugin, file)
	const picked = await pickNoteTask(plugin, file.path, note, {
		choices: (version) => duplicateTargets(version.tasks, key.taskName),
		placeholder: `Duplicate ${formatTimeOfDay(key.start)}–${formatTimeOfDay(key.end)} as…`,
		includeVault: true,
	})
	if (!picked) return false
	const target: ClockTarget = picked
	const times = { start: key.start, end: key.end }
	return writeNewClock(
		plugin,
		file,
		target,
		times,
		describeClockDuplicated(key.taskName, target.name, times)
	)
}

/** Add a clock, then offer to take it (and the task line it added) back. */
async function writeNewClock(
	plugin: TaskTimeTracker,
	file: TFile,
	target: ClockTarget,
	times: FinishedClockTimes,
	message: string
): Promise<boolean> {
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		addClock(content, target, times)
	)
	if (!wrote(outcome)) return false
	showUndoNotice(plugin, edit, message)
	return true
}

/** Remove one clock line, keeping its task line. True when it was removed. */
export async function deleteClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey
): Promise<boolean> {
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		removeClock(content, key)
	)
	if (!wrote(outcome)) return false
	showUndoNotice(plugin, edit, describeClockDeleted(key.taskName, key))
	return true
}
