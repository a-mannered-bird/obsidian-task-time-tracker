import { median } from 'core/model/aggregate'
import { aggregate, goalUnit, isLimit } from 'core/model/goals'
import { getMinutesBetween } from 'core/model/time'
import type { Goal } from 'core/model/types/goals'
import { addDays, startOfDay } from 'core/notes/dailyNotes'
import type { DailyLog } from 'core/notes/dailyLogs'
import type { PeriodSpan } from 'core/notes/periods'
import {
	daySpeeds,
	describeSpeedSplit,
	hasSpeed,
	SPEED_CONTEXT_SHARE,
	splitSpeeds,
} from 'core/goals/goalSpeed'
import {
	dayFacts,
	dayLengthMinutes,
	subjectMinutes,
	subjectTasks,
	unloggedMinutes,
	type DayFacts,
	type When,
} from './dayFacts'
import {
	findRecord,
	goalRecords,
	perfectDays,
	streaksBySpan,
	type GoalRecord,
	type GoalRules,
	type JudgedSpan,
} from './goalRecords'
import { MEASURE_INFO, type MeasureId, type Show } from './measures'
import type { GoalSubject, Subject } from './subjects'
import { DURATION, type Unit } from './units'

/** What the settings and the clock change in the statistics. */
export type StatsRules = GoalRules & {
	skipMissing: boolean
	/** The latest note whose day began, which ends the days before it. */
	latestNote: Date | null
	/** The "days" of averages: every day, or those with something logged. */
	skipEmptyDays: boolean
}

/** One thing measured on one subject. */
export type Reading = {
	measure: MeasureId
	subject: Subject
	when: When | null
	show: Show | null
}

/** A figure; `outOf` for a count of some: 5 days met out of 7. */
export type Value = { value: number | null; outOf?: number }

const NONE: Value = { value: null }

/**
 * Reads figures from the notes of a stretch of time. Each day is worked out
 * once, whatever the number of figures asked (see dayFacts), and so is each
 * goal.
 */
export class StatsReader {
	private readonly days: DayFacts[]
	private readonly byDay = new Map<number, DayFacts>()
	private records: Map<string, GoalRecord> | null = null
	private perfect: JudgedSpan[] | null = null
	private tags: Map<string, string[]> | null = null
	private readonly streaks = new Map<JudgedSpan[], Map<number, number>>()

	constructor(
		logs: DailyLog[],
		private readonly rules: StatsRules
	) {
		this.days = logs
			.map((log) => dayFacts(log, rules.now))
			.sort((a, b) => a.log.date.valueOf() - b.log.date.valueOf())
		for (const facts of this.days)
			this.byDay.set(startOfDay(facts.log.date).valueOf(), facts)
	}

	/** The day's facts, or null without a note. */
	day(date: Date): DayFacts | null {
		return this.byDay.get(startOfDay(date).valueOf()) ?? null
	}

	/** The facts of the span's days that have a note, oldest first. */
	daysIn({ start, end }: PeriodSpan): DayFacts[] {
		return this.days.filter(({ log }) => log.date >= start && log.date <= end)
	}

	/** The task's tags on the last day it appears, from its first line there. */
	latestTags(name: string): string[] {
		this.tags ??= new Map(
			this.days.flatMap(({ log }) =>
				[...log.tasks].reverse().map((task) => [task.name, task.tags])
			)
		)
		return this.tags.get(name) ?? []
	}

	goals(): Map<string, GoalRecord> {
		return (this.records ??= goalRecords(this.days, this.rules))
	}

	goal(subject: GoalSubject): GoalRecord | null {
		return findRecord(this.goals().values(), subject)
	}

	/** What the figure counts; null for a goal the notes do not have. */
	unit({
		measure,
		subject,
	}: Pick<Reading, 'measure' | 'subject'>): Unit | null {
		switch (measure) {
			case 'time':
			case 'estimate':
			case 'unlogged':
			case 'off time':
			case 'day length':
				return DURATION
			case 'day start':
			case 'day end':
				return { kind: 'clock' }
			case 'accuracy':
			case 'progress':
			case 'share':
			case 'overlap':
				return { kind: 'percent' }
			case 'active days':
				return { kind: 'count', noun: 'day' }
			case 'met':
			case 'streak': {
				if (subject.kind === 'perfect-days')
					return { kind: 'count', noun: 'day' }
				const goal = subject.kind === 'goal' ? this.goal(subject)?.goal : null
				return goal ? { kind: 'count', noun: goal.period } : null
			}
			case 'result':
			case 'target':
			case 'speed': {
				const goal = subject.kind === 'goal' ? this.goal(subject)?.goal : null
				if (!goal) return null
				return measure === 'speed' ? speedUnit(goal) : resultUnit(goal)
			}
		}
	}

