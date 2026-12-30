import type { Goal, GoalPeriod } from 'core/model/types/goals'
import { isDayCarriedOver, type DailyLog } from 'core/notes/dailyLogs'
import { addDays, isSameDay, startOfDay } from 'core/notes/dailyNotes'
import { taskGoalTotal, type PeriodDay } from 'core/notes/periodGoals'
import { periodOf } from 'core/notes/periods'
import { hasSpeed } from 'core/goals/goalSpeed'
import { sameWeekdayBefore } from './capacity'
import type { PlanContext } from './planContext'
import { planTasks } from './planTasks'
import { weekdaySpeed } from './usual'

type DayNote = Omit<DailyLog, 'file'>

/**
 * The notes before `day` whose own day is not over, so what is left of their
 * estimates may still be done: today's until its end of day, those planned
 * ahead, and yesterday's while it goes on past midnight. `notes` holds the
 * one of `day` too, which may be what keeps yesterday going.
 */
export function daysBetween<T extends DayNote>(
	notes: readonly T[],
	day: Date,
	now: Date
): T[] {
	const today = startOfDay(now)
	const yesterday = addDays(today, -1)
	const todayNote = notes.find(({ date }) => isSameDay(date, today)) ?? null
	return notes.filter((note) => {
		if (note.date >= day) return false
		if (note.date >= today) return note.dayEnd === null || note.dayEnd > now
		return (
			isSameDay(note.date, yesterday) && isDayCarriedOver(note, todayNote, now)
		)
	})
}

/** The days in between that belong to the day's period. */
function betweenInPeriod(
	{ day, periods, between }: PlanContext,
	period: GoalPeriod
): PeriodDay[] {
	const { start } = periodOf(day, period, periods.weekStart)
	return between.filter(({ date }) => date >= start)
}

/**
 * What the days in between are planned to add to the task's goal of the
 * period, on top of what they hold already: the time left of its estimates;
 * for a number, the results of that time at the task's usual speed on their
 * weekday, or on the day's without one; for a yes/no goal, a day for each
 * with some time left and no answer yet. Zero for a number that does not add
 * up, or without a speed.
 */
export function plannedBefore(
	context: PlanContext,
	name: string,
	goal: Goal
): number {
	const { day, now, notes, periods } = context
	const speedOn = (date: Date): number | null =>
		hasSpeed(goal, periods.ruleOf)
			? weekdaySpeed(
					sameWeekdayBefore(notes, date),
					name,
					goal,
					periods.ruleOf,
					now
				)
			: null
	return betweenInPeriod(context, goal.period).reduce((sum, note) => {
		const minutes =
			planTasks(note.tasks, now).find((row) => row.name === name)?.remaining ??
			0
		if (minutes === 0) return sum
		switch (goal.kind) {
			case 'time':
				return sum + minutes
			case 'metric':
				return sum + (minutes / 60) * (speedOn(note.date) ?? speedOn(day) ?? 0)
			case 'check': {
				const { daysCounted } = taskGoalTotal(
					[note],
					name,
					goal,
					periods.ruleOf,
					now
				)
				return daysCounted === 0 ? sum + 1 : sum
			}
		}
	}, 0)
}

/** The same for a tag goal: what is left of the estimates of its tasks. */
export function plannedTagBefore(
	context: PlanContext,
	tag: string,
	period: GoalPeriod
): number {
	return betweenInPeriod(context, period).reduce(
		(sum, { tasks }) => sum + tagRemaining(tasks, tag, context.now),
		0
	)
}

/**
 * What is left of the estimates of the tag's tasks in a note, added up:
 * whether two tasks will run at once is not known in advance.
 */
export function tagRemaining(
	tasks: PeriodDay['tasks'],
	tag: string,
	now: Date
): number {
	const names = new Set(
		tasks.filter((task) => task.tags.includes(tag)).map((task) => task.name)
	)
	return planTasks(tasks, now)
		.filter((row) => names.has(row.name))
		.reduce((sum, row) => sum + row.remaining, 0)
}
