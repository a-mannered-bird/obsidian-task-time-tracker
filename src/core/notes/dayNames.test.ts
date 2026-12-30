import { describe, expect, it } from 'vitest'
import {
	dayWithDate,
	describeDay,
	noteDayHeading,
	onDay,
	shortDayName,
} from './dayNames'

/** A Thursday. */
const today = new Date(2026, 10, 12)
const november = (day: number) => new Date(2026, 10, day)

describe('describeDay', () => {
	it('names the days around today, then weekdays, then the date', () => {
		expect(describeDay(november(11), today)).toBe('yesterday')
		expect(describeDay(november(13), today)).toBe('tomorrow')
		expect(describeDay(november(9), today)).toBe('Monday')
		expect(describeDay(november(14), today)).toBe('Saturday')
		expect(describeDay(november(2), today)).toBe('November 2, 2026')
	})
})

describe('noteDayHeading', () => {
	it('says Today, else names the day with a capital', () => {
		expect(noteDayHeading(november(12), today)).toBe('Today')
		expect(noteDayHeading(november(11), today)).toBe('Yesterday')
		expect(noteDayHeading(november(9), today)).toBe('Monday')
	})
})

describe('the names of days on buttons and strips', () => {
	it('stays short a week ahead, where the weekday is taken', () => {
		expect(shortDayName(november(12), today)).toBe('today')
		expect(shortDayName(november(13), today)).toBe('tomorrow')
		expect(shortDayName(november(18), today)).toBe('Wednesday')
		expect(shortDayName(november(19), today)).toBe('Thu 19 Nov')
	})

	it('follows a verb', () => {
		expect(onDay(november(12), today)).toBe('today')
		expect(onDay(november(13), today)).toBe('tomorrow')
		expect(onDay(november(14), today)).toBe('on Saturday')
	})

	it('adds the date without naming the weekday twice', () => {
		expect(dayWithDate(november(13), today)).toBe('tomorrow, Fri 13 Nov')
		expect(dayWithDate(november(14), today)).toBe('Saturday, 14 Nov')
		expect(dayWithDate(november(19), today)).toBe('Thu 19 Nov')
	})
})
