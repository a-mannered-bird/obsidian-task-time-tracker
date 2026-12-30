import { formatGoalMinutes, isLimit } from 'core/model/goals'
import { isRunning } from 'core/model/note'
import type { Task } from 'core/model/types/tasks'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { periodPhrase, type GoalCard } from './goalCards'
import { CountdownWatch, type Countdown } from './countdownWatch'
import { goalKeyId, isGoalKey, type GoalKey } from './goalEdits'
import {
	ownGoalSound,
	soundChain,
	type GoalOwnSound,
	type SoundChain,
	type TypeSounds,
	type WarningSound,
} from './goalSounds'
import { readThresholds, type WarningThreshold } from './warningThresholds'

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

/** The type a goal's warnings play: one goal only ever plays one. */
export function warningSoundTypeOf(
	goal: GoalCard['goal'] | { atMost: boolean }
): WarningSound {
	const limit = 'kind' in goal ? isLimit(goal) : goal.atMost
	return limit ? 'limit-near' : 'almost-there'
}

/** The minutes still left before a time goal's target, null without one. */
function minutesLeft(card: GoalCard): number | null {
	if (card.goal.kind !== 'time' || card.target === null) return null
	return card.target - (card.achieved ?? 0)
}

/** A goal as the countdown of its running clocks. */
type GoalCountdown = Countdown & { card: GoalCard }

function goalCountdown(card: GoalCard): GoalCountdown {
	return {
		id: card.id,
		target: card.target,
		left: minutesLeft(card),
		running: card.running,
		open: card.state === 'open',
		card,
	}
}

/** The goals' warnings given so far (see CountdownWatch). */
export class GoalWarningWatch {
	private watch = new CountdownWatch()

	/** The goals warning now; `before`: as they were before this change. */
	observe(
		path: string,
		cards: GoalCard[],
		before: GoalCard[] | null,
		thresholds: (card: GoalCard) => WarningThreshold[]
	): GoalCard[] {
		return this.watch
			.observe(
				path,
				cards.map(goalCountdown),
				before && before.map(goalCountdown),
				({ card }) => thresholds(card)
			)
			.map(({ card }) => card)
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
		if (!this.watch.knows(path)) return
		const periodCards = cards.filter((card) => card.goal.period !== 'day')
		this.observe(path, periodCards, null, thresholds)
	}

	forget(path: string): void {
		this.watch.forget(path)
	}
}

/**
 * Whether a warning given for the goal still holds: its clock runs, and the
 * goal is not crossed yet.
 */
export function isWarningStanding(card: GoalCard): boolean {
	return card.running && card.state === 'open' && minutesLeft(card) !== null
}

/** The notice of a goal coming close to its limit or its target. */
export function describeWarning(card: GoalCard): string {
	const left = formatGoalMinutes(Math.ceil(minutesLeft(card) ?? 0))
	const owner = card.tag ?? noticeTask(card.key.taskName)
	const done = formatGoalMinutes(Math.floor(card.achieved ?? 0))
	const target = formatGoalMinutes(card.target ?? 0)
	const period = periodPhrase(card.goal.period)
	const when = period ? ` ${period}` : ''
	return isLimit(card.goal)
		? `${NOTICE_ICON.timeLeft} ${left} left${when}: ${owner} · ${done} of at most ${target}.`
		: `${NOTICE_ICON.timeLeft} ${left} to go${when}: ${owner} · ${done} of ${target}.`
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
	warnings: GoalCard[],
	sounds: TypeSounds,
	goalWarningSounds: GoalOwnSound[] = []
): SoundChain {
	const audible = warnings.flatMap((card) => {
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
