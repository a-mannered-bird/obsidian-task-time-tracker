import { aggregate } from 'core/model/goals'
import type {
	Goal,
	GoalPeriod,
	MetricGoal,
	TimeGoal,
} from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import {
	sameMetricLine,
	taskGoalTotal,
	type PeriodDay,
} from 'core/notes/periodGoals'
import { daysThrough, periodOf } from 'core/notes/periods'
import { hasSpeed } from 'core/goals/goalSpeed'
import { sameWeekdayBefore } from './capacity'
import { plannedBefore } from './daysBetween'
import type { PlanContext } from './planContext'
import { usualTime, usualWeekdays, weekdaySpeed, type UsualTime } from './usual'

/** An estimate for new tasks, without history or goal to go by. */
export const NEW_TASK_ESTIMATE = 30

/** What a weekly, monthly or yearly time goal asks of the day. */
export type PeriodShare = {
	goal: TimeGoal
	/** Minutes of the period before the day. */
	done: number
	/** What is left of the estimates of the days in between (see daysBetween). */
	planned: number
	/** The day and the days after it in the period the task is usual on. */
	daysLeft: number
	/** What is left of the target after both, over daysLeft. */
	minutes: number
}

/**
 * The day's share of a period time goal: what is left of its target over
 * the days left in the period, the day included, counting only the weekdays
 * the task is usual on (at least one day). What the days in between are
 * planned to add counts as done. A goal already met asks nothing.
 */
export function periodShare(
	context: PlanContext,
	name: string,
	goal: TimeGoal
): PeriodShare {
	const { now, periods } = context
	const { earlier, end } = periodBefore(context, goal.period)
	const done =
		taskGoalTotal(earlier, name, goal, periods.ruleOf, now).achieved ?? 0
	const planned = plannedBefore(context, name, goal)
	const daysLeft = usualDaysLeft(context, name, end)
	return {
		goal,
		done,
		planned,
		daysLeft,
		minutes: Math.max(0, Math.ceil((goal.minutes - done - planned) / daysLeft)),
	}
}

/** The notes of the day's period before it, and the period's last day. */
export function periodBefore(
	{ day, periods }: PlanContext,
	period: GoalPeriod
): { earlier: PeriodDay[]; end: Date } {
	const span = periodOf(day, period, periods.weekStart)
	const earlier = daysThrough(periods.notes, span, day).filter(
		(note) => note.date.valueOf() < day.valueOf()
	)
	return { earlier, end: span.end }
}

/** How many days from `from` through `end` fall on these weekdays. */
export function countWeekdays(
	from: Date,
	end: Date,
	weekdays: ReadonlySet<number>
): number {
	let count = 0
	for (
		const date = new Date(from);
		date.valueOf() <= end.valueOf();
		date.setDate(date.getDate() + 1)
	) {
		if (weekdays.has(date.getDay())) count++
	}
	return count
}

/** The days a period's goal has left, the usual ones of the task: at least one. */
function usualDaysLeft(
	{ notes, day, now }: PlanContext,
	name: string,
	end: Date
): number {
	return Math.max(
		1,
		countWeekdays(day, end, usualWeekdays(notes, name, day, now))
	)
}

/** What a metric goal asks of the day. */
export type MetricShare = {
	/** The day's own target, or its share of a period's. */
	target: number
	/** What is left of it after the day's results; zero once reached. */
	left: number
}

/**
 * What a metric goal with a target to reach asks of the day: a period's
 * target less the results before the day, those planned on the days in
 * between included, over its usual days left as in
 * periodShare. Whole when the target and the results are, else to a tenth.
 * `goals` are the task's of the day: one line holds the result of them all.
 */
export function metricShare(
	context: PlanContext,
	name: string,
	goals: readonly Goal[],
	goal: MetricGoal
): MetricShare | null {
	if (goal.target === null || goal.atMost) return null
	const { now, periods } = context
	const today =
		aggregate(
			'sum',
			goals.flatMap((line) =>
				line.kind === 'metric' &&
				sameMetricLine(line, goal) &&
				line.achieved !== null
					? [line.achieved]
					: []
			)
		) ?? 0
	let target = goal.target
	if (goal.period !== 'day') {
		const { earlier, end } = periodBefore(context, goal.period)
		const done =
			taskGoalTotal(earlier, name, goal, periods.ruleOf, now).achieved ?? 0
		const planned = plannedBefore(context, name, goal)
		const share =
			(goal.target - done - planned) / usualDaysLeft(context, name, end)
		const step =
			Number.isInteger(goal.target) && Number.isInteger(done) ? 1 : 10
		target = Math.max(0, Math.ceil(Number((share * step).toFixed(6))) / step)
	}
	const left = Math.max(0, aggregate('sum', [target, -today]) ?? 0)
	return { target, left }
}

