import { Notice } from 'obsidian'
import { ACTION_NOTICE_DURATION, appendNoticeText } from './notice'

export type NoticeAction = { label: string; run: () => void }

/** Notice telling what happened, with buttons acting on it; 0 keeps it. */
export function showActionNotice(
	message: string,
	actions: NoticeAction[],
	duration = ACTION_NOTICE_DURATION
): Notice {
	const fragment = new DocumentFragment()
	appendNoticeText(fragment.createDiv(), message)
	const buttons = fragment.createDiv({
		cls: 'task-time-tracker-notice-buttons',
	})
	for (const { label, run } of actions) {
		buttons.createEl('button', { text: label }).addEventListener('click', run)
	}
	return new Notice(fragment, duration)
}
