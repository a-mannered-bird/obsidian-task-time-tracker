import { type TFile } from 'obsidian'
import { describeFinish, describeRetime } from 'core/tracking/handOff'
import {
	recordWrites,
	rewriteNote,
	type NoteWrite,
} from 'core/notes/noteRewrite'
import {
	dayStartTakingIn,
	describeMarkChanges,
} from 'core/tracking/dayBoundaries'
import {
	addClock,
	describeClockAdded,
	describeClockDeleted,
	describeClockDuplicated,
	describeClockMoved,
	finishClock,
	formatTimeOfDay,
	moveClock,
	moveTargets,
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
		(content) => {
			const after = retimeClock(content, key, times)
			return after === null ? null : dayStartTakingIn(after, times.start)
		},
		({ after }) =>
			describeRetime(key, times, stopContext(plugin, file.path, after))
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
		({ after }) =>
			describeFinish({ ...key, end }, stopContext(plugin, file.path, after))
	)
}

/**
 * Rewrite the note, then offer to take it back, saying what the write did
 * to the start and end of day as well. True when the note holds the change.
 */
async function writeClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	transform: (content: string) => string | null,
	describe: (write: NoteWrite) => string
): Promise<boolean> {
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	const outcome = await rewriteNote(recorder.io, transform)
	const write = recorder.written()
	if (!wrote(outcome) || !write) return outcome === 'unchanged'
	const lines = [
		describe(write),
		...describeMarkChanges(write.before, write.after, new Date()),
	]
	showUndoNotice(plugin, edit, lines.join('\n'))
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
 * Ask for a task, then give it a copy of the clock `key` at `times` (adding
 * the task to the note when it is new); the original stays. True when the
 * copy was written.
 */
export async function duplicateClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey & FinishedClockTimes,
	times: FinishedClockTimes
): Promise<boolean> {
	const note = await readTaskNote(plugin, file)
	const picked = await pickNoteTask(plugin, file.path, note, {
		choices: (version) => version.tasks,
		first: key.taskName,
		placeholder: `Duplicate ${formatTimeOfDay(times.start)}–${formatTimeOfDay(times.end)} as…`,
		includeVault: true,
	})
	if (!picked) return false
	const target: ClockTarget = picked
	return writeNewClock(
		plugin,
		file,
		target,
		times,
		describeClockDuplicated(key, target.name, times)
	)
}

/** Add a clock, then offer to take it (and the task line it added) back. */
function writeNewClock(
	plugin: TaskTimeTracker,
	file: TFile,
	target: ClockTarget,
	times: FinishedClockTimes,
	message: string
): Promise<boolean> {
	return writeClockLine(
		plugin,
		file,
		(content) =>
			dayStartTakingIn(addClock(content, target, times), times.start),
		() => message
	)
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

/**
 * Ask for another task, then move the clock `key` to it with its times
 * (adding the task to the note when it is new). True when it moved.
 */
export async function moveClockLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: ClockKey
): Promise<boolean> {
	const note = await readTaskNote(plugin, file)
	const picked = await pickNoteTask(plugin, file.path, note, {
		choices: (version) => moveTargets(key, version.tasks),
		placeholder: `Migrate ${formatTimeOfDay(key.start)}–${key.end ? formatTimeOfDay(key.end) : 'now'} to…`,
		includeVault: true,
	})
	if (!picked) return false
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		moveClock(content, key, picked)
	)
	if (!wrote(outcome)) return false
	showUndoNotice(plugin, edit, describeClockMoved(key, picked.name))
	return true
}
