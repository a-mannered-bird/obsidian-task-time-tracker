import type {
	CheckGoal,
	Goal,
	GoalLine,
	GoalPeriod,
	MetricGoal,
	TagGoal,
	TimeGoal,
} from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { taskMinutes } from 'core/model/aggregate'
import { isRunning } from 'core/model/note'
import { addDays, startOfDay } from 'core/notes/dailyNotes'
import { CHART_COLORS, GOAL_COLOR_PRESETS } from 'core/model/chartColors'
import {
	answerValue,
	formatGoal,
	GOAL_PERIODS,
	goalUnit,
	isLimit,
	targetOnly,
	type AggregationRuleOf,
} from 'core/model/goals'
import {
	daysThrough,
	periodOf,
	spanDays,
	type WeekStart,
} from 'core/notes/periods'
import {
	lineTarget,
	tagGoalTotal,
	taskGoalTotal,
	type PeriodDay,
	type PeriodTarget,
	type PeriodTotal,
} from 'core/notes/periodGoals'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { formatTagGoal } from 'core/model/tagGoals'
import {
	formatTargetField,
	goalKey,
	goalKeyId,
	type GoalKey,
} from './goalEdits'

/**
 * Open while under way; done once reached (an "at most" goal only when the
 * day is over and it stayed under); over as soon as an "at most" goal is
 * exceeded.
 */
export type GoalCardState = 'open' | 'done' | 'over'

/**
 * The verdict on one day of a goal, or of all its goals together; pending
 * while an open day may still change it.
 */
export type GoalDayStatus = 'met' | 'missed' | 'pending' | 'none'

export type GoalCard = {
	key: GoalKey
	id: string
	/** `Run · distance`, `Run · time`, or the tag of a tag goal. */
	title: string
	/**
	 * The tag of a tag goal (in the note's `tag_goals`), null for a task's
	 * goal line. A tag goal's key holds the tag as its task name: a task
	 * name never is a tag.
	 */
	tag: string | null
	goal: Goal
	/**
	 * Minutes for a time goal (from the clocks), else the recorded value; a
	 * yes/no goal's answer as 1 or 0.
	 */
	achieved: number | null
	/** A yes/no goal's target as 1 (`yes`) or 0 (`no`, a limit). */
	target: number | null
	/**
	 * How full the ring is, 0 to 1: the share of the target reached, or for
	 * an "at most" goal the share of the limit still left.
	 */
	progress: number
	state: GoalCardState
	/** A clock counting toward the goal is running. */
	running: boolean
	/**
	 * The note's own day of a period goal: its result, minutes, or `yes`
	 * as 1; `achieved` is the period's so far. The same for a day's goal.
	 */
	dayValue: number | null
	/**
	 * The share of the period gone through the note's day, where an even
	 * pace means something (totals, time, counts of days); null otherwise.
	 */
	pace: number | null
}

/**
 * What a note's period goals are judged on: the other notes of their
 * periods before the note's day, and how weeks start and metrics combine.
 */
export type PeriodContext = {
	/** The note's day. */
	date: Date
	weekStart: WeekStart
	/** Notes of the periods; the note's own day among them is left out. */
	notes: PeriodDay[]
	ruleOf: AggregationRuleOf
}

/** How weeks start and metrics combine, for period goals. */
export type PeriodRules = Pick<PeriodContext, 'weekStart' | 'ruleOf'>

/** A period context for any note: the other notes it may need. */
export type PeriodNotes = Omit<PeriodContext, 'date'>

export const TIME_GOAL_LABEL = 'time'
export const TIME_GOAL_ICON = 'lucide-timer'
/** A metric's icon until one is set in its settings. */
export const METRIC_GOAL_ICON = 'lucide-target'

/** The goal's name on a card or in a list: its metric, or `time`. */
export function goalLabel(goal: Goal): string {
	return goal.kind === 'time' ? TIME_GOAL_LABEL : goal.metric
}

/**
 * One card per goal line of the note's tasks, in note order. `dayOver`
 * says whether "at most" goals can be judged: the note's day has ended; a
 * period goal's, once it is the period's last day.
 */
