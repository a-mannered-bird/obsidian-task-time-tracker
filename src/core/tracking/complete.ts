import type { Task } from 'core/model/types/tasks'
import { missingResults } from 'core/goals/goalCards'
import { describeTaskGoals } from 'core/model/goals'
import { isRunning, type TaskNote } from 'core/model/note'
import { formatRange } from './timeline'

/** End-of-day cleanup, computed before asking the user to confirm it. */
export type CompletionPlan = {
	/** Running tasks whose clock gets closed. */
	toClose: Task[]
	/** Clocked tasks not ticked yet. */
	toTick: Task[]
	/** Tasks without any clock, planned slot, goal or note; they get deleted. */
	toRemove: Task[]
	/**
	 * Tasks without any clock or note but with planned slots, whatever their
	 * goals: kept unless the user picks them (see withRemovals).
	 */
	planned: Task[]
	/**
	 * The others with goal lines: often done without a clock, so they are kept
	 * unless picked too. Unclocked tasks with a note, or with a clock or plan
	 * line that cannot be read, are in no list: always kept, nothing to ask.
	 */
	withGoals: Task[]
}

export function planCompletion(note: TaskNote): CompletionPlan {
	const tasks = note.tasks
	const unclocked = tasks.filter(
		(task) =>
			task.clocks.length === 0 &&
			task.malformedClocks.length === 0 &&
			task.malformedPlans.length === 0 &&
			task.noteFields.length === 0
	)
	const unplanned = unclocked.filter((task) => task.slots.length === 0)
	return {
		toClose: tasks.filter(isRunning),
		toTick: tasks.filter((task) => task.clocks.length > 0 && !task.ticked),
		toRemove: unplanned.filter((task) => !hasGoalLines(task)),
		planned: unclocked.filter((task) => task.slots.length > 0),
		withGoals: unplanned.filter(hasGoalLines),
	}
}

function hasGoalLines(task: Task): boolean {
	return task.goals.length > 0 || task.malformedGoals.length > 0
}

export function isEmptyPlan(plan: CompletionPlan): boolean {
	return (
		plan.toClose.length === 0 &&
		plan.toTick.length === 0 &&
		plan.toRemove.length === 0 &&
		plan.planned.length === 0 &&
		plan.withGoals.length === 0
	)
}

/** The group of End day's confirmation for planned tasks, every box off. */
export const PLANNED_HEADING = 'Planned, never started'
export const PLANNED_NOTE =
	'They had a planned slot, but were never clocked. They are kept unless ticked.'

/** One choice per task planned and never started, showing its slots. */
export function plannedTaskChoices(
	plan: CompletionPlan
): { value: string; label: string }[] {
	return plan.planned.map((task) => ({
		value: task.name,
		label: `${task.name} · ${task.slots.map(formatRange).join(', ')}`,
	}))
}

/** The "Has goals" group of End day's confirmation, every box off. */
export const HAS_GOALS_HEADING = 'Has goals'
export const HAS_GOALS_NOTE =
	'Never clocked, but they have goals. They are kept unless ticked. You might want to keep them around for your statistics.'

/** One choice per task with goals: its name, and the line showing its goals. */
export function goalTaskChoices(
	plan: CompletionPlan
): { value: string; label: string }[] {
	return plan.withGoals.map((task) => ({
		value: task.name,
		label: describeTaskGoals(task),
	}))
}

/**
 * The targets without a result End day warns of, leaving out the tasks of
 * the "Has goals" group, which already shows their goals.
 */
export function endDayMissingResults(
	note: TaskNote,
	plan: CompletionPlan
): string[] {
	const listed = new Set(plan.withGoals.map((task) => task.name))
	return missingResults(note.tasks.filter((task) => !listed.has(task.name)))
}

/** The plan once the user picked which of the tasks kept to delete as well. */
export function withRemovals(
	plan: CompletionPlan,
	names: string[]
): CompletionPlan {
	const picked = new Set(names)
	return {
		...plan,
		toRemove: [
			...plan.toRemove,
			...plan.planned.filter((task) => picked.has(task.name)),
			...plan.withGoals.filter((task) => picked.has(task.name)),
		],
		planned: plan.planned.filter((task) => !picked.has(task.name)),
		withGoals: plan.withGoals.filter((task) => !picked.has(task.name)),
	}
}

/** Apply the plan; running clocks are closed at `at` (typically the end of day). */
export function applyCompletion(
	note: TaskNote,
	plan: CompletionPlan,
	at: Date
): void {
	for (const task of plan.toClose) {
		const fresh = note.getRunningTasks().find((t) => t.name === task.name)
		if (fresh) note.stopClock(fresh, at)
	}
	for (const task of plan.toTick) {
		const fresh = note.tasks.find((t) => t.name === task.name && !t.ticked)
		if (fresh) note.setTicked(fresh, true)
	}
	// Nothing above moves a task line, and from the last one up removing one
	// does not move the others: the line tells apart two of the same name.
	const toRemove = [...plan.toRemove].sort((a, b) => b.lineIndex - a.lineIndex)
	for (const task of toRemove) {
		const fresh = note.tasks.find(
			(t) => t.lineIndex === task.lineIndex && t.name === task.name
		)
		if (fresh) note.removeTask(fresh)
	}
}
