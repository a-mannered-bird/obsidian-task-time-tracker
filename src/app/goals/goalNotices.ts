import { isLimit } from 'core/model/goals'
import type { GoalCard } from 'core/goals/goalCards'
import { describeCrossing, type GoalCrossing } from 'core/goals/goalCrossings'
import type { ShownIcon } from 'core/model/icons'
import { describeWarning, type GoalWarning } from 'core/goals/goalWarnings'
import type { MissedCrossing } from 'core/goals/missedCrossings'
import { hideKeptNotice, showKeptNotice } from 'app/kit/keptNotice'

/** The goals whose notice is a warning, closed once their clock stops. */
const warned = new Set<string>()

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
	warnings: GoalWarning[],
	stop: (warning: GoalWarning) => void
): void {
	for (const warning of warnings) {
		const { card } = warning
		showKeptNotice(
			card.id,
			describeWarning(warning),
			isLimit(card.goal)
				? { label: 'Stop clock', run: () => stop(warning) }
				: undefined
		)
		warned.add(card.id)
	}
}

/** Close the warnings of these goals, their clocks stopped. */
export function hideWarningNotices(cardIds: string[]): void {
	for (const id of cardIds) {
		if (warned.delete(id)) hideKeptNotice(id)
	}
}

export function showCelebrationNotice(
	message: string,
	seeIt: () => void
): void {
	showKeptNotice(CELEBRATION_ID, message, { label: 'See it', run: seeIt })
}