export function goalCards(
	tasks: Task[],
	now: Date,
	dayOver: boolean,
	periods: PeriodContext
): GoalCard[] {
	return tasks.flatMap((task) =>
		task.goals.map((goal): GoalCard => {
			const key = goalKey(task.name, goal)
			const common = {
				key,
				id: goalKeyId(key),
				title: `${task.name} · ${goalLabel(goal)}`,
				tag: null,
				running: isRunning(task),
			}
			if (goal.period !== 'day') {
				const ofTask = tasks.filter((t) => t.name === task.name)
				const progress = periodProgress(
					periods,
					goal.period,
					ofTask,
					[],
					(days) => taskGoalTotal(days, task.name, goal, periods.ruleOf, now)
				)
				return {
					...common,
					goal,
					...judged(progress, lineTarget(goal), dayOver),
					pace: paced(goal, periods.ruleOf) ? progress.pace : null,
				}
			}
			if (goal.kind === 'check') {
				const state = checkState(goal, dayOver)
				const achieved = answerValue(goal.achieved)
				return {
					...common,
					goal,
					achieved,
					target: answerValue(goal.target),
					progress: state === 'open' ? 0 : 1,
					state,
					dayValue: achieved,
					pace: null,
				}
			}
			const achieved =
				goal.kind === 'time' ? taskMinutes(task, now) : goal.achieved
			const target = goal.kind === 'time' ? goal.minutes : goal.target
			return {
				...common,
				goal,
				achieved,
				target,
				progress: ringProgress(achieved, target, goal.atMost),
				state: cardState(achieved, target, goal.atMost, dayOver),
				dayValue: achieved,
				pace: null,
			}
		})
	)
}

/** A period goal's values on the note's day, before judging. */
type PeriodProgress = {
	achieved: number | null
	dayValue: number | null
	pace: number
	/** The note's day is the period's last. */
	lastDay: boolean
}

/**
 * The days of the period holding the note's day, through that day, the
 * note's own tasks standing for it; that day alone for a day's goal.
 */
export function periodDaysSoFar(
	periods: PeriodContext,
	period: GoalPeriod,
	tasks: Task[],
	tagGoals: TagGoal[] = []
): PeriodDay[] {
	const noteDay = startOfDay(periods.date)
	const span = periodOf(noteDay, period, periods.weekStart)
	const earlier = daysThrough(periods.notes, span, noteDay).filter(
		(note) => startOfDay(note.date).valueOf() !== noteDay.valueOf()
	)
	return [...earlier, { date: noteDay, tasks, tagGoals }]
}

/**
 * The period holding the note's day, through that day: the total `valueOf`
 * gives over its days (the note's own tasks standing for its day) and
 * over the note's day alone.
 */
function periodProgress(
	periods: PeriodContext,
	period: GoalPeriod,
	tasks: Task[],
	tagGoals: TagGoal[],
	valueOf: (days: PeriodDay[]) => PeriodTotal
): PeriodProgress {
	const span = periodOf(periods.date, period, periods.weekStart)
	const noteDay = startOfDay(periods.date)
	const today: PeriodDay = { date: noteDay, tasks, tagGoals }
	const day = valueOf([today])
	return {
		achieved: valueOf(periodDaysSoFar(periods, period, tasks, tagGoals))
			.achieved,
		// A day without a result or an answer has none, not a 0.
		dayValue: day.daysCounted ? day.achieved : null,
		pace: spanDays({ start: span.start, end: noteDay }) / spanDays(span),
		lastDay: noteDay.valueOf() === span.end.valueOf(),
	}
}

/**
 * Totals, time and counts of days grow evenly over a period; an average,
 * the lowest or the latest value has no pace.
 */
function paced(goal: Goal, ruleOf: AggregationRuleOf): boolean {
	return goal.kind !== 'metric' || ruleOf(goal.metric, goal.unit) === 'sum'
}

/** A period goal's card values, judged against the note's own target. */
function judged(
	progress: PeriodProgress,
	target: PeriodTarget | null,
	dayOver: boolean
): Pick<GoalCard, 'achieved' | 'target' | 'progress' | 'state' | 'dayValue'> {
	const atMost = target?.atMost ?? false
	const goal = target?.target ?? null
	return {
		achieved: progress.achieved,
		target: goal,
		progress: ringProgress(progress.achieved, goal, atMost),
		state: cardState(
			progress.achieved,
			goal,
			atMost,
			dayOver && progress.lastDay
		),
		dayValue: progress.dayValue,
	}
}

