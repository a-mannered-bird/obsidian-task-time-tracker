import type { Goal, MetricGoal, TimeGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { taskGoalTotal, type DayTasks } from 'core/notes/periodGoals'
import { daysThrough, periodOf } from 'core/notes/periods'
import { hasSpeed } from 'core/goals/goalSpeed'
import type { PeriodContext } from 'core/goals/goalCards'
import { sameWeekdayBefore } from './capacity'
import { usualTime, usualWeekdays, weekdaySpeed, type UsualTime } from './usual'

/** What the plan learns from besides the note: earlier notes, period notes. */
export type PlanContext = {
	day: Date
	now: Date
	/** Earlier notes of every weekday, enough to hold the latest few of each. */
	notes: DayTasks[]
	/** The notes of the periods holding the day, for period goals. */
	periods: PeriodContext
}

/** An estimate for new tasks, without history or goal to go by. */
export const NEW_TASK_ESTIMATE = 30

/** What a weekly, monthly or yearly time goal asks of the day. */
export type PeriodShare = {
	goal: TimeGoal
	/** Minutes of the period before the day. */
	done: number
	/** The day and the days after it in the period the task is usual on. */
	daysLeft: number
	/** What is left of the target over daysLeft. */
	minutes: number
}

/**
 * The day's share of a period time goal: what is left of its target over
 * the days left in the period, the day included, counting only the weekdays
 * the task is usual on (at least one day). A goal already met asks nothing.
 */
export function periodShare(
	context: PlanContext,
	name: string,
	goal: TimeGoal
): PeriodShare {
	const { day, now, periods } = context
	const span = periodOf(day, goal.period, periods.weekStart)
	const earlier = daysThrough(periods.notes, span, day).filter(
		(note) => note.date.valueOf() < day.valueOf()
	)
	const done =
		taskGoalTotal(earlier, name, goal, periods.ruleOf, now).achieved ?? 0
	const usual = usualWeekdays(context.notes, name, day, now)
	let daysLeft = 0
	for (
		const date = new Date(day);
		date.valueOf() <= span.end.valueOf();
		date.setDate(date.getDate() + 1)
	) {
		if (usual.has(date.getDay())) daysLeft++
	}
	daysLeft = Math.max(1, daysLeft)
	return {
		goal,
		done,
		daysLeft,
		minutes: Math.max(0, Math.ceil((goal.minutes - done) / daysLeft)),
	}
}

/** The time a metric goal of the day needs at the task's usual speed. */
export type MetricNeed = {
	goal: MetricGoal
	/** What is left of the target. */
	left: number
	/** Results per hour on the same weekday. */
	speed: number
	/** The task's time so far plus what is left at that speed. */
	minutes: number
}

/**
 * What a daily metric goal (whose results add up, with a target to reach)
 * needs of the task's time; null without a speed on that weekday or once
 * reached.
 */
export function metricNeed(
	context: PlanContext,
	name: string,
	goal: MetricGoal,
	spent: number
): MetricNeed | null {
	if (goal.target === null || goal.atMost) return null
	const left = goal.target - (goal.achieved ?? 0)
	if (left <= 0) return null
	const history = sameWeekdayBefore(context.notes, context.day)
	const speed = weekdaySpeed(
		history,
		name,
		goal,
		context.periods.ruleOf,
		context.now
	)
	if (speed === null || speed <= 0) return null
	return { goal, left, speed, minutes: spent + (left / speed) * 60 }
}

/** What the goals of a task ask of its estimate. */
export type EstimateFloors = {
	/** The highest "at least" daily time target. */
	daily: number | null
	/** The largest share of a period time goal. */
	period: PeriodShare | null
	/** The longest time a daily metric goal needs. */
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
		goal.period === 'day' && hasSpeed(goal, context.periods.ruleOf)
			? (metricNeed(context, name, goal, spent) ?? [])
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

/** Which of the rules set a suggested estimate. */
export type EstimateRule = 'daily' | 'period' | 'metric' | 'usual' | 'new'

export type SuggestedEstimate = {
	minutes: number
	rule: EstimateRule
	usual: UsualTime | null
	/** The "at most" limit lowered it. */
	capped: boolean
}

/**
 * The estimate offered for a task: the largest of its usual time and what
 * its goals ask (see estimateFloors), rounded up to 5 minutes, never over
 * an "at most" limit; NEW_TASK_ESTIMATE without history or goal. A goal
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
	const minutes =
		best.rule === 'new' ? NEW_TASK_ESTIMATE : Math.ceil(best.minutes / 5) * 5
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
