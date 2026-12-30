import { describe, expect, it } from 'vitest'
import { dayCapacity } from './capacity'
import { endToExtend, extendedEndOf, isExtendedEnd } from './extendedEnd'

// Thursday 17 December 2026.
const day = new Date(2026, 11, 17)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 11, 17, hours, minutes)

const extend = (
	now: Date,
	changes: Partial<Parameters<typeof dayCapacity>[0]> = {}
) => {
	const input = {
		day,
		now,
		dayStart: at(9),
		dayEnd: null,
		firstClock: null,
		history: [],
		startOverride: null,
		endOverride: null,
		extendedEnd: null,
		...changes,
	}
	return endToExtend({ ...input, capacity: dayCapacity(input) })
}

describe('endToExtend', () => {
	it('gives two hours from now once the default end has come', () => {
		expect(extend(at(17, 59))).toBeNull()
		expect(extend(at(20))).toBe(22 * 60)
		expect(extend(at(23))).toBe(25 * 60)
	})

	it('extends a day once', () => {
		expect(extend(at(21), { extendedEnd: 20 * 60 })).toBeNull()
	})

	it('leaves an end that someone wrote, set or usually has', () => {
		expect(extend(at(20), { dayEnd: at(18) })).toBeNull()
		expect(extend(at(20), { endOverride: 19 * 60 })).toBeNull()
		const lastThursday = {
			date: new Date(2026, 11, 10),
			dayStart: null,
			dayEnd: new Date(2026, 11, 10, 18),
		}
		expect(extend(at(20), { history: [lastThursday] })).toBeNull()
	})

	it('leaves a day not begun, whose end already follows the time', () => {
		expect(extend(at(20), { dayStart: null })).toBeNull()
	})
})

describe('an extended end', () => {
	it('is that of its day only', () => {
		const saved = { day: '2026-12-17', minutes: 1320 }
		expect(extendedEndOf(saved, day)).toBe(1320)
		expect(extendedEndOf(saved, new Date(2026, 11, 18))).toBeNull()
		expect(extendedEndOf(null, day)).toBeNull()
	})

	it('is read from the settings only when well formed', () => {
		const valid = { day: '2026-12-17', minutes: 1320 }
		expect(
			[valid, { ...valid, minutes: '22:00' }, {}, null].filter(isExtendedEnd)
		).toEqual([valid])
	})
})