	/**
	 * The figure over the days of `span`, a step of `range` or the whole of
	 * it. Days to come count for nothing.
	 */
	read(reading: Reading, span: PeriodSpan, range = span): Value {
		const today = startOfDay(this.rules.now)
		if (span.start > today) return NONE
		const upToNow = ({ start, end }: PeriodSpan) => ({
			start,
			end: end > today ? today : end,
		})
		const past = upToNow(span)
		const { measure, show } = reading
		const { natural } = MEASURE_INFO[measure]
		const shown = show ?? natural
		if (MEASURE_INFO[measure].on === 'goal')
			return this.readGoal(reading, past, upToNow(range))
		if (shown === null) return this.ratio(reading, past)
		if (measure === 'active days') {
			const active = this.daysIn(past).filter(
				(facts) => subjectMinutes(facts, reading.subject, reading.when) > 0
			)
			return { value: active.length }
		}
		if (measure === 'accuracy') {
			return summarize(
				shown,
				this.daysIn(past).map((facts) => accuracy([facts], reading.subject))
			)
		}
		return summarize(shown, this.perDay(reading, past))
	}

	/** The day-by-day values behind a figure on time; null for none that day. */
	private perDay({ measure, subject, when }: Reading, span: PeriodSpan) {
		const { rules } = this
		const values: (number | null)[] = []
		for (let date = span.start; date <= span.end; date = addDays(date, 1)) {
			const facts = this.day(date)
			if (rules.skipEmptyDays && !facts?.covered) continue
			values.push(this.dayValue(measure, subject, when, facts, date))
		}
		return values
	}

	private dayValue(
		measure: MeasureId,
		subject: Subject,
		when: When | null,
		facts: DayFacts | null,
		date: Date
	): number | null {
		const { latestNote, now } = this.rules
		// No clock is no time; anything else without a note is unknown.
		if (!facts) return measure === 'time' ? 0 : null
		switch (measure) {
			case 'time':
				return subjectMinutes(facts, subject, when)
			case 'estimate':
				return estimated(facts, subject)
			case 'unlogged':
				return unloggedMinutes(facts, latestNote, now)
			case 'day length':
				return dayLengthMinutes(facts, latestNote, now)
			case 'day start':
				return facts.dayStart
			case 'day end':
				return facts.dayEnd
			case 'off time': {
				const before = this.day(addDays(date, -1))?.log.dayEnd ?? null
				const { dayStart } = facts.log
				return before && dayStart ? getMinutesBetween(before, dayStart) : null
			}
			default:
				return null
		}
	}

	/** Measures that are one total over another. */
	private ratio({ measure, subject }: Reading, span: PeriodSpan): Value {
		const days = this.daysIn(span)
		if (measure === 'accuracy') return { value: accuracy(days, subject) }
		const minutes = (of: Subject, when: When | null) =>
			days.reduce((sum, facts) => sum + subjectMinutes(facts, of, when), 0)
		const own = minutes(subject, null)
		if (measure === 'overlap')
			return { value: percent(minutes(subject, { kind: 'shared' }), own) }
		return { value: percent(own, minutes({ kind: 'all' }, null)) }
	}

	private readGoal(
		{ measure, subject, when, show }: Reading,
		span: PeriodSpan,
		range: PeriodSpan
	): Value {
		if (subject.kind === 'perfect-days') {
			this.perfect ??= perfectDays(this.days, this.rules.leftOut)
			return this.judged(measure, show, this.perfect, span, range)
		}
		const record = subject.kind === 'goal' ? this.goal(subject) : null
		if (!record) return NONE
		const { goal } = record
		if (measure === 'result') {
			const results = record
				.results()
				.filter(({ date }) => date >= span.start && date <= span.end)
				.map(({ value }) => value)
			return show === null
				? { value: aggregate(this.ruleOf(goal), results) }
				: summarize(show, results)
		}
		if (measure === 'speed') return this.speed(record, when, show, span)
		const spans = record.spans()
		if (measure === 'met' || measure === 'streak')
			return this.judged(measure, show, spans, span, range)

		const targeted = spansOf(spans, span, range).filter(
			({ target }) => target !== null
		)
		const targets = targeted.flatMap(({ target }) => target ?? [])
		const rule = this.ruleOf(goal)
		if (measure === 'target') return { value: aggregate(rule, targets) }
		if (goal.kind === 'check' && goal.period === 'day') {
			const met = targeted.filter(({ status }) => status === 'met').length
			return show === null
				? { value: percent(met, targeted.length) }
				: summarize(
						show,
						targeted.map(({ status }) => (status === 'met' ? 100 : 0))
					)
		}
		if (show !== null) {
			return summarize(
				show,
				targeted.map(({ achieved, target }) => percent(achieved, target))
			)
		}
		const achieved = targeted.flatMap((entry) => entry.achieved ?? [])
		return {
			value: percent(aggregate(rule, achieved), aggregate(rule, targets)),
		}
	}

	/**
	 * A goal's speed over the span by how its days were spent, one line each;
	 * empty when they were all spent one way, which the speed itself says.
	 */
	speedSplit(subject: GoalSubject, span: PeriodSpan): string[] {
		const record = this.goal(subject)
		const { ruleOf, now } = this.rules
		if (!record || !hasSpeed(record.goal, ruleOf)) return []
		const days = this.daysIn(span).map(({ log }) => log)
		const lines = describeSpeedSplit(
			splitSpeeds(
				daySpeeds(days, record.key.taskName, record.goal, ruleOf, now)
			),
			record.goal
		)
		return lines.length > 1 ? lines : []
	}

