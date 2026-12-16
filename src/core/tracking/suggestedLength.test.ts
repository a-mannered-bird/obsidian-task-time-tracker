import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import {
	describeSuggestedLength,
	describeUsualTime,
	suggestedLength,
	taskHistories,
	unscheduledTasks,
} from './suggestedLength'

const DAY = new Date(2026, 7, 20)
const NOW = new Date(2026, 7, 20, 12)

const noteOn = (day: number, ...lines: string[]) => {
	const date = new Date(2026, 7, day)
	return { date, tasks: parseTasks(lines, date) }
}
const suggest = (
	lines: string[],
	notes: ReturnType<typeof noteOn>[],
	name = 'Email'
) =>
	suggestedLength(name, parseTasks(lines, DAY), taskHistories(notes, DAY), NOW)

describe('taskHistories', () => {
	it('adds up each day, over all the lines of the task, the latest first', () => {
		const histories = taskHistories(
			[
				noteOn(
					3,
					'- [x] Email',
					'      clock: 09:00 - 09:30',
					'      clock: 14:00 - 14:20',
					'- [x] Email',
					'      clock: 16:00 - 16:10'
				),
				noteOn(5, '- [x] Email', '      clock: 09:00 - 09:15'),
			],
			DAY
		)
		expect(histories.get('Email')).toEqual([15, 60])
	})

	it('leaves out the planned day, days without time and days still running', () => {
		const histories = taskHistories(
			[
				noteOn(2, '- [x] Email', '      clock: 09:00 - 09:40'),
				noteOn(3, '- [ ] Email'),
				noteOn(4, '- [ ] Email', '      clock: 09:00 - now'),
				noteOn(20, '- [ ] Email', '      clock: 09:00 - 11:00'),
			],
			DAY
		)
		expect(histories.get('Email')).toEqual([40])
	})

	it('keeps the last ten days tracked', () => {
		const notes = Array.from({ length: 12 }, (_, index) =>
			noteOn(index + 1, '- [x] Email', `      clock: 09:00 - 09:${index + 10}`)
		)
		expect(taskHistories(notes, DAY).get('Email')).toEqual([
			21, 20, 19, 18, 17, 16, 15, 14, 13, 12,
		])
	})
})

describe('suggestedLength', () => {
	const THREE_DAYS = [
		noteOn(1, '- [x] Email', '      clock: 09:00 - 09:30'),
		noteOn(2, '- [x] Email', '      clock: 09:00 - 10:10'),
		noteOn(3, '- [x] Email', '      clock: 09:00 - 09:45'),
	]

	it('is the median from three days on, with the range', () => {
		const length = suggest(['- [ ] Email'], THREE_DAYS)
		expect(length.minutes).toBe(45)
		expect(describeSuggestedLength(length)).toBe('usually 45m (30m to 1h 10m)')
	})

	it('is the last time below three days', () => {
		const length = suggest(['- [ ] Email'], THREE_DAYS.slice(0, 2))
		expect(length.minutes).toBe(70)
		expect(describeSuggestedLength(length)).toBe('last time 1h 10m')
	})

	it('is half an hour for a new task', () => {
		const length = suggest(['- [ ] Email'], [])
		expect(length.minutes).toBe(30)
		expect(describeSuggestedLength(length)).toBe('new')
	})

	it('leaves out a range of a single length', () => {
		const same = [1, 2, 3].map((day) =>
			noteOn(day, '- [x] Email', '      clock: 09:00 - 09:30')
		)
		expect(describeSuggestedLength(suggest(['- [ ] Email'], same))).toBe(
			'usually 30m'
		)
	})

	it('rounds a median between two days to a whole minute', () => {
		const notes = [
			...THREE_DAYS,
			noteOn(4, '- [x] Email', '      clock: 09:00 - 09:42'),
		]
		expect(suggest(['- [ ] Email'], notes).minutes).toBe(44)
	})

	it('is what is left of an "at least" goal of the day, beside the history', () => {
		const length = suggest(
			['- [ ] Email', '      goal: 2h', '      clock: 09:00 - 09:45'],
			THREE_DAYS
		)
		expect(length.minutes).toBe(75)
		expect(describeSuggestedLength(length)).toBe(
			'1h 15m left of its goal · usually 45m (30m to 1h 10m)'
		)
	})

	it('counts a running clock towards the goal', () => {
		const lines = ['- [ ] Email', '      goal: 2h', '      clock: 11:00 - now']
		expect(suggest(lines, []).minutes).toBe(60)
	})

	it.each([
		['a limit', ['      goal: <2h']],
		['a goal of the week', ['      goal: 2h @week']],
		['a number to reach', ['      goal: mails 2/20']],
		['a goal reached', ['      goal: 1h', '      clock: 09:00 - 10:00']],
	])('follows the history with %s', (_, lines) => {
		expect(suggest(['- [ ] Email', ...lines], THREE_DAYS)).toMatchObject({
			minutes: 45,
			fromGoal: false,
		})
	})
})

describe('describeUsualTime', () => {
	it('tells the usual or last time without the range, nothing when new', () => {
		expect(describeUsualTime([30, 70, 45])).toBe('usually 45m')
		expect(describeUsualTime([50, 20])).toBe('last time 50m')
		expect(describeUsualTime([])).toBeNull()
	})
})

describe('unscheduledTasks', () => {
	const namesOf = (lines: string[]) =>
		unscheduledTasks(parseTasks(lines, DAY), DAY).map(({ name }) => name)

	it("keeps the unticked tasks without a slot, in the tracker's order", () => {
		expect(
			namesOf([
				'- [ ] Walk',
				'- [x] Email',
				'- [ ] Report',
				'      plan: 09:00 - 10:30',
				'- [ ] Chores',
				'      clock: 11:00 - now',
				'- [ ] Call the bank',
				'- [ ] Interruption',
			])
		).toEqual(['Chores', 'Walk', 'Call the bank'])
	})

	it('counts the lines of one name as one task', () => {
		expect(
			namesOf([
				'- [ ] Walk',
				'- [ ] Walk',
				'- [ ] Email',
				'- [ ] Email',
				'      plan: 09:00 - 10:30',
			])
		).toEqual(['Walk'])
	})
})
