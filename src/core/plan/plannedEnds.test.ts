import { describe, expect, it } from 'vitest'
import { isPlannedEnd, plannedEndOf, withPlannedEnd } from './plannedEnds'

const at = (day: number, hours = 0) => new Date(2026, 11, day, hours)
const note = (day: number, dayEnd: Date | null = null) => ({
	date: at(day),
	dayEnd,
})

describe('planned ends of day', () => {
	it('holds for its day alone', () => {
		const ends = withPlannedEnd([], note(17), 1260, at(17, 12))
		expect(plannedEndOf(ends, note(17))).toBe(1260)
		expect(plannedEndOf(ends, note(18))).toBeNull()
	})

	it('replaces the one set before, or takes it back', () => {
		const first = withPlannedEnd([], note(17), 1260, at(17, 12))
		const second = withPlannedEnd(first, note(17), 1320, at(17, 13))
		expect(plannedEndOf(second, note(17))).toBe(1320)
		expect(withPlannedEnd(second, note(17), null, at(17, 14))).toEqual([])
	})

	it('gives way to an end of day written in the note since', () => {
		const open = withPlannedEnd([], note(17), 1260, at(17, 12))
		expect(plannedEndOf(open, note(17, at(17, 18)))).toBeNull()

		// Set over the note's end: it holds until that end changes.
		const over = withPlannedEnd([], note(17, at(17, 18)), 1260, at(17, 12))
		expect(plannedEndOf(over, note(17, at(17, 18)))).toBe(1260)
		expect(plannedEndOf(over, note(17, at(17, 19)))).toBeNull()
	})

	it('forgets days done, but not yesterday, which may go on past midnight', () => {
		const wednesday = withPlannedEnd([], note(16), 1260, at(16, 12))
		const thursday = withPlannedEnd(wednesday, note(17), 1500, at(17, 12))
		expect(plannedEndOf(thursday, note(16))).toBe(1260)

		const friday = withPlannedEnd(thursday, note(18), 1200, at(18, 0))
		expect(friday.map(({ day }) => day)).toEqual(['2026-12-17', '2026-12-18'])
	})

	it('reads only well-formed entries from the settings', () => {
		const valid = { day: '2026-12-17', minutes: 1260, noteEnd: null }
		expect(
			[
				valid,
				{ ...valid, minutes: '21:00' },
				{ day: '2026-12-17' },
				null,
			].filter(isPlannedEnd)
		).toEqual([valid])
	})
})
