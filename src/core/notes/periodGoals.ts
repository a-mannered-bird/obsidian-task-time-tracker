import type { CheckGoal, Goal, GoalPeriod } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { taskMinutes } from 'core/model/aggregate'
import { aggregate, goalUnit, type AggregationRuleOf } from 'core/model/goals'
import { tagCoveredMinutes } from 'core/model/tagGoals'
import type { DailyLog } from './dailyLogs'

/** One day of a period as its goals read it. */
export type PeriodDay = Pick<DailyLog, 'date' | 'tasks' | 'tagGoals'>

/** One day as the goals of its tasks read it. */
export type DayTasks = Pick<PeriodDay, 'date' | 'tasks'>

/**
 * A goal's value over the days given: minutes for time and tag goals, the
 * results combined with the metric's rule, or the days answered `yes`.
 */
export type PeriodTotal = {
	/** Null for a metric when no day holds a result. */
	achieved: number | null
	/**
	 * The days that gave a value: with a result or an answer, or every day
	 * for time and tag goals, whose value comes from the clocks.
	 */
	daysCounted: number
}

/** A target as a number: minutes, the metric's value, or a count of days. */
export type PeriodTarget = { target: number; atMost: boolean }

/** Whether a line records the goal's metric, whatever its period. */
export function sameMetricLine(line: Goal, goal: Goal): boolean {
	if (goal.kind === 'time') return line.kind === 'time'
	return (
		line.kind === goal.kind &&
		line.metric === goal.metric &&
		goalUnit(line) === goalUnit(goal)
	)
}

function tasksNamed(day: DayTasks, taskName: string): Task[] {
	return day.tasks.filter((task) => task.name === taskName)
}

/**
 * The task's value of the goal's metric over the days: each day's result
 * counts, whatever period its line names. Time comes from the clocks of
 * every day, with or without a goal line; a metric combines the days with
 * a result by its rule (a day without one is not a 0); a yes/no goal counts
 * the days answered `yes`, a day of several lines being `yes` if one is.
 */
export function taskGoalTotal(
	days: DayTasks[],
	taskName: string,
	goal: Goal,
	ruleOf: AggregationRuleOf,
	now: Date
): PeriodTotal {
	if (goal.kind === 'time') {
		return {
			achieved: days.reduce(
				(sum, day) =>
					sum +
					tasksNamed(day, taskName).reduce(
						(minutes, task) => minutes + taskMinutes(task, now),
						0
					),
				0
			),
			daysCounted: days.length,
		}
	}
	const lines = (day: DayTasks) =>
		tasksNamed(day, taskName).flatMap((task) =>
			task.goals.filter((line) => sameMetricLine(line, goal))
		)
	if (goal.kind === 'check') {
		const answers = days.flatMap((day) => {
			const answered = lines(day).flatMap((line) =>
				line.kind === 'check' && line.achieved !== null ? [line.achieved] : []
			)
			return answered.length ? [answered.some(Boolean)] : []
		})
		return {
			achieved: answers.filter(Boolean).length,
			daysCounted: answers.length,
		}
	}
	const rule = ruleOf(goal.metric, goal.unit)
	const results = days.flatMap((day) => {
		const value = aggregate(
			rule,
			lines(day).flatMap((line) =>
				line.kind === 'metric' && line.achieved !== null ? [line.achieved] : []
			)
		)
		return value === null ? [] : [value]
	})
	return { achieved: aggregate(rule, results), daysCounted: results.length }
}

/** The covered time of the tag's tasks over the days. */
export function tagGoalTotal(
	days: PeriodDay[],
	tag: string,
	now: Date
): PeriodTotal {
	return {
		achieved: days.reduce(
			(sum, day) => sum + tagCoveredMinutes(day.tasks, tag, now),
			0
		),
		daysCounted: days.length,
	}
}

/**
 * A yes/no goal's target as a count of days answered `yes`: at least its
 * count (once without one), or for an avoidance at most its slips (none
 * without a count). Null without a target.
 */
export function checkCountTarget(goal: CheckGoal): PeriodTarget | null {
	if (goal.target === null) return null
	return goal.target
		? { target: goal.times ?? 1, atMost: false }
		: { target: goal.times ?? 0, atMost: true }
}

/**
 * The target of a goal line as a number: minutes, the metric's value, or
 * a yes/no goal's count of days (see checkCountTarget).
 */
export function lineTarget(goal: Goal): PeriodTarget | null {
	switch (goal.kind) {
		case 'time':
			return { target: goal.minutes, atMost: goal.atMost }
		case 'metric':
			return goal.target === null
				? null
				: { target: goal.target, atMost: goal.atMost }
		case 'check':
			return checkCountTarget(goal)
	}
}

/**
 * The target a period is judged against: the one of the latest day with a
 * line of the goal's metric and period, so a target changed during the
 * period counts for all of it. Null when that line has none, or no day has
 * the line.
 */
export function taskPeriodTarget(
	days: PeriodDay[],
	taskName: string,
	goal: Goal
): PeriodTarget | null {
	const line = latest(days, (day) =>
		tasksNamed(day, taskName)
			.flatMap((task) => task.goals)
			.find((line) => sameMetricLine(line, goal) && line.period === goal.period)
	)
	return line ? lineTarget(line) : null
}

/** taskPeriodTarget for the tag goal of a period. */
export function tagPeriodTarget(
	days: PeriodDay[],
	tag: string,
	period: GoalPeriod
): PeriodTarget | null {
	const goal = latest(days, (day) =>
		day.tagGoals.find((g) => g.tag === tag && g.period === period)
	)
	return goal ? { target: goal.minutes, atMost: goal.atMost } : null
}

/** What `find` gives on the latest day where it gives something, if any. */
function latest<T>(
	days: PeriodDay[],
	find: (day: PeriodDay) => T | undefined
): T | undefined {
	const newestFirst = [...days].sort(
		(a, b) => b.date.valueOf() - a.date.valueOf()
	)
	for (const day of newestFirst) {
		const found = find(day)
		if (found !== undefined) return found
	}
	return undefined
}