	private ruleOf(goal: Goal) {
		return goal.kind === 'metric'
			? this.rules.ruleOf(goal.metric, goal.unit)
			: 'sum'
	}

	private judged(
		measure: MeasureId,
		show: Show | null,
		all: JudgedSpan[],
		span: PeriodSpan,
		range: PeriodSpan
	): Value {
		const spans = spansOf(all, span, range)
		if (measure === 'met') {
			const judged = spans.filter(({ status }) => status !== 'none')
			if (judged.length === 0) return NONE
			return {
				value: judged.filter(({ status }) => status === 'met').length,
				outOf: judged.length,
			}
		}
		let streaks = this.streaks.get(all)
		if (!streaks) {
			streaks = streaksBySpan(all, this.rules.skipMissing)
			this.streaks.set(all, streaks)
		}
		const counts = spans.map(({ start }) => streaks.get(start.valueOf()) ?? 0)
		if (counts.length === 0) return NONE
		return {
			value:
				show === 'highest' ? Math.max(...counts) : counts[counts.length - 1]!,
		}
	}

	/**
	 * Results over the tracked time of the days with both. With `when`, only
	 * the days mostly spent that way count: how much of a day's result was
	 * made while another task ran is not known.
	 */
	private speed(
		{ goal, key, results }: GoalRecord,
		when: When | null,
		show: Show | null,
		span: PeriodSpan
	): Value {
		if (!hasSpeed(goal, this.rules.ruleOf)) return NONE
		const task: Subject = { kind: 'task', name: key.taskName }
		const days = results().flatMap(({ date, value }) => {
			if (date < span.start || date > span.end) return []
			const facts = this.day(date)
			const minutes = facts ? subjectMinutes(facts, task, null) : 0
			if (!facts || minutes === 0) return []
			if (
				when !== null &&
				subjectMinutes(facts, task, when) < minutes * SPEED_CONTEXT_SHARE
			)
				return []
			return [{ value, minutes }]
		})
		const perHour = (value: number, minutes: number) => (value / minutes) * 60
		if (show !== null)
			return summarize(
				show,
				days.map(({ value, minutes }) => perHour(value, minutes))
			)
		const minutes = days.reduce((sum, day) => sum + day.minutes, 0)
		return minutes === 0
			? NONE
			: {
					value: perHour(
						days.reduce((sum, d) => sum + d.value, 0),
						minutes
					),
				}
	}
}

/**
 * The goal's days or periods belonging to a step: those ending in it, or for
 * the range's last step after it. Over the range as a whole, every period it
 * touches, judged whole.
 */
function spansOf(
	spans: JudgedSpan[],
	step: PeriodSpan,
	range: PeriodSpan
): JudgedSpan[] {
	return spans.filter(({ start, end }) => {
		if (start > range.end || end < range.start) return false
		const at = end > range.end ? range.end : end
		return at >= step.start && (at <= step.end || step.end >= range.end)
	})
}

function estimated(facts: DayFacts, subject: Subject): number | null {
	const estimates = subjectTasks(facts, subject).flatMap(
		({ estimate }) => estimate ?? []
	)
	return estimates.length ? estimates.reduce((a, b) => a + b, 0) : null
}

/** Over completed tasks that had an estimate and some time tracked. */
function accuracy(days: DayFacts[], subject: Subject): number | null {
	let spent = 0
	let estimate = 0
	for (const facts of days) {
		for (const task of subjectTasks(facts, subject)) {
			if (!task.done || task.estimate === null || task.minutes === 0) continue
			spent += task.minutes
			estimate += task.estimate
		}
	}
	return percent(spent, estimate)
}

function percent(part: number | null, whole: number | null): number | null {
	return part === null || !whole ? null : (part / whole) * 100
}

function summarize(show: Show, values: (number | null)[]): Value {
	const known = values.filter((value) => value !== null)
	if (known.length === 0) return NONE
	const total = known.reduce((sum, value) => sum + value, 0)
	switch (show) {
		case 'total':
			return { value: total }
		case 'average':
			return { value: total / known.length }
		case 'median':
			return { value: median(known) }
		case 'highest':
			return { value: Math.max(...known) }
		case 'lowest':
			return { value: Math.min(...known) }
	}
}

function resultUnit(goal: Goal): Unit {
	switch (goal.kind) {
		case 'time':
			return DURATION
		case 'check':
			return { kind: 'count', noun: 'day' }
		case 'metric':
			return {
				kind: 'number',
				name: goalUnit(goal),
				decimalComma: goal.decimalComma,
			}
	}
}

function speedUnit(goal: Goal): Unit | null {
	return goal.kind === 'metric'
		? {
				kind: 'speed',
				name: goal.unit || goal.metric,
				decimalComma: goal.decimalComma,
			}
		: null
}

/** Whether less is better: a limit, or a yes/no goal to avoid. */
export function lessIsBetter(goal: Goal): boolean {
	return goal.kind !== 'check' && isLimit(goal)
}
