import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import {
	dayRoom,
	DayShortWatch,
	describeDayShort,
	isStillShort,
	needsHistory,
	type DayRoom,
} from './dayShort'

const day = new Date(2026, 11, 23)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 11, 23, hours, minutes)

const lines = [
	'- [ ] Write report',
	'      estimate: 2h',
	'      clock: 09:00 - 10:00',
	'- [ ] Email',
	'      estimate: 30m',
]

const room = (now: Date, dayEnd: Date | null = at(17), note = lines): DayRoom =>
	dayRoom({
		day,
		now,
		tasks: parseTasks(note, day),
		dayStart: at(9),
		dayEnd,
		notes: [],
		startOverride: null,
		endOverride: null,
		extendedEnd: null,
	})

/** 1h30m left to do: fits until 15:30. */
const fits = room(at(15, 30))
const short = room(at(15, 40))

describe('dayRoom', () => {
	it('compares what is left to do with the time left', () => {
		expect(fits).toMatchObject({
			need: 90,
			left: 90,
			over: 0,
			ended: false,
			fixes: [],
		})
		expect(plainNoticeText(describeDayShort(short))).toBe(
			'⏳ Your day is 10m too short: 1h 30m left to do, 1h 20m left in the day.'
		)
	})

	it('ends at a written end of day, not at a usual one', () => {
		expect(room(at(17)).ended).toBe(true)
		// 18:00 without any history.
		expect(room(at(18), null)).toMatchObject({ left: 0, ended: false })
	})
})

describe('needsHistory', () => {
	const input = {
		tasks: parseTasks(lines, day),
		now: at(12),
		dayStart: at(9),
		dayEnd: null,
		startOverride: null,
		endOverride: null,
		extendedEnd: null,
	}

	it('asks for the other notes only for a bound nobody wrote', () => {
		expect(needsHistory(input)).toBe(true)
		expect(needsHistory({ ...input, endOverride: 17 * 60 })).toBe(false)
		expect(needsHistory({ ...input, dayEnd: at(17) })).toBe(false)
	})

	it('asks for nothing on a day without anything left to do', () => {
		const tasks = parseTasks(['- [ ] Email'], day)
		expect(needsHistory({ ...input, tasks })).toBe(false)
	})
})

describe('DayShortWatch', () => {
	const key = '2026-12-23'
	const start = (told: string[] = []) => {
		const saved: (readonly string[])[] = []
		const watch = new DayShortWatch(told, (days) => saved.push(days))
		const look = (now: DayRoom, before: DayRoom | null = null, quiet = false) =>
			watch.observe(key, now, before, quiet)
		return { look, saved }
	}

	it('warns once when time makes the day too short', () => {
		const { look, saved } = start()
		expect([fits, short, room(at(15, 50))].map((now) => look(now))).toEqual([
			false,
			true,
			false,
		])
		expect(saved).toEqual([[key]])
	})

	it('warns at the first look, unless told before a restart', () => {
		expect(start().look(short)).toBe(true)
		expect(start([key]).look(short)).toBe(false)
	})

	it('takes a change by hand, or from another device, as known', () => {
		const byHand = start()
		expect(byHand.look(short, fits)).toBe(false)
		expect(byHand.look(short)).toBe(false)
		const synced = start()
		expect(synced.look(short, null, true)).toBe(false)
		expect(synced.look(short)).toBe(false)
	})

	it('warns again once the estimates fitted in between', () => {
		const { look } = start([key])
		expect(look(fits)).toBe(false)
		expect(look(short)).toBe(true)
	})

	it('says nothing once no time is left, or the day ended', () => {
		expect(start().look(room(at(20), null))).toBe(false)
		expect(start().look(room(at(17, 30)))).toBe(false)
	})

	it('keeps the last days told only', () => {
		const { look, saved } = start(['2026-12-19', '2026-12-20', '2026-12-22'])
		look(short)
		expect(saved).toEqual([['2026-12-20', '2026-12-22', key]])
	})
})

describe('isStillShort', () => {
	it('holds out of time until the calendar day is over', () => {
		const outOfTime = room(at(20), null)
		expect(isStillShort(outOfTime, true)).toBe(true)
		expect(isStillShort(outOfTime, false)).toBe(false)
		expect(isStillShort(fits, true)).toBe(false)
	})
})
