import { formatGoalMinutes, isLimit } from 'core/model/goals'
import { isRunning } from 'core/model/note'
import type { Task } from 'core/model/types/tasks'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { periodPhrase, type GoalCard } from './goalCards'
import { goalKeyId, isGoalKey, type GoalKey } from './goalEdits'
import {
	ownGoalSound,
	soundChain,
	type GoalOwnSound,
	type SoundChain,
	type TypeSounds,
	type WarningSound,
} from './goalSounds'

export type WarningUnit = 'minutes' | 'percent'

/** "5m before" the target, or "at 80%" of it. */
export type WarningThreshold = { unit: WarningUnit; value: number }

/** The warnings of the goals following their kind's. */
export type TypeWarnings = {
	atMost: WarningThreshold[]
	atLeast: WarningThreshold[]
}

/** The goals following one list of warnings: limits, or targets. */
export type WarningKind = keyof TypeWarnings

export const WARNING_KIND_NAMES: Record<WarningKind, string> = {
	atMost: 'Warnings before a limit',
	atLeast: 'Warnings before a target',
}

export const DEFAULT_TYPE_WARNINGS: TypeWarnings = {
	atMost: [{ unit: 'minutes', value: 5 }],
	atLeast: [],
}

/** The threshold a new row starts with. */
export const NEW_WARNING: WarningThreshold = { unit: 'minutes', value: 5 }

export const WARNING_UNIT_NAMES: Record<WarningUnit, string> = {
	minutes: 'min before',
	percent: '% of target',
}

const WARNING_STEPS: Record<WarningUnit, number> = {
	minutes: 1,
	percent: 5,
}

const LARGEST_SHARE = 99

/**
 * A step of the stepper: a minute, or 5% onto a multiple of 5 (82% goes to
 * 85% or 80%), never under 1 nor, for a share, over 99%.
 */
export function stepThreshold(
	threshold: WarningThreshold,
	direction: 1 | -1
): WarningThreshold {
	const step = WARNING_STEPS[threshold.unit]
	const onGrid =
		direction === 1
			? Math.floor(threshold.value / step) * step + step
			: Math.ceil(threshold.value / step) * step - step
	const largest = threshold.unit === 'percent' ? LARGEST_SHARE : Infinity
	return { ...threshold, value: Math.min(largest, Math.max(1, onGrid)) }
}

/** The same number in another unit, brought under 100 for a share. */
export function thresholdInUnit(
	threshold: WarningThreshold,
	unit: WarningUnit
): WarningThreshold {
	const largest = unit === 'percent' ? LARGEST_SHARE : Infinity
	return { unit, value: Math.min(largest, threshold.value) }
}

export function isWarningUnit(value: unknown): value is WarningUnit {
	return value === 'minutes' || value === 'percent'
}

/** A whole number above 0; a share also under 100, which would warn on reaching it. */
export function isValidThreshold({ unit, value }: WarningThreshold): boolean {
	return (
		Number.isInteger(value) && value > 0 && (unit === 'minutes' || value < 100)
	)
}

function isThreshold(value: unknown): value is WarningThreshold {
	return (
		typeof value === 'object' &&
		value !== null &&
		'unit' in value &&
		isWarningUnit(value.unit) &&
		'value' in value &&
		typeof value.value === 'number' &&
		isValidThreshold({ unit: value.unit, value: value.value })
	)
}

/**
 * Most time left first. A share and a duration only compare against a
 * target, which the settings do not have: shares come first, as a share
 * worth warning about usually leaves more than a few minutes.
 */
export function sortThresholds(
	thresholds: WarningThreshold[]
): WarningThreshold[] {
	const shares = thresholds
		.filter(({ unit }) => unit === 'percent')
		.sort((a, b) => a.value - b.value)
	const durations = thresholds
		.filter(({ unit }) => unit === 'minutes')
		.sort((a, b) => b.value - a.value)
	return [...shares, ...durations]
}

function readThresholds(saved: unknown): WarningThreshold[] | null {
	if (!Array.isArray(saved)) return null
	return sortThresholds(saved.filter(isThreshold))
}

