import type {
	AggregationRule,
	CheckGoal,
	Goal,
	GoalPeriod,
	MetricGoal,
	TagGoal,
} from 'core/model/types/goals'
import type { TagMapping } from 'core/model/types/tags'
import type { Task } from 'core/model/types/tasks'
import { tagColor, type ColorOrigin } from 'core/model/chartColors'
import { readIcon, type IconAvailable, type ShownIcon } from 'core/model/icons'
import { addDays, startOfDay } from 'core/notes/dailyNotes'
import {
	defaultMetricColor,
	goalCards,
	goalLabel,
	METRIC_GOAL_ICON,
	periodPhrase,
	tagGoalCards,
	TIME_GOAL_ICON,
	TIME_GOAL_LABEL,
	type GoalCard,
	type PeriodRules,
} from './goalCards'
import {
	findGoal,
	formatGoalNumber,
	formatTargetField,
	goalKeyId,
	keyPeriod,
	type GoalKey,
} from './goalEdits'
import { periodOf, type WeekStart } from 'core/notes/periods'
import type { PeriodDay } from 'core/notes/periodGoals'
import { streakOf, type Streak } from './streaks'
import {
	judgePeriods,
	tagPeriodReading,
	taskPeriodReading,
	type PeriodReading,
} from './periodVerdicts'
import {
	defaultAggregation,
	formatGoalMinutes,
	GOAL_PERIODS,
	goalUnit,
	type AggregationRuleOf,
} from 'core/model/goals'

/** What the user set for one metric; unset fields keep their default. */
export type MetricSetting = {
	color?: string
	/** A Lucide icon id; the metric's default when unset. */
	icon?: string
	rule?: AggregationRule
}

/**
 * Per-metric settings keyed by metric name; time goals are under their
 * label, `time`, and have no rule.
 */
export type MetricSettings = Record<string, MetricSetting>

export const AGGREGATION_RULES: AggregationRule[] = [
	'sum',
	'average',
	'last',
	'min',
	'max',
]

export const AGGREGATION_RULE_NAMES: Record<AggregationRule, string> = {
	sum: 'Sum of results',
	average: 'Average result',
	last: 'Latest result',
	min: 'Lowest result',
	max: 'Highest result',
}

function isAggregationRule(value: unknown): value is AggregationRule {
	return AGGREGATION_RULES.some((rule) => rule === value)
}

function readString(record: object, key: string): string | undefined {
	const value: unknown = Reflect.get(record, key)
	return typeof value === 'string' ? value : undefined
}

/**
 * The tag mappings as saved, with their tag, icon and color: the fields of
 * older versions (bold, italic, underline, the emoji) are dropped, and the
 * mappings left with nothing.
 */
export function readTagMappings(saved: unknown): TagMapping[] {
	if (!Array.isArray(saved)) return []
	return saved.flatMap((entry: unknown) => {
		if (typeof entry !== 'object' || entry === null) return []
		const tag = readString(entry, 'tag')
		if (tag === undefined) return []
		return tagMapping(
			tag,
			readIcon(Reflect.get(entry, 'icon')),
			readString(entry, 'color')
		)
	})
}

/** The metric settings as saved, the emojis of older versions dropped. */
export function readMetricSettings(saved: unknown): MetricSettings {
	if (typeof saved !== 'object' || saved === null) return {}
	let settings: MetricSettings = {}
	const entries: [string, unknown][] = Object.entries(saved)
	for (const [metric, value] of entries) {
		if (typeof value !== 'object' || value === null) continue
		const rule: unknown = Reflect.get(value, 'rule')
		settings = withMetricSetting(settings, metric, {
			color: readString(value, 'color'),
			icon: readIcon(Reflect.get(value, 'icon')),
			rule: isAggregationRule(rule) ? rule : undefined,
		})
	}
	return settings
}

export function goalColor(goal: Goal, settings: MetricSettings): string {
	return metricColor(goalLabel(goal), settings)
}

/** A metric's color (`time` for time goals), its default when unset. */
export function metricColor(metric: string, settings: MetricSettings): string {
	return settings[metric]?.color ?? defaultMetricColor(metric)
}

/** Where a metric's color (`time` for time goals) comes from. */
export function metricColorOrigin(
	metric: string,
	settings: MetricSettings
): ColorOrigin {
	return {
		own: settings[metric]?.color,
		fallback: { color: defaultMetricColor(metric) },
	}
}

