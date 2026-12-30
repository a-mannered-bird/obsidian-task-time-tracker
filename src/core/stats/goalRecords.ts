import { allGoalsStatus, countedInAllGoals } from 'core/goals/allGoals'
import {
	goalLabel,
	tagGoalKey,
	tagTimeGoal,
	type GoalCard,
	type GoalDayStatus,
} from 'core/goals/goalCards'
import {
	goalKey,
	goalKeyId,
	keyPeriod,
	type GoalKey,
} from 'core/goals/goalEdits'
import {
	judgePeriods,
	tagPeriodReading,
	taskPeriodReading,
} from 'core/goals/periodVerdicts'
import { GOAL_PERIODS, type AggregationRuleOf } from 'core/model/goals'
import type { Goal } from 'core/model/types/goals'
import { addDays, startOfDay } from 'core/notes/dailyNotes'
import { tagGoalTotal, taskGoalTotal } from 'core/notes/periodGoals'
import { periodOf, type PeriodSpan, type WeekStart } from 'core/notes/periods'
import type { DayFacts } from './dayFacts'
import type { GoalSubject } from './subjects'

/** One day of a goal, or one of its weeks, months or years, with its verdict. */
export type JudgedSpan = PeriodSpan & {
	achieved: number | null
	target: number | null
	status: GoalDayStatus
}

/** A goal set in the notes, and what it says on each day it was set. */
export type GoalRecord = {
	key: GoalKey
	id: string
	/** The tag of a tag goal, null for a task's. */
	tag: string | null
	/** Its latest line: kind, unit and direction. */
	goal: Goal
	/** The days holding a line of it, oldest first. */
	setOn: Date[]
	/** Its days or periods, oldest first. */
	spans: () => JudgedSpan[]
	/**
	 * What was recorded each day, whatever the period judging it and with or
	 * without a target: minutes, the metric's value, or `yes` as 1.
	 */
	results: () => { date: Date; value: number }[]
}

export type GoalRules = {
	now: Date
	weekStart: WeekStart
	ruleOf: AggregationRuleOf
	/** Goals left out of perfect days. */
	leftOut: GoalKey[]
}

function cardStatus(card: GoalCard, dayOver: boolean): GoalDayStatus {
	if (card.target === null) return 'none'
	if (card.state === 'done') return 'met'
	if (card.state === 'over') return 'missed'
	return dayOver ? 'missed' : 'pending'
}

type Entry = {
	key: GoalKey
	tag: string | null
	goal: Goal
	setOn: Date[]
	cards: { facts: DayFacts; card: GoalCard }[]
}

/**
 * Every goal of the days given (oldest first), from one pass over them; its
 * days or periods are only judged when asked for.
 */
export function goalRecords(
	days: DayFacts[],
	rules: GoalRules
): Map<string, GoalRecord> {
	const entries = new Map<string, Entry>()
	const seen = (
		key: GoalKey,
		tag: string | null,
		goal: Goal,
		date: Date
	): Entry => {
		const id = goalKeyId(key)
		const entry = entries.get(id) ?? { key, tag, goal, setOn: [], cards: [] }
		entry.goal = goal
		if (entry.setOn[entry.setOn.length - 1] !== date) entry.setOn.push(date)
		entries.set(id, entry)
		return entry
	}
	const byTask = new Map<string, DayFacts[]>()
	const byTag = new Map<string, DayFacts[]>()
	const add = (index: Map<string, DayFacts[]>, key: string, day: DayFacts) => {
		const known = index.get(key)
		if (known) known.push(day)
		else index.set(key, [day])
	}
	for (const facts of days) {
		const { log } = facts
		for (const card of facts.goals) {
			seen(card.key, card.tag, card.goal, log.date).cards.push({ facts, card })
		}
		for (const task of log.tasks) {
			for (const goal of task.goals) {
				if (goal.period !== 'day')
					seen(goalKey(task.name, goal), null, goal, log.date)
			}
		}
		for (const goal of log.tagGoals) {
			if (goal.period !== 'day')
				seen(
					tagGoalKey(goal.tag, goal.period),
					goal.tag,
					tagTimeGoal(goal),
					log.date
				)
		}
		for (const { name } of facts.tasks) add(byTask, name, facts)
		const tags = [...log.tasks, ...log.tagGoals].flatMap((entry) =>
			'tags' in entry ? entry.tags : [entry.tag]
		)
		for (const tag of new Set(tags)) add(byTag, tag, facts)
	}

	return new Map(
		[...entries].map(([id, { key, tag, goal, setOn, cards }]) => {
			const notes = () =>
				(tag === null ? byTask.get(key.taskName) : byTag.get(tag)) ?? []
			return [
				id,
				{
					key,
					id,
					tag,
					goal,
					setOn,
					spans: once(() =>
						goal.period === 'day'
							? cards.map(({ facts, card }) => daySpan(facts, card))
							: judgedPeriods(notes(), key, tag, rules)
					),
					results: once(() =>
						dayResults(notes(), key.taskName, tag, goal, rules)
					),
				},
			]
		})
	)
}