/** The saved warnings, each kind at its default when missing or unreadable. */
export function readTypeWarnings(saved: unknown): TypeWarnings {
	if (typeof saved !== 'object' || saved === null) return DEFAULT_TYPE_WARNINGS
	return {
		atMost:
			readThresholds('atMost' in saved ? saved.atMost : null) ??
			DEFAULT_TYPE_WARNINGS.atMost,
		atLeast:
			readThresholds('atLeast' in saved ? saved.atLeast : null) ??
			DEFAULT_TYPE_WARNINGS.atLeast,
	}
}

/** A goal's own warnings, replacing its kind's; empty: no warnings. */
export type GoalOwnWarnings = { key: GoalKey; thresholds: WarningThreshold[] }

/** The goal's own warnings; null when it follows its kind's. */
export function ownGoalWarnings(
	goalWarnings: GoalOwnWarnings[],
	key: GoalKey
): WarningThreshold[] | null {
	const id = goalKeyId(key)
	return (
		goalWarnings.find((entry) => goalKeyId(entry.key) === id)?.thresholds ??
		null
	)
}

/** The goals' own warnings as saved, their thresholds read as a kind's are. */
export function readGoalWarnings(saved: unknown): GoalOwnWarnings[] {
	if (!Array.isArray(saved)) return []
	return saved.flatMap((value: unknown) => {
		if (typeof value !== 'object' || value === null) return []
		if (!('key' in value) || !isGoalKey(value.key)) return []
		const thresholds = readThresholds(
			'thresholds' in value ? value.thresholds : null
		)
		return thresholds ? [{ key: value.key, thresholds }] : []
	})
}

/** The thresholds a goal follows: its own, else its kind's. */
export function cardThresholds(
	card: Pick<GoalCard, 'key' | 'goal'>,
	warnings: TypeWarnings,
	goalWarnings: GoalOwnWarnings[] = []
): WarningThreshold[] {
	return (
		ownGoalWarnings(goalWarnings, card.key) ??
		(isLimit(card.goal) ? warnings.atMost : warnings.atLeast)
	)
}

/** `at 80%`, `5m before`, joined; "No warnings" for none. */
export function describeThresholds(thresholds: WarningThreshold[]): string {
	if (thresholds.length === 0) return 'No warnings'
	return sortThresholds(thresholds)
		.map(({ unit, value }) =>
			unit === 'percent' ? `at ${value}%` : `${formatGoalMinutes(value)} before`
		)
		.join(', ')
}

/** The type a goal's warnings play: one goal only ever plays one. */
export function warningSoundTypeOf(
	goal: GoalCard['goal'] | { atMost: boolean }
): WarningSound {
	const limit = 'kind' in goal ? isLimit(goal) : goal.atMost
	return limit ? 'limit-near' : 'almost-there'
}

/**
 * The minutes left at which a target of `target` minutes warns, most first.
 * A share is rounded to the minute, and thresholds landing on the same one
 * warn once. One leaving no room (as long as the target, or longer) is
 * skipped: it would warn as soon as the clock starts.
 */
export function warningMinutes(
	thresholds: WarningThreshold[],
	target: number
): number[] {
	const minutes = thresholds
		.filter(isValidThreshold)
		.map(({ unit, value }) =>
			unit === 'minutes' ? value : Math.round((target * (100 - value)) / 100)
		)
		.filter((left) => left > 0 && left < target)
	return [...new Set(minutes)].sort((a, b) => b - a)
}

/** The minutes still left before a time goal's target, null without one. */
function minutesLeft(card: GoalCard): number | null {
	if (card.goal.kind !== 'time' || card.target === null) return null
	return card.target - (card.achieved ?? 0)
}

export type GoalWarning = {
	card: GoalCard
	/** Whole minutes left, rounded up: what the notice says. */
	left: number
}

/**
 * The warnings given so far, by note and goal: the minutes left of each
 * threshold passed. A note met for the first time warns at once when a
 * clock runs inside a threshold, as Obsidian starting then is like a clock
 * started there.
 */
export class GoalWarningWatch {
	private given = new Map<string, Map<string, Set<number>>>()

