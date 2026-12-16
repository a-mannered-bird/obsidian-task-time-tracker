import { describe, expect, it } from 'vitest'
import {
	completeLink,
	describeNoteSaved,
	formatNoteLine,
	joinNoteTexts,
	noteFieldText,
	noteTextLines,
	noteTooltipLines,
	openLinkQuery,
	rankLinkTargets,
} from './noteField'
import { plainNoticeText } from './noticeText'
import { parseTasks } from './parser'

const NOTE_DAY = new Date(2026, 7, 16)

describe('noteTextLines', () => {
	it('gives one line per line of text, blank ones inside included', () => {
		expect(noteTextLines('Good session\n\nKnee hurt')).toEqual([
			'Good session',
			'',
			'Knee hurt',
		])
	})

	it('drops blank lines at the start and end', () => {
		expect(noteTextLines('\n  \nGood session\r\n\n')).toEqual(['Good session'])
	})

	it('is null for a note with nothing in it', () => {
		expect(noteTextLines(' \n\t\n')).toBeNull()
	})
})

describe('noteFieldText', () => {
	it('reads back the text its lines were written from', () => {
		const text =
			'Ran with [[Paul]]\n\n  - [ ] new shoes\nclock: 09:00, see [[Race plan]]'
		const lines = noteTextLines(text)!.map((line) =>
			formatNoteLine(line, '      ')
		)
		const [task] = parseTasks(['- [ ] Run', ...lines], NOTE_DAY)
		expect(noteFieldText(task!)).toBe(text)
	})

	it('is null when its lines hold nothing', () => {
		const [task] = parseTasks(['- [ ] Run', '      note:'], NOTE_DAY)
		expect(noteFieldText(task!)).toBeNull()
	})
})

describe('joinNoteTexts', () => {
	it('keeps the order and each distinct note once', () => {
		expect(joinNoteTexts(['Target', null, 'Other', 'Target'])).toBe(
			'Target\nOther'
		)
	})

	it('is null when no task had a note', () => {
		expect(joinNoteTexts([null, null])).toBeNull()
	})
})

describe('openLinkQuery', () => {
	it('reads what follows an opening [[ up to the caret', () => {
		const text = 'Ran with [[Pa'
		expect(openLinkQuery(text, text.length)).toEqual({ start: 9, query: 'Pa' })
	})

	it('is null once the link is closed or the line ends', () => {
		const closed = 'see [[Race plan]] and'
		expect(openLinkQuery(closed, closed.length)).toBeNull()
		const broken = 'see [[Race\nplan'
		expect(openLinkQuery(broken, broken.length)).toBeNull()
		expect(openLinkQuery('no link', 7)).toBeNull()
	})
})

describe('completeLink', () => {
	it('closes the link and puts the caret after it', () => {
		expect(completeLink('Ran with [[Pa today', 13, 9, 'Paul')).toEqual({
			text: 'Ran with [[Paul]] today',
			caret: 17,
		})
	})

	it('reuses the closing brackets already typed', () => {
		expect(completeLink('see [[Ra]]', 8, 4, 'Race plan')).toEqual({
			text: 'see [[Race plan]]',
			caret: 17,
		})
	})
})

describe('rankLinkTargets', () => {
	it('puts the names starting with the query first, case ignored', () => {
		expect(
			rankLinkTargets(
				['Marathon race', 'Race plan', 'Recipes', 'race day'],
				'race'
			).map(({ text }) => text)
		).toEqual(['race day', 'Race plan', 'Marathon race'])
	})

	it('stops at the limit', () => {
		expect(rankLinkTargets(['a1', 'a2', 'a3'], 'a', 2)).toHaveLength(2)
	})

	it('tells every part of a name that matches, none before anything is typed', () => {
		expect(rankLinkTargets(['Marathon race, race day'], 'Race')).toEqual([
			{
				text: 'Marathon race, race day',
				matches: [
					[9, 13],
					[15, 19],
				],
			},
		])
		expect(rankLinkTargets(['Race plan'], '')).toEqual([
			{ text: 'Race plan', matches: [] },
		])
	})
})

describe('describeNoteSaved', () => {
	it('tells an added note from an edited one', () => {
		expect(plainNoticeText(describeNoteSaved('Run', true))).toBe(
			'➕ Note added to "Run".'
		)
		expect(plainNoticeText(describeNoteSaved('Run', false))).toBe(
			'✏️ Note edited on "Run".'
		)
	})
})

describe('noteTooltipLines', () => {
	it('quotes a short note whole', () => {
		expect(noteTooltipLines('a\nb')).toEqual(['a', 'b'])
	})

	it('cuts a long note and says there is more', () => {
		const note = ['1', '2', '3', '4', '5', '6', '7', '8'].join('\n')
		expect(noteTooltipLines(note)).toEqual(['1', '2', '3', '4', '5', '6', '…'])
	})
})
