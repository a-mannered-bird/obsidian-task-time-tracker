import type { Goal, GoalPeriod } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import type { DailyLog } from 'core/notes/dailyLogs'
import { addDays } from 'core/notes/dailyNotes'
import {
	allGoalsStatus,
	countedInAllGoals,
	countGoals,
} from 'core/goals/allGoals'
import {
	goalCards,
	isDayOver,
	tagGoalCards,
	type GoalCard,
	type PeriodNotes,
	type PeriodRules,
	type GoalDayStatus,
} from 'core/goals/goalCards'
import { formatGoalNumber, goalKeyId, type GoalKey } from 'core/goals/goalEdits'
import {
	aggregate,
	GOAL_PERIODS,
	type AggregationRuleOf,
} from 'core/model/goals'
import {
	judgePeriods,
	tagPeriodReading,
	taskPeriodReading,
	type PeriodVerdict,
} from 'core/goals/periodVerdicts'
import type { GoalDirection } from './progression'
import { startOfDay } from './ranges'
import {
	periodOf,
	startOfWeek,
	type PeriodSpan,
	type WeekStart,
} from 'core/notes/periods'
import { formatHoursMinutes } from 'core/model/time'
import { plural } from 'core/model/plural'
import {
	daySpeeds,
	hasSpeed,
	rangeSpeed,
	splitSpeeds,
	type SpeedSplit,
} from 'core/goals/goalSpeed'
import type { DayTasks } from 'core/notes/periodGoals'

/** A goal over a range: the task's goal lines (or the tag goal) of each day. */
export type GoalStatsRow = {
	id: string
	key: GoalKey
	/** The tag of a tag goal, null for a task's goal. */
	tag: string | null
	/** `Run · distance`, `Run · time`, `#work`. */
	title: string
	/** The goal of its latest day: kind, unit and direction. */
	goal: Goal
	/**
	 * Achieved and target over the days that had a target, each combined
	 * with the metric's rule (minutes added up for time goals); achieved is
	 * null when no such day recorded a result. A period goal's are its
	 * periods' totals and targets, a yes/no goal's its days answered `yes`.
	 */
	achieved: number | null
	target: number | null
	daysWithTarget: number
	/**
	 * The results of days the goal had no target, combined with the rule,
	 * and of every day; null when no such day recorded one. Periods for a
	 * period goal, as in the fields below.
	 */
	withoutTarget: { achieved: number; inAll: number } | null
	daysMet: number
	/**
	 * Results per hour of the task's tracked time, over the days with both,
	 * and by how those days were spent; null for goals without a speed.
	 */
	speed: (SpeedSplit & { perHour: number }) | null
	/**
	 * One status per day of the range, oldest first; for a period goal, one
	 * per period overlapping the range, dated by its first day.
	 */
	days: { date: Date; status: GoalDayStatus }[]
}

/** Which goals a block shows: those of the tasks kept, and of these tags. */
export type GoalFilter = {
	keepTasks: (tasks: Task[]) => Task[]
	tags: string[]
}

const NO_FILTER: GoalFilter = { keepTasks: (tasks) => tasks, tags: [] }

function rangeDays(range: { start: Date; end: Date }): Date[] {
	const days: Date[] = []
	for (
		let date = startOfDay(range.start);
		date <= range.end;
		date = addDays(date, 1)
	) {
		days.push(date)
	}
	return days
}

function shownCards(
	log: DailyLog,
	now: Date,
	filter: GoalFilter,
	dayOver: boolean,
	periods: PeriodNotes
): GoalCard[] {
	const context = { ...periods, date: log.date }
	const tagGoals = filter.tags.length
		? log.tagGoals.filter((goal) => filter.tags.includes(goal.tag))
		: log.tagGoals
	return [
		...goalCards(filter.keepTasks(log.tasks), now, dayOver, context),
		...tagGoalCards(tagGoals, log.tasks, now, dayOver, context),
	]
}

/**
 * The goals a block shows taken together, as a goal of its own: how many were
 * reached of those set, each day met when all of its were. Null without any.
 * Goals left out of perfect days count here: see computePerfectDays.
 */
