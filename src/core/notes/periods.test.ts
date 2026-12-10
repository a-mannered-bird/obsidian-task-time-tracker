import { describe, expect, it } from 'vitest'
import { daysThrough, periodOf, spanDays, startOfWeek } from './periods'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day)
// Wednesday 19 August 2026, mid-afternoon: bounds ignore the time of day.
const wednesday = new Date(2026, 7, 19, 15, 42)

describe('startOfWeek', () => {
	it.each([
		['monday', d(2026, 8, 17)],
		['sunday', d(2026, 8, 16)],
		['saturday', d(2026, 8, 15)],
	] as const)('goes back to the last %s', (weekStart, start) => {
		expect(startOfWeek(wednesday, weekStart)).toEqual(start)
	})

	it('keeps a day that starts its week', () => {
		expect(startOfWeek(d(2026, 8, 16), 'sunday')).toEqual(d(2026, 8, 16))
		expect(startOfWeek(d(2026, 8, 16), 'monday')).toEqual(d(2026, 8, 10))
	})
})

describe('periodOf', () => {
	it.each([
		['day', d(2026, 8, 19), d(2026, 8, 19)],
		['week', d(2026, 8, 17), d(2026, 8, 23)],
		['month', d(2026, 8, 1), d(2026, 8, 31)],
		['year', d(2026, 1, 1), d(2026, 12, 31)],
	] as const)('finds the %s holding a date', (period, start, end) => {
		expect(periodOf(wednesday, period, 'monday')).toEqual({ start, end })
	})

	it('ends a month on its own last day, February included', () => {
		expect(periodOf(d(2028, 2, 10), 'month', 'monday').end).toEqual(
			d(2028, 2, 29)
		)
	})

	it('runs a week across a month and a year', () => {
		expect(periodOf(d(2026, 12, 31), 'week', 'monday')).toEqual({
			start: d(2026, 12, 28),
			end: d(2027, 1, 3),
		})
	})
})

describe('spanDays', () => {
	it('counts both bounds, across a daylight saving change', () => {
		expect(spanDays(periodOf(wednesday, 'week', 'monday'))).toBe(7)
		expect(spanDays(periodOf(d(2026, 3, 10), 'month', 'monday'))).toBe(31)
		expect(spanDays(periodOf(d(2028, 6, 1), 'year', 'monday'))).toBe(366)
	})
})

describe('daysThrough', () => {
	const week = periodOf(wednesday, 'week', 'monday')
	const notes = [
		{ date: d(2026, 8, 16) },
		{ date: d(2026, 8, 17) },
		{ date: d(2026, 8, 19) },
		{ date: d(2026, 8, 21) },
	]

	it("keeps the period's notes up to the day", () => {
		expect(daysThrough(notes, week, wednesday)).toEqual([
			{ date: d(2026, 8, 17) },
			{ date: d(2026, 8, 19) },
		])
	})

	it('stops at the end of the period for a later day', () => {
		expect(daysThrough(notes, week, d(2026, 9, 1))).toHaveLength(3)
	})
})
