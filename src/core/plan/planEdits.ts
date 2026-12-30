import type { Goal } from 'core/model/types/goals'
import { sumEstimates } from 'core/model/estimate'
import { TaskNote } from 'core/model/note'
import { goalsOf } from './estimates'
import { planTasks } from './planTasks'

/** A task to give an estimate, added to the note first when not in it. */
export type EstimateEntry = {
	name: string
	minutes: number | null
	/** For a task not in the note yet: the tags and goals to add it with. */
	tags: string[]
	goals: Goal[]
}

/**
 * Write each entry's estimate, once per task (see setTaskEstimate). A task
 * not in the note is added below the others, with its goals' targets only.
 */
export function writeEstimates(
	content: string,
	day: Date,
	entries: readonly EstimateEntry[]
): string {
	const note = new TaskNote(content, day)
	for (const entry of entries) {
		if (!note.findTask(entry.name)) {
			if (entry.minutes === null) continue
			note.insertTask(entry.name, entry.tags, entry.goals)
		}
		note.setTaskEstimate(entry.name, entry.minutes)
	}
	return note.toString()
}

/** The task an estimate moves to: `tags` and `goals` are for a new line. */
export type EstimateTarget = Omit<EstimateEntry, 'minutes'>

export type EstimateMove = {
	content: string
	/** The estimate moved. */
	minutes: number
	/** The target's estimate afterwards, its own included. */
	total: number
}

/**
 * Move a task's estimate to another one, added to the note when missing and
 * its own estimate raised by it, as a merge of the two would. Null when there
 * is no estimate to move, or no other task to move it to.
 */
export function moveEstimate(
	content: string,
	day: Date,
	name: string,
	target: EstimateTarget
): EstimateMove | null {
	if (target.name === name) return null
	const note = new TaskNote(content, day)
	const minutes = estimateOf(note, name)
	if (minutes === null) return null
	const total = minutes + (estimateOf(note, target.name) ?? 0)
	return {
		content: writeEstimates(content, day, [
			{ name, minutes: null, tags: [], goals: [] },
			{ ...target, minutes: total },
		]),
		minutes,
		total,
	}
}

function estimateOf(note: TaskNote, name: string): number | null {
	return sumEstimates(
		note.tasks
			.filter((line) => line.name === name)
			.flatMap((line) => line.estimates)
	)
}

export type TakenEstimate = {
	content: string
	/** What was left of the estimate, to add to another day. */
	minutes: number
	/** The estimate before. */
	estimate: number
	/** The task as another day's note adds it. */
	task: EstimateTarget
}

/**
 * Take what is left of a task's estimate at `now` off its note: the estimate
 * becomes the time spent, and goes without any. Null when nothing is left.
 */
export function takeRemaining(
	content: string,
	day: Date,
	name: string,
	now: Date
): TakenEstimate | null {
	const { tasks } = new TaskNote(content, day)
	const row = planTasks(tasks, now).find((task) => task.name === name)
	if (!row || row.estimate === null || row.remaining <= 0) return null
	const { estimate, remaining } = row
	const lines = tasks.filter((task) => task.name === name)
	const spent = estimate - remaining
	return {
		content: writeEstimates(content, day, [
			{ name, minutes: spent > 0 ? spent : null, tags: [], goals: [] },
		]),
		minutes: remaining,
		estimate,
		task: { name, tags: lines[0]?.tags ?? [], goals: goalsOf(lines) },
	}
}

/** Add minutes to a task's estimate, the task added to the note if missing. */
export function raiseEstimate(
	content: string,
	day: Date,
	task: EstimateTarget,
	minutes: number
): { content: string; total: number } {
	const total =
		minutes + (estimateOf(new TaskNote(content, day), task.name) ?? 0)
	return {
		content: writeEstimates(content, day, [{ ...task, minutes: total }]),
		total,
	}
}