/** `this week`, `this month`, `this year`; nothing for a day. */
export function periodPhrase(period: GoalPeriod): string {
	return period === 'day' ? '' : `this ${period}`
}

/**
 * A goal as a notice names it, with the period's values on a period goal's
 * card: `distance 31/30 km`, `stretched 3 of 3 days`.
 */
export function describeCardGoal(card: GoalCard): string {
	const { goal } = card
	if (goal.period === 'day') return formatGoal(goal)
	if (goal.kind === 'check') {
		return `${goal.metric} ${card.achieved ?? 0} of ${card.target ?? 0} days`
	}
	if (goal.kind === 'time') return formatGoal({ ...goal, period: 'day' })
	return formatGoal({ ...goal, achieved: card.achieved, period: 'day' })
}

/** Whether the note has a goal judged over a week, a month or a year. */
export function hasPeriodGoals(note: {
	tasks: Task[]
	tagGoals: TagGoal[]
}): boolean {
	return (
		note.tasks.some((task) =>
			task.goals.some((goal) => goal.period !== 'day')
		) || note.tagGoals.some((goal) => goal.period !== 'day')
	)
}

/** A tag goal as a goal: a time goal measured on the tag's tasks. */
export function tagTimeGoal(goal: TagGoal): TimeGoal {
	return {
		kind: 'time',
		minutes: goal.minutes,
		atMost: goal.atMost,
		period: goal.period,
	}
}

export function tagGoalKey(tag: string, period: GoalPeriod): GoalKey {
	const key = { taskName: tag, metric: null, unit: '' }
	return period === 'day' ? key : { ...key, period }
}

/**
 * One card per tag goal of the note, measured as the time covered by the
 * tasks carrying the tag (two of them at once count once); a period's
 * over its days.
 */
export function tagGoalCards(
	tagGoals: TagGoal[],
	tasks: Task[],
	now: Date,
	dayOver: boolean,
	periods: PeriodContext
): GoalCard[] {
	return tagGoals.map((tagGoal) => {
		const key = tagGoalKey(tagGoal.tag, tagGoal.period)
		const progress = periodProgress(
			periods,
			tagGoal.period,
			tasks,
			tagGoals,
			(days) => tagGoalTotal(days, tagGoal.tag, now)
		)
		return {
			key,
			id: goalKeyId(key),
			title: tagGoal.tag,
			tag: tagGoal.tag,
			goal: tagTimeGoal(tagGoal),
			...judged(
				progress,
				{ target: tagGoal.minutes, atMost: tagGoal.atMost },
				dayOver
			),
			pace: tagGoal.period === 'day' ? null : progress.pace,
			running: tasks.some(
				(task) => task.tags.includes(tagGoal.tag) && isRunning(task)
			),
		}
	})
}

/**
 * A yes/no goal is done on the answer it wants and over on the other one; an
 * avoidance left unanswered is kept once its day is over.
 */
function checkState(goal: CheckGoal, dayOver: boolean): GoalCardState {
	if (goal.target === null) return 'open'
	if (goal.achieved === null) return !goal.target && dayOver ? 'done' : 'open'
	return goal.achieved === goal.target ? 'done' : 'over'
}

/**
 * Whether the goal is reached without anyone acting: an "at most" goal, or
 * an avoidance left unanswered, held until its day ended. Reaching it is no
 * news, so it plays no sound.
 */
export function heldByDayEnd(goal: Goal): boolean {
	return isLimit(goal) && !(goal.kind === 'check' && goal.achieved !== null)
}

function ringProgress(
	achieved: number | null,
	target: number | null,
	atMost: boolean
): number {
	if (!target) return 0
	const used = Math.min(1, (achieved ?? 0) / target)
	return atMost ? 1 - used : used
}

/** What the ring shows, for screen readers. */
export function describeRing(card: GoalCard): string {
	const share = Math.round(card.progress * 100)
	if (card.goal.kind === 'check') return describeAnswer(card)
	if (card.state === 'over') return 'Over the limit'
	if (card.goal.atMost) {
		return card.state === 'done'
			? 'Stayed within the limit, done'
			: `${share}% of the limit left`
	}
	return card.state === 'done'
		? `${share}% of the target, done`
		: `${share}% of the target`
}