	/**
	 * The goals warning now. A threshold warns when its goal's running clock
	 * reaches it, or a clock starts past it; one reached by the change of the
	 * note alone (a target lowered, a clock line edited) is only marked as
	 * given, the number being in view. `before` holds the goals as the note
	 * was before this change, read at the same time: a tick passes none.
	 * Several thresholds reached at once warn once, as the nearest. One
	 * warns again once the time left goes back above it.
	 */
	observe(
		path: string,
		cards: GoalCard[],
		before: GoalCard[] | null,
		thresholds: (card: GoalCard) => WarningThreshold[]
	): GoalWarning[] {
		const known = this.given.get(path)
		const given = known ?? new Map<string, Set<number>>()
		this.given.set(path, given)
		const warnings: GoalWarning[] = []
		for (const card of cards) {
			const left = minutesLeft(card)
			if (left === null || card.target === null) continue
			const marks = given.get(card.id) ?? new Set<number>()
			given.set(card.id, marks)
			for (const mark of marks) if (mark < left) marks.delete(mark)
			if (!card.running) continue
			const reached = warningMinutes(thresholds(card), card.target).filter(
				(mark) => mark >= left && !marks.has(mark)
			)
			if (reached.length === 0) continue
			for (const mark of reached) marks.add(mark)
			if (card.state !== 'open') continue
			const was = before?.find(({ id }) => id === card.id)
			if (known && before && !was) continue
			const leftBefore = was?.running ? minutesLeft(was) : null
			const byTime = reached.filter(
				(mark) => leftBefore === null || leftBefore <= mark
			)
			if (byTime.length) warnings.push({ card, left: Math.ceil(left) })
		}
		return warnings
	}

	/**
	 * Another note changed from outside: the thresholds it made the goals
	 * adding up several days pass are marked as given, without a warning.
	 */
	settlePeriods(
		path: string,
		cards: GoalCard[],
		thresholds: (card: GoalCard) => WarningThreshold[]
	): void {
		if (!this.given.has(path)) return
		const periodCards = cards.filter((card) => card.goal.period !== 'day')
		this.observe(path, periodCards, null, thresholds)
	}

	forget(path: string): void {
		this.given.delete(path)
	}
}

/** The notice of a goal coming close to its limit or its target. */
export function describeWarning({ card, left }: GoalWarning): string {
	const owner = card.tag ?? noticeTask(card.key.taskName)
	const done = formatGoalMinutes(Math.floor(card.achieved ?? 0))
	const target = formatGoalMinutes(card.target ?? 0)
	const period = periodPhrase(card.goal.period)
	const when = period ? ` ${period}` : ''
	return isLimit(card.goal)
		? `${NOTICE_ICON.timeLeft} ${formatGoalMinutes(left)} left${when}: ${owner} · ${done} of at most ${target}.`
		: `${NOTICE_ICON.timeLeft} ${formatGoalMinutes(left)} to go${when}: ${owner} · ${done} of ${target}.`
}

/**
 * The running tasks whose clocks count toward the goal: its task, or for a
 * tag goal every running task carrying the tag.
 */
export function runningTaskNames(card: GoalCard, tasks: Task[]): string[] {
	return tasks
		.filter(
			(task) =>
				isRunning(task) &&
				(card.tag === null
					? task.name === card.key.taskName
					: task.tags.includes(card.tag))
		)
		.map((task) => task.name)
}

/**
 * The one sound the warnings of a change play, if any. As with crossings,
 * each goal plays its own warning sound, else its type's; the muted ones
 * are left out first, then a limit coming close wins over a target, and
 * among the goals of that type one with a sound of its own wins.
 */
export function warningSound(
	warnings: GoalWarning[],
	sounds: TypeSounds,
	goalWarningSounds: GoalOwnSound[] = []
): SoundChain {
	const audible = warnings.flatMap(({ card }) => {
		const type = warningSoundTypeOf(card.goal)
		const own = ownGoalSound(goalWarningSounds, card.key)
		const choice = own ?? sounds[type]
		return choice === 'none' ? [] : [{ type, own, choice }]
	})
	const type = audible.some(({ type }) => type === 'limit-near')
		? 'limit-near'
		: 'almost-there'
	const ofType = audible.filter((entry) => entry.type === type)
	const played = ofType.find(({ own }) => own !== null) ?? ofType[0]
	if (!played) return []
	return soundChain(
		played.choice,
		type,
		played.own === null ? null : sounds[type]
	)
}