/** The metric settings with one metric's changed; empty fields are dropped. */
export function withMetricSetting(
	settings: MetricSettings,
	metric: string,
	change: MetricSetting
): MetricSettings {
	const next = Object.fromEntries(
		Object.entries({ ...settings[metric], ...change }).filter(
			([, value]) => value !== undefined && value !== ''
		)
	)
	const all = { ...settings }
	if (Object.keys(next).length) all[metric] = next
	else delete all[metric]
	return all
}

/**
 * The tag mappings with the tag's icon or color changed (null removes it):
 * a mapping is added for a tag without one, and dropped once it has
 * neither an icon nor a color.
 */
export function withTagStyle(
	mappings: TagMapping[],
	tag: string,
	change: { icon?: string | null; color?: string | null }
): TagMapping[] {
	const current = mappings.find((mapping) => mapping.tag === tag)
	const pick = (changed: string | null | undefined, own?: string) =>
		changed === undefined ? own : (changed ?? undefined)
	const next = tagMapping(
		tag,
		pick(change.icon, current?.icon),
		pick(change.color, current?.color)
	)
	if (!current) return [...mappings, ...next]
	return mappings.flatMap((mapping) => (mapping === current ? next : [mapping]))
}

/** A tag's mapping, none when it has neither an icon nor a color. */
export function tagMapping(
	tag: string,
	icon: string | undefined,
	color: string | undefined
): TagMapping[] {
	if (!icon && !color) return []
	return [{ tag, ...(icon && { icon }), ...(color && { color }) }]
}

export function goalIcon(
	goal: Goal,
	settings: MetricSettings,
	available: IconAvailable
): string {
	return metricIcon(goalLabel(goal), settings, available)
}

/** The icon a metric shows without one of its own (`time` for time goals). */
export function defaultMetricIcon(metric: string): string {
	return metric === TIME_GOAL_LABEL ? TIME_GOAL_ICON : METRIC_GOAL_ICON
}

export const FIXED_ICON_HELP = "Time goals' icon cannot be changed"
export const FIXED_CARD_ICON_HELP = `${FIXED_ICON_HELP} for task goals`

/** Time goals keep their icon; every other metric can be given one. */
export function hasFixedIcon(metric: string): boolean {
	return metric === TIME_GOAL_LABEL
}

/** Whether a card's icon can be changed: a tag goal's is its tag's. */
export function canChangeCardIcon(
	card: Pick<GoalCard, 'goal' | 'tag'>
): boolean {
	return card.tag !== null || !hasFixedIcon(goalLabel(card.goal))
}

/**
 * A metric's icon (`time` for time goals): its own when it can have one
 * and this device has it, its default otherwise.
 */
export function metricIcon(
	metric: string,
	settings: MetricSettings,
	available: IconAvailable
): string {
	const own = settings[metric]?.icon
	return own && !hasFixedIcon(metric) && available(own)
		? own
		: defaultMetricIcon(metric)
}

/**
 * A card's color: a tag goal's is its tag's (from the tag mappings), a
 * task goal's its metric's; the metric default otherwise.
 */
export function cardColor(
	card: Pick<GoalCard, 'goal' | 'tag'>,
	settings: MetricSettings,
	mappings: TagMapping[]
): string {
	return (
		(card.tag === null ? undefined : tagColor(card.tag, mappings)) ??
		goalColor(card.goal, settings)
	)
}

/**
 * The icons in use, for the picker's Used section: the tags' in their
 * colors, the metrics' in theirs, then the two defaults.
 */
export function usedIcons(
	mappings: TagMapping[],
	settings: MetricSettings
): ShownIcon[] {
	const shown = (id: string, color?: string): ShownIcon =>
		color ? { id, color } : { id }
	return [
		...mappings.flatMap(({ icon, color }) =>
			icon ? [shown(icon, color)] : []
		),
		...Object.entries(settings).flatMap(([metric, { icon }]) =>
			icon && !hasFixedIcon(metric)
				? [shown(icon, metricColor(metric, settings))]
				: []
		),
		shown(TIME_GOAL_ICON, metricColor(TIME_GOAL_LABEL, settings)),
		shown(METRIC_GOAL_ICON),
	]
}

/**
 * A card's icon: a tag goal's is its tag's, if set and on this device;
 * else its metric's.
 */
export function cardIcon(
	card: Pick<GoalCard, 'goal' | 'tag'>,
	settings: MetricSettings,
	mappings: TagMapping[],
	available: IconAvailable
): string {
	const tagIcon =
		card.tag === null
			? undefined
			: mappings.find((mapping) => mapping.tag === card.tag)?.icon
	return tagIcon && available(tagIcon)
		? tagIcon
		: goalIcon(card.goal, settings, available)
}