/**
 * A yes/no goal's answer as its card words it, from the outcome rather than
 * the word written: `Done`, `Not done`, `Not yet`; for an avoidance `Kept`,
 * `Slipped`, `On track`. Without a target, the answer alone.
 */
export function describeAnswer(card: Pick<GoalCard, 'goal' | 'state'>): string {
	const { goal, state } = card
	if (goal.kind !== 'check') return ''
	if (goal.target === null) {
		return goal.achieved === null
			? 'Not answered'
			: goal.achieved
				? 'Yes'
				: 'No'
	}
	const labels = answerLabels(goal)
	if (state === 'done') return labels.met
	if (state === 'over') return labels.missed
	return goal.target ? 'Not yet' : 'On track'
}

/** The words of a yes/no goal's two buttons, by outcome. */
export type AnswerLabels = { met: string; missed: string }

export function answerLabels(goal: Pick<CheckGoal, 'target'>): AnswerLabels {
	return goal.target === false
		? { met: 'Kept', missed: 'Slipped' }
		: { met: 'Done', missed: 'Not done' }
}

/**
 * The answer a yes/no goal gets from a button (`met`: the outcome the goal
 * wants): its target's answer, or the other one. Clicking the answer already
 * there clears it. A goal without a target reads met as `yes`.
 */
export function answerFor(goal: CheckGoal, met: boolean): boolean | null {
	const wanted = goal.target ?? true
	const answer = met ? wanted : !wanted
	return goal.achieved === answer ? null : answer
}

function cardState(
	achieved: number | null,
	target: number | null,
	atMost: boolean,
	dayOver: boolean
): GoalCardState {
	if (target === null) return 'open'
	if (atMost) {
		if ((achieved ?? 0) > target) return 'over'
		return dayOver ? 'done' : 'open'
	}
	return achieved !== null && achieved >= target ? 'done' : 'open'
}

/**
 * Whether an open goal's card shows as under way, neither met nor missed: a
 * limit still held, or an entry on the note's day that no target judges yet
 * (a goal without one, or a period's not reached). A day's "at least" goal
 * short of its target has its ring to say so.
 */
export function isUnderWay(card: GoalCard): boolean {
	if (card.state !== 'open') return false
	if (isLimit(card.goal) && card.target !== null) return true
	return (
		hasDayEntry(card) && (card.target === null || card.goal.period !== 'day')
	)
}

/** Time comes from the clocks: a day without any has 0 minutes, no entry. */
function hasDayEntry({ goal, dayValue }: GoalCard): boolean {
	return goal.kind === 'time' ? (dayValue ?? 0) > 0 : dayValue !== null
}

const GOAL_GROUPINGS = ['none', 'task', 'tag', 'period'] as const
/** How the Goals tab groups the tasks' goals. */
export type GoalGrouping = (typeof GOAL_GROUPINGS)[number]

export const GOAL_GROUPING_NAMES: Record<GoalGrouping, string> = {
	none: 'None',
	task: 'Task',
	tag: 'Tag',
	period: 'Period',
}

export function isGoalGrouping(value: unknown): value is GoalGrouping {
	return GOAL_GROUPINGS.some((grouping) => grouping === value)
}

/**
 * The grouping chosen on each kind of device: the settings sync between
 * them, and a phone's narrow column may want another grouping.
 */
export type GoalGroupings = { desktop: GoalGrouping; mobile: GoalGrouping }

export const DEFAULT_GOAL_GROUPINGS: GoalGroupings = {
	desktop: 'task',
	mobile: 'task',
}

/**
 * The saved groupings, each kept when valid. A single grouping, as saved
 * before they were per device, applies to both.
 */
export function readGoalGroupings(saved: unknown): GoalGroupings {
	if (isGoalGrouping(saved)) return { desktop: saved, mobile: saved }
	const valid = (value: unknown, fallback: GoalGrouping) =>
		isGoalGrouping(value) ? value : fallback
	if (typeof saved !== 'object' || saved === null) return DEFAULT_GOAL_GROUPINGS
	return {
		desktop: valid(
			'desktop' in saved ? saved.desktop : null,
			DEFAULT_GOAL_GROUPINGS.desktop
		),
		mobile: valid(
			'mobile' in saved ? saved.mobile : null,
			DEFAULT_GOAL_GROUPINGS.mobile
		),
	}
}

