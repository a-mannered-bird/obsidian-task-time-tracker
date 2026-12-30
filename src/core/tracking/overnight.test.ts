import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { findOvernightClocks } from './overnight'

const NOTE_DAY = new Date(2026, 10, 11)

const now = new Date(2026, 10, 12, 8, 0)

describe('findOvernightClocks', () => {
	const tasks = parseTasks(
		[
			'- [ ] Write blog post',
			'      clock: 20:00 - 21:00',
			'      clock: 22:40 - now',
			'- [ ] Email',
			'      clock: 09:00 - 09:30',
		],
		NOTE_DAY
	)

	it('lists only the clocks still running', () => {
		expect(findOvernightClocks(tasks, null, now)).toEqual([
			{
				taskName: 'Write blog post',
				start: new Date(2026, 10, 11, 22, 40),
				dayEnd: null,
			},
		])
	})

	it("offers the note's end of day when it can end the clock", () => {
		const dayEnd = new Date(2026, 10, 11, 23, 15)
		expect(findOvernightClocks(tasks, dayEnd, now)[0]?.dayEnd).toEqual(dayEnd)
	})

	it('does not offer a end of day before the clock started', () => {
		const dayEnd = new Date(2026, 10, 11, 22, 0)
		expect(findOvernightClocks(tasks, dayEnd, now)[0]?.dayEnd).toBeNull()
	})
})
