import type { Notice } from 'obsidian'
import { showSystemNotice } from './systemNotice'
import { createActionNotice, type NoticeAction } from './undoNotice'

type Kept = { notice: Notice; setText: (message: string) => void }

/** The notices kept until dismissed, by what they are about. */
const shown = new Map<string, Kept>()

/**
 * A notice kept until dismissed, replacing the last one of the same id;
 * also the system's while Obsidian is in the background.
 */
export function showKeptNotice(
	id: string,
	message: string,
	actions: readonly NoticeAction[] = []
): void {
	hideKeptNotice(id)
	const dismiss = () => {
		kept.notice.hide()
		if (shown.get(id) === kept) shown.delete(id)
	}
	const buttons: NoticeAction[] = [
		...actions.map(({ label, run }) => ({
			label,
			run: () => {
				dismiss()
				run()
			},
		})),
		{ label: 'Dismiss', run: dismiss },
	]
	const kept = createActionNotice(message, buttons, 0)
	shown.set(id, kept)
	showSystemNotice(message)
}

/** Another text in the notice of this id, if it is still there. */
export function updateKeptNotice(id: string, message: string): void {
	shown.get(id)?.setText(message)
}

export function hideKeptNotice(id: string): void {
	shown.get(id)?.notice.hide()
	shown.delete(id)
}

export function hideKeptNotices(): void {
	for (const { notice } of shown.values()) notice.hide()
	shown.clear()
}
