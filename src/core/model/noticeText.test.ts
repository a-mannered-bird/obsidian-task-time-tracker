import { describe, expect, it } from 'vitest'
import {
	NOTICE_ICON,
	noticeSegments,
	noticeTask,
	plainNoticeText,
	withoutNoticeIcons,
} from './noticeText'

describe('noticeSegments', () => {
	it('cuts the task names out of the text, quoted', () => {
		expect(
			noticeSegments(
				`Moved from ${noticeTask('Chores')} to ${noticeTask('Email')}.`
			)
		).toEqual([
			{ kind: 'text', text: 'Moved from ' },
			{ kind: 'task', text: '"Chores"' },
			{ kind: 'text', text: ' to ' },
			{ kind: 'task', text: '"Email"' },
			{ kind: 'text', text: '.' },
		])
	})

	it('keeps a text without task names whole', () => {
		expect(noticeSegments('Note updated.')).toEqual([
			{ kind: 'text', text: 'Note updated.' },
		])
	})

	it('cuts out the icon of each line, with the space after it', () => {
		const text = `${NOTICE_ICON.stop} Stopped ${noticeTask('Email')}\n${NOTICE_ICON.warning} Late`
		expect(noticeSegments(text)).toEqual([
			{ kind: 'icon', icon: 'lucide-square', emoji: '⏹️' },
			{ kind: 'text', text: 'Stopped ' },
			{ kind: 'task', text: '"Email"' },
			{ kind: 'text', text: '\n' },
			{
				kind: 'icon',
				icon: 'lucide-triangle-alert',
				emoji: '⚠️',
				color: 'var(--text-warning)',
			},
			{ kind: 'text', text: 'Late' },
		])
	})
})

describe('plainNoticeText', () => {
	it('reads each icon as its emoji, for the system notifications', () => {
		expect(plainNoticeText(`${NOTICE_ICON.done} Finished.`)).toBe(
			'✅ Finished.'
		)
	})

	it('reads task names in quotes, whatever they hold', () => {
		expect(plainNoticeText(`${noticeTask('Say "hi"')} started.`)).toBe(
			'"Say "hi"" started.'
		)
	})
})

describe('withoutNoticeIcons', () => {
	it('drops the icons and keeps the task names marked', () => {
		expect(
			withoutNoticeIcons(`${NOTICE_ICON.start} Started ${noticeTask('Email')}`)
		).toBe(`Started ${noticeTask('Email')}`)
	})
})
