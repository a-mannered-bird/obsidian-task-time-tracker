import { Notice } from 'obsidian'
import { ACTION_NOTICE_DURATION, appendNoticeText } from './notice'

export type NoticeAction = { label: string; run: () => void }

/** Notice telling what happened, with buttons acting on it; 0 keeps it. */
export function showActionNotice(
	message: string,
	actions: NoticeAction[],
	duration = ACTION_NOTICE_DURATION
): Notice {
	return createActionNotice(message, actions, duration).notice
}

/** The same, with a way to change its text while it shows. */
export function createActionNotice(
	message: string,
	actions: NoticeAction[],
	duration: number
): { notice: Notice; setText: (message: string) => void } {
	const fragment = new DocumentFragment()
	const text = fragment.createDiv()
	appendNoticeText(text, message)
	const buttons = fragment.createDiv({
		cls: 'task-time-tracker-notice-buttons',
	})
	for (const { label, run } of actions) {
		buttons.createEl('button', { text: label }).addEventListener('click', run)
	}
	return {
		notice: new Notice(fragment, duration),
		setText: (message) => {
			text.empty()
			appendNoticeText(text, message)
		},
	}
}