function once<T>(compute: () => T): () => T {
	let value: { is: T } | null = null
	return () => (value ??= { is: compute() }).is
}

function daySpan({ log, dayOver }: DayFacts, card: GoalCard): JudgedSpan {
	const day = startOfDay(log.date)
	return {
		start: day,
		end: day,
		achieved: card.achieved,
		target: card.target,
		status: cardStatus(card, dayOver),
	}
}

function judgedPeriods(
	notes: DayFacts[],
	key: GoalKey,
	tag: string | null,
	{ now, weekStart, ruleOf }: GoalRules
): JudgedSpan[] {
	const period = keyPeriod(key)
	if (period === 'day') return []
	const reading =
		tag === null
			? taskPeriodReading(key, ruleOf, now)
			: tagPeriodReading(tag, period, now)
	return judgePeriods(
		notes.map(({ log }) => log),
		period,
		weekStart,
		now,
		reading
	).map(({ span, achieved, target, verdict }) => ({
		...span,
		achieved,
		target: target?.target ?? null,
		status: verdict === 'unjudged' ? 'none' : verdict,
	}))
}

function dayResults(
	notes: DayFacts[],
	taskName: string,
	tag: string | null,
	goal: Goal,
	{ now, ruleOf }: GoalRules
): { date: Date; value: number }[] {
	return notes.flatMap(({ log }) => {
		const { achieved, daysCounted } =
			tag === null
				? taskGoalTotal([log], taskName, goal, ruleOf, now)
				: tagGoalTotal([log], tag, now)
		return achieved === null || daysCounted === 0
			? []
			: [{ date: startOfDay(log.date), value: achieved }]
	})
}

/**
 * The goal a block means: of those of the task or tag with the metric, the
 * period written or else the shortest one, then the one set last (a metric
 * may have changed unit).
 */
export function findRecord(
	records: Iterable<GoalRecord>,
	subject: GoalSubject
): GoalRecord | null {
	const rank = ({ key }: GoalRecord) => GOAL_PERIODS.indexOf(keyPeriod(key))
	const last = ({ setOn }: GoalRecord) =>
		setOn[setOn.length - 1]?.valueOf() ?? 0
	const found = [...records].filter(
		({ key, goal, tag }) =>
			(tag ?? key.taskName) === subject.owner &&
			(goal.kind === 'time' ? null : goalLabel(goal)) === subject.metric &&
			(subject.period === null || keyPeriod(key) === subject.period)
	)
	return found.sort((a, b) => rank(a) - rank(b) || last(b) - last(a))[0] ?? null
}

/** The days with goals, met when all of theirs were, those left out apart. */
export function perfectDays(
	days: DayFacts[],
	leftOut: GoalKey[]
): JudgedSpan[] {
	return days.flatMap(({ log, goals, dayOver }) => {
		const status = allGoalsStatus(countedInAllGoals(goals, leftOut), dayOver)
		const day = startOfDay(log.date)
		return status === 'none'
			? []
			: [{ start: day, end: day, achieved: null, target: 1, status }]
	})
}

/**
 * The streak as each span leaves it, by the span's first day. A span still
 * pending or without a target changes nothing. One missing in between ends
 * the streak unless `skipMissing`.
 */
export function streaksBySpan(
	spans: JudgedSpan[],
	skipMissing: boolean
): Map<number, number> {
	const streaks = new Map<number, number>()
	let run = 0
	let expected: number | null = null
	for (const { start, end, status } of spans) {
		if (!skipMissing && expected !== null && start.valueOf() !== expected)
			run = 0
		if (status === 'met') run++
		if (status === 'missed') run = 0
		streaks.set(start.valueOf(), run)
		expected = addDays(end, 1).valueOf()
	}
	return streaks
}

/** The whole periods the goals set on the range's days are judged over. */
export function judgedRange(
	range: PeriodSpan,
	goals: Iterable<Goal>,
	weekStart: WeekStart
): PeriodSpan {
	const periods = new Set([...goals].map((goal) => goal.period))
	const longest = [...GOAL_PERIODS].reverse().find((p) => periods.has(p))
	return longest === undefined
		? range
		: {
				start: periodOf(range.start, longest, weekStart).start,
				end: periodOf(range.end, longest, weekStart).end,
			}
}
