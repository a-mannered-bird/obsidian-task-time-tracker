import type { Goal, GoalPeriod } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { GOAL_PERIODS, targetOnly } from 'core/model/goals'
import {
	taskGoalTotal,
	taskPeriodTarget,
	type DayTasks,
} from 'core/notes/periodGoals'
import { daysThrough, periodOf, spanDays } from 'core/notes/periods'
import { WEEKDAY_HISTORY, sameWeekdayBefore } from './capacity'
import {
	estimateFor,
	goalsOf,
	periodShare,
	type PeriodShare,
	type SuggestedEstimate,
} from './estimates'
import { plannedBefore } from './daysBetween'
import type { IgnoredFor } from './ignored'
import type { PlanContext } from './planContext'
import { planTasks, type PlanTask } from './planTasks'
import { isUsual, trackedCount } from './usual'

/**
 * Why a task is suggested:
 * - `left`: not done on the day before, with some of its estimate left;
 * - `note`: in the note, without an estimate;
 * - `period`: not in the note, its weekly, monthly or yearly goal behind;
 * - `usual`: not in the note, usual on this weekday.
 */
export type SuggestionSource =
	| { kind: 'left'; day: Date; estimate: number }
	| { kind: 'note'; reached: boolean }
	| { kind: 'period'; goal: Goal; share: PeriodShare | null }
	| { kind: 'usual' }

export type Suggestion = {
	name: string
	source: SuggestionSource
	estimate: SuggestedEstimate
	ignored: IgnoredFor | null
	/** The tags and goals of its latest line, for a task not in the note. */
	tags: string[]
	goals: Goal[]
}

/** A goal that asks for something: a minimum, or a yes to reach. */
export function hasTarget(goal: Goal): boolean {
	switch (goal.kind) {
		case 'time':
			return !goal.atMost
		case 'metric':
			return goal.target !== null && !goal.atMost
		case 'check':
			return goal.target === true
	}
}

/** Whether every daily goal with a target is met; false without any. */
function dailyGoalsReached(goals: readonly Goal[], spent: number): boolean {
	const daily = goals.filter((goal) => goal.period === 'day' && hasTarget(goal))
	return (
		daily.length > 0 &&
		daily.every((goal) => {
			switch (goal.kind) {
				case 'time':
					return spent >= goal.minutes
				case 'metric':
					return (
						goal.target !== null &&
						goal.achieved !== null &&
						goal.achieved >= goal.target
					)
				case 'check':
					return goal.achieved === true
			}
		})
	)
}

/**
 * How early a task of the note comes: its shortest goal period with a
 * target first (day, week, month, year, none), a time goal before another
 * kind in that period.
 */
function goalRank(goals: readonly Goal[]): [number, number] {
	const targeted = goals.filter(hasTarget)
	const period = Math.min(
		...targeted.map((goal) => GOAL_PERIODS.indexOf(goal.period)),
		GOAL_PERIODS.length
	)
	const time = targeted.some(
		(goal) =>
			goal.kind === 'time' && GOAL_PERIODS.indexOf(goal.period) === period
	)
	return [period, time ? 0 : 1]
}

function noteSuggestions(
	context: PlanContext,
	tasks: readonly Task[],
	rows: readonly PlanTask[]
): Omit<Suggestion, 'ignored'>[] {
	const ranked = rows
		.filter((row) => row.estimate === null && !row.done)
		.map((row, index) => {
			const goals = goalsOf(tasks.filter((task) => task.name === row.name))
			const reached = dailyGoalsReached(goals, row.spent)
			const { estimate } = estimateFor(context, row.name, goals, row.spent)
			const suggestion: Omit<Suggestion, 'ignored'> = {
				name: row.name,
				source: { kind: 'note', reached },
				estimate: reached
					? {
							...estimate,
							minutes: Math.max(1, Math.ceil(row.spent)),
							rule: 'usual',
						}
					: estimate,
				tags: [],
				goals: [],
			}
			return { suggestion, rank: [Number(reached), ...goalRank(goals), index] }
		})
	return ranked
		.sort((a, b) => compareRanks(a.rank, b.rank))
		.map(({ suggestion }) => suggestion)
}

function compareRanks(a: number[], b: number[]): number {
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return a[i]! - b[i]!
	}
	return 0
}

/**
 * The tasks of the day before that are unticked with some of their estimate
 * left, offered at what is left, in that note's order.
 */
function leftSuggestions(
	{ now }: PlanContext,
	before: DayTasks,
	planned: ReadonlySet<string>,
	inNote: ReadonlySet<string>
): Omit<Suggestion, 'ignored'>[] {
	return planTasks(before.tasks, now).flatMap((row) => {
		if (row.remaining <= 0 || row.estimate === null || planned.has(row.name))
			return []
		const lines = before.tasks.filter((task) => task.name === row.name)
		const fresh = !inNote.has(row.name)
		return {
			name: row.name,
			source: { kind: 'left', day: before.date, estimate: row.estimate },
			estimate: {
				minutes: row.remaining,
				rule: 'left',
				usual: null,
				capped: false,
			},
			tags: fresh ? (lines[0]?.tags ?? []) : [],
			goals: fresh ? goalsOf(lines) : [],
		}
	})
}

