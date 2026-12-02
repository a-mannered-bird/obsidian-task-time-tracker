import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import {
	dayEndFloor,
	pastDayEndDefault,
	describeTypedTime,
	describeStart,
	minutesBefore,
	parseDayEnd,
	parseDayStart,
	parseEndTime,
	parseFirstDayStart,
	parseStartTime,
	parseToggleTime,
	timeOfDayBefore,
} from './typedTime'

const now = new Date(2026, 10, 12, 8, 0)
const notATime = {
	error: 'Enter a number of minutes or a time of day.',
}

describe('parseEndTime', () => {
	const start = new Date(2026, 10, 11, 22, 40)

	it('places the time on the start day', () => {
		expect(parseEndTime('23:15', start, now)).toEqual({
			at: new Date(2026, 10, 11, 23, 15),
		})
	})

	it('moves a time not after the start to the next day', () => {
		expect(parseEndTime('0:30', start, now)).toEqual({
			at: new Date(2026, 10, 12, 0, 30),
		})
	})

	it("refuses the start's own minute rather than a day later", () => {
		const started = new Date(2026, 10, 11, 22, 40, 17)
		expect(parseEndTime('22:40', started, now)).toEqual({
			error: 'That is not after the start, 22:40.',
		})
	})

	it('accepts a time still to come, as the tracking commands do', () => {
		expect(parseEndTime('9:00', start, now)).toEqual({
			at: new Date(2026, 10, 12, 9, 0),
		})
		expect(parseEndTime('-5', start, now)).toEqual({
			at: new Date(2026, 10, 12, 8, 5),
		})
	})

	it('counts minutes back from now, after the start only', () => {
		expect(parseEndTime('15', start, now)).toEqual({
			at: new Date(2026, 10, 12, 7, 45),
		})
		expect(parseEndTime('15 min', start, now)).toEqual({
			at: new Date(2026, 10, 12, 7, 45),
		})
		// 10h ago is 22:00 the day before, earlier than the 22:40 start.
		expect(parseEndTime('600', start, now)).toEqual({
			error: 'That is not after the start, 22:40.',
		})
	})

	it('refuses text that is not a time of day', () => {
		expect(parseEndTime('late', start, now)).toEqual(notATime)
		expect(parseEndTime('24:00', start, now)).toEqual(notATime)
		expect(parseEndTime('23:75', start, now)).toEqual(notATime)
	})
})

describe('parseStartTime', () => {
	const start = new Date(2026, 10, 12, 7, 40)

	it('drops the milliseconds of now, which a note cannot hold', () => {
		const late = new Date(2026, 10, 12, 8, 0, 12, 345)
		expect(parseStartTime('0', start, late)).toEqual({
			at: new Date(2026, 10, 12, 8, 0, 12),
		})
	})

	it('places the time on the start day, earlier or later than the start', () => {
		expect(parseStartTime('7:10', start, now)).toEqual({
			at: new Date(2026, 10, 12, 7, 10),
		})
		expect(parseStartTime('7:55', start, now)).toEqual({
			at: new Date(2026, 10, 12, 7, 55),
		})
	})

	it('accepts a time still to come, as the tracking commands do', () => {
		expect(parseStartTime('8:30', start, now)).toEqual({
			at: new Date(2026, 10, 12, 8, 30),
		})
		expect(parseStartTime('-10', start, now)).toEqual({
			at: new Date(2026, 10, 12, 8, 10),
		})
	})

	it('counts minutes back from now, before or after the start', () => {
		expect(parseStartTime('5', start, now)).toEqual({
			at: new Date(2026, 10, 12, 7, 55),
		})
		expect(parseStartTime('30m', start, now)).toEqual({
			at: new Date(2026, 10, 12, 7, 30),
		})
	})
})

describe('parseToggleTime', () => {
	it('takes a time of day, or minutes before the reference, either way', () => {
		expect(parseToggleTime('7:20', now)).toEqual({
			at: new Date(2026, 10, 12, 7, 20),
		})
		expect(parseToggleTime('15', now)).toEqual({
			at: new Date(2026, 10, 12, 7, 45),
		})
		expect(parseToggleTime('-10', now)).toEqual({
			at: new Date(2026, 10, 12, 8, 10),
		})
		expect(parseToggleTime('soon', now)).toEqual(notATime)
	})

	it("places a time of day on the note's day, minutes still from the reference", () => {
		const day = new Date(2026, 10, 9)
		expect(parseToggleTime('14:30', now, { day })).toEqual({
			at: new Date(2026, 10, 9, 14, 30),
		})
		expect(parseToggleTime('15', now, { day })).toEqual({
			at: new Date(2026, 10, 12, 7, 45),
		})
	})

	it('keeps a closing time after the clocks it closes', () => {
		const day = new Date(2026, 10, 9)
		const after = new Date(2026, 10, 9, 22, 0)
		expect(parseToggleTime('23:00', now, { day, after })).toEqual({
			at: new Date(2026, 10, 9, 23, 0),
		})
		expect(parseToggleTime('1:00', now, { day, after })).toEqual({
			at: new Date(2026, 10, 10, 1, 0),
		})
		expect(
			parseToggleTime('15', now, { after: new Date(2026, 10, 12, 7, 50) })
		).toEqual({ error: 'That is not after the start, 07:50.' })
	})
})

