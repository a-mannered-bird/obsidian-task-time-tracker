import { Notice, setIcon } from 'obsidian'
import { noticeSegments } from 'core/model/noticeText'

/** How long a notice without buttons stays: there is nothing to reach. */
export const NOTICE_DURATION = 4000

/** How long a notice with buttons stays: long enough to reach Change or Undo. */
export const ACTION_NOTICE_DURATION = 8000

/** The notice text into `parent`, task names in bold, icons drawn. */
export function appendNoticeText(
	parent: HTMLElement | DocumentFragment,
	text: string
): void {
	for (const segment of noticeSegments(text)) {
		if (segment.kind === 'task') {
			parent.createEl('strong', { text: segment.text })
		} else if (segment.kind === 'text') {
			parent.appendText(segment.text)
		} else {
			const icon = parent.createSpan({
				cls: 'task-time-tracker-notice-icon',
				attr: { 'aria-hidden': 'true' },
			})
			if (segment.color) icon.style.setProperty('--icon-color', segment.color)
			setIcon(icon, segment.icon)
		}
	}
}

export function showNotice(text: string, duration = NOTICE_DURATION): Notice {
	const fragment = new DocumentFragment()
	appendNoticeText(fragment, text)
	return new Notice(fragment, duration)
}