export const UNTAGGED_GROUP = 'No tag'

export type GoalCardGroup = {
	/** The task name, the tag, or null when not grouped. */
	label: string | null
	cards: GoalCard[]
	suggestions: GoalSuggestion[]
}

/**
 * The cards and suggestions in task order (note order of `tasks`), each
 * task's suggestions after its group's cards: in one group (`none`), under
 * their task, or under their task's first tag, groups in order of first
 * appearance; or under their period, named by `periodLabel`, shortest
 * first. A group with neither cards nor suggestions is left out, and so are
 * the suggested tag goals, which placeTagGoals adds.
 */
export function groupGoalCards(
	tasks: Task[],
	cards: GoalCard[],
	suggestions: GoalSuggestion[],
	grouping: GoalGrouping,
	periodLabel: (period: GoalPeriod) => string
): GoalCardGroup[] {
	const taskSuggestions = suggestions.filter((s) => s.tag === null)
	if (grouping === 'period') {
		return GOAL_PERIODS.map((period) => ({
			label: periodLabel(period),
			cards: cards.filter((card) => card.goal.period === period),
			suggestions: taskSuggestions.filter((s) => s.goal.period === period),
		})).filter((group) => group.cards.length || group.suggestions.length)
	}
	const names = [...new Set(tasks.map((task) => task.name))]
	const labelOf = (name: string): string | null => {
		if (grouping === 'none') return null
		if (grouping === 'task') return name
		const tagged = tasks.find((t) => t.name === name && t.tags.length > 0)
		return tagged?.tags[0] ?? UNTAGGED_GROUP
	}
	const groups = new Map<string | null, GoalCardGroup>()
	for (const name of names) {
		const label = labelOf(name)
		const group = groups.get(label) ?? { label, cards: [], suggestions: [] }
		group.cards.push(...cards.filter((card) => card.key.taskName === name))
		group.suggestions.push(
			...taskSuggestions.filter((s) => s.key.taskName === name)
		)
		groups.set(label, group)
	}
	return [...groups.values()].filter(
		(group) => group.cards.length || group.suggestions.length
	)
}

export const TAG_GOALS_GROUP = 'Tags'
export const OTHER_TAG_GOALS_GROUP = 'Other tags'

/**
 * Where the tag goals go: their own Tags group, or grouped by Tag, leading
 * the group of their tag (the others in "Other tags"); grouped by Period,
 * after the task goals of their period, the Tags group left empty.
 */
export function placeTagGoals(
	groups: GoalCardGroup[],
	tagCards: GoalCard[],
	tagSuggestions: GoalSuggestion[],
	grouping: GoalGrouping,
	periodLabel: (period: GoalPeriod) => string
): { groups: GoalCardGroup[]; tagGroup: GoalCardGroup } {
	if (grouping === 'period') {
		const ofPeriod = (period: GoalPeriod) => {
			const label = periodLabel(period)
			const group = groups.find((g) => g.label === label)
			return {
				label,
				cards: [
					...(group?.cards ?? []),
					...tagCards.filter((card) => card.goal.period === period),
				],
				suggestions: [
					...(group?.suggestions ?? []),
					...tagSuggestions.filter((s) => s.goal.period === period),
				],
			}
		}
		return {
			groups: GOAL_PERIODS.map(ofPeriod).filter(
				(group) => group.cards.length || group.suggestions.length
			),
			tagGroup: { label: TAG_GOALS_GROUP, cards: [], suggestions: [] },
		}
	}
	if (grouping !== 'tag') {
		return {
			groups,
			tagGroup: {
				label: TAG_GOALS_GROUP,
				cards: tagCards,
				suggestions: tagSuggestions,
			},
		}
	}
	const labels = new Set(groups.map((group) => group.label))
	return {
		groups: groups.map((group) => ({
			label: group.label,
			cards: [
				...tagCards.filter((card) => card.tag === group.label),
				...group.cards,
			],
			suggestions: [
				...tagSuggestions.filter((s) => s.tag === group.label),
				...group.suggestions,
			],
		})),
		tagGroup: {
			label: OTHER_TAG_GOALS_GROUP,
			cards: tagCards.filter((card) => !labels.has(card.tag)),
			suggestions: tagSuggestions.filter((s) => !labels.has(s.tag)),
		},
	}
}