/** The task's latest line among the notes, latest first. */
function latestLine(notes: readonly DayTasks[], name: string): Task | null {
	for (const note of notes) {
		const line = note.tasks.find((task) => task.name === name)
		if (line) return line
	}
	return null
}

/**
 * Tasks not in the note whose weekly, monthly or yearly goal is behind an
 * even pace through the day, what the days in between are planned to add
 * counting as done, the shortest period first.
 */
function periodSuggestions(
	context: PlanContext,
	skip: ReadonlySet<string>
): Omit<Suggestion, 'ignored'>[] {
	const { day, now, periods } = context
	const found = new Map<string, Omit<Suggestion, 'ignored'>>()
	const longer: GoalPeriod[] = ['week', 'month', 'year']
	for (const period of longer) {
		const span = periodOf(day, period, periods.weekStart)
		const earlier = daysThrough(periods.notes, span, day)
			.filter((note) => note.date.valueOf() < day.valueOf())
			.sort((a, b) => b.date.valueOf() - a.date.valueOf())
		const pace = spanDays({ start: span.start, end: day }) / spanDays(span)
		for (const note of earlier) {
			for (const task of note.tasks) {
				if (skip.has(task.name) || found.has(task.name)) continue
				const goal = task.goals.find(
					(line) => line.period === period && hasTarget(line)
				)
				if (!goal) continue
				const target = taskPeriodTarget(earlier, task.name, goal)
				const total = taskGoalTotal(
					earlier,
					task.name,
					goal,
					periods.ruleOf,
					now
				)
				if (!target) continue
				const reached =
					(total.achieved ?? 0) + plannedBefore(context, task.name, goal)
				if (reached >= target.target * pace) continue
				const latest = latestLine(earlier, task.name)!
				const { estimate } = estimateFor(
					context,
					task.name,
					latest.goals.map(targetOnly),
					0
				)
				found.set(task.name, {
					name: task.name,
					source: {
						kind: 'period',
						goal,
						share:
							goal.kind === 'time'
								? periodShare(context, task.name, goal)
								: null,
					},
					estimate,
					tags: latest.tags,
					goals: latest.goals,
				})
			}
		}
	}
	return [...found.values()]
}

/**
 * Tasks not in the note usual on its weekday (see isUsual), the most often
 * tracked first, then the latest.
 */
function usualSuggestions(
	context: PlanContext,
	skip: ReadonlySet<string>
): Omit<Suggestion, 'ignored'>[] {
	const history = sameWeekdayBefore(context.notes, context.day)
	const names = [
		...new Set(
			history
				.slice(0, WEEKDAY_HISTORY)
				.flatMap((note) => note.tasks.map((task) => task.name))
		),
	].filter((name) => !skip.has(name))
	return names
		.map((name) => ({ name, count: trackedCount(history, name, context.now) }))
		.filter(({ count }) => isUsual(count))
		.sort((a, b) => b.count.tracked - a.count.tracked)
		.map(({ name }) => {
			const latest = latestLine(history, name)!
			const { estimate } = estimateFor(
				context,
				name,
				latest.goals.map(targetOnly),
				0
			)
			return {
				name,
				source: { kind: 'usual' },
				estimate,
				tags: latest.tags,
				goals: latest.goals,
			}
		})
}

/**
 * What the plan suggests for the day, in order: what is left of the day
 * before (`before`, for a day that has not begun), then the note's tasks without an
 * estimate (see goalRank, those whose daily goals are reached last), then
 * tasks behind on a period goal, then tasks usual on the weekday. A task
 * with an estimate, or ticked, is planned already. `ignored` names the
 * suggestions the user set aside; they stay, marked.
 */
export function planSuggestions(
	context: PlanContext,
	tasks: readonly Task[],
	rows: readonly PlanTask[],
	ignored: ReadonlyMap<string, IgnoredFor>,
	before: DayTasks | null = null
): Suggestion[] {
	const inNote = new Set(tasks.map((task) => task.name))
	const planned = new Set(
		rows
			.filter((row) => row.estimate !== null || row.done)
			.map(({ name }) => name)
	)
	const left = before ? leftSuggestions(context, before, planned, inNote) : []
	const taken = new Set([...inNote, ...left.map(({ name }) => name)])
	const fromNote = noteSuggestions(context, tasks, rows).filter(
		({ name }) => !left.some((other) => other.name === name)
	)
	const behind = periodSuggestions(context, taken)
	for (const { name } of behind) taken.add(name)
	const usual = usualSuggestions(context, taken)
	return [...left, ...fromNote, ...behind, ...usual].map((suggestion) => ({
		...suggestion,
		ignored: ignored.get(suggestion.name) ?? null,
	}))
}
