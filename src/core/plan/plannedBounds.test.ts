import { describe, expect, it } from 'vitest'
import {
	isPlannedBound,
	plannedBoundsOf,
	withPlannedBound,
} from './plannedBounds'

const at = (day: number, hours = 0) => new Date(2026, 11, day, hours)
const note = (
	day: number,
	dayEnd: Date | null = null,
	dayStart: Date | null = null
) => ({ date: at(day), dayStart, dayEnd })
const endOf = (...args: Parameters<typeof plannedBoundsOf>) =>
	plannedBoundsOf(...args).endOverride

describe('planned starts and ends of day', () => {
	it('hold for their day alone', () => {
		const ends = withPlannedBound([], note(17), 'end', 1260, at(17, 12))
		expect(endOf(ends, note(17))).toBe(1260)
		expect(endOf(ends, note(18))).toBeNull()
	})

	it('replace the one set before, or take it back', () => {
		const first = withPlannedBound([], note(17), 'end', 1260, at(17, 12))
		const second = withPlannedBound(first, note(17), 'end', 1320, at(17, 13))
		expect(endOf(second, note(17))).toBe(1320)
		expect(withPlannedBound(second, note(17), 'end', null, at(17, 14))).toEqual(
			[]
		)
	})

	it('keep the start and the end of a day side by side', () => {
		const end = withPlannedBound([], note(18), 'end', 1260, at(17, 12))
		const both = withPlannedBound(end, note(18), 'start', 480, at(17, 12))
		expect(plannedBoundsOf(both, note(18))).toEqual({
			startOverride: 480,
			endOverride: 1260,
		})
		const reset = withPlannedBound(both, note(18), 'start', null, at(17, 12))
		expect(plannedBoundsOf(reset, note(18))).toEqual({
			startOverride: null,
			endOverride: 1260,
		})
	})

	it('give way to one written in the note since', () => {
		const open = withPlannedBound([], note(17), 'end', 1260, at(17, 12))
		expect(endOf(open, note(17, at(17, 18)))).toBeNull()

		// Set over the note's end: it holds until that end changes.
		const over = withPlannedBound(
			[],
			note(17, at(17, 18)),
			'end',
			1260,
			at(17, 12)
		)
		expect(endOf(over, note(17, at(17, 18)))).toBe(1260)
		expect(endOf(over, note(17, at(17, 19)))).toBeNull()

		const start = withPlannedBound([], note(18), 'start', 480, at(17, 12))
		const begun = note(18, null, at(18, 9))
		expect(plannedBoundsOf(start, begun).startOverride).toBeNull()
	})

	it('forget days done, but not yesterday, which may go on past midnight', () => {
		const wednesday = withPlannedBound([], note(16), 'end', 1260, at(16, 12))
		const thursday = withPlannedBound(
			wednesday,
			note(17),
			'end',
			1500,
			at(17, 12)
		)
		expect(endOf(thursday, note(16))).toBe(1260)

		const friday = withPlannedBound(thursday, note(18), 'end', 1200, at(18, 0))
		expect(friday.map(({ day }) => day)).toEqual(['2026-12-17', '2026-12-18'])
	})

	it('are read from the settings only when well formed', () => {
		const valid = {
			day: '2026-12-17',
			mark: 'end',
			minutes: 1260,
			noteMinutes: null,
		}
		expect(
			[
				valid,
				{ ...valid, minutes: '21:00' },
				{ ...valid, mark: 'noon' },
				{ day: '2026-12-17' },
				null,
			].filter(isPlannedBound)
		).toEqual([valid])
	})
})
