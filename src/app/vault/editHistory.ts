import {
	describeRedone,
	describeRefused,
	describeUndone,
	HISTORY_BUSY_NOTICE,
	NOTHING_TO_REDO,
	NOTHING_TO_UNDO,
	type Edit,
	type HistoryEntry,
	type HistoryOutcome,
} from 'core/history/history'
import type { Notice } from 'obsidian'
import { showNotice } from 'app/kit/notice'
import { showActionNotice, type NoticeAction } from 'app/kit/undoNotice'
import type TaskTimeTracker from 'main'
import { historyTargets } from './target'

/**
 * Only the latest action's notice keeps its buttons: once another action,
 * an undo or a redo lands, its Undo would no longer act on what it tells.
 */
let latestNotice: Notice | null = null

function showHistoryNotice(message: string, actions: NoticeAction[]): Notice {
	latestNotice?.hide()
	const notice = showActionNotice(
		message,
		actions.map(({ label, run }) => ({
			label,
			run: () => {
				notice.hide()
				run()
			},
		}))
	)
	latestNotice = notice
	return notice
}

/**
 * End the action `edit` recorded, as the latest entry of the history, and
 * tell what it wrote with Undo (after `actions`). Nothing shows when it
 * wrote nothing.
 */
export function showUndoNotice(
	plugin: TaskTimeTracker,
	edit: Edit,
	message: string,
	actions: NoticeAction[] = []
): Notice | null {
	if (!plugin.history.commit(edit, message)) return null
	return showHistoryNotice(message, [
		...actions,
		{ label: 'Undo', run: () => void undoLatest(plugin) },
	])
}

/** End an action that tells nothing of its own (a move, a goal step). */
export function commitSilently(
	plugin: TaskTimeTracker,
	edit: Edit,
	message: string
): void {
	if (plugin.history.commit(edit, message)) hideLatestNotice()
}

function hideLatestNotice(): void {
	latestNotice?.hide()
	latestNotice = null
}

/** Revert the latest action. */
export async function undoLatest(plugin: TaskTimeTracker): Promise<void> {
	const outcome = await plugin.history.undo(historyTargets(plugin))
	report(outcome, NOTHING_TO_UNDO, 'reverse', describeUndone)
}

/** Apply the latest undone action again. */
export async function redoLatest(plugin: TaskTimeTracker): Promise<void> {
	const outcome = await plugin.history.redo(historyTargets(plugin))
	report(outcome, NOTHING_TO_REDO, 'forward', describeRedone)
}

function report(
	outcome: HistoryOutcome,
	nothing: string,
	direction: 'reverse' | 'forward',
	describeDone: (entry: HistoryEntry) => string
): void {
	switch (outcome.kind) {
		case 'empty':
			showNotice(nothing)
			return
		case 'done':
			hideLatestNotice()
			showNotice(describeDone(outcome.entry))
			return
		case 'refused':
			hideLatestNotice()
			showNotice(describeRefused(outcome.entry, direction))
			return
		case 'busy':
			showNotice(HISTORY_BUSY_NOTICE)
			return
		case 'running':
			return
	}
}