export function computeAllGoals(
	logs: DailyLog[],
	range: { start: Date; end: Date },
	now: Date,
	periods: PeriodRules,
	filter: GoalFilter = NO_FILTER
): GoalStatsRow | null {
	const { days, reached, total } = judgeDays(
		logs,
		range,
		now,
		periods,
		filter,
		[]
	)
	if (total === 0) return null
	const metric = 'goals'
	return {
		...togetherRow(metric, days),
		title: filter.tags.length ? 'All goals shown' : 'All goals',
		goal: {
			kind: 'metric',
			metric,
			achieved: reached,
			target: total,
			atMost: false,
			unit: '',
			decimalComma: false,
			period: 'day',
		},
		achieved: reached,
		target: total,
	}
}

/**
 * The days with all of their goals reached, but those left out of perfect
 * days (see countedInAllGoals), as the Goals tab's streak counts them. It
 * counts days, not goals, like a yes/no goal's row: achieved is the perfect
 * days, target the days with goals. Null without any.
 */
export function computePerfectDays(
	logs: DailyLog[],
	range: { start: Date; end: Date },
	now: Date,
	periods: PeriodRules,
	leftOut: GoalKey[]
): GoalStatsRow | null {
	const { days, total } = judgeDays(
		logs,
		range,
		now,
		periods,
		NO_FILTER,
		leftOut
	)
	if (total === 0) return null
	const metric = 'perfect-days'
	const row = togetherRow(metric, days)
	return {
		...row,
		title: 'Perfect days',
		goal: {
			kind: 'check',
			metric,
			achieved: null,
			target: true,
			period: 'day',
			times: null,
		},
		achieved: row.daysMet,
		target: row.daysWithTarget,
	}
}

function judgeDays(
	logs: DailyLog[],
	range: { start: Date; end: Date },
	now: Date,
	periods: PeriodRules,
	filter: GoalFilter,
	leftOut: GoalKey[]
): { days: GoalStatsRow['days']; reached: number; total: number } {
	const byDay = new Map(
		logs.map((log) => [startOfDay(log.date).valueOf(), log])
	)
	let reached = 0
	let total = 0
	const days = rangeDays(range).map((date) => {
		const log = byDay.get(date.valueOf())
		if (!log) return { date, status: 'none' as const }
		const dayOver = isDayOver(log, now)
		const cards = countedInAllGoals(
			shownCards(log, now, filter, dayOver, { ...periods, notes: logs }),
			leftOut
		)
		const count = countGoals(cards)
		reached += count.reached
		total += count.total
		return { date, status: allGoalsStatus(cards, dayOver) }
	})
	return { days, reached, total }
}

function togetherRow(
	metric: string,
	days: GoalStatsRow['days']
): Omit<GoalStatsRow, 'title' | 'goal' | 'achieved' | 'target'> {
	// No task has an empty name: the id is its own.
	const key: GoalKey = { taskName: '', metric, unit: '' }
	return {
		id: goalKeyId(key),
		key,
		tag: null,
		daysWithTarget: days.filter((day) => day.status !== 'none').length,
		withoutTarget: null,
		daysMet: days.filter((day) => day.status === 'met').length,
		speed: null,
		days,
	}
}

/**
 * Every goal set on a day of the range, task goals first in order of
 * appearance, then tag goals. A block's filter keeps the goals of the tasks
 * `keepTasks` keeps, and the tag goals of the tags it lists.
 */
export function computeGoalStats(
	logs: DailyLog[],
	range: { start: Date; end: Date },
	now: Date,
	periods: PeriodRules,
	filter: GoalFilter = NO_FILTER
): GoalStatsRow[] {
	const byDay = new Map(
		logs.map((log) => [startOfDay(log.date).valueOf(), log])
	)
	const days = rangeDays(range)

	const entries = new Map<string, GoalEntry[]>()
	for (const date of days) {
		const log = byDay.get(date.valueOf())
		if (!log) continue
		const dayOver = isDayOver(log, now)
		const cards = shownCards(log, now, filter, dayOver, {
			...periods,
			notes: logs,
		})
		const seen = new Set<string>()
		for (const card of cards) {
			// A goal set twice in a note (two lines of a task) counts once.
			if (seen.has(card.id)) continue
			seen.add(card.id)
			entries.set(card.id, [
				...(entries.get(card.id) ?? []),
				{ date, card, dayOver, tasks: log.tasks },
			])
		}
	}

	return [...entries.values()]
		.sort(
			(a, b) =>
				Number(a[0]!.card.tag !== null) - Number(b[0]!.card.tag !== null)
		)
		.map((list) => {
			const latest = list[list.length - 1]!.card
			return latest.goal.period === 'day'
				? goalRow(list, days, now, periods.ruleOf)
				: periodRow(latest, latest.goal.period, logs, range, now, periods)
		})
}

