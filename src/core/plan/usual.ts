import type { AggregationRuleOf } from 'core/model/goals'
import type { MetricGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { median, taskMinutes } from 'core/model/aggregate'
import type { DayTasks } from 'core/notes/periodGoals'
import { daySpeeds, rangeSpeed } from 'core/goals/goalSpeed'
import { WEEKDAY_HISTORY } from './capacity'

/** A task's time on the days it was tracked, its lowest and highest. */
export type UsualTime = {
	median: number
	low: number
	high: number
	/** The days it stands on. */
	days: number
}

function minutesOn(tasks: readonly Task[], name: string, now: Date): number {
	return tasks
		.filter((task) => task.name === name)
		.reduce((sum, task) => sum + taskMinutes(task, now), 0)
}

/**
 * The task's usual daily time over the latest days of `history` it was
 * tracked (the same weekday's, latest first), at most WEEKDAY_HISTORY of
 * them: the median, so one long day moves it little. Null when it never was.
 */
export function usualTime(
	history: readonly DayTasks[],
	name: string,
	now: Date
): UsualTime | null {
	const totals = history
		.map((day) => minutesOn(day.tasks, name, now))
		.filter((minutes) => minutes > 0)
		.slice(0, WEEKDAY_HISTORY)
	if (totals.length === 0) return null
	return {
		median: Math.round(median(totals)),
		low: Math.min(...totals),
		high: Math.max(...totals),
		days: totals.length,
	}
}

/**
 * On how many of the latest notes of `history` (at most WEEKDAY_HISTORY,
 * the same weekday's, latest first) the task has time, out of how many.
 */
export function trackedCount(
	history: readonly DayTasks[],
	name: string,
	now: Date
): { tracked: number; notes: number } {
	const notes = history.slice(0, WEEKDAY_HISTORY)
	return {
		tracked: notes.filter((day) => minutesOn(day.tasks, name, now) > 0).length,
		notes: notes.length,
	}
}

/** Tracked on at least half of the latest notes of its weekday. */
export function isUsual(count: { tracked: number; notes: number }): boolean {
	return count.notes > 0 && count.tracked * 2 >= count.notes
}

/**
 * The weekdays (0 for Sunday) the task is usual on (see isUsual), judged on
 * the notes before `day`.
 */
export function usualWeekdays(
	notes: readonly DayTasks[],
	name: string,
	day: Date,
	now: Date
): Set<number> {
	const earlier = notes
		.filter((note) => note.date.valueOf() < day.valueOf())
		.sort((a, b) => b.date.valueOf() - a.date.valueOf())
	const weekdays = new Set<number>()
	for (let weekday = 0; weekday < 7; weekday++) {
		const history = earlier.filter((note) => note.date.getDay() === weekday)
		if (isUsual(trackedCount(history, name, now))) weekdays.add(weekday)
	}
	return weekdays
}

/**
 * The task's speed on a goal's metric over `history` (the same weekday's,
 * latest first): its results over its time, per hour, on the latest days
 * with both. Null without any.
 */
export function weekdaySpeed(
	history: readonly DayTasks[],
	name: string,
	goal: MetricGoal,
	ruleOf: AggregationRuleOf,
	now: Date
): number | null {
	const days = daySpeeds([...history], name, goal, ruleOf, now).slice(
		0,
		WEEKDAY_HISTORY
	)
	return rangeSpeed(days)
}