/**
 * Until a metric's color is set in the settings, it is picked from its name
 * (`time` for time goals), so it stays the same from day to day.
 */
export function defaultMetricColor(name: string): string {
	let hash = 0
	for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
	const color = CHART_COLORS[hash % CHART_COLORS.length]!
	// Only the names landing on red are moved: the others keep their color.
	return GOAL_COLOR_PRESETS.some((preset) => preset.value === color)
		? color
		: GOAL_COLOR_PRESETS[hash % GOAL_COLOR_PRESETS.length]!.value
}

/** A goal offered for a task of the note, or a tag, that has none yet. */
export type GoalSuggestion = {
	id: string
	key: GoalKey
	title: string
	/** The tag of a suggested tag goal, null for a task's goal. */
	tag: string | null
	/** Targets only. */
	goal: Goal
}

/** The goals carried to a day for a task (see `carriedGoals`). */
export type RecentGoals = (name: string) => Goal[]

/** An earlier day's goals, of one task or of the tags. */
export type GoalDay<G> = { date: Date; goals: G[] }

/**
 * The goals carried to a day from the earlier days holding some: the latest
 * day's, and every period goal it lacks whose latest line falls in the
 * day's period or the one before. A period goal's line may sit on only some
 * days of its period, so the latest day alone could drop it.
 */
export function carriedGoals<G extends { period: GoalPeriod }>(
	days: GoalDay<G>[],
	date: Date,
	weekStart: WeekStart,
	idOf: (goal: G) => string
): G[] {
	const [latest, ...older] = [...days].sort(
		(a, b) => b.date.valueOf() - a.date.valueOf()
	)
	if (!latest) return []
	const carried = [...latest.goals]
	const seen = new Set(carried.map(idOf))
	for (const day of older) {
		for (const goal of day.goals) {
			const id = idOf(goal)
			if (goal.period === 'day' || seen.has(id)) continue
			seen.add(id)
			if (day.date >= previousPeriodStart(date, goal.period, weekStart)) {
				carried.push(goal)
			}
		}
	}
	return carried
}

function previousPeriodStart(
	date: Date,
	period: GoalPeriod,
	weekStart: WeekStart
): Date {
	const current = periodOf(date, period, weekStart)
	return periodOf(addDays(current.start, -1), period, weekStart).start
}

/**
 * For every task of the note, the targets of its carried goals whose
 * metric (or time goal) none of its lines in the note has yet for that
 * period: a daily goal leaves its weekly one to suggest.
 */
export function goalSuggestions(
	tasks: Task[],
	recentGoals: RecentGoals
): GoalSuggestion[] {
	const names = [...new Set(tasks.map((task) => task.name))]
	return names.flatMap((name) => {
		const recent = recentGoals(name)
		const present = new Set(
			tasks
				.filter((task) => task.name === name)
				.flatMap((task) => task.goals.map(metricInPeriod))
		)
		return recent.flatMap((goal) => {
			if (present.has(metricInPeriod(goal))) return []
			const key = goalKey(name, goal)
			return [
				{
					id: goalKeyId(key),
					key,
					title: `${name} · ${goalLabel(goal)}`,
					tag: null,
					goal: targetOnly(goal),
				},
			]
		})
	})
}

/** A goal's metric within its period, regardless of unit. */
function metricInPeriod(goal: Goal): string {
	return JSON.stringify([goal.period, goalLabel(goal)])
}

/** The tag goals of the latest earlier day that the note lacks, period by period. */
export function tagGoalSuggestions(
	noteTagGoals: TagGoal[],
	recentTagGoals: TagGoal[]
): GoalSuggestion[] {
	const present = new Set(
		noteTagGoals.map((goal) => goalKeyId(tagGoalKey(goal.tag, goal.period)))
	)
	return recentTagGoals
		.filter(
			(goal) => !present.has(goalKeyId(tagGoalKey(goal.tag, goal.period)))
		)
		.map((goal) => {
			const key = tagGoalKey(goal.tag, goal.period)
			return {
				id: goalKeyId(key),
				key,
				title: goal.tag,
				tag: goal.tag,
				goal: tagTimeGoal(goal),
			}
		})
}

