import type { Goal, GoalPeriod } from 'core/model/types/goals'
import type { AggregationRuleOf } from 'core/model/goals'
import { startOfDay } from 'core/notes/dailyNotes'
import { periodOf, type PeriodSpan, type WeekStart } from 'core/notes/periods'
import {
	tagGoalTotal,
	tagPeriodTarget,
	taskGoalTotal,
	taskPeriodTarget,
	type PeriodDay,
	type PeriodTarget,
	type PeriodTotal,
} from 'core/notes/periodGoals'
import { tagTimeGoal } from './goalCards'
import { findGoal, type GoalKey } from './goalEdits'

/** How a period goal is read from the notes. */
export type PeriodReading = {
	/** One of the goal's lines in the note, telling its kind and metric. */
	line: (note: PeriodDay) => Goal | null
	total: (days: PeriodDay[], line: Goal) => PeriodTotal
	target: (days: PeriodDay[], line: Goal) => PeriodTarget | null
}

export function taskPeriodReading(
	key: GoalKey,
	ruleOf: AggregationRuleOf,
	now: Date
): PeriodReading {
	return {
		total: (days, line) => taskGoalTotal(days, key.taskName, line, ruleOf, now),
		target: (days, line) => taskPeriodTarget(days, key.taskName, line),
		line: (note) =>
			note.tasks.map((task) => findGoal(task, key)).find(Boolean) ?? null,
	}
}

export function tagPeriodReading(
	tag: string,
	period: GoalPeriod,
	now: Date
): PeriodReading {
	return {
		total: (days) => tagGoalTotal(days, tag, now),
		target: (days) => tagPeriodTarget(days, tag, period),
		line: (note) => {
			const goal = note.tagGoals.find(
				(g) => g.tag === tag && g.period === period
			)
			return goal ? tagTimeGoal(goal) : null
		},
	}
}

/**
 * `pending`: still running and not decided yet; `unjudged`: its latest line
 * has no target.
 */
export type PeriodVerdict = 'met' | 'missed' | 'pending' | 'unjudged'

export type JudgedPeriod = {
	span: PeriodSpan
	achieved: number | null
	target: PeriodTarget | null
	verdict: PeriodVerdict
}

/**
 * Each period holding a line of the goal, oldest first, judged whole against
 * its latest target. A period not over on `today` is met once reached and
 * missed once over a limit, pending until then.
 */
export function judgePeriods(
	notes: PeriodDay[],
	period: Exclude<GoalPeriod, 'day'>,
	weekStart: WeekStart,
	today: Date,
	reading: PeriodReading
): JudgedPeriod[] {
	const bySpan = new Map<number, { span: PeriodSpan; notes: PeriodDay[] }>()
	for (const note of notes) {
		const span = periodOf(note.date, period, weekStart)
		const entry = bySpan.get(span.start.valueOf()) ?? { span, notes: [] }
		entry.notes.push(note)
		bySpan.set(span.start.valueOf(), entry)
	}
	return [...bySpan.values()]
		.sort((a, b) => a.span.start.valueOf() - b.span.start.valueOf())
		.flatMap(({ span, notes: inSpan }) => {
			const line = inSpan.map(reading.line).find(Boolean)
			if (!line) return []
			const { achieved } = reading.total(inSpan, line)
			const target = reading.target(inSpan, line)
			const running = span.end >= startOfDay(today)
			return [
				{
					span,
					achieved,
					target,
					verdict: verdictOf(achieved, target, running),
				},
			]
		})
}

function verdictOf(
	achieved: number | null,
	target: PeriodTarget | null,
	running: boolean
): PeriodVerdict {
	if (!target) return 'unjudged'
	const reached = target.atMost
		? (achieved ?? 0) <= target.target
		: achieved !== null && achieved >= target.target
	if (!running) return reached ? 'met' : 'missed'
	if (target.atMost) return reached ? 'pending' : 'missed'
	return reached ? 'met' : 'pending'
}
