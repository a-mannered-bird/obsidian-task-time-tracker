import { describe, expect, it } from 'vitest'
import {
	dayCapacity,
	hasDayEnded,
	sameWeekdayBefore,
	typedEndOfDay,
	typedStartOfDay,
	usualBound,
} from './capacity'

// Thursday 17 December 2026.
const DAY = new Date(2026, 11, 17)
const at = (day: number, hours: number, minutes = 0) =>
	new Date(2026, 11, day, hours, minutes)

const thursdays = [
	{ date: new Date(2026, 11, 10), dayStart: at(10, 8, 30), dayEnd: at(10, 18) },
	{ date: new Date(2026, 11, 3), dayStart: at(3, 9), dayEnd: null },
	{
		date: new Date(2026, 10, 26),
		dayStart: null,
		dayEnd: new Date(2026, 10, 27, 0, 30),
	},
	{
		date: new Date(2026, 10, 19),
		dayStart: new Date(2026, 10, 19, 7),
		dayEnd: new Date(2026, 10, 19, 17),
	},
]

describe('sameWeekdayBefore', () => {
	it('keeps the earlier notes of the same weekday, latest first', () => {
		const days = [
			{ date: new Date(2026, 10, 19) },
			{ date: new Date(2026, 11, 16) },
			{ date: new Date(2026, 11, 10) },
			{ date: DAY },
		]
		expect(sameWeekdayBefore(days, DAY).map(({ date }) => date)).toEqual([
			new Date(2026, 11, 10),
			new Date(2026, 10, 19),
		])
	})
})

describe('usualBound', () => {
	it('is the median of the notes that hold one', () => {
		// Starts 08:30, 09:00, 07:00: the median is 08:30.
		expect(usualBound(thursdays, 'start')).toBe(8 * 60 + 30)
	})

	it('counts an end past midnight after 24h', () => {
		// Ends 18:00, 00:30 the next day, 17:00: the median is 18:00, the late
		// night weighing no more than any other.
		expect(usualBound(thursdays, 'end')).toBe(18 * 60)
		expect(usualBound(thursdays.slice(2, 3), 'end')).toBe(24 * 60 + 30)
	})

	it('is null without history', () => {
		expect(usualBound([], 'start')).toBeNull()
	})
})