/** A note's suggestions: still offered, or rejected for its day. */
export type DaySuggestions = {
	offered: GoalSuggestion[]
	rejected: GoalSuggestion[]
}

/** The note's tag goals and the earlier days' that had any. */
export type DayTagGoals = { note: TagGoal[]; days: GoalDay<TagGoal>[] }

/** A task's earlier days with goals. */
export type GoalDays = (name: string) => GoalDay<Goal>[]

export function daySuggestions(
	tasks: Task[],
	goalDays: GoalDays,
	dismissals: GoalSuggestionDismissal[],
	day: string,
	tagGoals: DayTagGoals = { note: [], days: [] },
	weekStart: WeekStart = 'monday'
): DaySuggestions {
	const dismissed = dismissedOn(dismissals, day)
	const date = new Date(`${day}T00:00:00`)
	const all = [
		...goalSuggestions(tasks, (name) =>
			carriedGoals(goalDays(name), date, weekStart, metricInPeriod)
		),
		...tagGoalSuggestions(
			tagGoals.note,
			carriedGoals(tagGoals.days, date, weekStart, (goal) =>
				goalKeyId(tagGoalKey(goal.tag, goal.period))
			)
		),
	]
	return {
		offered: all.filter((s) => !dismissed.has(s.id)),
		rejected: all.filter((s) => dismissed.has(s.id)),
	}
}

/** A dismissed suggestion: for one note's day (`YYYY-MM-DD`), kept a week. */
export type GoalSuggestionDismissal = GoalKey & { day: string }

export const DISMISSALS_KEPT_DAYS = 7

/** The dismissals of the note's day, as ids. */
export function dismissedOn(
	dismissals: GoalSuggestionDismissal[],
	day: string
): Set<string> {
	return new Set(dismissals.filter((entry) => entry.day === day).map(goalKeyId))
}

/** The dismissals still worth keeping: days less than a week before today. */
export function pruneDismissals(
	dismissals: GoalSuggestionDismissal[],
	today: string
): GoalSuggestionDismissal[] {
	const limit = new Date(`${today}T00:00:00`)
	limit.setDate(limit.getDate() - DISMISSALS_KEPT_DAYS)
	return dismissals.filter(
		(entry) => new Date(`${entry.day}T00:00:00`) >= limit
	)
}

/** The dismissals without those of the day (`YYYY-MM-DD`). */
export function restoreDismissals(
	dismissals: GoalSuggestionDismissal[],
	day: string
): GoalSuggestionDismissal[] {
	return dismissals.filter((entry) => entry.day !== day)
}

/**
 * The task's lines holding each metric's result: of the metric's lines
 * (same kind and unit), the one of the shortest period.
 */
function resultLines(task: Task): (GoalLine & (MetricGoal | CheckGoal))[] {
	const holders = new Map<string, GoalLine & (MetricGoal | CheckGoal)>()
	for (const goal of task.goals) {
		if (goal.kind === 'time') continue
		const id = JSON.stringify([goal.kind, goal.metric, goalUnit(goal)])
		const held = holders.get(id)
		if (
			!held ||
			GOAL_PERIODS.indexOf(goal.period) < GOAL_PERIODS.indexOf(held.period)
		) {
			holders.set(id, goal)
		}
	}
	return [...holders.values()].sort((a, b) => a.lineIndex - b.lineIndex)
}

/**
 * A task's metric goals still to ask a result for, one per metric, on the
 * line holding its result: without one yet, or with a day's target not
 * reached (under an "at least" target, over an "at most" one). A goal
 * without a target, or judged over a period, is asked once, any result
 * recording the day. Time goals are left out, their result coming from the
 * clocks.
 */
export function unmetMetricGoals(task: Task): (MetricGoal | CheckGoal)[] {
	return resultLines(task).filter(
		(goal) =>
			goal.achieved === null ||
			(goal.kind === 'metric' &&
				goal.period === 'day' &&
				goal.target !== null &&
				(goal.atMost
					? goal.achieved > goal.target
					: goal.achieved < goal.target))
	)
}

