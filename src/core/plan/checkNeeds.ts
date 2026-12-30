import type { CheckGoal, Goal } from 'core/model/types/goals'
import {
	checkCountTarget,
	sameMetricLine,
	taskGoalTotal,
} from 'core/notes/periodGoals'
import { addDays } from 'core/notes/dailyNotes'
import { spanDays } from 'core/notes/periods'
import { plannedBefore } from './daysBetween'
import { countWeekdays, periodBefore } from './estimates'
import type { PlanContext } from './planContext'
import { usualWeekdays } from './usual'

/** What a weekly, monthly or yearly yes/no goal still asks. */
export type CheckNeed = {
	goal: CheckGoal
	/** The days still to answer `yes`, less those planned; above zero. */
	left: number
	/** The days left the task is usual on, the day itself until answered. */
	usualDays: number
	/** The days left on the calendar, counted the same way. */
	daysLeft: number
}

/**
 * What is left of a period's yes/no goal and the days to do it; null for an
 * avoidance, a day's goal, or one reached. Every day counts as usual for a
 * task never tracked, as many yes/no tasks are. `goals` are the task's of
 * the day: one line holds the answer of them all.
 */
export function checkNeed(
	context: PlanContext,
	name: string,
	goals: readonly Goal[],
	goal: CheckGoal
): CheckNeed | null {
	const target = checkCountTarget(goal)
	if (goal.period === 'day' || !target || target.atMost) return null
	const { day, now, notes, periods } = context
	const answers = goals.flatMap((line) =>
		line.kind === 'check' &&
		sameMetricLine(line, goal) &&
		line.achieved !== null
			? [line.achieved]
			: []
	)
	const { earlier, end } = periodBefore(context, goal.period)
	const done =
		(taskGoalTotal(earlier, name, goal, periods.ruleOf, now).achieved ?? 0) +
		Number(answers.some(Boolean)) +
		plannedBefore(context, name, goal)
	const left = target.target - done
	if (left <= 0) return null
	const today = answers.length === 0 ? 1 : 0
	const after = addDays(day, 1)
	const daysAfter = spanDays({ start: after, end })
	const usual = usualWeekdays(notes, name, day, now)
	return {
		goal,
		left,
		usualDays:
			today + (usual.size > 0 ? countWeekdays(after, end, usual) : daysAfter),
		daysLeft: today + daysAfter,
	}
}

/** More days to do than usual days left: a day off the habit is needed. */
export function isCheckBehind({ left, usualDays }: CheckNeed): boolean {
	return left > usualDays
}
