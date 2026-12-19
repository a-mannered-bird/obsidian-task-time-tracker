import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { aloneShare, planFit, planTasks } from './planTasks'

const NOW = new Date(2026, 11, 17, 14, 30)
const ALONE = { share: 1, days: 0 }

describe('aloneShare', () => {
	const history = [
		{
			tasks: parseTasks(
				[
					'- [ ] Podcast',
					'      clock: 09:00 - 10:00',
					'- [ ] Walk dog',
					'      clock: 09:00 - 09:45',
				],
				new Date(2026, 11, 10)
			),
		},
		{ tasks: parseTasks(['- [ ] Email'], new Date(2026, 11, 3)) },
		{
			tasks: parseTasks(
				['- [ ] Podcast', '      clock: 20:00 - 21:00'],
				new Date(2026, 10, 26)
			),
		},
	]

	it('is the part of the task’s time with no other clock running', () => {
		// 15m alone of 60m, then 60m alone of 60m: 75m of 120m. The day
		// without Podcast does not count.
		expect(aloneShare(history, 'Podcast', NOW)).toEqual({
			share: 75 / 120,
			days: 2,
		})
	})

	it('is whole without history', () => {
		expect(aloneShare(history, 'Gym', NOW)).toEqual(ALONE)
	})
})

describe('planTasks', () => {
	const tasks = parseTasks(
		[
			'- [ ] Write report',
			'      estimate: 2h30m',
			'      clock: 09:00 - 11:10',
			'- [x] Walk dog',
			'      estimate: 45m',
			'      clock: 12:00 - 12:30',
			'- [ ] Podcast',
			'      estimate: 1h',
			'      clock: 12:00 - 12:30',
			'- [ ] Email',
			'      estimate: 30m',
			'      clock: 13:00 - 13:50',
			'- [ ] Read papers',
			'- [ ] Write report',
			'      estimate: 30m',
			'      clock: 14:00 - now',
		],
		new Date(2026, 11, 17)
	)
	const shares: Record<string, { share: number; days: number }> = {
		Podcast: { share: 0.25, days: 6 },
	}
	const rows = planTasks(tasks, NOW, (name) => shares[name] ?? ALONE)

	it('gathers a task’s lines: estimates added up, clocks running counted', () => {
		expect(rows[0]).toMatchObject({
			name: 'Write report',
			running: true,
			estimate: 180,
			spent: 160,
			remaining: 20,
			cost: 20,
		})
	})

	it('frees what is left of a ticked task’s estimate', () => {
		expect(rows[1]).toMatchObject({ done: true, remaining: 0, cost: 0 })
	})

	it('costs a task usually run alongside others its alone share', () => {
		expect(rows[2]).toMatchObject({ remaining: 30, cost: 8 })
	})

	it('records time past the estimate without anything left', () => {
		expect(rows[3]).toMatchObject({ remaining: 0, overBy: 20 })
	})

	it('leaves a task without an estimate out of the costs', () => {
		expect(rows[4]).toMatchObject({ estimate: null, cost: 0 })
	})

	it('tells whether the costs fit in the time left', () => {
		expect(planFit(rows, { left: 20 })).toEqual({ need: 28, over: 8 })
	})
})
