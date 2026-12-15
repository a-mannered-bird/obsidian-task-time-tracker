import { type TFile } from 'obsidian'
import type { Interval, SlotKey } from 'core/model/types/tasks'
import {
	addSlot,
	describeSlotAdded,
	describeSlotDeleted,
	describeSlotDuplicated,
	describeSlotEdit,
	describeSlotMoved,
	describeSlotSplit,
	moveSlot,
	removeSlot,
	retimeSlot,
	splitSlot,
} from 'core/tracking/plannedSlots'
import { formatRange } from 'core/tracking/timeline'
import type { TaskChoice } from 'core/tracking/toggle'
import type TaskTimeTracker from 'main'
import { pickNoteTask } from 'app/vault/notePicker'
import { readTaskNote } from 'app/vault/target'
import { rewriteWithUndo } from './timelineEdits'

/**
 * Write new times to one plan line, found by what it held when the timeline
 * read it. True when the note now holds the new times.
 */
export function retimePlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: SlotKey,
	times: Interval
): Promise<boolean> {
	return rewriteWithUndo(
		plugin,
		file,
		(content, day) => retimeSlot(content, day, key, times),
		() => describeSlotEdit(key, times)
	)
}

/**
 * Ask which task to plan then, and give it a slot (adding the task to the
 * note when it is new). True when the slot was written.
 */
export async function addPlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	times: Interval
): Promise<boolean> {
	const picked = await pickTask(
		plugin,
		file,
		`Task to plan ${formatRange(times)}`
	)
	if (!picked) return false
	return rewriteWithUndo(
		plugin,
		file,
		(content, day) => addSlot(content, day, picked, times),
		() => describeSlotAdded(picked.name, times)
	)
}

/** Ask for a task, then give it a copy of the slot `key` at `times`. */
export async function duplicatePlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: SlotKey,
	times: Interval
): Promise<void> {
	const picked = await pickTask(
		plugin,
		file,
		`Duplicate ${formatRange(times)} as…`,
		{ first: key.taskName }
	)
	if (!picked) return
	await rewriteWithUndo(
		plugin,
		file,
		(content, day) => addSlot(content, day, picked, times),
		() => describeSlotDuplicated(key, picked.name, times)
	)
}

/** Ask for another task, then move the slot `key` to it with its times. */
export async function movePlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: SlotKey
): Promise<void> {
	const picked = await pickTask(
		plugin,
		file,
		`Migrate ${formatRange(key)} to…`,
		{ without: key.taskName }
	)
	if (!picked) return
	await rewriteWithUndo(
		plugin,
		file,
		(content, day) => moveSlot(content, day, key, picked),
		() => describeSlotMoved(key, picked.name)
	)
}

/** Cut one slot in two at `at`. */
export async function splitPlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: SlotKey,
	at: Date
): Promise<void> {
	await rewriteWithUndo(
		plugin,
		file,
		(content, day) => splitSlot(content, day, key, at),
		() => describeSlotSplit(key, at)
	)
}

/** Remove one plan line, keeping its task line. */
export async function deletePlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: SlotKey
): Promise<void> {
	await rewriteWithUndo(
		plugin,
		file,
		(content, day) => removeSlot(content, day, key),
		() => describeSlotDeleted(key)
	)
}

async function pickTask(
	plugin: TaskTimeTracker,
	file: TFile,
	placeholder: string,
	{ first, without }: { first?: string; without?: string } = {}
): Promise<TaskChoice | null> {
	const note = await readTaskNote(plugin, file)
	return pickNoteTask(plugin, file.path, note, {
		choices: (version) => version.tasks.filter((task) => task.name !== without),
		first,
		placeholder,
		includeVault: true,
	})
}
