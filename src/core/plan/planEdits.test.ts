import { describe, expect, it } from 'vitest'
import { writeEstimates } from './planEdits'

const DAY = new Date(2026, 11, 17)

describe('writeEstimates', () => {
	it('writes a task’s estimate once, on its first line', () => {
		const content = [
			'- [ ] Report',
			'      estimate: 1h',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'- [ ] Report',
			'      estimate: 30m',
		].join('\n')
		expect(
			writeEstimates(content, DAY, [
				{ name: 'Report', minutes: 150, tags: [], goals: [] },
			]).split('\n')
		).toEqual([
			'- [ ] Report',
			'      estimate: 2h30m',
			'      clock: 09:00 - 10:00',
			'- [ ] Email',
			'- [ ] Report',
		])
	})

	it('adds a task from another day with its tags and goal targets', () => {
		expect(
			writeEstimates('- [ ] Email', DAY, [
				{
					name: 'Plan week',
					minutes: 60,
					tags: ['#work'],
					goals: [
						{ kind: 'time', minutes: 120, atMost: false, period: 'week' },
					],
				},
			]).split('\n')
		).toEqual([
			'- [ ] Email',
			'- [ ] Plan week #work',
			'      goal: 2h @week',
			'      estimate: 1h',
		])
	})

	it('removes an estimate with null, adding nothing for a missing task', () => {
		expect(
			writeEstimates('- [ ] Email\n      estimate: 30m', DAY, [
				{ name: 'Email', minutes: null, tags: [], goals: [] },
				{ name: 'Gym', minutes: null, tags: [], goals: [] },
			])
		).toBe('- [ ] Email')
	})
})