/**
 * A period goal's row: every period overlapping the range judged whole
 * (see judgePeriods), whatever days of it the range leaves out, from the
 * notes of those periods `logs` must hold (see wholePeriodsSpan).
 */
function periodRow(
	latest: GoalCard,
	period: Exclude<GoalPeriod, 'day'>,
	logs: DailyLog[],
	range: { start: Date; end: Date },
	now: Date,
	{ weekStart, ruleOf }: PeriodRules
): GoalStatsRow {
	const first = periodOf(range.start, period, weekStart)
	const last = periodOf(range.end, period, weekStart)
	const notes = logs.filter(
		(log) =>
			startOfDay(log.date) >= first.start && startOfDay(log.date) <= last.end
	)
	const reading =
		latest.tag === null
			? taskPeriodReading(latest.key, ruleOf, now)
			: tagPeriodReading(latest.tag, period, now)
	const judged = judgePeriods(notes, period, weekStart, now, reading)
	const { goal } = latest
	const rule = goal.kind === 'metric' ? ruleOf(goal.metric, goal.unit) : 'sum'
	const targeted = judged.filter((p) => p.target !== null)
	const results = (list: typeof judged) =>
		list.flatMap((p) => (p.achieved === null ? [] : [p.achieved]))
	const untargeted = aggregate(
		rule,
		results(judged.filter((p) => p.target === null))
	)
	const inAll = aggregate(rule, results(judged))
	const verdictOn = new Map(
		judged.map(({ span, verdict }) => [span.start.valueOf(), verdict])
	)
	return {
		id: latest.id,
		key: latest.key,
		tag: latest.tag,
		title: latest.title,
		goal,
		achieved: aggregate(rule, results(targeted)),
		target: aggregate(
			rule,
			targeted.flatMap((p) => (p.target ? [p.target.target] : []))
		),
		daysWithTarget: targeted.length,
		withoutTarget:
			untargeted === null || inAll === null
				? null
				: { achieved: untargeted, inAll },
		daysMet: judged.filter((p) => p.verdict === 'met').length,
		speed: goalSpeed(
			latest,
			notes.filter(({ date }) =>
				verdictOn.has(periodOf(date, period, weekStart).start.valueOf())
			),
			now,
			ruleOf
		),
		days: spansBetween(first, last, period, weekStart).map((span) => ({
			date: span.start,
			status: periodStatus(verdictOn.get(span.start.valueOf())),
		})),
	}
}

function spansBetween(
	first: PeriodSpan,
	last: PeriodSpan,
	period: GoalPeriod,
	weekStart: WeekStart
): PeriodSpan[] {
	const spans: PeriodSpan[] = []
	for (
		let span = first;
		span.start <= last.start;
		span = periodOf(addDays(span.end, 1), period, weekStart)
	) {
		spans.push(span)
	}
	return spans
}

function periodStatus(verdict: PeriodVerdict | undefined): GoalDayStatus {
	return verdict === undefined || verdict === 'unjudged' ? 'none' : verdict
}

/**
 * The days a range's stats need beyond it: the whole of every period of
 * the period goals set on its days, which their rows judge whole. Null
 * without any.
 */
export function wholePeriodsSpan(
	logs: DailyLog[],
	range: { start: Date; end: Date },
	weekStart: WeekStart
): PeriodSpan | null {
	const periods = new Set<GoalPeriod>()
	for (const log of logs) {
		const day = startOfDay(log.date)
		if (day < startOfDay(range.start) || day > range.end) continue
		for (const goal of [
			...log.tasks.flatMap((t) => t.goals),
			...log.tagGoals,
		]) {
			if (goal.period !== 'day') periods.add(goal.period)
		}
	}
	const longest = [...GOAL_PERIODS].reverse().find((p) => periods.has(p))
	if (!longest) return null
	return {
		start: periodOf(range.start, longest, weekStart).start,
		end: periodOf(range.end, longest, weekStart).end,
	}
}