/** The names of the tasks ticked in `after` that were not in `before`. */
export function newlyTicked(before: Task[], after: Task[]): string[] {
	const ticked = new Set(before.filter((t) => t.ticked).map((t) => t.name))
	return [
		...new Set(
			after.filter((t) => t.ticked && !ticked.has(t.name)).map((t) => t.name)
		),
	]
}

/**
 * The metric and yes/no goals of the note still without a result, target or
 * not, once per metric; a period goal names its period, a day's avoidance
 * says it counts as kept if left.
 */
export function missingResults(tasks: Task[]): string[] {
	return tasks.flatMap((task) =>
		resultLines(task)
			.filter((goal) => goal.achieved === null)
			.map((goal) => {
				const name = `${task.name} · ${goalLabel(goal)}`
				if (goal.period !== 'day')
					return `${name} (${periodPhrase(goal.period)})`
				return goal.kind === 'check' && goal.target === false
					? `${name} (counts as kept if left)`
					: name
			})
	)
}

/** End day's warning above the targets without a result. */
export const MISSING_RESULTS_MESSAGE =
	'No results entered for the following goals:'

/**
 * A suggestion's line under the ring: `/ 50 reviews`, `1h`, `No target`,
 * `Yes/no`.
 */
export function describeSuggestedTarget(goal: Goal): string {
	if (goal.kind === 'time') return formatTargetField(goal)
	if (goal.target === null) return 'No target'
	if (goal.kind === 'check') return 'Yes/no'
	return `/ ${formatTargetField(goal)} ${goalUnit(goal)}`.trim()
}

/** `"Run" · distance /10 km`: a task's goal line in a notice. */
function noticeGoal(taskName: string, goal: Goal): string {
	return `${noticeTask(taskName)} · ${formatGoal(goal)}`
}

export function describeGoalSet(taskName: string, goal: Goal): string {
	return `${NOTICE_ICON.goal} Goal set: ${noticeGoal(taskName, goal)}.`
}

/** Ends with the speed of that day, when the goal has one: `· 60 cards/h`. */
export function describeGoalRecorded(
	taskName: string,
	goal: Goal,
	speed: string | null = null
): string {
	const after = speed ? ` · ${speed}` : ''
	return `${NOTICE_ICON.goal} Recorded ${noticeGoal(taskName, goal)}${after}.`
}

export function describeGoalDeleted(taskName: string, goal: Goal): string {
	return `${NOTICE_ICON.remove} Deleted the goal ${noticeGoal(taskName, goal)}.`
}

export function describeTargetRemoved(taskName: string, goal: Goal): string {
	return `${NOTICE_ICON.remove} Removed the target of ${noticeTask(taskName)} · ${goalLabel(goal)}.`
}

export function describeTagGoalSet(goal: TagGoal): string {
	return `${NOTICE_ICON.goal} Tag goal set: ${formatTagGoal(goal)}.`
}

export function describeTagGoalDeleted(goal: TagGoal): string {
	return `${NOTICE_ICON.remove} Deleted the tag goal ${formatTagGoal(goal)}.`
}

export function describeGoalsAdded(count: number): string {
	return `${NOTICE_ICON.goal} ${count} goal${count === 1 ? '' : 's'} added to this day.`
}

function suggestions(count: number): string {
	return `${count} goal suggestion${count === 1 ? '' : 's'}`
}

export function describeSuggestionsRejected(count: number): string {
	return `${NOTICE_ICON.remove} ${suggestions(count)} rejected for this day.`
}

export function describeSuggestionsReset(count: number): string {
	return `${NOTICE_ICON.undone} ${suggestions(count)} brought back for this day.`
}

export const NO_SUGGESTION_TO_ACCEPT = `${NOTICE_ICON.info} No goal suggestion to accept for this day.`
export const NO_SUGGESTION_TO_REJECT = `${NOTICE_ICON.info} No goal suggestion to reject for this day.`
export const NO_SUGGESTION_TO_RESET = `${NOTICE_ICON.info} No rejected goal suggestion for this day.`

/**
 * Whether "at most" goals can be judged: the note's day has an end of day,
 * or is before today.
 */
export function isDayOver(
	day: { date: Date; dayEnd: Date | null },
	now: Date
): boolean {
	return day.dayEnd !== null || startOfDay(day.date) < startOfDay(now)
}
