import type { Goal, MetricGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { aggregate, type AggregationRuleOf } from 'core/model/goals'
import { plural } from 'core/model/plural'
import { clockToInterval } from 'core/model/intervals'
import { formatHoursMinutes, toEpochMinute } from 'core/model/time'
import { addDays, startOfDay } from 'core/notes/dailyNotes'
import { taskGoalTotal, type DayTasks } from 'core/notes/periodGoals'
import { underlined, type RichLine } from 'core/model/richText'
import { periodDaysSoFar, type GoalCard, type PeriodContext } from './goalCards'
import { formatGoalNumber } from './goalEdits'

/** A day counts toward a context when this share of the task's time was in it. */
export const SPEED_CONTEXT_SHARE = 0.8
/** The days before a card's day whose speeds its tooltip compares it with. */
export const SPEED_HISTORY_DAYS = 30

/**
 * Whether the goal has a speed, its result per hour of tracked time: a
 * metric whose results add up. Averaged, latest, lowest and highest metrics
 * are levels or rates already. Not to be confused with a period goal's pace
 * (`periodCards.ts`), where its total stands against an even one.
 */
export function hasSpeed(
	goal: Goal,
	ruleOf: AggregationRuleOf
): goal is MetricGoal {
	return goal.kind === 'metric' && ruleOf(goal.metric, goal.unit) === 'sum'
}

/** The other tasks running alongside, sorted by name; empty when alone. */
export type SpeedContext = string[]

export type ContextMinutes = { context: SpeedContext; minutes: number }

/**
 * The task's minutes of the day split by the exact set of other tasks whose
 * clocks ran at the same time, most minutes first. The task's own clocks,
 * on one line or several, count once; a running clock counts up to `now`.
 */
export function taskContexts(
	tasks: readonly Task[],
	name: string,
	now: Date
): ContextMinutes[] {
	type Boundary = { at: number; delta: 1 | -1; task: string }
	const boundaries: Boundary[] = []
	for (const task of tasks) {
		for (const clock of task.clocks) {
			const interval = clockToInterval(clock, now)
			const start = toEpochMinute(interval.start)
			const end = toEpochMinute(interval.end)
			if (end <= start) continue
			boundaries.push(
				{ at: start, delta: 1, task: task.name },
				{ at: end, delta: -1, task: task.name }
			)
		}
	}
	boundaries.sort((a, b) => a.at - b.at)

	const running = new Map<string, number>()
	const byContext = new Map<string, ContextMinutes>()
	for (let i = 0; i < boundaries.length; i++) {
		const boundary = boundaries[i]!
		const count = (running.get(boundary.task) ?? 0) + boundary.delta
		if (count > 0) running.set(boundary.task, count)
		else running.delete(boundary.task)
		const next = boundaries[i + 1]
		if (!next || next.at === boundary.at || !running.has(name)) continue
		const context = [...running.keys()]
			.filter((other) => other !== name)
			.sort((a, b) => a.localeCompare(b))
		const id = JSON.stringify(context)
		const entry = byContext.get(id) ?? { context, minutes: 0 }
		entry.minutes += next.at - boundary.at
		byContext.set(id, entry)
	}
	return [...byContext.values()].sort((a, b) => b.minutes - a.minutes)
}

/** One day of a goal with a speed: its result over the task's tracked time. */
export type DaySpeed = {
	result: number
	minutes: number
	contexts: ContextMinutes[]
}

/**
 * The metric's result that day over the task's time; null without a result
 * or without tracked time. The result counts whatever period its line names,
 * as a period's total does: a day's and a week's goal share it.
 */
export function daySpeed(
	day: DayTasks,
	taskName: string,
	goal: MetricGoal,
	ruleOf: AggregationRuleOf,
	now: Date
): DaySpeed | null {
	const { achieved } = taskGoalTotal([day], taskName, goal, ruleOf, now)
	if (achieved === null) return null
	const contexts = taskContexts(day.tasks, taskName, now)
	const minutes = contexts.reduce((sum, entry) => sum + entry.minutes, 0)
	if (minutes === 0) return null
	return { result: achieved, minutes, contexts }
}

/** `daySpeed` of each day that has one. */
export function daySpeeds(
	days: DayTasks[],
	taskName: string,
	goal: MetricGoal,
	ruleOf: AggregationRuleOf,
	now: Date
): DaySpeed[] {
	return days.flatMap((day) => daySpeed(day, taskName, goal, ruleOf, now) ?? [])
}

/** A card's speed: its day's, or its period's through the note's day. */
export type CardSpeed = {
	goal: MetricGoal
	/** The days with a result and tracked time; one for a day's goal. */
	days: DaySpeed[]
	perHour: number
}

/** The speed of a card of the note holding `tasks`; null without one. */
export function cardSpeed(
	tasks: Task[],
	card: Pick<GoalCard, 'goal' | 'key'>,
	periods: PeriodContext,
	now: Date
): CardSpeed | null {
	const { goal, key } = card
	if (!hasSpeed(goal, periods.ruleOf)) return null
	const days = daySpeeds(
		periodDaysSoFar(periods, goal.period, tasks),
		key.taskName,
		goal,
		periods.ruleOf,
		now
	)
	const perHour = rangeSpeed(days)
	return perHour === null ? null : { goal, days, perHour }
}

/** `8 km/h`, or `8 km/h · this week` with the period `name` names. */
export function describeCardSpeed(speed: CardSpeed, name: string): string {
	const text = formatSpeed(speed.perHour, speed.goal)
	return speed.goal.period === 'day' ? text : `${text} · ${name}`
}

export function perHour(result: number, minutes: number): number {
	return (result / minutes) * 60
}

/**
 * The speed of the day a result was just recorded on, as its notice shows
 * it, for a period's goal too: the notice tells that day's result.
 */
export function recordedSpeed(
	tasks: Task[],
	taskName: string,
	goal: Goal,
	ruleOf: AggregationRuleOf,
	date: Date,
	now: Date
): string | null {
	if (!hasSpeed(goal, ruleOf)) return null
	const speed = daySpeed({ date, tasks }, taskName, goal, ruleOf, now)
	return speed && formatSpeed(perHour(speed.result, speed.minutes), goal)
}

/** The speed over several days: their results over their time. */
export function rangeSpeed(days: DaySpeed[]): number | null {
	const minutes = days.reduce((sum, day) => sum + day.minutes, 0)
	if (minutes === 0) return null
	return perHour(
		days.reduce((sum, day) => sum + day.result, 0),
		minutes
	)
}

export type ContextSpeed = {
	context: SpeedContext
	perHour: number
	days: number
}

/** The context holding at least 80% of the day's time; null on a mixed day. */
function mainContext(day: DaySpeed): SpeedContext | null {
	const main = day.contexts[0]
	return main && main.minutes >= day.minutes * SPEED_CONTEXT_SHARE
		? main.context
		: null
}

/**
 * The speed per context over the days one context held at least 80% of the
 * task's time; mixed days are left out, so a figure never stands mostly on
 * time spent otherwise. Alone first, then the contexts with most days.
 */
export function contextSpeeds(days: DaySpeed[]): ContextSpeed[] {
	const buckets = new Map<
		string,
		{ context: SpeedContext; result: number; minutes: number; days: number }
	>()
	for (const day of days) {
		const context = mainContext(day)
		if (!context) continue
		const id = JSON.stringify(context)
		const bucket = buckets.get(id) ?? {
			context,
			result: 0,
			minutes: 0,
			days: 0,
		}
		bucket.result += day.result
		bucket.minutes += day.minutes
		bucket.days += 1
		buckets.set(id, bucket)
	}
	return [...buckets.values()]
		.map((bucket) => ({
			context: bucket.context,
			perHour: perHour(bucket.result, bucket.minutes),
			days: bucket.days,
		}))
		.sort(
			(a, b) =>
				Number(b.context.length === 0) - Number(a.context.length === 0) ||
				b.days - a.days
		)
}

export type MixedSpeed = { perHour: number; days: number }

/** The speed over the mixed days `contextSpeeds` leaves out; null without any. */
export function mixedDaysSpeed(days: DaySpeed[]): MixedSpeed | null {
	const mixed = days.filter((day) => mainContext(day) === null)
	const speed = rangeSpeed(mixed)
	return speed === null ? null : { perHour: speed, days: mixed.length }
}

/** The speed of days by how they were spent: per context, then the mixed ones. */
export type SpeedSplit = { contexts: ContextSpeed[]; mixed: MixedSpeed | null }

export function splitSpeeds(days: DaySpeed[]): SpeedSplit {
	return { contexts: contextSpeeds(days), mixed: mixedDaysSpeed(days) }
}

/**
 * The metric's speed split by how the 30 days before `day` were spent, that
 * day left out so it is compared with its past rather than with itself.
 */
export function speedHistory(
	notes: DayTasks[],
	taskName: string,
	goal: MetricGoal,
	ruleOf: AggregationRuleOf,
	day: Date,
	now: Date
): SpeedSplit {
	const end = startOfDay(day)
	const start = addDays(end, -SPEED_HISTORY_DAYS)
	const before = notes.filter((note) => {
		const date = startOfDay(note.date)
		return date >= start && date < end
	})
	return splitSpeeds(daySpeeds(before, taskName, goal, ruleOf, now))
}

/** What a speed counts: the goal's unit, else its metric, as written. */
function speedUnit(goal: MetricGoal): string {
	return goal.unit || goal.metric
}

/** `60 cards/h`, `4.5 pages/h`: whole from 10 up, one decimal below. */
export function formatSpeed(value: number, goal: MetricGoal): string {
	return `${speedNumber(value, goal)} ${speedUnit(goal)}/h`
}

/** `60/h`, beside a result that already shows its unit. */
export function formatShortSpeed(value: number, goal: MetricGoal): string {
	return `${speedNumber(value, goal)}/h`
}

function speedNumber(value: number, goal: MetricGoal): string {
	const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10
	return formatGoalNumber(rounded, goal.decimalComma)
}

/** `"A"`, `"A" and "B"`, `"A", "B" and "C"`. */
function listNames(names: string[]): string {
	const quoted = names.map((name) => `"${name}"`)
	return quoted.length < 2
		? (quoted[0] ?? '')
		: `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`
}

/** `alone`, `alongside Walk dog`, `alongside Podcast and Walk dog`. */
function describeContext(context: SpeedContext): string {
	return context.length === 0 ? 'alone' : `alongside ${listNames(context)}`
}

/** `Today`, or `On 3 Dec` for another day. */
function dayLabel(day: Date, now: Date): string {
	if (startOfDay(day).valueOf() === startOfDay(now).valueOf()) return 'Today'
	const date = day.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
	})
	return `On ${date}`
}