/** A day of a goal; `tasks` are all of the note's, shown or filtered out. */
type GoalEntry = { date: Date; card: GoalCard; dayOver: boolean; tasks: Task[] }

function goalRow(
	list: GoalEntry[],
	days: Date[],
	now: Date,
	ruleOf: AggregationRuleOf
): GoalStatsRow {
	const latest = list[list.length - 1]!.card
	if (latest.goal.kind === 'check') return checkRow(list, days)
	const rule =
		latest.goal.kind === 'metric'
			? ruleOf(latest.goal.metric, latest.goal.unit)
			: 'sum'
	const targeted = list.filter(({ card }) => card.target !== null)
	const results = (entries: typeof list) =>
		entries.flatMap(({ card }) =>
			card.achieved === null ? [] : [card.achieved]
		)
	const untargeted = aggregate(
		rule,
		results(list.filter(({ card }) => card.target === null))
	)
	const inAll = aggregate(rule, results(list))
	const statusOn = new Map(
		list.map(({ date, card, dayOver }) => [
			date.valueOf(),
			dayStatus(card, dayOver),
		])
	)
	return {
		id: latest.id,
		key: latest.key,
		tag: latest.tag,
		title: latest.title,
		goal: latest.goal,
		achieved: aggregate(rule, results(targeted)),
		target: aggregate(
			rule,
			targeted.flatMap(({ card }) =>
				card.target === null ? [] : [card.target]
			)
		),
		daysWithTarget: targeted.length,
		withoutTarget:
			untargeted === null || inAll === null
				? null
				: { achieved: untargeted, inAll },
		daysMet: [...statusOn.values()].filter((status) => status === 'met').length,
		speed: goalSpeed(latest, list, now, ruleOf),
		days: days.map((date) => ({
			date,
			status: statusOn.get(date.valueOf()) ?? 'none',
		})),
	}
}

function goalSpeed(
	{ goal, key }: GoalCard,
	days: DayTasks[],
	now: Date,
	ruleOf: AggregationRuleOf
): GoalStatsRow['speed'] {
	if (!hasSpeed(goal, ruleOf)) return null
	const speeds = daySpeeds(days, key.taskName, goal, ruleOf, now)
	const perHour = rangeSpeed(speeds)
	return perHour === null ? null : { perHour, ...splitSpeeds(speeds) }
}

/**
 * A yes/no goal's row: achieved is the days met, target the days it had a
 * target, so the share is the days met's. Days without a target count their
 * `yes` answers.
 */
function checkRow(list: GoalEntry[], days: Date[]): GoalStatsRow {
	const latest = list[list.length - 1]!.card
	const statusOn = new Map(
		list.map(({ date, card, dayOver }) => [
			date.valueOf(),
			dayStatus(card, dayOver),
		])
	)
	const daysMet = [...statusOn.values()].filter((s) => s === 'met').length
	const targeted = list.filter(({ card }) => card.target !== null).length
	const yesWithout = list.filter(
		({ card }) => card.target === null && card.achieved === 1
	).length
	const yesInAll = list.filter(({ card }) => card.achieved === 1).length
	return {
		id: latest.id,
		key: latest.key,
		tag: latest.tag,
		title: latest.title,
		goal: latest.goal,
		achieved: targeted ? daysMet : null,
		target: targeted || null,
		daysWithTarget: targeted,
		withoutTarget:
			yesWithout > 0 ? { achieved: yesWithout, inAll: yesInAll } : null,
		daysMet,
		speed: null,
		days: days.map((date) => ({
			date,
			status: statusOn.get(date.valueOf()) ?? 'none',
		})),
	}
}

function dayStatus(card: GoalCard, dayOver: boolean): GoalDayStatus {
	if (card.target === null) return 'none'
	if (card.state === 'done') return 'met'
	if (card.state === 'over') return 'missed'
	return dayOver ? 'missed' : 'pending'
}