describe('dayCapacity', () => {
	const base = {
		day: DAY,
		dayStart: null,
		dayEnd: null,
		firstClock: null,
		history: thursdays,
		startOverride: null,
		endOverride: null,
		extendedEnd: null,
		now: at(17, 14, 30),
	}

	it('takes the start and end from the note when set', () => {
		expect(
			dayCapacity({ ...base, dayStart: at(17, 9), dayEnd: at(17, 17) })
		).toEqual({
			start: { minutes: 540, source: 'note' },
			end: { minutes: 1020, source: 'note' },
			capacity: 480,
			gone: 330,
			left: 150,
		})
	})

	it('suggests the usual ones of the weekday, else 09:00 to 18:00', () => {
		const usual = dayCapacity(base)
		expect([usual.start, usual.end]).toEqual([
			{ minutes: 510, source: 'usual' },
			{ minutes: 1080, source: 'usual' },
		])
		const blank = dayCapacity({ ...base, history: [] })
		expect([blank.start.minutes, blank.end.minutes]).toEqual([540, 1080])
	})

	it('gives two hours to a day started after its usual end', () => {
		const late = { ...base, dayStart: at(17, 19), now: at(17, 19, 30) }
		// 18:00 either way: the default, then the Thursdays' median.
		for (const history of [[], thursdays]) {
			expect(dayCapacity({ ...late, history })).toEqual({
				start: { minutes: 19 * 60, source: 'note' },
				end: { minutes: 21 * 60, source: 'usual' },
				capacity: 120,
				gone: 30,
				left: 90,
			})
		}
		// Past midnight, the end counts after 24h.
		const night = dayCapacity({ ...late, dayStart: at(17, 23) })
		expect(night.end.minutes).toBe(25 * 60)
	})

	it('gives two hours from now to a day not begun by its usual end', () => {
		// 18:00 either way: the default, then the Thursdays' median.
		for (const history of [[], thursdays]) {
			const late = { ...base, history, now: at(17, 20) }
			expect(dayCapacity(late)).toMatchObject({
				end: { minutes: 22 * 60, source: 'usual' },
				left: 120,
			})
			// Once a clock runs, the end no longer follows the time.
			const begun = { ...late, firstClock: at(17, 20), now: at(17, 21) }
			expect(dayCapacity(begun)).toMatchObject({
				end: { minutes: 22 * 60 },
				left: 60,
			})
			// One begun before its usual end keeps it.
			const early = { ...late, firstClock: at(17, 17) }
			expect(dayCapacity(early).end.minutes).toBe(18 * 60)
		}
	})

	it('ends at the end kept for the day instead of the default one', () => {
		const kept = {
			...base,
			dayStart: at(17, 9),
			now: at(17, 20, 30),
			extendedEnd: 22 * 60,
		}
		expect(dayCapacity({ ...kept, history: [] })).toMatchObject({
			end: { minutes: 22 * 60, source: 'usual' },
			left: 90,
		})
		// History came since: the usual end holds.
		expect(dayCapacity(kept).end.minutes).toBe(18 * 60)
	})

	it('lets an override of the end replace the note’s', () => {
		const result = dayCapacity({
			...base,
			dayStart: at(17, 9),
			dayEnd: at(17, 17),
			endOverride: 19 * 60,
		})
		expect(result.end).toEqual({ minutes: 1140, source: 'override' })
		expect(result.left).toBe(270)
	})

	it('starts when set in the tab, until the note’s start has come', () => {
		const planned = {
			...base,
			dayStart: at(17, 9),
			startOverride: 10 * 60,
			endOverride: 18 * 60,
		}
		expect(dayCapacity({ ...planned, now: at(16, 14) })).toMatchObject({
			start: { minutes: 600, source: 'override' },
			capacity: 480,
			left: 480,
		})
		expect(dayCapacity({ ...planned, now: at(17, 9, 30) })).toMatchObject({
			start: { minutes: 540, source: 'note' },
			gone: 30,
		})
	})

	it('ends at the note’s end, whatever was set in the tab', () => {
		const result = dayCapacity({
			...base,
			dayStart: at(17, 9),
			dayEnd: at(17, 17),
			endOverride: 19 * 60,
			now: at(17, 18),
		})
		expect(result).toMatchObject({
			end: { minutes: 1020, source: 'note' },
			gone: 480,
			left: 0,
		})
	})

	it('goes on past an end that is only an estimate', () => {
		const late = { ...base, dayStart: at(17, 9), now: at(17, 23) }
		for (const endOverride of [null, 19 * 60]) {
			expect(dayCapacity({ ...late, endOverride })).toMatchObject({
				capacity: 14 * 60,
				gone: 14 * 60,
				left: 0,
			})
		}
	})

	it('has nothing gone before the start and nothing left after the end', () => {
		const early = dayCapacity({ ...base, dayStart: at(17, 9), now: at(17, 7) })
		expect([early.gone, early.left]).toEqual([0, 540])
		const late = dayCapacity({
			...base,
			dayStart: at(17, 9),
			dayEnd: at(17, 18),
			now: at(17, 23),
		})
		expect([late.gone, late.left]).toEqual([540, 0])
	})
})

describe('typedEndOfDay', () => {
	it('reads a time of day after the start', () => {
		expect(typedEndOfDay('17:30', 9 * 60)).toBe(17 * 60 + 30)
	})

	it('takes a time not after the start as the next day’s', () => {
		expect(typedEndOfDay('01:30', 9 * 60)).toBe(25 * 60 + 30)
	})

	it('refuses an emptied field', () => {
		expect(typedEndOfDay('', 9 * 60)).toBeNull()
	})
})

describe('hasDayEnded', () => {
	const endedAt = (now: Date, source: 'note' | 'usual' | 'override') =>
		hasDayEnded({ end: { minutes: 18 * 60, source } }, DAY, now)

	it('ends the day at the end written in the note', () => {
		expect(endedAt(at(17, 17, 59), 'note')).toBe(false)
		expect(endedAt(at(17, 18), 'note')).toBe(true)
	})

	it('lets a day outlast its usual end, or one set in the tab', () => {
		expect(endedAt(at(17, 20), 'usual')).toBe(false)
		expect(endedAt(at(17, 20), 'override')).toBe(false)
	})
})

describe('typedStartOfDay', () => {
	const end = (minutes: number, source: 'note' | 'usual' | 'override') => ({
		minutes,
		source,
	})

	it('reads a time before the end of day', () => {
		expect(typedStartOfDay('08:30', end(1080, 'note'))).toEqual({
			minutes: 510,
		})
		expect(typedStartOfDay('', end(1080, 'note'))).toBeNull()
	})

	it('refuses one from the end on, unless that end is only usual', () => {
		expect(typedStartOfDay('18:00', end(1080, 'override'))).toEqual({
			error: "The day can't start after its end, 18:00",
		})
		expect(typedStartOfDay('19:00', end(1080, 'usual'))).toEqual({
			minutes: 1140,
		})
	})
})
