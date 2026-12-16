import type { TagGoal, TimeGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { formatGoalMinutes, isLimit } from 'core/model/goals'
import { NOTICE_ICON, noticeIconOf, noticeTask } from 'core/model/noticeText'
import type { ShownIcon } from 'core/model/icons'
import { formatClockMinutes } from 'core/model/time'
import {
	goalCards,
	goalLabel,
	heldByDayEnd,
	isDayOver,
	tagGoalCards,
	type GoalCard,
	type GoalCardState,
	describeCardGoal,
	periodPhrase,
	type PeriodNotes,
} from './goalCards'

/**
 * Each goal's state by card id, as last shown; `unjudged` for a goal
 * without a target, which neither counts as reached nor as missed.
 */
export type GoalStates = ReadonlyMap<string, GoalCardState | 'unjudged'>

export function goalStates(cards: GoalCard[]): GoalStates {
	return new Map(
		cards.map((card) => [
			card.id,
			card.target === null ? 'unjudged' : card.state,
		])
	)
}

/** The goals not reached in `before` that have no target any more. */
export function cardsReleased(
	before: GoalStates,
	cards: GoalCard[]
): GoalCard[] {
	return cards.filter((card) => {
		const was = before.get(card.id)
		return card.target === null && (was === 'open' || was === 'over')
	})
}

/**
 * The goals reached since `before`. A card new since then counts as open
 * before, so a goal set already reached counts too. An "at most" goal is
 * reached only from open, by its day ending under the limit: one going from
 * over to done had its limit raised (or was added on a day already over),
 * which is no achievement.
 */
export function cardsReached(before: GoalStates, cards: GoalCard[]): string[] {
	return cards
		.filter((card) => {
			if (card.state !== 'done') return false
			const was = before.get(card.id)
			return isLimit(card.goal) ? was === 'open' : was !== 'done'
		})
		.map((card) => card.id)
}

/** The "at most" goals that went over their limit since `before`. */
export function cardsWentOver(before: GoalStates, cards: GoalCard[]): string[] {
	return cards
		.filter((card) => card.state === 'over' && before.get(card.id) !== 'over')
		.map((card) => card.id)
}

/** Reached: a goal turned done. Over: an "at most" goal went over its limit. */
export type GoalSound = 'reached' | 'over'

export type GoalCrossing = {
	card: GoalCard
	sound: GoalSound
	/** Caused by a target typed in the goal's card, which already shows it. */
	fromCard?: boolean
}

/** The goals that went over their limit, then those reached, since `before`. */
export function goalCrossings(
	before: GoalStates,
	cards: GoalCard[]
): GoalCrossing[] {
	const over = new Set(cardsWentOver(before, cards))
	const reached = new Set(cardsReached(before, cards))
	return [
		...cards
			.filter((card) => over.has(card.id))
			.map((card) => ({ card, sound: 'over' as const })),
		...cards
			.filter((card) => reached.has(card.id))
			.map((card) => ({ card, sound: 'reached' as const })),
	]
}

/**
 * The crossings worth a notice: only time goals, whose progress comes from
 * the clocks. A metric result is typed by the user, who needs no telling,
 * and so is a time target typed in the goal's card.
 * An "at most" goal only warns when it goes over: ending the day under its
 * limit is no news.
 */
export function noticedCrossings(crossings: GoalCrossing[]): GoalCrossing[] {
	return crossings.filter(isNoticed)
}

function isNoticed({ card, sound, fromCard }: GoalCrossing): boolean {
	return (
		!fromCard &&
		card.goal.kind === 'time' &&
		(sound === 'over' || !isLimit(card.goal))
	)
}

/**
 * The crossings worth a sound: every goal reached or gone over, even a
 * metric result just typed, as a reward or a warning. Only a limit held by
 * its day ending stays silent, and a yes/no goal answered "not done", a
 * choice rather than a slip.
 */
export function soundedCrossings(crossings: GoalCrossing[]): GoalCrossing[] {
	return crossings.filter(({ card, sound }) =>
		sound === 'over'
			? !(card.goal.kind === 'check' && card.goal.target === true)
			: !heldByDayEnd(card.goal)
	)
}

/**
 * The one sound a change of the note's goals plays, if any: the warning wins
 * over the success when both happen at once.
 */
export function crossingSound(crossings: GoalCrossing[]): GoalSound | null {
	if (crossings.some((crossing) => crossing.sound === 'over')) return 'over'
	return crossings.length ? 'reached' : null
}

/**
 * The notice naming the goal behind a sound; `at`, for a limit gone over
 * told later, says when it happened. A goal reached starts with `icon`,
 * the goal's own, in place of the generic target.
 */
export function describeCrossing(
	{ card, sound }: GoalCrossing,
	at: Date | null = null,
	icon: ShownIcon | null = null
): string {
	const owner = card.tag ?? noticeTask(card.key.taskName)
	const period = periodPhrase(card.goal.period)
	if (sound === 'reached') {
		const reached = period ? `Goal reached ${period}` : 'Goal reached'
		return `${noticeIconOf('goal', icon)} ${reached}: ${owner} · ${describeCardGoal(card)}.`
	}
	const when = at
		? ` at ${formatClockMinutes(at.getHours() * 60 + at.getMinutes())}`
		: ''
	if (card.goal.kind === 'check') {
		const slipped = period ? `Slipped ${period}` : 'Slipped'
		const goal =
			card.goal.period === 'day'
				? goalLabel(card.goal)
				: `${card.goal.metric} · ${card.achieved ?? 0} days for at most ${card.target ?? 0}`
		return `${NOTICE_ICON.warning} ${slipped}${when}: ${owner} · ${goal}.`
	}
	const goal =
		card.goal.kind === 'metric'
			? describeCardGoal(card)
			: `${formatGoalMinutes(Math.floor(card.achieved ?? 0))} for at most ${formatGoalMinutes(card.target ?? 0)}`
	const over = period ? `Over ${period}'s limit` : 'Over the limit'
	return `${NOTICE_ICON.warning} ${over}${when}: ${owner} · ${goal}.`
}

/** Every goal card of a note: its tasks' goals, then its tag goals. */
export function noteGoalCards(
	note: { date: Date; dayEnd: Date | null; tasks: Task[]; tagGoals: TagGoal[] },
	now: Date,
	periods: PeriodNotes
): GoalCard[] {
	const dayOver = isDayOver(note, now)
	const context = { ...periods, date: note.date }
	return [
		...goalCards(note.tasks, now, dayOver, context),
		...tagGoalCards(note.tagGoals, note.tasks, now, dayOver, context),
	]
}

/**
 * Each note's goal states as last seen, to tell what crossed since. A note
 * met for the first time only sets the baseline: goals already done or over
 * by then are no news.
 */
export class GoalCrossingWatch {
	private states = new Map<string, GoalStates>()
	/** Targets typed in cards and not seen in their note yet, by card id. */
	private cardTargets = new Map<string, Map<string, TimeGoal>>()

	/**
	 * Announce a target about to be written from a goal's card. Kept until the
	 * note is seen with it: a minute tick can still read the note before.
	 */
	expectCardTarget(path: string, cardId: string, goal: TimeGoal): void {
		const targets = this.cardTargets.get(path) ?? new Map<string, TimeGoal>()
		this.cardTargets.set(path, targets.set(cardId, goal))
	}

	/** The announced target was not written after all. */
	dropCardTarget(path: string, cardId: string): void {
		this.cardTargets.get(path)?.delete(cardId)
	}

	/**
	 * The crossings since the note was last seen; for a note not seen yet,
	 * since `before` (its cards from an earlier read), if any.
	 */
	observe(
		path: string,
		cards: GoalCard[],
		before: GoalCard[] | null = null
	): GoalCrossing[] {
		return this.observeChange(path, cards, before).crossings
	}

	/** The crossings, and the goals not reached that lost their target. */
	observeChange(
		path: string,
		cards: GoalCard[],
		before: GoalCard[] | null = null
	): { crossings: GoalCrossing[]; released: GoalCard[] } {
		const known = this.states.get(path) ?? (before && goalStates(before))
		this.states.set(path, goalStates(cards))
		const fromCards = this.takeCardTargets(path, cards)
		if (!known) return { crossings: [], released: [] }
		return {
			crossings: goalCrossings(known, cards).map((crossing) => ({
				...crossing,
				fromCard: fromCards.has(crossing.card.id),
			})),
			released: cardsReleased(known, cards),
		}
	}

	/**
	 * Another note changed from outside: the goals adding up several days
	 * move with it, and what they crossed is no news. The day's goals, which
	 * it cannot change, keep their baseline.
	 */
	settlePeriods(path: string, cards: GoalCard[]): void {
		const known = this.states.get(path)
		if (!known) return
		const periodCards = cards.filter((card) => card.goal.period !== 'day')
		this.states.set(path, new Map([...known, ...goalStates(periodCards)]))
	}

	/** The cards now showing the target announced for them. */
	private takeCardTargets(path: string, cards: GoalCard[]): Set<string> {
		const targets = this.cardTargets.get(path)
		const taken = new Set<string>()
		for (const { id, goal } of cards) {
			const typed = targets?.get(id)
			if (
				goal.kind !== 'time' ||
				typed?.minutes !== goal.minutes ||
				typed.atMost !== goal.atMost
			)
				continue
			targets?.delete(id)
			taken.add(id)
		}
		return taken
	}

	forget(path: string): void {
		this.states.delete(path)
		this.cardTargets.delete(path)
	}

	get paths(): string[] {
		return [...this.states.keys()]
	}
}
