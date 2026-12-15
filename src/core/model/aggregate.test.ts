import { describe, expect, it } from 'vitest'
import { sortByMinutes, taskMinutes } from './aggregate'
import { parseTasks } from './parser'

const NOTE_DAY = new Date(2026, 7, 16)

const now = new Date(2026, 7, 16, 15, 0, 0)
const tasks = parseTasks(
	[
		'- [ ] Write plugin #project #selfDev',
		'      clock: 09:00 - 10:00',
		'      clock: 14:30 - now',
		'- [ ] Walk the dog #routine',
		'      clock: 08:00 - 08:30',
		'- [ ] Idle',
	],
	NOTE_DAY
)

describe('taskMinutes', () => {
	it('sums closed clocks and counts a running clock up to now', () => {
		expect(taskMinutes(tasks[0]!, now)).toBe(90)
	})

	it('is zero for a task without clocks', () => {
		expect(taskMinutes(tasks[2]!, now)).toBe(0)
	})

	it('counts nothing for a running clock set to start later', () => {
		const [later] = parseTasks(
			[
				'- [ ] Meeting',
				'      clock: 09:00 - 09:20',
				'      clock: 15:30 - now',
			],
			NOTE_DAY
		)
		expect(taskMinutes(later!, now)).toBe(20)
	})

	it('counts nothing for a clock ending before it starts', () => {
		const [reversed] = parseTasks(
			[
				'- [ ] Meeting',
				'      clock: 09:00 - 09:20',
				'      clock: 10:31:32 - 2026-08-16 10:27:22',
			],
			NOTE_DAY
		)
		expect(taskMinutes(reversed!, now)).toBe(20)
	})
})

describe('sortByMinutes', () => {
	it('orders entries by descending minutes', () => {
		expect(sortByMinutes({ a: 5, b: 50, c: 10 })).toEqual([
			['b', 50],
			['c', 10],
			['a', 5],
		])
	})
})
