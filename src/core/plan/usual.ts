import type { AggregationRuleOf } from 'core/model/goals'
import type { MetricGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { median, taskMinutes } from 'core/model/aggregate'
import type { DayTasks } from 'core/notes/periodGoals'
import {
	daySpeeds,
	rangeSpeed,
	taskContexts,
	type ContextMinutes,
} from 'core/goals/goalSpeed'
import { WEEKDAY_HISTORY } from './capacity'

/**
 * How much of a task's time in a day must have had no other clock running
 * for the day to tell how long the task takes: alongside others, it takes
 * longer.
 */
const ALONE_SHARE = 0.8

/** A task's time on the days done mostly alone, its lowest and highest. */
export type UsualTime = {
	median: number
	low: number
	high: number
	/** The days it stands on. */
	days: number
}

/** Picks the lines of a task, or of a tag's tasks. */
type LineFilter = (task: Task) => boolean

const named =
	(name: string): LineFilter =>
	(task) =>
		task.name === name

function minutesOn(
	tasks: readonly Task[],
	matches: LineFilter,
	now: Date
): number {
	return tasks
		.filter(matches)
		.reduce((sum, task) => sum + taskMinutes(task, now), 0)
}

function totalMinutes(contexts: readonly ContextMinutes[]): number {
	return contexts.reduce((sum, { minutes }) => sum + minutes, 0)
}

function isMostlyAlone(contexts: readonly ContextMinutes[]): boolean {
	const alone = contexts.filter(({ context }) => context.length === 0)
	return totalMinutes(alone) >= ALONE_SHARE * totalMinutes(contexts)
}

/**
 * The task's usual daily time over the latest days of `history` it was
 * tracked mostly alone (the same weekday's, latest first), at most
 * WEEKDAY_HISTORY of them: the median, so one long day moves it little. Null
 * without any such day.
 */
export function usualTime(
	history: readonly DayTasks[],
	name: string,
	now: Date
): UsualTime | null {
	const totals = history
		.map((day) => taskContexts(day.tasks, name, now))
		.filter((contexts) => contexts.length > 0 && isMostlyAlone(contexts))
		.slice(0, WEEKDAY_HISTORY)
		.map(totalMinutes)
	if (totals.length === 0) return null
	return {
		median: Math.round(median(totals)),
		low: Math.min(...totals),
		high: Math.max(...totals),
		days: totals.length,
	}
}

type TrackedCount = { tracked: number; notes: number }

/**
 * On how many of the latest notes of `history` (at most WEEKDAY_HISTORY,
 * the same weekday's, latest first) the task has time, out of how many.
 */
export function trackedCount(
	history: readonly DayTasks[],
	name: string,
	now: Date
): TrackedCount {
	return countTracked(history, named(name), now)
}

function countTracked(
	history: readonly DayTasks[],
	matches: LineFilter,
	now: Date
): TrackedCount {
	const notes = history.slice(0, WEEKDAY_HISTORY)
	return {
		tracked: notes.filter((day) => minutesOn(day.tasks, matches, now) > 0)
			.length,
		notes: notes.length,
	}
}

/** Tracked on at least half of the latest notes of its weekday. */
export function isUsual(count: TrackedCount): boolean {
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
	return weekdaysTracked(notes, named(name), day, now)
}

/** The same for a tag: the weekdays one of its tasks is usually tracked on. */
export function usualTagWeekdays(
	notes: readonly DayTasks[],
	tag: string,
	day: Date,
	now: Date
): Set<number> {
	return weekdaysTracked(notes, (task) => task.tags.includes(tag), day, now)
}

function weekdaysTracked(
	notes: readonly DayTasks[],
	matches: LineFilter,
	day: Date,
	now: Date
): Set<number> {
	const earlier = notes
		.filter((note) => note.date.valueOf() < day.valueOf())
		.sort((a, b) => b.date.valueOf() - a.date.valueOf())
	const weekdays = new Set<number>()
	for (let weekday = 0; weekday < 7; weekday++) {
		const history = earlier.filter((note) => note.date.getDay() === weekday)
		if (isUsual(countTracked(history, matches, now))) weekdays.add(weekday)
	}
	return weekdays
}

/**
 * The task's speed on a goal's metric over `history` (the same weekday's,
 * latest first): its results over its time, per hour, on the latest days
 * with both, done mostly alone. Null without any.
 */
export function weekdaySpeed(
	history: readonly DayTasks[],
	name: string,
	goal: MetricGoal,
	ruleOf: AggregationRuleOf,
	now: Date
): number | null {
	const days = daySpeeds([...history], name, goal, ruleOf, now)
		.filter(({ contexts }) => isMostlyAlone(contexts))
		.slice(0, WEEKDAY_HISTORY)
	return rangeSpeed(days)
}
