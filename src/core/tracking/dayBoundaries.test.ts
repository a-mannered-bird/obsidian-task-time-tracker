import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { plainNoticeText } from 'core/model/noticeText'
import {
	pastDayMarkDefault,
	dayStartTakingIn,
	describeMarkChanges,
	describeMarkSet,
	dayMarkQuestion,
	lacksDayEnd,
	keepDayStartOnFirstClock,
	dayMarkReminder,
	firstClockOfDay,
	previousDayEndQuestion,
	previousDayToEnd,
	withDayStart,
} from './dayBoundaries'

const lines = (...l: string[]) => l.join('\n')

describe('firstClockOfDay', () => {
	const before = lines('- [ ] Chores', '- [ ] Email')

	it('finds the first clock of the note when the write starts the day', () => {
		const after = lines(
			'- [ ] Chores',
			'      [clock::2026-11-17T08:12:00]',
			'- [ ] Email',
			'      [clock::2026-11-17T07:50:00--2026-11-17T08:05:00]'
		)
		expect(firstClockOfDay(before, after)).toEqual(
			new Date(2026, 10, 17, 7, 50)
		)
	})

	it('leaves a recorded start of day alone', () => {
		const after = lines(
			'---',
			'day_start: 2026-11-17T07:00:00',
			'---',
			'- [ ] Chores',
			'      [clock::2026-11-17T08:12:00]'
		)
		expect(firstClockOfDay(before, after)).toBeNull()
	})

	it('only counts the first clock of the day, not later ones', () => {
		const earlier = lines(
			'- [ ] Chores',
			'      [clock::2026-11-17T08:12:00--2026-11-17T08:40:00]',
			'- [ ] Email'
		)
		const later = lines(
			'- [ ] Chores',
			'      [clock::2026-11-17T08:12:00--2026-11-17T08:40:00]',
			'- [ ] Email',
			'      [clock::2026-11-17T09:00:00]'
		)
		expect(firstClockOfDay(earlier, later)).toBeNull()
	})
})

describe('withDayStart', () => {
	it('records the start of day in the frontmatter', () => {
		const content = lines('- [ ] Chores', '      [clock::2026-11-17T08:12:00]')
		expect(
			withDayStart(content, new Date(2026, 10, 17, 7, 30)).split('\n')
		).toEqual([
			'---',
			'day_start: 2026-11-17T07:30:00',
			'---',
			'- [ ] Chores',
			'      [clock::2026-11-17T08:12:00]',
		])
	})
})

describe('lacksDayEnd', () => {
	it('is true once no clock runs and no end of day is recorded', () => {
		expect(
			lacksDayEnd(
				lines(
					'- [ ] Chat with Anne',
					'      [clock::2026-11-16T22:29:00--2026-11-16T23:45:00]'
				)
			)
		).toBe(true)
	})

	it('waits for the last running clock', () => {
		expect(
			lacksDayEnd(
				lines('- [ ] Chat with Anne', '      [clock::2026-11-16T22:29:00]')
			)
		).toBe(false)
	})

	it('is false when the note has its end of day', () => {
		expect(
			lacksDayEnd(
				lines(
					'---',
					'day_end: 2026-11-17T00:30:00',
					'---',
					'- [ ] Chat with Anne',
					'      [clock::2026-11-16T22:29:00--2026-11-16T23:45:00]'
				)
			)
		).toBe(false)
	})
})

describe('keepDayStartOnFirstClock', () => {
	const before = lines(
		'---',
		'day_start: 2026-11-17T08:12:00',
		'---',
		'- [ ] Chores',
		'      [clock::2026-11-17T08:12:00]'
	)

	it('moves a start of day that sat on the first clock along with it', () => {
		const after = before.replace(
			'[clock::2026-11-17T08:12:00]',
			'[clock::2026-11-17T07:50:00]'
		)
		expect(keepDayStartOnFirstClock(before, after).split('\n')[1]).toBe(
			'day_start: 2026-11-17T07:50:00'
		)
	})

	it('leaves a start of day set on its own alone', () => {
		const own = before.replace(
			'day_start: 2026-11-17T08:12:00',
			'day_start: 2026-11-17T07:00:00'
		)
		const after = own.replace(
			'[clock::2026-11-17T08:12:00]',
			'[clock::2026-11-17T07:50:00]'
		)
		expect(keepDayStartOnFirstClock(own, after)).toBe(after)
	})
})

