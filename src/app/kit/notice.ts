import { Notice } from 'obsidian'
import { noticeSegments } from 'core/model/noticeText'

/** How long a notice without buttons stays: there is nothing to reach. */
export const NOTICE_DURATION = 4000

/** How long a notice with buttons stays: long enough to reach Change or Undo. */
export const ACTION_NOTICE_DURATION = 8000

/** The notice text into `parent`, task names in bold. */
export function appendNoticeText(
	parent: HTMLElement | DocumentFragment,
	text: string
): void {
	for (const segment of noticeSegments(text)) {
		if (segment.isTask) parent.createEl('strong', { text: segment.text })
		else parent.appendText(segment.text)
	}
}

export function showNotice(text: string, duration = NOTICE_DURATION): Notice {
	const fragment = new DocumentFragment()
	appendNoticeText(fragment, text)
	return new Notice(fragment, duration)
}
