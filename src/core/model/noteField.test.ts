import { describe, expect, it } from 'vitest'
import {
	completeLink,
	decodeNoteText,
	describeNoteSaved,
	encodeNoteText,
	joinNoteTexts,
	noteFieldText,
	openLinkQuery,
	rankLinkTargets,
	readNoteLine,
} from './noteField'
import { plainNoticeText } from './noticeText'
import { parseTasks } from './parser'

describe('readNoteLine', () => {
	it('keeps a wikilink that closes the text', () => {
		expect(readNoteLine('      [note::see [[Race plan]]]')).toBe(
			'see [[Race plan]]'
		)
	})

	it('reads an empty note and refuses other fields', () => {
		expect(readNoteLine('  [note::]')).toBe('')
		expect(readNoteLine('  [goal::1h]')).toBeNull()
		expect(readNoteLine('  [note::text] and more')).toBeNull()
	})
})

describe('encodeNoteText', () => {
	it('writes line breaks as <br>, keeping blank lines inside', () => {
		expect(encodeNoteText('Good session\n\nKnee hurt')).toBe(
			'Good session<br><br>Knee hurt'
		)
	})

	it('drops blank lines at the start and end', () => {
		expect(encodeNoteText('\n  \nGood session\r\n\n')).toBe('Good session')
	})

	it('is null for a note with nothing in it', () => {
		expect(encodeNoteText(' \n\t\n')).toBeNull()
	})

	it('round-trips through decodeNoteText', () => {
		const text = 'Ran with [[Paul]]\n\nsee [[Race plan]]'
		expect(decodeNoteText(encodeNoteText(text)!)).toBe(text)
	})
})

describe('decodeNoteText', () => {
	it('reads every spelling of <br> as a line break', () => {
		expect(decodeNoteText('a<br>b<BR/>c<br />d')).toBe('a\nb\nc\nd')
	})
})

describe('noteFieldText', () => {
	it('reads hand-written note lines as one note', () => {
		const [task] = parseTasks([
			'- [ ] Run',
			'      [note::Good<br>session]',
			'      [note::Knee hurt]',
		])
		expect(noteFieldText(task!)).toBe('Good\nsession\nKnee hurt')
	})

	it('is null without a note line', () => {
		const [task] = parseTasks(['- [ ] Run'])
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
			)
		).toEqual(['race day', 'Race plan', 'Marathon race'])
	})

	it('stops at the limit', () => {
		expect(rankLinkTargets(['a1', 'a2', 'a3'], 'a', 2)).toEqual(['a1', 'a2'])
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
