import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { daySpent } from './spent'

const DAY = new Date(2026, 11, 17)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 11, 17, hours, minutes)

describe('daySpent', () => {
	const tasks = parseTasks(
		[
			'- [x] Walk dog',
			'      clock: 09:00 - 09:45',
			'- [ ] Podcast',
			'      clock: 09:15 - 10:00',
			'- [ ] Write report',
			'      clock: 10:30 - now',
			'      clock: 10:45 - 11:00',
		],
		DAY
	)

	it('splits wall-clock time by the tasks running together', () => {
		expect(daySpent(tasks, at(9), at(12))).toEqual({
			groups: [
				{ names: ['Walk dog'], minutes: 15 },
				{ names: ['Walk dog', 'Podcast'], minutes: 30 },
				{ names: ['Podcast'], minutes: 15 },
				// Its own overlapping clocks count once.
				{ names: ['Write report'], minutes: 90 },
			],
			covered: 150,
			untracked: 30,
		})
	})

	it('only counts the span asked for', () => {
		const spent = daySpent(tasks, at(9, 30), at(11))
		expect(spent.covered).toBe(60)
		expect(spent.untracked).toBe(30)
	})
})
