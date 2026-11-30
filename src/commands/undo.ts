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
} from 'core/history'
import type { Notice } from 'obsidian'
import { CONTROL_COMMANDS } from 'core/shortcuts'
import { showNotice } from 'ui/notice'
import { showActionNotice, type NoticeAction } from 'ui/undoNotice'
import type TaskTimeTracker from '../main'
import { historyNotes } from './target'

/**
 * Only the latest action's notice keeps its buttons: once another action,
 * an undo or a redo lands, its Undo would no longer act on what it tells.
 */
let latestNotice: Notice | null = null

function showHistoryNotice(message: string, actions: NoticeAction[]): void {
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
): void {
	if (!plugin.history.commit(edit, message)) return
	showHistoryNotice(message, [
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

/** Revert the latest action on the notes. */
export async function undoLatest(plugin: TaskTimeTracker): Promise<void> {
	const outcome = await plugin.history.undo(historyNotes(plugin))
	report(outcome, NOTHING_TO_UNDO, 'reverse', describeUndone)
}

/** Apply the latest undone action again. */
export async function redoLatest(plugin: TaskTimeTracker): Promise<void> {
	const outcome = await plugin.history.redo(historyNotes(plugin))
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

export function registerHistory(plugin: TaskTimeTracker): void {
	plugin.addCommand({
		id: CONTROL_COMMANDS.undo,
		name: 'Undo last tracking change',
		icon: 'undo-2',
		callback: () => void undoLatest(plugin),
	})
	plugin.addCommand({
		id: CONTROL_COMMANDS.redo,
		name: 'Redo tracking change',
		icon: 'redo-2',
		callback: () => void redoLatest(plugin),
	})
	plugin.registerEvent(
		plugin.app.vault.on('rename', (file, oldPath) =>
			plugin.history.renamed(oldPath, file.path)
		)
	)
}
