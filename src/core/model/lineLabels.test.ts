import { describe, expect, it } from 'vitest'
import { labelEnd, lineLabels, matchLabels } from './lineLabels'

const NOTE_DAY = new Date(2026, 7, 16)

const note = [
	'clock: 07:00 - 07:30',
	'- [ ] Run',
	'      goal: distance /10 km',
	'      note: Knee hurt',
	'      note: see [[Race plan]]',
	'    - clock: the one on the wall',
	'      clock: 08:00 - 08:55',
	'      clock: 9h00 - 10:15',
	'      some text',
]

describe('lineLabels', () => {
	it('gives the lines the plugin reads, a note’s word said once', () => {
		expect(lineLabels(note, NOTE_DAY)).toEqual([
			{ lineIndex: 2, key: 'goal', repeated: false },
			{ lineIndex: 3, key: 'note', repeated: false },
			{ lineIndex: 4, key: 'note', repeated: true },
			{ lineIndex: 6, key: 'clock', repeated: false },
		])
	})

	it('says the word again when another line cuts the note', () => {
		const cut = [
			'- [ ] Run',
			'      note: Knee hurt',
			'    - new shoes',
			'      note: Rainy',
		]
		expect(lineLabels(cut, NOTE_DAY).map((label) => label.repeated)).toEqual([
			false,
			false,
		])
	})
})

describe('lineLabels: plan lines', () => {
	it('labels the slots, not the lines it cannot read', () => {
		const planned = [
			'- [ ] Run',
			'      plan: 08:00 - 09:00',
			'      plan: 2h',
			'      clock: 08:10 - 08:55',
		]
		expect(lineLabels(planned, NOTE_DAY)).toEqual([
			{ lineIndex: 1, key: 'plan', repeated: false },
			{ lineIndex: 3, key: 'clock', repeated: false },
		])
		expect(matchLabels(planned, 3, NOTE_DAY)?.map((l) => l?.key)).toEqual([
			'plan',
			undefined,
			'clock',
		])
	})
})

describe('labelEnd', () => {
	it('ends after the word and its space', () => {
		const line = '      Clock: 08:00 - 08:55'
		expect(line.slice(labelEnd(line))).toBe('08:00 - 08:55')
		expect(labelEnd('      note:')).toBe('      note:'.length)
		expect(labelEnd('      some text')).toBe(0)
	})
})

describe('matchLabels', () => {
	it('tells the plugin’s lines from those only opening with its words', () => {
		// The unindented line, the bullet and the unreadable clock are not.
		expect(
			matchLabels(note, 7, NOTE_DAY)?.map((label) => label?.lineIndex ?? null)
		).toEqual([null, 2, 3, 4, null, 6, null])
	})

	it('matches nothing when the note holds another number of them', () => {
		expect(matchLabels(note, 6, NOTE_DAY)).toBeNull()
	})
})