describe('dayEndFloor', () => {
	const dayStart = new Date(2026, 10, 11, 7, 0)

	it('is the latest clock end, past the start of day', () => {
		const tasks = parseTasks([
			'- [ ] Write plugin',
			'      [clock::2026-11-11T21:00:00--2026-11-11T22:30:00]',
			'- [ ] Emails',
			'      [clock::2026-11-11T09:00:00--2026-11-11T09:30:00]',
		])
		expect(dayEndFloor(tasks, dayStart)).toEqual({
			at: new Date(2026, 10, 11, 22, 30),
			what: 'the end of the last clock',
		})
	})

	it('counts a running clock by its start, since ending the day closes it', () => {
		const tasks = parseTasks([
			'- [ ] Write plugin',
			'      [clock::2026-11-11T21:00:00--2026-11-11T22:30:00]',
			'- [ ] Reading',
			'      [clock::2026-11-11T23:00:00]',
		])
		expect(dayEndFloor(tasks, dayStart)).toEqual({
			at: new Date(2026, 10, 11, 23, 0),
			what: 'the start of a running clock',
		})
	})

	it('falls back to the start of day, else nothing', () => {
		const tasks = parseTasks(['- [ ] Write plugin'])
		expect(dayEndFloor(tasks, dayStart)).toEqual({
			at: dayStart,
			what: 'the start of day',
		})
		expect(dayEndFloor(tasks, null)).toBeNull()
	})
})

describe('pastDayEndDefault', () => {
	const day = new Date(2026, 10, 11)
	const dayStart = new Date(2026, 10, 11, 7, 30)

	it('is the end of the last clock', () => {
		const tasks = parseTasks([
			'- [x] Write plugin',
			'      [clock::2026-11-11T21:00:00--2026-11-11T22:30:00]',
			'- [x] Emails',
			'      [clock::2026-11-11T09:00:00--2026-11-11T09:30:00]',
		])
		expect(pastDayEndDefault(tasks, day, dayStart)).toEqual(
			new Date(2026, 10, 11, 22, 30)
		)
	})

	it('is an hour after the start of day without a finished clock', () => {
		expect(
			pastDayEndDefault(parseTasks(['- [ ] Emails']), day, dayStart)
		).toEqual(new Date(2026, 10, 11, 8, 30))
	})

	it('is 18:00 without a clock or a start of day', () => {
		expect(pastDayEndDefault([], day, null)).toEqual(
			new Date(2026, 10, 11, 18, 0)
		)
	})

	it('is an hour after the start of day when on its minute', () => {
		const tasks = parseTasks([
			'- [ ] Reading',
			'      [clock::2026-11-11T07:30:41]',
		])
		expect(pastDayEndDefault(tasks, day, dayStart)).toEqual(
			new Date(2026, 10, 11, 8, 30)
		)
	})

	it('is an hour after the start of day rather than on it', () => {
		const tasks = parseTasks([
			'- [ ] Reading',
			'      [clock::2026-11-11T07:30:00]',
			'- [x] Emails',
			'      [clock::2026-11-11T06:45:00--2026-11-11T07:30:00]',
		])
		expect(pastDayEndDefault(tasks, day, dayStart)).toEqual(
			new Date(2026, 10, 11, 8, 30)
		)
	})

	it('is never before a running clock it closes', () => {
		const tasks = parseTasks([
			'- [ ] Reading',
			'      [clock::2026-11-11T19:00:00]',
		])
		expect(pastDayEndDefault(tasks, day, null)).toEqual(
			new Date(2026, 10, 11, 19, 0)
		)
	})
})

describe('parseDayEnd', () => {
	const day = new Date(2026, 10, 11)
	const floor = {
		at: new Date(2026, 10, 11, 22, 30),
		what: 'the end of the last clock',
	}

	it("takes the floor's own minute as the floor, seconds and all", () => {
		const running = {
			at: new Date(2026, 10, 11, 18, 23, 41),
			what: 'the start of a running clock',
		}
		expect(parseDayEnd('18:23', day, running, now)).toEqual({
			at: running.at,
		})
	})

	it('moves a time of day before the floor to the next day', () => {
		expect(parseDayEnd('23:00', day, floor, now)).toEqual({
			at: new Date(2026, 10, 11, 23, 0),
		})
		expect(parseDayEnd('21:00', day, floor, now)).toEqual({
			at: new Date(2026, 10, 12, 21, 0),
		})
	})

	it('accepts the floor itself: the day may end with the last clock', () => {
		expect(parseDayEnd('22:30', day, floor, now)).toEqual({
			at: new Date(2026, 10, 11, 22, 30),
		})
	})

	it('rejects minutes ago that fall before the floor, naming it', () => {
		// now is 2026-11-12 08:00; 10 hours ago is 22:00 the day before.
		expect(parseDayEnd('600', day, floor, now)).toEqual({
			error: 'That is before the end of the last clock, 22:30.',
		})
	})

	it('takes any time of day on the note without a floor', () => {
		expect(parseDayEnd('06:00', day, null, now)).toEqual({
			at: new Date(2026, 10, 11, 6, 0),
		})
	})
})