/** A card's icon with its color, as a notice draws it. */
export function cardShownIcon(
	card: Pick<GoalCard, 'goal' | 'tag'>,
	settings: MetricSettings,
	mappings: TagMapping[],
	available: IconAvailable
): ShownIcon {
	return {
		id: cardIcon(card, settings, mappings, available),
		color: cardColor(card, settings, mappings),
	}
}

/** Each metric's rule: the one set, else the default for its unit. */
export function metricRuleOf(settings: MetricSettings): AggregationRuleOf {
	return (metric, unit) => settings[metric]?.rule ?? defaultAggregation(unit)
}

/** A task's line on one day, as the index holds it. */
export type DatedTask = { date: Date; task: Task }

/**
 * The days in a row, ending on `day`, the goal was met, and the longest
 * streak before them; a day it was set and missed ends a streak. A day
 * without the task or the goal ends it too, unless `skipMissing` (a
 * setting for every goal): then only the days holding the goal count. A day
 * holding the goal without a target is always skipped: it was chosen not
 * to be judged. Past days are judged as over ("at most" goals that stayed
 * under count). A period goal counts periods instead (see periodStreak).
 */
export function goalStreak(
	occurrences: DatedTask[],
	key: GoalKey,
	day: Date,
	rules: PeriodRules,
	skipMissing = false
): Streak {
	const period = keyPeriod(key)
	if (period !== 'day') {
		const notes = occurrences.map(({ date, task }) => ({
			date,
			tasks: [task],
			tagGoals: [],
		}))
		return periodStreak(
			notes,
			period,
			day,
			rules.weekStart,
			skipMissing,
			taskPeriodReading(key, rules.ruleOf, new Date())
		)
	}
	const id = goalKeyId(key)
	const metOn = new Map<number, DayVerdict>()
	for (const { date, task } of occurrences) {
		const time = startOfDay(date).valueOf()
		if (time > startOfDay(day).valueOf() || metOn.get(time) === 'met') continue
		// A past day's clocks are closed, so `now` only matters for today's.
		const card = goalCards([task], new Date(), true, {
			...rules,
			date,
			notes: [],
		}).find((c) => c.id === id)
		if (card) metOn.set(time, verdictOf(card))
	}
	return countStreak(metOn, startOfDay(day), skipMissing, (date) =>
		addDays(date, -1)
	)
}

/**
 * The most recent target of the goal on a day before `before`, to offer
 * back to a goal left without one; null when it never had one.
 */
export function latestTarget(
	occurrences: DatedTask[],
	key: GoalKey,
	before: Date
): Pick<MetricGoal, 'target' | 'atMost'> | null {
	let latest: { date: Date; goal: MetricGoal } | null = null
	for (const { date, task } of occurrences) {
		if (date >= before || (latest && date <= latest.date)) continue
		const goal = findGoal(task, key)
		if (goal?.kind === 'metric' && goal.target !== null) {
			latest = { date, goal }
		}
	}
	return latest && { target: latest.goal.target, atMost: latest.goal.atMost }
}

/**
 * The period the task's latest goal of a metric was judged over, offered
 * first when adding one (`time` for its time goals); a day without any.
 */
export function lastPeriod(
	occurrences: DatedTask[],
	metric: string | null
): GoalPeriod {
	let latest: { date: Date; period: GoalPeriod } | null = null
	for (const { date, task } of occurrences) {
		if (latest && date <= latest.date) continue
		const goal = task.goals.find((line) =>
			metric === null
				? line.kind === 'time'
				: line.kind !== 'time' && line.metric === metric
		)
		if (goal) latest = { date, period: goal.period }
	}
	return latest?.period ?? 'day'
}

/** A note as the index holds it, for the tag goals' streaks. */
export type DatedNote = { date: Date; tasks: Task[]; tagGoals: TagGoal[] }

/** lastPeriod for a tag's goals. */
export function lastTagPeriod(notes: DatedNote[], tag: string): GoalPeriod {
	let latest: { date: Date; period: GoalPeriod } | null = null
	for (const { date, tagGoals } of notes) {
		if (latest && date <= latest.date) continue
		const goal = tagGoals.find((g) => g.tag === tag)
		if (goal) latest = { date, period: goal.period }
	}
	return latest?.period ?? 'day'
}

