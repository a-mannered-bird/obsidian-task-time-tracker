import { describe, expect, it } from 'vitest'
import { taskTagRanges } from './tagRanges'

describe('taskTagRanges', () => {
	it('finds the tags of task lines, not those of the lines around', () => {
		const note = [
			'Some #text',
			'- [ ] #sport Run #outdoor/trail',
			'      note: with the #club',
			'    - [x] Stretch #sport',
			'- a #bullet',
		]
		expect(taskTagRanges(note)).toEqual([
			{ lineIndex: 1, tag: '#sport', from: 6, to: 12 },
			{ lineIndex: 1, tag: '#outdoor/trail', from: 17, to: 31 },
			{ lineIndex: 3, tag: '#sport', from: 18, to: 24 },
		])
	})

	it('leaves the heading of a link alone', () => {
		expect(taskTagRanges(['- [ ] Read [[Book#Intro]] and `#code`'])).toEqual([])
	})
})
