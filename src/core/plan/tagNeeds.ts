import type { TagGoal } from 'core/model/types/goals'
import { tagCoveredMinutes } from 'core/model/tagGoals'
import { tagGoalTotal, type PeriodDay } from 'core/notes/periodGoals'
import { plannedTagBefore, tagRemaining } from './daysBetween'
import { countWeekdays, periodBefore } from './estimates'
import type { PlanContext } from './planContext'
import { usualTagWeekdays } from './usual'

/** A tag goal the day's plan does not reach. */
export type TagNeed = {
	goal: TagGoal
	/** The day's own target, or its share of a period's, in minutes. */
	target: number
	/** The time the tag's tasks covered so far that day. */
	tracked: number
	/** What is left of their estimates. */
	planned: number
}

/** The day's target, or its share of a period's, spread as a task's is. */
function dayTarget(context: PlanContext, goal: TagGoal): number {
	if (goal.period === 'day') return goal.minutes
	const { day, now, notes } = context
	const { earlier, end } = periodBefore(context, goal.period)
	const done = tagGoalTotal(earlier, goal.tag, now).achieved ?? 0
	const planned = plannedTagBefore(context, goal.tag, goal.period)
	const usual = usualTagWeekdays(notes, goal.tag, day, now)
	const daysLeft = Math.max(1, countWeekdays(day, end, usual))
	return Math.max(0, Math.ceil((goal.minutes - done - planned) / daysLeft))
}

/**
 * The note's "at least" tag goals that the time tracked and what is left of
 * the estimates do not reach.
 */
export function tagNeeds(
	context: PlanContext,
	{ tasks, tagGoals }: Pick<PeriodDay, 'tasks' | 'tagGoals'>
): TagNeed[] {
	return tagGoals
		.filter((goal) => !goal.atMost)
		.map((goal) => ({
			goal,
			target: dayTarget(context, goal),
			tracked: tagCoveredMinutes(tasks, goal.tag, context.now),
			planned: tagRemaining(tasks, goal.tag, context.now),
		}))
		.filter(({ target, tracked, planned }) => tracked + planned < target)
}