/**
 * One line per figure: `100 cards/h on days you focused on this task alone
 * (12 days)`, `50 cards/h on days you mainly did it alongside Walk dog (4
 * days)`, `40 cards/h on other days (3 days)`.
 */
export function describeSpeedSplit(
	split: SpeedSplit,
	goal: MetricGoal
): string[] {
	const lines = split.contexts.map(({ context, perHour, days }) => {
		const how =
			context.length === 0
				? 'focused on this task alone'
				: `mainly did it alongside ${listNames(context)}`
		return `${formatSpeed(perHour, goal)} on days you ${how} (${plural(days, 'day')})`
	})
	if (split.mixed) {
		lines.push(
			`${formatSpeed(split.mixed.perHour, goal)} on other days (${plural(split.mixed.days, 'day')})`
		)
	}
	return lines
}

/** `60 cards in 1h 00m of tracked time`. */
function describeSource(days: DaySpeed[], goal: MetricGoal): string {
	const result = aggregate(
		'sum',
		days.map((day) => day.result)
	)
	const minutes = days.reduce((sum, day) => sum + day.minutes, 0)
	return `${formatGoalNumber(result, goal.decimalComma)} ${speedUnit(goal)} in ${formatHoursMinutes(minutes)} of tracked time`
}

const textLine = (text: string): RichLine => [{ text }]
const heading = (text: string): RichLine => [underlined(text), { text: ':' }]

/**
 * The speed tooltip of a day's card: the result and the time it came from,
 * the day's time by context, then the speed per context of the days before.
 */
export function describeDaySpeed(
	goal: MetricGoal,
	speed: DaySpeed,
	history: SpeedSplit,
	day: Date,
	now: Date
): RichLine[] {
	const past = describeSpeedSplit(history, goal)
	return [
		textLine(describeSource([speed], goal)),
		heading(dayLabel(day, now)),
		...speed.contexts.map(({ minutes, context }) =>
			textLine(`${formatHoursMinutes(minutes)} ${describeContext(context)}`)
		),
		...(past.length
			? [heading(`Last ${SPEED_HISTORY_DAYS} days`), ...past.map(textLine)]
			: []),
	]
}

/**
 * The speed tooltip of a period's card: the results and the time they came
 * from, over how many days, then the speed by how those days were spent;
 * a split of a single figure would repeat the card's own.
 */
export function describePeriodSpeed({ goal, days }: CardSpeed): RichLine[] {
	const split = describeSpeedSplit(splitSpeeds(days), goal)
	return [
		textLine(`${describeSource(days, goal)} (${plural(days.length, 'day')})`),
		...(split.length > 1 ? split.map(textLine) : []),
	]
}
