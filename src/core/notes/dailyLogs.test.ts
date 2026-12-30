import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import {
	buildDailyLog,
	isDayCarriedOver,
	isDayGoingOn,
	isOnlyPlanned,
	isPastDay,
} from './dailyLogs'

const file = { path: 'Journal/2026-08-03.md' } as TFile

describe('buildDailyLog', () => {
	it('reads the tasks from the content and the day and tag goals from the frontmatter', () => {
		const log = buildDailyLog(
			file,
			new Date(2026, 7, 3),
			['- [ ] Email #work', '\t- clock: 09:00 - 09:30'].join('\n'),
			{
				day_start: '2026-08-03T08:45:00',
				day_end: 'not a time',
				tag_goals: ['#work 6h', 'oops'],
			}
		)

		expect(log.tasks.map((task) => task.name)).toEqual(['Email'])
		expect(log.dayStart).toEqual(new Date(2026, 7, 3, 8, 45))
		expect(log.dayEnd).toBeNull()
		expect(log.tagGoals).toHaveLength(1)
	})
})

describe('isDayGoingOn', () => {
	const day = new Date(2026, 7, 3)
	const log = (lines: string[], frontmatter: Record<string, unknown> = {}) =>
		buildDailyLog(file, day, lines.join('\n'), frontmatter)

	it('goes on with a clock, a goal or a tag goal', () => {
		expect(
			isDayGoingOn(log(['- [ ] Email', '      clock: 23:30 - 00:10']))
		).toBe(true)
		expect(isDayGoingOn(log(['- [ ] Run', '      goal: distance /5 km']))).toBe(
			true
		)
		expect(isDayGoingOn(log([], { tag_goals: ['#work 6h'] }))).toBe(true)
	})

	it('ends with an end of day', () => {
		expect(
			isDayGoingOn(
				log(['- [ ] Run', '      goal: distance /5 km'], {
					day_end: '2026-08-03T23:15:00',
				})
			)
		).toBe(false)
	})

	it('does not with tasks alone, or only a start of day', () => {
		expect(
			isDayGoingOn(
				log(['- [ ] Email', '- [x] Laundry'], {
					day_start: '2026-08-03T08:45:00',
				})
			)
		).toBe(false)
	})
})

/** 00:30 on August 4th. */
const PAST_MIDNIGHT = new Date(2026, 7, 4, 0, 30)

function noteOf(
	day: number,
	lines: string[],
	frontmatter: Record<string, unknown> = {}
) {
	const date = new Date(2026, 7, day)
	return buildDailyLog(file, date, lines.join('\n'), frontmatter)
}

const CREATED = ['# Tuesday', '- [ ] Run', '      goal: distance /5 km']
const PLANNED = [...CREATED, '      estimate: 45m']

describe('isOnlyPlanned', () => {
	const onlyPlanned = (
		lines: string[],
		frontmatter: Record<string, unknown> = {}
	) => isOnlyPlanned(noteOf(4, lines, frontmatter), PAST_MIDNIGHT)

	it('takes an estimate, whatever the template brought with it', () => {
		expect(onlyPlanned(PLANNED, { tag_goals: ['#work 6h'] })).toBe(true)
		expect(onlyPlanned(CREATED)).toBe(false)
		expect(onlyPlanned([])).toBe(false)
	})

	it('no longer holds once something happened', () => {
		expect(onlyPlanned([...PLANNED, '      clock: 00:10 - now'])).toBe(false)
		expect(onlyPlanned([...PLANNED, '- [x] Laundry'])).toBe(false)
		expect(
			onlyPlanned([...PLANNED, '- [ ] Read', '      goal: pages 3/20'])
		).toBe(false)
		expect(onlyPlanned(PLANNED, { day_start: '2026-08-04T00:20:00' })).toBe(
			false
		)
		expect(onlyPlanned(PLANNED, { day_end: '2026-08-04T00:20:00' })).toBe(false)
	})

	it('holds until the times written ahead come', () => {
		const lines = [...PLANNED, '      clock: 09:00 - 10:00']
		const dayStart = { day_start: '2026-08-04T08:00:00' }
		expect(onlyPlanned(lines, dayStart)).toBe(true)
		expect(
			isOnlyPlanned(noteOf(4, lines, dayStart), new Date(2026, 7, 4, 8, 1))
		).toBe(false)
	})
})

describe('isPastDay', () => {
	const isPast = (day: number, nextDay: string[] | null, now = PAST_MIDNIGHT) =>
		isPastDay(new Date(2026, 7, day), nextDay && noteOf(day + 1, nextDay), now)

	it("keeps yesterday live for work past midnight until today's note exists", () => {
		expect(isPast(3, null)).toBe(false)
		expect(isPast(3, CREATED)).toBe(true)
	})

	it("keeps yesterday live while today's note holds only a plan", () => {
		expect(isPast(3, PLANNED)).toBe(false)
		expect(isPast(3, [...PLANNED, '      clock: 00:10 - now'])).toBe(true)
	})

	it('is past from the day before yesterday on', () => {
		expect(isPast(2, null)).toBe(true)
		expect(isPast(2, PLANNED)).toBe(true)
	})

	it('is never past for today, nor because of a note made ahead', () => {
		expect(isPast(4, CREATED)).toBe(false)
		expect(isPast(3, CREATED, new Date(2026, 7, 3, 23, 30))).toBe(false)
	})
})

describe('isDayCarriedOver', () => {
	const tracked = noteOf(3, ['- [ ] Email', '      clock: 23:30 - now'])

	it("stays on yesterday until today's note exists, or while it is only planned", () => {
		expect(isDayCarriedOver(tracked, null, PAST_MIDNIGHT)).toBe(true)
		expect(isDayCarriedOver(tracked, noteOf(4, CREATED), PAST_MIDNIGHT)).toBe(
			false
		)
		expect(isDayCarriedOver(tracked, noteOf(4, PLANNED), PAST_MIDNIGHT)).toBe(
			true
		)
	})

	it('moves on from a day planned ahead that never began', () => {
		const skipped = noteOf(3, PLANNED)
		expect(isDayCarriedOver(skipped, null, PAST_MIDNIGHT)).toBe(false)
		expect(isDayCarriedOver(skipped, noteOf(4, PLANNED), PAST_MIDNIGHT)).toBe(
			false
		)
	})

	it('moves on once yesterday ended', () => {
		const ended = noteOf(3, ['- [ ] Email', '      clock: 23:30 - 23:50'], {
			day_end: '2026-08-03T23:55:00',
		})
		expect(isDayCarriedOver(ended, noteOf(4, PLANNED), PAST_MIDNIGHT)).toBe(
			false
		)
	})
})