describe('dayStartTakingIn', () => {
	const note = (...head: string[]) =>
		lines(
			...head,
			'- [ ] Chores',
			'      [clock::2026-11-17T09:00:00--2026-11-17T10:00:00]',
			'      [clock::2026-11-17T07:30:00--2026-11-17T08:00:00]'
		)

	it('moves a later start of day back to the clock', () => {
		const content = note('---', 'day_start: 2026-11-17T08:30:00', '---')
		expect(
			dayStartTakingIn(content, new Date(2026, 10, 17, 7, 30)).split('\n')[1]
		).toBe('day_start: 2026-11-17T07:30:00')
	})

	it('starts a day without a start at its earliest clock', () => {
		const content = note()
		expect(
			dayStartTakingIn(content, new Date(2026, 10, 17, 9)).split('\n')[1]
		).toBe('day_start: 2026-11-17T07:30:00')
	})

	it('leaves a start of day the clock comes after alone', () => {
		const content = note('---', 'day_start: 2026-11-17T07:00:00', '---')
		expect(dayStartTakingIn(content, new Date(2026, 10, 17, 9))).toBe(content)
	})
})

describe('describeMarkChanges', () => {
	it('names the marks a write set or moved, not the others', () => {
		const now = new Date(2026, 10, 17, 9, 0)
		const before = lines('---', 'day_start: 2026-11-17T07:05:00', '---')
		const after = lines(
			'---',
			'day_start: 2026-11-17T07:05:00',
			'day_end: 2026-11-16T23:45:00',
			'---'
		)
		expect(
			describeMarkChanges(before, after, now).map(plainNoticeText)
		).toEqual(['🌇 End of day set to yesterday at 23:45.'])
	})
})

describe('describeMarkSet', () => {
	const now = new Date(2026, 10, 17, 9, 0)

	it('says the time, with its day when not today', () => {
		expect(
			plainNoticeText(
				describeMarkSet('start', new Date(2026, 10, 17, 7, 5), now)
			)
		).toBe('🌅 Start of day set to 07:05.')
		expect(
			plainNoticeText(
				describeMarkSet('end', new Date(2026, 10, 16, 23, 45), now)
			)
		).toBe('🌇 End of day set to yesterday at 23:45.')
	})
})

describe('pastDayMarkDefault', () => {
	const day = new Date(2026, 10, 11)
	const tasks = parseTasks([
		'- [x] Write plugin',
		'      [clock::2026-11-11T09:00:00--2026-11-11T12:00:00]',
		'- [x] Emails',
		'      [clock::2026-11-11T08:15:00--2026-11-11T08:45:00]',
	])
	const marks = {
		dayStart: new Date(2026, 10, 11, 7, 30),
		dayEnd: new Date(2026, 10, 11, 19, 0),
	}
	const none = { dayStart: null, dayEnd: null }

	it('opens on the mark already set', () => {
		expect(pastDayMarkDefault('start', tasks, day, marks)).toEqual(
			marks.dayStart
		)
		expect(pastDayMarkDefault('end', tasks, day, marks)).toEqual(marks.dayEnd)
	})

	it('opens an end of day set on the start of day an hour later', () => {
		const sameAsStart = { dayStart: marks.dayStart, dayEnd: marks.dayStart }
		expect(pastDayMarkDefault('end', tasks, day, sameAsStart)).toEqual(
			new Date(2026, 10, 11, 8, 30)
		)
	})

	it('starts at the first clock, else at 08:00', () => {
		expect(pastDayMarkDefault('start', tasks, day, none)).toEqual(
			new Date(2026, 10, 11, 8, 15)
		)
		expect(pastDayMarkDefault('start', [], day, none)).toEqual(
			new Date(2026, 10, 11, 8, 0)
		)
	})

	it('ends where the last clock ended, even over the end set when ending the day', () => {
		expect(pastDayMarkDefault('end', tasks, day, none)).toEqual(
			new Date(2026, 10, 11, 12, 0)
		)
		expect(pastDayMarkDefault('end', tasks, day, marks, true)).toEqual(
			new Date(2026, 10, 11, 12, 0)
		)
	})
})