/** Past this many days, the streak shows one dot per week. */
export const DAILY_STREAK_MAX_DAYS = 93

export type StreakDot = { label: string; status: GoalDayStatus }

/**
 * The streak cell's dots: one per day, or one per week on long ranges; a
 * week is missed when a day was, met when every day with the goal was.
 */
export function streakDots(
	row: GoalStatsRow,
	weekStart: WeekStart
): StreakDot[] {
	const { period } = row.goal
	if (period !== 'day') {
		return row.days.map(({ date, status }) => ({
			label: periodLabel(date, period),
			status,
		}))
	}
	if (row.days.length <= DAILY_STREAK_MAX_DAYS) {
		return row.days.map(({ date, status }) => ({
			label: shortDate(date),
			status,
		}))
	}
	const weeks = new Map<number, { start: Date; statuses: GoalDayStatus[] }>()
	for (const { date, status } of row.days) {
		const start = startOfWeek(date, weekStart)
		const week = weeks.get(start.valueOf()) ?? { start, statuses: [] }
		week.statuses.push(status)
		weeks.set(start.valueOf(), week)
	}
	return [...weeks.values()].map(({ start, statuses }) => ({
		label: periodLabel(start, 'week'),
		status: statuses.includes('missed')
			? 'missed'
			: statuses.includes('pending')
				? 'pending'
				: statuses.includes('met')
					? 'met'
					: 'none',
	}))
}

