import { describe, expect, it } from 'vitest'
import {
	completeLine,
	openLine,
	otherNoteLines,
	rankNoteLines,
} from './noteLineSuggest'
import { parseTasks } from './parser'

function occurrence(day: number, lines: string[]) {
	const date = new Date(2026, 7, day)
	const task = parseTasks(lines, date)[0]!
	return { path: `2026-08-0${day}.md`, date, task }
}

describe('otherNoteLines', () => {
	it('lists the lines of the other days once, the latest day first', () => {
		const occurrences = [
			occurrence(1, ['- [ ] Run', '      note: Easy pace', '      note: Rain']),
			occurrence(2, [
				'- [ ] Run',
				'      note: Good session',
				'      note:',
				'      note: Easy pace',
			]),
			occurrence(3, ['- [ ] Run', '      note: Being edited']),
		]
		expect(otherNoteLines(occurrences, '2026-08-03.md')).toEqual([
			'Good session',
			'Easy pace',
			'Rain',
		])
	})
})

describe('openLine', () => {
	it('finds the line ending at the caret, without its indentation', () => {
		expect(openLine('First\n  Goo\nLast', 11)).toEqual({
			start: 8,
			query: 'Goo',
		})
		expect(openLine('Goo', 3)).toEqual({ start: 0, query: 'Goo' })
	})

	it('is null inside a line or on a blank one', () => {
		expect(openLine('Good', 2)).toBeNull()
		expect(openLine('', 0)).toBeNull()
		expect(openLine('First\n  ', 8)).toBeNull()
		expect(openLine('\nLast', 0)).toBeNull()
	})
})

describe('completeLine', () => {
	it('replaces the line only, keeping its indentation', () => {
		expect(completeLine('First\n  goo\nLast', 11, 8, 'Good session')).toEqual({
			text: 'First\n  Good session\nLast',
			caret: 20,
		})
	})
})

describe('rankNoteLines', () => {
	it('matches at the start of words, lines starting with the query first', () => {
		expect(
			rankNoteLines(
				['A good run', 'Feelgood', 'Good session', '- goodbye'],
				'good',
				'good'
			).map(({ text }) => text)
		).toEqual(['Good session', 'A good run', '- goodbye'])
	})

	it('marks every word starting with the query, not the same letters inside one', () => {
		expect(rankNoteLines(['Unrun then run, Running'], 'run', 'run')).toEqual([
			{
				text: 'Unrun then run, Running',
				matches: [
					[11, 14],
					[16, 19],
				],
			},
		])
	})

	it('leaves out the lines the note already has', () => {
		expect(
			rankNoteLines(
				['Good session', 'Good pace'],
				'Good',
				'Good pace\nGood'
			).map(({ text }) => text)
		).toEqual(['Good session'])
	})

	it('stops at the limit', () => {
		expect(rankNoteLines(['a1', 'a2', 'a3'], 'a', 'a', 2)).toHaveLength(2)
	})
})
