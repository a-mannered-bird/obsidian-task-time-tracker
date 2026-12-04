import type { Notice } from 'obsidian'
import { describeCrossing, type GoalCrossing } from 'core/goals/goalCrossings'
import { showActionNotice, type NoticeAction } from 'app/kit/undoNotice'

/** The notice of each goal by card id: a goal crossing again replaces its own. */
const shown = new Map<string, Notice>()

const CELEBRATION_ID = 'all-goals'

/** A notice kept until dismissed, replacing the last one of the same id. */
function showKept(id: string, message: string, action?: NoticeAction): void {
	shown.get(id)?.hide()
	const dismiss = () => {
		notice.hide()
		if (shown.get(id) === notice) shown.delete(id)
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
}

/** One notice per goal behind a sound. */
export function showCrossingNotices(crossings: GoalCrossing[]): void {
	for (const crossing of crossings)
		showKept(crossing.card.id, describeCrossing(crossing))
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
}