/** goalStreak for a tag goal, met on a day, or a period, by its covered time. */
export function tagGoalStreak(
	notes: DatedNote[],
	tag: string,
	period: GoalPeriod,
	day: Date,
	rules: PeriodRules,
	skipMissing = false
): Streak {
	const ofTag = (note: PeriodDay) =>
		note.tagGoals.find((goal) => goal.tag === tag && goal.period === period)
	if (period !== 'day') {
		return periodStreak(
			notes,
			period,
			day,
			rules.weekStart,
			skipMissing,
			tagPeriodReading(tag, period, new Date())
		)
	}
	const metOn = new Map<number, DayVerdict>()
	for (const note of notes) {
		const time = startOfDay(note.date).valueOf()
		if (time > startOfDay(day).valueOf()) continue
		const goal = ofTag(note)
		if (!goal) continue
		const [card] = tagGoalCards([goal], note.tasks, new Date(), true, {
			...rules,
			date: note.date,
			notes: [],
		})
		if (card) metOn.set(time, verdictOf(card))
	}
	return countStreak(metOn, startOfDay(day), skipMissing, (date) =>
		addDays(date, -1)
	)
}

/**
 * The periods in a row, ending with the one holding `day`, the goal was met
 * (see judgePeriods). The period still running counts once met and never
 * ends the streak. A period without the goal ends it unless `skipMissing`;
 * one whose latest line has no target is skipped.
 */
function periodStreak(
	notes: PeriodDay[],
	period: Exclude<GoalPeriod, 'day'>,
	day: Date,
	weekStart: WeekStart,
	skipMissing: boolean,
	reading: PeriodReading
): Streak {
	const upToDay = notes.filter(
		(note) => startOfDay(note.date) <= startOfDay(day)
	)
	const verdicts = new Map<number, DayVerdict>(
		judgePeriods(upToDay, period, weekStart, day, reading).map(
			({ span, verdict }) => [
				span.start.valueOf(),
				verdict === 'pending' ? 'unjudged' : verdict,
			]
		)
	)
	return countStreak(
		verdicts,
		periodOf(day, period, weekStart).start,
		skipMissing,
		(start) => periodOf(addDays(start, -1), period, weekStart).start
	)
}

/** How a day counts in a goal's streak; `unjudged` without a target. */
type DayVerdict = 'met' | 'missed' | 'unjudged'

function verdictOf(card: GoalCard): DayVerdict {
	if (card.target === null) return 'unjudged'
	return card.state === 'done' ? 'met' : 'missed'
}

/**
 * Days, or periods, in a row met, back from `from` by `previous`, and the
 * longest streak before: unjudged ones are skipped, missing ones end a
 * streak or are skipped too with `skipMissing`.
 */
function countStreak(
	verdicts: Map<number, DayVerdict>,
	from: Date,
	skipMissing: boolean,
	previous: (date: Date) => Date
): Streak {
	return streakOf(
		skipMissing
			? judgedNewestFirst(verdicts)
			: walkBack(verdicts, from, previous)
	)
}

function* judgedNewestFirst(
	verdicts: Map<number, DayVerdict>
): Generator<boolean> {
	const judged = [...verdicts]
		.filter(([, verdict]) => verdict !== 'unjudged')
		.sort(([a], [b]) => b - a)
	for (const [, verdict] of judged) yield verdict === 'met'
}

function* walkBack(
	verdicts: Map<number, DayVerdict>,
	from: Date,
	previous: (date: Date) => Date
): Generator<boolean> {
	const earliest = Math.min(...verdicts.keys())
	for (let date = from; date.valueOf() >= earliest; date = previous(date)) {
		const verdict = verdicts.get(date.valueOf())
		if (verdict !== 'unjudged') yield verdict === 'met'
	}
}

/** Whether the user hid or showed a goal's tracker bar, against its default. */
export type GoalBarChoice = { key: GoalKey; hidden: boolean }

/**
 * A metric whose total is one of its results (the latest, the lowest, the
 * highest) has nothing filling up over the day: its bar starts hidden.
 */
function goalBarHiddenByDefault(
	goal: Goal,
	metricSettings: MetricSettings
): boolean {
	if (goal.kind !== 'metric') return false
	const rule = metricSettings[goal.metric]?.rule
	return rule === 'last' || rule === 'min' || rule === 'max'
}

export function goalBarHidden(
	{ key, goal }: Pick<GoalCard, 'key' | 'goal'>,
	choices: GoalBarChoice[],
	metricSettings: MetricSettings
): boolean {
	const id = goalKeyId(key)
	const own = choices.find((choice) => goalKeyId(choice.key) === id)
	return own?.hidden ?? goalBarHiddenByDefault(goal, metricSettings)
}