describe('parseDayStart', () => {
	const day = new Date(2026, 10, 11)
	const dayEnd = new Date(2026, 10, 11, 23, 0)

	it("places a time of day on the note's day", () => {
		expect(parseDayStart('07:30', day, dayEnd, now)).toEqual({
			at: new Date(2026, 10, 11, 7, 30),
		})
	})

	it('accepts the end of day itself, nothing after it', () => {
		expect(parseDayStart('23:00', day, dayEnd, now)).toEqual({ at: dayEnd })
		expect(parseDayStart('23:30', day, dayEnd, now)).toEqual({
			error: 'That is after the end of day, 23:00.',
		})
		// now is 2026-11-12 08:00: 15 minutes ago is past the end of day.
		expect(parseDayStart('15', day, dayEnd, now)).toEqual({
			error: 'That is after the end of day, 23:00.',
		})
	})

	it('takes any time without an end of day', () => {
		expect(parseDayStart('23:30', day, null, now)).toEqual({
			at: new Date(2026, 10, 11, 23, 30),
		})
	})
})

describe('parseFirstDayStart', () => {
	const day = new Date(2026, 10, 11)
	const firstClock = new Date(2026, 10, 11, 9, 0)

	it('counts minutes back from the first clock, not from now', () => {
		expect(parseFirstDayStart('30', day, firstClock)).toEqual({
			at: new Date(2026, 10, 11, 8, 30),
		})
	})

	it('accepts the first clock itself, nothing after it', () => {
		expect(parseFirstDayStart('09:00', day, firstClock)).toEqual({
			at: firstClock,
		})
		expect(parseFirstDayStart('09:15', day, firstClock)).toEqual({
			error: 'That is after the task starts, 09:00.',
		})
		expect(parseFirstDayStart('-5', day, firstClock)).toEqual({
			error: 'That is after the task starts, 09:00.',
		})
	})
})

describe('timeOfDayBefore', () => {
	it('counts the minutes back from the reference, negative ones ahead', () => {
		expect(timeOfDayBefore('15', now)).toBe('07:45')
		expect(timeOfDayBefore('-90', now)).toBe('09:30')
		expect(timeOfDayBefore('0', now)).toBe('08:00')
	})

	it('wraps past midnight', () => {
		expect(timeOfDayBefore('500', now)).toBe('23:40')
	})

	it('waits for whole minutes', () => {
		expect(timeOfDayBefore('', now)).toBeNull()
		expect(timeOfDayBefore('1.5', now)).toBeNull()
		expect(timeOfDayBefore('07:45', now)).toBeNull()
	})
})

describe('minutesBefore', () => {
	it('rounds to the nearest minute, negative after the reference', () => {
		expect(minutesBefore(new Date(2026, 10, 12, 7, 45), now)).toBe(15)
		expect(minutesBefore(new Date(2026, 10, 12, 9, 10), now)).toBe(-70)
		expect(minutesBefore(new Date(2026, 10, 12, 7, 59, 31), now)).toBe(0)
	})
})

describe('describeTypedTime', () => {
	const at = (date: Date) => describeTypedTime(date, now, 'Stops')

	it('says nothing for a time today', () => {
		expect(at(new Date(2026, 10, 12, 23, 59))).toBeNull()
	})

	it('names today too when asked, as on a day that is over', () => {
		expect(
			describeTypedTime(new Date(2026, 10, 12, 0, 30), now, 'Stops', true)
		).toBe('Stops on Thursday, November 12 at 00:30')
	})

	it('gives the full date after the verb, the year only when it differs', () => {
		expect(at(new Date(2026, 10, 11, 22, 40))).toBe(
			'Stops on Wednesday, November 11 at 22:40'
		)
		expect(at(new Date(2026, 10, 13, 0, 30))).toBe(
			'Stops on Friday, November 13 at 00:30'
		)
		expect(at(new Date(2027, 0, 2, 9, 0))).toBe(
			'Stops on Saturday, January 2, 2027 at 09:00'
		)
	})
})

describe('describeStart', () => {
	it('names the day only when it is not today', () => {
		expect(describeStart(new Date(2026, 10, 12, 7, 10), now)).toBe(
			'Current clock started at 07:10.'
		)
		expect(describeStart(new Date(2026, 10, 11, 22, 40), now)).toBe(
			'Current clock started yesterday at 22:40.'
		)
	})
})
