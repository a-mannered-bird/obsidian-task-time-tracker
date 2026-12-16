import type { Notice } from 'obsidian'
import { isLimit } from 'core/model/goals'
import type { GoalCard } from 'core/goals/goalCards'
import { describeCrossing, type GoalCrossing } from 'core/goals/goalCrossings'
import type { ShownIcon } from 'core/model/icons'
import { describeWarning, type GoalWarning } from 'core/goals/goalWarnings'
import type { MissedCrossing } from 'core/goals/missedCrossings'
import { showSystemNotice } from 'app/kit/systemNotice'
import { showActionNotice, type NoticeAction } from 'app/kit/undoNotice'

/** The notice of each goal by card id: a goal crossing again replaces its own. */
const shown = new Map<string, Notice>()

/** The goals whose notice is a warning, closed once their clock stops. */
const warned = new Set<string>()

const CELEBRATION_ID = 'all-goals'

/** A notice kept until dismissed, replacing the last one of the same id. */
function showKept(id: string, message: string, action?: NoticeAction): void {
	shown.get(id)?.hide()
	warned.delete(id)
	const dismiss = () => {
		notice.hide()
		if (shown.get(id) !== notice) return
		shown.delete(id)
		warned.delete(id)
	}
	const actions: NoticeAction[] = [{ label: 'Dismiss', run: dismiss }]
	if (action) {
		actions.unshift({
			label: action.label,
			run: () => {
				dismiss()
				action.run()
			},
		})
	}
	const notice = showActionNotice(message, actions, 0)
	shown.set(id, notice)
	showSystemNotice(message)
}

/** One notice per goal behind a sound. */
export function showCrossingNotices(
	crossings: GoalCrossing[],
	iconOf: (card: GoalCard) => ShownIcon
): void {
	for (const crossing of crossings)
		showKept(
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
		showKept(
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
		showKept(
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
		if (!warned.delete(id)) continue
		shown.get(id)?.hide()
		shown.delete(id)
	}
}

export function showCelebrationNotice(
	message: string,
	seeIt: () => void
): void {
	showKept(CELEBRATION_ID, message, { label: 'See it', run: seeIt })
}

export function hideGoalNotices(): void {
	for (const notice of shown.values()) notice.hide()
	shown.clear()
	warned.clear()
}
