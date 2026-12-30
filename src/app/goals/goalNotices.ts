import { isLimit } from 'core/model/goals'
import type { GoalCard } from 'core/goals/goalCards'
import { describeCrossing, type GoalCrossing } from 'core/goals/goalCrossings'
import type { ShownIcon } from 'core/model/icons'
import { describeWarning, isWarningStanding } from 'core/goals/goalWarnings'
import type { MissedCrossing } from 'core/goals/missedCrossings'
import {
	hideKeptNotice,
	showKeptNotice,
	updateKeptNotice,
} from 'app/kit/keptNotice'
import { ACTION_NOTICE_DURATION } from 'app/kit/notice'

/** The note behind each goal's warning, by card id, while its notice is one. */
const warned = new Map<string, string>()

const CELEBRATION_ID = 'all-goals'

/** The notice of a goal, by card id: one crossing again replaces its own. */
function showCrossing(id: string, message: string): void {
	warned.delete(id)
	showKeptNotice(id, message)
}

/** One notice per goal behind a sound. */
export function showCrossingNotices(
	crossings: GoalCrossing[],
	iconOf: (card: GoalCard) => ShownIcon
): void {
	for (const crossing of crossings)
		showCrossing(
			crossing.card.id,
			describeCrossing(crossing, null, iconOf(crossing.card))
		)
}

/** One notice per limit gone over while no alert could tell it. */
export function showMissedNotices(
	missed: MissedCrossing[],
	iconOf: (card: GoalCard) => ShownIcon
): void {
	for (const crossing of missed)
		showCrossing(
			crossing.card.id,
			describeCrossing(crossing, crossing.at, iconOf(crossing.card))
		)
}

/**
 * One notice per goal warning, replacing the goal's last one; an "at most"
 * goal's offers to stop its clocks.
 */
export function showWarningNotices(
	path: string,
	warnings: GoalCard[],
	stop: (card: GoalCard) => void
): void {
	for (const card of warnings) {
		showKeptNotice(
			card.id,
			describeWarning(card),
			isLimit(card.goal) ? [{ label: 'Stop clock', run: () => stop(card) }] : []
		)
		warned.set(card.id, path)
	}
}

/**
 * The note's warnings with the figures of its goals as they are now, closed
 * once they no longer hold; without cards, all of them close.
 */
export function refreshWarningNotices(path: string, cards: GoalCard[]): void {
	for (const [id, warnedPath] of warned) {
		if (warnedPath !== path) continue
		const card = cards.find((other) => other.id === id)
		if (card && isWarningStanding(card)) {
			updateKeptNotice(id, describeWarning(card))
			continue
		}
		warned.delete(id)
		hideKeptNotice(id)
	}
}

export function showCelebrationNotice(
	message: string,
	seeIt: () => void
): void {
	showKeptNotice(CELEBRATION_ID, message, [{ label: 'See it', run: seeIt }], {
		duration: ACTION_NOTICE_DURATION,
	})
}
