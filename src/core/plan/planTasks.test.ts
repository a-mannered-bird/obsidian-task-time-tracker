import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { planFit, planTasks } from './planTasks'

const NOW = new Date(2026, 11, 17, 14, 30)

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
	const rows = planTasks(tasks, NOW)

	it('gathers a task’s lines: estimates added up, clocks running counted', () => {
		expect(rows[0]).toMatchObject({
			name: 'Write report',
			running: true,
			estimate: 180,
			spent: 160,
			remaining: 20,
		})
	})

	it('frees what is left of a ticked task’s estimate', () => {
		expect(rows[1]).toMatchObject({ done: true, remaining: 0 })
	})

	it('counts the full time of tasks run together', () => {
		expect(rows[2]).toMatchObject({ spent: 30, remaining: 30 })
	})

	it('records time past the estimate without anything left', () => {
		expect(rows[3]).toMatchObject({ remaining: 0, overBy: 20 })
	})

	it('has nothing left of a task without an estimate', () => {
		expect(rows[4]).toMatchObject({ estimate: null, remaining: 0 })
	})

	it('tells whether what is left fits in the time left', () => {
		expect(planFit(rows, { left: 20 })).toEqual({ need: 50, over: 30 })
	})
})
