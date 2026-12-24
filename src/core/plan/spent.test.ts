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

	it('splits the minutes tasks share between them', () => {
		// Walk dog and Podcast share 09:15 to 09:45: 45m each,
		// 15m alone and half of the 30m shared, so the rooms add up to the 150m covered.
		expect(daySpent(tasks, at(9), at(12))).toEqual({
			tasks: [
				{
					name: 'Walk dog',
					room: 30,
					partners: [{ name: 'Podcast', minutes: 30 }],
				},
				{
					name: 'Podcast',
					room: 30,
					partners: [{ name: 'Walk dog', minutes: 30 }],
				},
				// Its own overlapping clocks count once.
				{ name: 'Write report', room: 90, partners: [] },
			],
			covered: 150,
			untracked: 30,
		})
	})

	it('never exceeds the time gone, however many tasks ran together', () => {
		const names = ['Email', 'Cooking', 'Dishes', 'Laundry']
		const together = parseTasks(
			[
				'- [ ] Music',
				'      clock: 09:00 - 11:00',
				...names.flatMap((name, i) => [
					`- [ ] ${name}`,
					`      clock: 09:00 - 09:${(i + 1) * 10}`,
				]),
			],
			DAY
		)
		const spent = daySpent(together, at(9), at(11))
		const rooms = spent.tasks.reduce((sum, { room }) => sum + room, 0)
		expect(rooms).toBeCloseTo(120)
		expect(spent.tasks[0]!.partners).toEqual([
			{ name: 'Laundry', minutes: 40 },
			{ name: 'Dishes', minutes: 30 },
			{ name: 'Cooking', minutes: 20 },
			{ name: 'Email', minutes: 10 },
		])
	})

	it('only counts the span asked for', () => {
		const spent = daySpent(tasks, at(9, 30), at(11))
		expect(spent.covered).toBe(60)
		expect(spent.untracked).toBe(30)
	})
})
