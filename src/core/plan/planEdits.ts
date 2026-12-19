import type { Goal } from 'core/model/types/goals'
import { TaskNote } from 'core/model/note'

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
