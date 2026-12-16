import { type TFile } from 'obsidian'
import { addMinutes, formatHoursMinutes } from 'core/model/time'
import type { Interval, SlotKey, Task } from 'core/model/types/tasks'
import type { DailyLog } from 'core/notes/dailyLogs'
import {
	applyPlan,
	describePlanAccepted,
	type PlanChange,
} from 'core/tracking/planDay'
import {
	addSlot,
	defaultSlotStart,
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
	typedSlotFloor,
} from 'core/tracking/plannedSlots'
import {
	describeSuggestedLength,
	describeUsualTime,
	taskHistories,
	type SuggestedLength,
} from 'core/tracking/suggestedLength'
import type { UsualTimes } from 'core/tracking/taskPicker'
import { formatRange, type ClockTarget } from 'core/tracking/timeline'
import { taskChoice, type TaskChoice } from 'core/tracking/toggle'
import { parseToggleTime } from 'core/tracking/typedTime'
import type TaskTimeTracker from 'main'
import { promptTime } from 'app/kit/timePrompt'
import { pickNoteTask } from 'app/vault/notePicker'
import { readTaskNote, trackingDay } from 'app/vault/target'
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
		() => describeSlotEdit(key, times),
		false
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
		`Task to plan ${formatRange(times)}`,
		{ usualTimes: loadUsualTimes(plugin, file) }
	)
	return picked ? writeNewSlot(plugin, file, picked, times) : false
}

/** Give the task a slot then. True when it was written. */
export function writeNewSlot(
	plugin: TaskTimeTracker,
	file: TFile,
	target: ClockTarget,
	times: Interval
): Promise<boolean> {
	return rewriteWithUndo(
		plugin,
		file,
		(content, day) => addSlot(content, day, target, times),
		() => describeSlotAdded(target.name, times),
		false
	)
}

/**
 * Ask when to plan a task not scheduled yet, then give it a slot of its
 * suggested length. True when the slot was written.
 */
export async function planSuggested(
	plugin: TaskTimeTracker,
	{ file, date, tasks, dayStart }: DailyLog,
	task: Task,
	length: SuggestedLength
): Promise<boolean> {
	const start = await promptTime(plugin.app, {
		title: `When to plan ${task.name}?`,
		description: describeSuggestedLength(length),
		verb: 'Starts',
		timeOnly: defaultSlotStart(tasks, date, dayStart, new Date()),
		confirmText: `Plan ${formatHoursMinutes(length.minutes)}`,
		parse: (text, now) =>
			parseToggleTime(text, now, {
				day: date,
				after: typedSlotFloor(date, dayStart, now),
				afterWhat: 'the start of the day',
			}),
	})
	if (!start) return false
	const end = addMinutes(start, length.minutes)
	return writeNewSlot(plugin, file, taskChoice(task), { start, end })
}

/**
 * Write every slot of an accepted plan at once, undone at once. True when
 * the note holds them.
 */
export function acceptPlan(
	plugin: TaskTimeTracker,
	file: TFile,
	changes: PlanChange[]
): Promise<boolean> {
	return rewriteWithUndo(
		plugin,
		file,
		(content, day) => applyPlan(content, day, changes),
		() => describePlanAccepted(changes)
	)
}

async function loadUsualTimes(
	plugin: TaskTimeTracker,
	file: TFile
): Promise<UsualTimes> {
	const { vaultTasks } = plugin
	await vaultTasks.ensureBuilt()
	const histories = taskHistories(
		vaultTasks.notes(),
		trackingDay(plugin, file.path)
	)
	return (name) => describeUsualTime(histories.get(name) ?? [])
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
		() => describeSlotDuplicated(key, picked.name, times),
		false
	)
}

/** Copy the slot `key` to `times` under its own task, without asking. */
export function copyPlanLine(
	plugin: TaskTimeTracker,
	file: TFile,
	key: SlotKey,
	times: Interval
): Promise<boolean> {
	return writeNewSlot(plugin, file, { name: key.taskName, tags: [] }, times)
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
		() => describeSlotMoved(key, picked.name),
		false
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
		() => describeSlotSplit(key, at),
		false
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
	{
		first,
		without,
		usualTimes,
	}: {
		first?: string
		without?: string
		usualTimes?: Promise<UsualTimes>
	} = {}
): Promise<TaskChoice | null> {
	const note = await readTaskNote(plugin, file)
	return pickNoteTask(plugin, file.path, note, {
		choices: (version) => version.tasks.filter((task) => task.name !== without),
		first,
		placeholder,
		includeVault: true,
		usualTimes,
	})
}