/** The time a metric goal needs that day at the task's usual speed. */
export type MetricNeed = {
	goal: MetricGoal
	share: MetricShare
	/** Results per hour on the same weekday. */
	speed: number
	/** The task's time so far plus what is left at that speed, in whole minutes. */
	minutes: number
}

/**
 * What a metric goal (whose results add up, with a target to reach) needs of
 * the task's time that day; null without a speed on that weekday or once the
 * day's part is reached.
 */
export function metricNeed(
	context: PlanContext,
	name: string,
	goals: readonly Goal[],
	goal: MetricGoal,
	spent: number
): MetricNeed | null {
	const share = metricShare(context, name, goals, goal)
	if (!share || share.left === 0) return null
	const history = sameWeekdayBefore(context.notes, context.day)
	const speed = weekdaySpeed(
		history,
		name,
		goal,
		context.periods.ruleOf,
		context.now
	)
	if (speed === null || speed <= 0) return null
	return {
		goal,
		share,
		speed,
		minutes: Math.ceil(spent + (share.left / speed) * 60),
	}
}

/** What the goals of a task ask of its estimate. */
export type EstimateFloors = {
	/** The highest "at least" daily time target. */
	daily: number | null
	/** The largest share of a period time goal. */
	period: PeriodShare | null
	/** The longest time a metric goal needs. */
	metric: MetricNeed | null
	/** The lowest "at most" daily time limit. */
	cap: number | null
}

/** The floors and cap of the goals on a task's lines of the day. */
export function estimateFloors(
	context: PlanContext,
	name: string,
	goals: readonly Goal[],
	spent: number
): EstimateFloors {
	const time = goals.filter((goal): goal is TimeGoal => goal.kind === 'time')
	const daily = time.filter((goal) => goal.period === 'day')
	const minima = daily.filter((goal) => !goal.atMost).map((g) => g.minutes)
	const limits = daily.filter((goal) => goal.atMost).map((g) => g.minutes)
	const shares = time
		.filter((goal) => goal.period !== 'day' && !goal.atMost)
		.map((goal) => periodShare(context, name, goal))
	const needs = goals.flatMap((goal) =>
		hasSpeed(goal, context.periods.ruleOf)
			? (metricNeed(context, name, goals, goal, spent) ?? [])
			: []
	)
	return {
		daily: minima.length ? Math.max(...minima) : null,
		period: largest(shares),
		metric: largest(needs),
		cap: limits.length ? Math.min(...limits) : null,
	}
}

function largest<T extends { minutes: number }>(items: T[]): T | null {
	return items.reduce<T | null>(
		(best, item) => (best && best.minutes >= item.minutes ? best : item),
		null
	)
}

/** Which of the rules set a suggested estimate; `left`: of the day before. */
export type EstimateRule =
	| 'left'
	| 'daily'
	| 'period'
	| 'metric'
	| 'usual'
	| 'new'

export type SuggestedEstimate = {
	minutes: number
	rule: EstimateRule
	usual: UsualTime | null
	/** The "at most" limit lowered it. */
	capped: boolean
}

/**
 * The estimate offered for a task: the largest of its usual time and what
 * its goals ask (see estimateFloors), to the minute, never over an "at most"
 * limit; NEW_TASK_ESTIMATE without history or goal. A goal
 * wins a tie with the usual time, as it says why.
 */
export function suggestEstimate(
	usual: UsualTime | null,
	floors: EstimateFloors
): SuggestedEstimate {
	const candidates: { rule: EstimateRule; minutes: number | null }[] = [
		{ rule: 'daily', minutes: floors.daily },
		{ rule: 'period', minutes: floors.period?.minutes || null },
		{ rule: 'metric', minutes: floors.metric?.minutes ?? null },
		{ rule: 'usual', minutes: usual?.median ?? null },
	]
	const best = candidates.reduce<{ rule: EstimateRule; minutes: number }>(
		(top, candidate) =>
			candidate.minutes !== null && candidate.minutes > top.minutes
				? { rule: candidate.rule, minutes: candidate.minutes }
				: top,
		{ rule: 'new', minutes: 0 }
	)
	const minutes = best.rule === 'new' ? NEW_TASK_ESTIMATE : best.minutes
	const { cap } = floors
	const capped = cap !== null && minutes > cap
	return {
		minutes: cap !== null && capped ? cap : minutes,
		rule: best.rule,
		usual,
		capped,
	}
}

/** The suggested estimate of a task, from its history and its goals. */
export function estimateFor(
	context: PlanContext,
	name: string,
	goals: readonly Goal[],
	spent: number
): { estimate: SuggestedEstimate; floors: EstimateFloors } {
	const history = sameWeekdayBefore(context.notes, context.day)
	const floors = estimateFloors(context, name, goals, spent)
	return {
		estimate: suggestEstimate(usualTime(history, name, context.now), floors),
		floors,
	}
}

/** The goals on the task's lines of the day. */
export function goalsOf(lines: readonly Task[]): Goal[] {
	return lines.flatMap((task) => task.goals)
}
