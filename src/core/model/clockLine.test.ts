import { describe, expect, it } from 'vitest'
import {
	CLOCK_SYNTAX_PROBLEM,
	CLOCK_WITHOUT_END_PROBLEM,
	formatClock,
	parseClock,
	parsePlan,
	PLAN_LENGTH_PROBLEM,
	PLAN_SYNTAX_PROBLEM,
	PLAN_WITHOUT_END_PROBLEM,
	settleEnd,
	settleSeconds,
} from './clockLine'

const DAY = new Date(2026, 7, 16)
const at = (date: number, h: number, m = 0, s = 0) =>
	new Date(2026, 7, date, h, m, s)

describe('parseClock', () => {
	it('reads times without a date on the day of the note', () => {
		expect(parseClock('09:00 - 10:15', DAY)).toEqual({
			start: at(16, 9),
			end: at(16, 10, 15),
		})
		expect(parseClock('09:00 - now', DAY)).toEqual({
			start: at(16, 9),
			end: null,
		})
	})

	it('reads an end earlier than its start as the next day', () => {
		expect(parseClock('23:30 - 00:15', DAY)).toEqual({
			start: at(16, 23, 30),
			end: at(17, 0, 15),
		})
	})

	it('reads the dates written, the end following the start’s', () => {
		expect(parseClock('2026-08-17 00:30 - 01:15', DAY)).toEqual({
			start: at(17, 0, 30),
			end: at(17, 1, 15),
		})
		expect(parseClock('09:00 - 2026-08-18 10:00', DAY)).toEqual({
			start: at(16, 9),
			end: at(18, 10),
		})
	})

	it('reads what a hand or a keyboard writes differently', () => {
		const expected = { start: at(16, 9), end: at(16, 10, 15) }
		for (const text of [
			'09:00-10:15',
			'9:00 - 10:15',
			'09:00 – 10:15',
			'09:00—10:15',
		]) {
			expect(parseClock(text, DAY)).toEqual(expected)
		}
		expect(parseClock('09:00 - NOW', DAY)).toEqual({
			start: at(16, 9),
			end: null,
		})
	})

	it('compares the start and the end by the minute', () => {
		expect(parseClock('09:00 - 09:00:40', DAY)).toEqual({
			start: at(16, 9),
			end: at(16, 9, 0, 40),
		})
		expect(parseClock('09:00:45 - 09:00', DAY)).toEqual({
			start: at(16, 9, 0, 45),
			end: at(16, 9, 0, 45),
		})
	})

	it('asks for the end of a clock without one, rather than running it', () => {
		for (const text of ['09:00', '09:00 -', '2026-08-17 09:00 -']) {
			expect(parseClock(text, DAY)).toEqual({
				problem: CLOCK_WITHOUT_END_PROBLEM,
			})
		}
	})

	it('refuses what is not a clock', () => {
		for (const text of [
			'',
			'buy a new one',
			'9h00 - 10:15',
			'25:00 - 26:00',
			'09:00 - 10:75',
			'2026-02-31 09:00 - 10:00',
			'09:00 - 10:15 and more',
		]) {
			expect(parseClock(text, DAY)).toEqual({ problem: CLOCK_SYNTAX_PROBLEM })
		}
	})
})

describe('formatClock', () => {
	it('writes dates and seconds only where the line needs them', () => {
		const written = (start: Date, end: Date | null) =>
			formatClock({ start, end }, DAY)
		expect(written(at(16, 9), at(16, 10, 15))).toBe('09:00 - 10:15')
		expect(written(at(16, 9), null)).toBe('09:00 - now')
		expect(written(at(16, 23, 30), at(17, 0, 15))).toBe('23:30 - 00:15')
		expect(written(at(17, 0, 30), at(17, 1, 15))).toBe(
			'2026-08-17 00:30 - 01:15'
		)
		expect(written(at(16, 9), at(17, 9))).toBe('09:00 - 2026-08-17 09:00')
		expect(written(at(16, 9), at(16, 9, 0, 40))).toBe('09:00 - 09:00:40')
	})

	it('reads back as the same times, a reversed clock included', () => {
		for (const times of [
			{ start: at(16, 9), end: at(16, 9) },
			{ start: at(16, 10, 15), end: at(16, 9) },
			{ start: at(15, 22), end: at(16, 1) },
			{ start: at(16, 9), end: at(18, 8) },
			{ start: at(16, 9, 0, 45), end: null },
		]) {
			expect(parseClock(formatClock(times, DAY), DAY)).toEqual(times)
		}
	})
})

describe('settleSeconds', () => {
	it('drops the seconds of a clock nothing else could be taken for', () => {
		expect(
			settleSeconds({ start: at(16, 9, 0, 42), end: at(16, 10, 15, 7) }, [
				at(16, 8),
			])
		).toEqual({ start: at(16, 9), end: at(16, 10, 15) })
	})

	it('keeps those of a start in the minute of another clock’s', () => {
		expect(
			settleSeconds({ start: at(16, 9, 0, 45), end: at(16, 9, 20, 10) }, [
				at(16, 9),
			])
		).toEqual({ start: at(16, 9, 0, 45), end: at(16, 9, 20) })
	})
})

describe('settleEnd', () => {
	it('keeps the seconds of an end in its start’s minute', () => {
		expect(settleEnd(at(16, 9), at(16, 9, 0, 40))).toEqual({
			start: at(16, 9),
			end: at(16, 9, 0, 40),
		})
	})

	it('never ends a clock before its own seconds', () => {
		expect(settleEnd(at(16, 9, 0, 45), at(16, 9))).toEqual({
			start: at(16, 9, 0, 45),
			end: at(16, 9, 0, 45),
		})
	})
})

describe('parsePlan', () => {
	it('reads the times a clock would, dates and the next day included', () => {
		expect(parsePlan('09:00-10:30', DAY)).toEqual({
			start: at(16, 9),
			end: at(16, 10, 30),
		})
		expect(parsePlan('23:30 - 00:15', DAY)).toEqual({
			start: at(16, 23, 30),
			end: at(17, 0, 15),
		})
	})

	it('needs an end, after its start', () => {
		const problem = { problem: PLAN_WITHOUT_END_PROBLEM }
		expect(parsePlan('09:00 - now', DAY)).toEqual(problem)
		expect(parsePlan('09:00', DAY)).toEqual(problem)
		const length = { problem: PLAN_LENGTH_PROBLEM }
		expect(parsePlan('09:00 - 09:00:40', DAY)).toEqual(length)
		expect(parsePlan('09:00 - 2026-08-15 10:00', DAY)).toEqual(length)
	})

	it('takes no duration', () => {
		expect(parsePlan('2h', DAY)).toEqual({ problem: PLAN_SYNTAX_PROBLEM })
	})
})