describe('dayMarkQuestion', () => {
	const today = new Date(2026, 11, 2, 9, 0)

	it("names no day for today's note", () => {
		expect(dayMarkQuestion('end', new Date(2026, 11, 2), today)).toBe(
			'When does the tracking period end?'
		)
	})

	it('names the day of another note, with its year when not this one', () => {
		expect(dayMarkQuestion('end', new Date(2026, 11, 1), today)).toBe(
			'When does the tracking period of Tuesday, December 1 end?'
		)
		expect(dayMarkQuestion('start', new Date(2025, 11, 31), today)).toBe(
			'When does the tracking period of Wednesday, December 31, 2025 start?'
		)
	})
})

describe('previousDayToEnd', () => {
	const note = (day: number, body: string[], dayEnd: Date | null = null) => ({
		path: `2026-12-${day}.md`,
		date: new Date(2026, 11, day),
		tasks: parseTasks(body),
		dayEnd,
	})
	const clocked = (day: number) => {
		const date = `2026-12-${String(day).padStart(2, '0')}`
		return ['- [ ] Write', `      [clock::${date}T09:00:00--${date}T10:00:00]`]
	}
	const today = new Date(2026, 11, 11, 8, 0)

	it('picks the latest earlier note with clocks, skipping those without', () => {
		const picked = previousDayToEnd(
			[
				note(8, clocked(8)),
				note(9, clocked(9)),
				// Goals only: no day to end.
				note(10, ['- [ ] Read', '      [goal::pages 0/20]']),
				note(11, []),
			],
			today
		)
		expect(picked?.path).toBe('2026-12-9.md')
	})

	it('asks nothing when that note has an end of day or a clock still running', () => {
		expect(
			previousDayToEnd(
				[note(8, clocked(8)), note(9, clocked(9), new Date(2026, 11, 9, 22))],
				today
			)
		).toBeNull()
		expect(
			previousDayToEnd(
				[note(9, ['- [ ] Write', '      [clock::2026-12-09T22:00:00]'])],
				today
			)
		).toBeNull()
	})
})

describe('previousDayEndQuestion', () => {
	it('names the day without an end', () => {
		expect(
			previousDayEndQuestion(new Date(2026, 11, 10), new Date(2026, 11, 11))
				.title
		).toBe('Thursday, December 10 has no end of day')
	})
})

describe('dayMarkReminder', () => {
	const day = new Date(2026, 11, 10)
	const tasks = parseTasks([
		'- [ ] Write',
		'      [clock::2026-12-10T09:00:00--2026-12-10T11:00:00]',
		'- [ ] Late call',
		'      [clock::2026-12-10T23:30:00--2026-12-11T02:27:00]',
		'- [ ] Running',
		'      [clock::2026-12-10T08:15:00]',
	])

	it('names the first task and when it started, for a start of day', () => {
		// A running clock still started: it counts.
		expect(dayMarkReminder(tasks, 'start', day)).toBe(
			'The first task, "Running", started at 08:15.'
		)
	})

	it('names the last task and when it ended, saying when it is the next day', () => {
		expect(dayMarkReminder(tasks, 'end', day)).toBe(
			'The last task, "Late call", ended at 02:27 the next day.'
		)
	})

	it('says nothing without a clock to name', () => {
		expect(dayMarkReminder(parseTasks(['- [ ] Write']), 'end', day)).toBeNull()
	})
})
