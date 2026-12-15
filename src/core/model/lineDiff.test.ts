import { describe, expect, it } from 'vitest'
import { diffLines } from './lineDiff'

describe('diffLines', () => {
	it('marks removed and added lines around the common ones, removals first in a hunk', () => {
		const before = [
			'- [ ] Deep work #focus',
			'      clock: 09:00 - 10:00',
			'      clock: 09:30 - 10:30',
			'- [ ] Deep work',
			'      clock: 14:00 - 14:30',
		]
		const after = [
			'- [ ] Deep work #focus',
			'      clock: 09:00 - 10:30',
			'      clock: 14:00 - 14:30',
		]
		expect(diffLines(before, after)).toEqual([
			{ kind: 'same', text: '- [ ] Deep work #focus' },
			{
				kind: 'removed',
				text: '      clock: 09:00 - 10:00',
			},
			{
				kind: 'removed',
				text: '      clock: 09:30 - 10:30',
			},
			{ kind: 'removed', text: '- [ ] Deep work' },
			{
				kind: 'added',
				text: '      clock: 09:00 - 10:30',
			},
			{
				kind: 'same',
				text: '      clock: 14:00 - 14:30',
			},
		])
	})

	it('handles identical and empty inputs', () => {
		expect(diffLines(['a'], ['a'])).toEqual([{ kind: 'same', text: 'a' }])
		expect(diffLines([], ['a'])).toEqual([{ kind: 'added', text: 'a' }])
		expect(diffLines(['a'], [])).toEqual([{ kind: 'removed', text: 'a' }])
	})
})
