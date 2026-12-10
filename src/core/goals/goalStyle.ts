import type {
	AggregationRule,
	Goal,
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
	describeAnswer,
	goalCards,
	goalLabel,
	METRIC_GOAL_ICON,
	tagGoalCards,
	TIME_GOAL_ICON,
	TIME_GOAL_LABEL,
	type GoalCard,
} from './goalCards'
import {
	findGoal,
	formatGoalNumber,
	formatTargetField,
	goalKeyId,
	hasGoalKey,
	type GoalKey,
} from './goalEdits'
import {
	defaultAggregation,
	formatGoalMinutes,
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

/**
 * A metric's icon (`time` for time goals): its own when this device has
 * it, its default otherwise.
 */
export function metricIcon(
	metric: string,
	settings: MetricSettings,
	available: IconAvailable
): string {
	const own = settings[metric]?.icon
	return own && available(own) ? own : defaultMetricIcon(metric)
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
			icon ? [shown(icon, metricColor(metric, settings))] : []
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

/** Each metric's rule: the one set, else the default for its unit. */
export function metricRuleOf(settings: MetricSettings): AggregationRuleOf {
	return (metric, unit) => settings[metric]?.rule ?? defaultAggregation(unit)
}

export const DONE_BADGES = [
	'none',
	'tick',
	'star',
	'rosette',
	'stamp',
	'trophy',
	'flame',
] as const

export type DoneBadge = (typeof DONE_BADGES)[number]

export const DONE_BADGE_NAMES: Record<DoneBadge, string> = {
	none: 'None',
	tick: 'Tick',
	star: 'Gold star',
	rosette: 'Rosette',
	stamp: 'Rubber stamp',
	trophy: 'Trophy',
	flame: 'Streak flame',
}

export function isDoneBadge(value: unknown): value is DoneBadge {
	return DONE_BADGES.some((badge) => badge === value)
}

/** A badge setting: a badge, or one picked at random per goal and day. */
export type DoneBadgeChoice = DoneBadge | 'random'

export const DONE_BADGE_CHOICES: DoneBadgeChoice[] = [...DONE_BADGES, 'random']

export const DONE_BADGE_CHOICE_NAMES: Record<DoneBadgeChoice, string> = {
	...DONE_BADGE_NAMES,
	random: 'Random',
}

export function isDoneBadgeChoice(value: unknown): value is DoneBadgeChoice {
	return value === 'random' || isDoneBadge(value)
}

/** A goal's own badge, overriding the "Done badge" setting. */
export type GoalBadge = { key: GoalKey; badge: DoneBadgeChoice }

/** The goal's own badge choice; null when it follows the setting. */
export function ownGoalBadge(
	goalBadges: GoalBadge[],
	key: GoalKey
): DoneBadgeChoice | null {
	const id = goalKeyId(key)
	return goalBadges.find((entry) => goalKeyId(entry.key) === id)?.badge ?? null
}

/**
 * The badge a done card shows. Random picks any badge but None, the same
 * all day for that goal; the rubber stamp only when it has texts to show.
 */
export function doneBadgeOf(
	choice: DoneBadgeChoice,
	day: string,
	goalId: string,
	stampTexts: string[]
): DoneBadge {
	if (choice !== 'random') return choice
	const badges = DONE_BADGES.filter(
		(badge) => badge !== 'none' && (badge !== 'stamp' || stampTexts.length)
	)
	return dailyPick(badges, `${day}\nbadge\n${goalId}`) ?? 'tick'
}

/** Whether some badge setting can show the rubber stamp, needing texts. */
export function usesStamps(choices: DoneBadgeChoice[]): boolean {
	return choices.some((choice) => choice === 'stamp' || choice === 'random')
}

export const DEFAULT_STAMP_TEXTS = ['Done', 'Nailed it', 'Approved']

/** The "Stamp texts" setting as typed: one per line, blank lines ignored. */
export function parseStampTexts(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
}

/**
 * The stamp text of a card: picked at random among the texts, but the same
 * all day for that goal, so a card does not change its stamp on each render.
 */
export function stampText(
	texts: string[],
	day: string,
	goalId: string
): string | null {
	return dailyPick(texts, `${day}\n${goalId}`)
}

/** One of the items, chosen by hashing the seed: random-looking but stable. */
function dailyPick<T>(items: readonly T[], seed: string): T | null {
	if (items.length === 0) return null
	let hash = 0
	for (const char of seed) {
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0
	}
	return items[hash % items.length]!
}

/** A task's line on one day, as the index holds it. */
export type DatedTask = { date: Date; task: Task }

/**
 * The days in a row, ending on `day`, the goal was met; a day it was set
 * and missed ends the streak. A day without the task or the goal ends it
 * too, unless `skipMissing` (the goal's own setting): then only the days
 * holding the goal count. A day holding the goal without a target is
 * always skipped: it was chosen not to be judged. Past days are judged as
 * over ("at most" goals that stayed under count).
 */
export function goalStreak(
	occurrences: DatedTask[],
	key: GoalKey,
	day: Date,
	skipMissing = false
): number {
	const id = goalKeyId(key)
	const metOn = new Map<number, DayVerdict>()
	for (const { date, task } of occurrences) {
		const time = startOfDay(date).valueOf()
		if (time > startOfDay(day).valueOf() || metOn.get(time) === 'met') continue
		// A past day's clocks are closed, so `now` only matters for today's.
		const card = goalCards([task], new Date(), true).find((c) => c.id === id)
		if (card) metOn.set(time, verdictOf(card))
	}
	return countStreak(metOn, day, skipMissing)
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

/** A note as the index holds it, for the tag goals' streaks. */
export type DatedNote = { date: Date; tasks: Task[]; tagGoals: TagGoal[] }

/** goalStreak for a tag goal, met on a day by its covered time. */
export function tagGoalStreak(
	notes: DatedNote[],
	tag: string,
	day: Date,
	skipMissing = false
): number {
	const metOn = new Map<number, DayVerdict>()
	for (const note of notes) {
		const time = startOfDay(note.date).valueOf()
		if (time > startOfDay(day).valueOf()) continue
		const goals = note.tagGoals.filter((goal) => goal.tag === tag)
		const [card] = tagGoalCards(goals, note.tasks, new Date(), true)
		if (card) metOn.set(time, verdictOf(card))
	}
	return countStreak(metOn, day, skipMissing)
}

/** How a day counts in a goal's streak; `unjudged` without a target. */
type DayVerdict = 'met' | 'missed' | 'unjudged'

function verdictOf(card: GoalCard): DayVerdict {
	if (card.target === null) return 'unjudged'
	return card.state === 'done' ? 'met' : 'missed'
}

/**
 * Days in a row met, back from `day`: unjudged days are skipped, missing
 * ones end it or are skipped too with `skipMissing`.
 */
function countStreak(
	verdicts: Map<number, DayVerdict>,
	day: Date,
	skipMissing: boolean
): number {
	if (skipMissing) {
		const days = [...verdicts]
			.filter(([, verdict]) => verdict !== 'unjudged')
			.sort(([a], [b]) => b - a)
		const missed = days.findIndex(([, verdict]) => verdict === 'missed')
		return missed === -1 ? days.length : missed
	}
	let streak = 0
	for (let date = startOfDay(day); ; date = addDays(date, -1)) {
		const verdict = verdicts.get(date.valueOf())
		if (verdict === 'met') streak++
		else if (verdict !== 'unjudged') return streak
	}
}

/**
 * What a tracker row shows of its goals, but those hidden from it: a bar per
 * goal with an amount, a badge per yes/no goal, which has no progress to
 * fill a bar with. Badges only ride along bars: on their own they would
 * cost the row a line for little, ticking the task asks them anyway.
 */
export function trackerGoals(
	cards: GoalCard[],
	hidden: GoalKey[]
): { bars: GoalCard[]; badges: GoalCard[] } {
	const shown = cards.filter((card) => !hasGoalKey(hidden, card.key))
	const bars = shown.filter((card) => card.goal.kind !== 'check')
	return {
		bars,
		badges:
			bars.length > 0 ? shown.filter((card) => card.goal.kind === 'check') : [],
	}
}

/** A bar's tooltip: `distance · 8 / 10 km · 80%`, `… · 8 km · no target`. */
export function describeGoalBar(card: GoalCard): string {
	const { goal } = card
	if (goal.kind === 'check') {
		return `${goalLabel(goal)} · ${describeAnswer(card)}`
	}
	const achieved =
		goal.kind === 'time'
			? formatGoalMinutes(card.achieved ?? 0)
			: formatGoalNumber(card.achieved ?? 0, goal.decimalComma)
	const unit = goal.kind === 'metric' && goal.unit ? ` ${goal.unit}` : ''
	if (card.target === null) {
		return `${goalLabel(goal)} · ${achieved}${unit} · no target`
	}
	const limit = formatTargetField(goal)
	const share = Math.round(card.progress * 100)
	const status =
		card.state === 'over'
			? 'over the limit'
			: goal.atMost
				? `${share}% left`
				: `${share}%`
	return `${goalLabel(goal)} · ${achieved} / ${limit}${unit} · ${status}`
}