function shortDate(date: Date): string {
	return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** `Week of 1 Dec`, `December 2026`, `2026`, or the day for a day. */
function periodLabel(start: Date, period: GoalPeriod): string {
	switch (period) {
		case 'day':
			return shortDate(start)
		case 'week':
			return `Week of ${shortDate(start)}`
		case 'month':
			return start.toLocaleDateString(undefined, {
				month: 'long',
				year: 'numeric',
			})
		case 'year':
			return String(start.getFullYear())
	}
}

/**
 * The periods a period goal's row judged, which may reach past the range:
 * `Judged whole: 30 Nov – 6 Dec, 7 Dec – 13 Dec`. Null for a day's goal.
 */
export function describeJudgedPeriods(row: GoalStatsRow): string | null {
	const { period } = row.goal
	if (period === 'day') return null
	const judged = row.days.filter(({ status }) => status !== 'none')
	if (!judged.length) return null
	const labels = judged.map(({ date }) =>
		period === 'week'
			? `${shortDate(date)} – ${shortDate(addDays(date, 6))}`
			: periodLabel(date, period)
	)
	return `Judged whole: ${labels.join(', ')}`
}

/** The direction the goal of its latest day declares better. */
export function goalDirection(goal: Goal): GoalDirection {
	// A yes/no goal's row counts the days met: more is better either way.
	return goal.kind !== 'check' && goal.atMost ? 'at-most' : 'at-least'
}

/** A goal value as its row shows it: a duration, or a number with its unit. */
export function formatGoalValue(goal: Goal, value: number | null): string {
	if (value === null) return '–'
	if (goal.kind === 'time') return formatHoursMinutes(value)
	if (goal.kind === 'check') return String(value)
	return formatGoalNumber(value, goal.decimalComma)
}

/**
 * The achieved and target cell: `8 / 10 km`, `22h 00m / 23h 00m`. An "at
 * most" goal shows the room left under its limit instead, `6 left of
 * <12`, or how far it went over, `2 over <12`. Results recorded on days
 * without a target add the total of every day: `19 / 18 km · 27 km in all`,
 * or that total alone when no day had a target.
 */
export function describeAchieved(row: GoalStatsRow): string {
	const { goal, withoutTarget } = row
	if (goal.kind === 'check' && goal.period === 'day') {
		return describeCheckAchieved(row)
	}
	const unit = goal.kind === 'metric' && goal.unit ? ` ${goal.unit}` : ''
	const inAll =
		withoutTarget &&
		(goal.kind === 'check'
			? `yes on ${days(withoutTarget.inAll)} in all`
			: `${formatGoalValue(goal, withoutTarget.inAll)}${unit} in all`)
	if (inAll && row.daysWithTarget === 0) return inAll
	const judged =
		goal.period === 'day'
			? describeJudged(row, unit)
			: `${describeJudged(row, unit)} · ${plural(row.daysWithTarget, goal.period)}`
	return inAll ? `${judged} · ${inAll}` : judged
}

/** `5 of 7 days`, `· yes on 9 days in all` when days without a target add. */
function describeCheckAchieved(row: GoalStatsRow): string {
	const inAll =
		row.withoutTarget && `yes on ${days(row.withoutTarget.inAll)} in all`
	if (inAll && row.daysWithTarget === 0) return inAll
	const judged = `${row.achieved ?? 0} of ${days(row.daysWithTarget)}`
	return inAll ? `${judged} · ${inAll}` : judged
}

function days(count: number): string {
	return plural(count, 'day')
}

/**
 * Whether the row's target is a limit: an "at most" goal's, or the slips
 * a yes/no goal of a period allows (a day's counts the days met instead).
 */
function isLimitRow({ goal }: GoalStatsRow): boolean {
	if (goal.kind !== 'check') return goal.atMost
	return goal.period !== 'day' && goal.target === false
}

/**
 * The judged part of describeAchieved. A period yes/no goal shows its days
 * answered `yes` over the counts asked: `5 of 6 days`, or for an avoidance
 * `1 of at most 2 days`.
 */
function describeJudged(row: GoalStatsRow, unit: string): string {
	const { goal } = row
	if (goal.kind === 'check') {
		if (goal.period === 'day') return describeCheckAchieved(row)
		const limit = isLimitRow(row) ? 'at most ' : ''
		return `${row.achieved ?? 0} of ${limit}${days(row.target ?? 0)}`
	}
	const target = `${goal.atMost ? '<' : ''}${formatGoalValue(goal, row.target)}`
	if (!goal.atMost || row.target === null || row.achieved === null) {
		return `${formatGoalValue(goal, row.achieved)} / ${target}${unit}`
	}
	const room = row.target - row.achieved
	const amount = formatGoalValue(goal, roundLike(Math.abs(room), row))
	return `${amount} ${room >= 0 ? 'left of' : 'over'} ${target}${unit}`
}

/** The achieved cell's tooltip, when days without a target add to it. */
export function describeWithoutTarget(row: GoalStatsRow): string | null {
	if (!row.withoutTarget) return null
	const { period } = row.goal
	const when = period === 'day' ? 'on days' : `in ${period}s`
	if (row.goal.kind === 'check') {
		const yes = `Yes on ${days(row.withoutTarget.achieved)}`
		return period === 'day'
			? `${yes} without a target`
			: `${yes} ${when} without a target`
	}
	const unit =
		row.goal.kind === 'metric' && row.goal.unit ? ` ${row.goal.unit}` : ''
	return `${formatGoalValue(row.goal, row.withoutTarget.achieved)}${unit} ${when} without a target`
}

/** A difference of two goal values, rid of floating-point noise. */
function roundLike(value: number, row: GoalStatsRow): number {
	const decimals = Math.max(
		...[row.achieved, row.target].map(
			(v) => String(v ?? 0).split('.')[1]?.length ?? 0
		)
	)
	return Number(value.toFixed(decimals))
}

/**
 * The share cell: of the target reached (`82%`), or for an "at most" goal
 * of the limit left (`50% left`) or gone past (`17% over`); null without a
 * target or a result.
 */
export function goalShare(row: GoalStatsRow): string | null {
	if (!row.target || row.achieved === null) return null
	const used = Math.round((row.achieved / row.target) * 100)
	if (!isLimitRow(row)) return `${used}%`
	return used > 100 ? `${used - 100}% over` : `${100 - used}% left`
}

/**
 * A time goal's row for the main table's task or tag key, if any: the
 * shortest period's, as the tracker shows.
 */
export function timeGoalRow(
	rows: GoalStatsRow[],
	key: string
): GoalStatsRow | undefined {
	return rows
		.filter(
			(row) =>
				row.goal.kind === 'time' &&
				(row.tag === null ? row.key.taskName === key : row.tag === key)
		)
		.sort(
			(a, b) =>
				GOAL_PERIODS.indexOf(a.goal.period) -
				GOAL_PERIODS.indexOf(b.goal.period)
		)[0]
}