/**
 * The choices with the goal's bar switched. Going back to the default drops
 * the entry, so the bar follows a later change of "Total shows".
 */
export function toggleGoalBarChoice(
	card: Pick<GoalCard, 'key' | 'goal'>,
	choices: GoalBarChoice[],
	metricSettings: MetricSettings
): GoalBarChoice[] {
	const id = goalKeyId(card.key)
	const others = choices.filter((choice) => goalKeyId(choice.key) !== id)
	const hidden = !goalBarHidden(card, choices, metricSettings)
	return hidden === goalBarHiddenByDefault(card.goal, metricSettings)
		? others
		: [...others, { key: card.key, hidden }]
}

/** A goal shown in the tracker, with the longer periods of its metric. */
export type TrackerGoal = { card: BarCard; longer: BarCard[] }

/** A card with an amount, which a bar can fill with. */
type BarCard = GoalCard & { goal: Exclude<Goal, CheckGoal> }

function isBarCard(card: GoalCard): card is BarCard {
	return card.goal.kind !== 'check'
}

/**
 * The bars of a tracker row: one per metric with an amount (time included),
 * for its shortest period shown, the longer ones told in its tooltip. Yes/no
 * goals and goals without a target have no progress to fill a bar with and
 * stay out of the tracker.
 */
export function trackerGoals(
	cards: GoalCard[],
	choices: GoalBarChoice[],
	metricSettings: MetricSettings
): TrackerGoal[] {
	const byMetric = new Map<string, BarCard[]>()
	for (const card of cards.filter(isBarCard)) {
		const { goal } = card
		if (card.target === null) continue
		if (goalBarHidden(card, choices, metricSettings)) continue
		const id =
			goal.kind === 'time'
				? 'time'
				: JSON.stringify([goal.metric, goalUnit(goal)])
		byMetric.set(id, [...(byMetric.get(id) ?? []), card])
	}
	return [...byMetric.values()].map((same): TrackerGoal => {
		const [card, ...longer] = [...same].sort(
			(a, b) =>
				GOAL_PERIODS.indexOf(a.goal.period) -
				GOAL_PERIODS.indexOf(b.goal.period)
		)
		return { card: card!, longer }
	})
}

/**
 * A bar's tooltip: `distance · 8 / 10 km · 80%`, `… · 8 km · no target`;
 * a period's bar starts with the day, `… · today 8 km · this week 22 / 30 km
 * · 73%`; the metric's longer periods follow, `· this month 80 / 120 km`.
 */
export function describeGoalBar(card: BarCard, longer: BarCard[]): string {
	return [
		goalLabel(card.goal),
		...describeOwnPeriod(card),
		...longer.map(describeLongerPeriod),
	].join(' · ')
}

function describeOwnPeriod(card: BarCard): string[] {
	const { goal } = card
	const period = periodPhrase(goal.period)
	const unit = goal.kind === 'metric' && goal.unit ? ` ${goal.unit}` : ''
	const amount = (value: number | null) => barAmount(card, value ?? 0)
	const status =
		card.state === 'over'
			? 'over the limit'
			: goal.atMost
				? `${Math.round(card.progress * 100)}% left`
				: `${Math.round(card.progress * 100)}%`
	if (goal.period === 'day') {
		if (card.target === null)
			return [`${amount(card.achieved)}${unit}`, 'no target']
		return [
			`${amount(card.achieved)} / ${formatTargetField(goal)}${unit}`,
			status,
		]
	}
	const today =
		card.dayValue === null ? [] : [`today ${amount(card.dayValue)}${unit}`]
	if (card.target === null) {
		return [...today, `${period} ${amount(card.achieved)}${unit}`, 'no target']
	}
	return [...today, describeLongerPeriod(card), status]
}

/** A period's standing in a tooltip: `this week 22 / 30 km`. */
function describeLongerPeriod(card: BarCard): string {
	const { goal } = card
	const period = periodPhrase(goal.period)
	const unit = goal.kind === 'metric' && goal.unit ? ` ${goal.unit}` : ''
	const done = barAmount(card, card.achieved ?? 0)
	return card.target === null
		? `${period} ${done}${unit}`
		: `${period} ${done} / ${formatTargetField(goal)}${unit}`
}

function barAmount(card: BarCard, value: number): string {
	return card.goal.kind === 'metric'
		? formatGoalNumber(value, card.goal.decimalComma)
		: formatGoalMinutes(Math.round(value))
}
