import { describe, expect, it } from 'vitest'
import { BARE_NUMBER_PROBLEM } from './goals'
import {
	getTaskLabel,
	goalLineIndexes,
	parseTaskInput,
	parseTasks,
	taskBlockEnd,
} from './parser'

const NOTE_DAY = new Date(2026, 7, 16)

const note = [
	'---',
	'day_start: 2026-08-16T07:00:00',
	'---',
	'',
	'- [ ] Write plugin #project #selfDev',
	'      clock: 09:00 - 10:15',
	'      clock: 14:00 - now',
	'- [x] Walk the dog #routine',
	'      clock: 08:00 - 08:30',
	'Some paragraph',
	'      clock: 20:00 - 20:30',
	'- [ ] Unassigned',
]

describe('parseTasks', () => {
	const tasks = parseTasks(note, NOTE_DAY)

	it('finds every checkbox line with its label, tags and ticked state', () => {
		expect(tasks.map((t) => [t.name, t.tags, t.ticked, t.lineIndex])).toEqual([
			['Write plugin', ['#project', '#selfDev'], false, 4],
			['Walk the dog', ['#routine'], true, 7],
			['Unassigned', [], false, 11],
		])
	})

	it('attaches the clock lines directly below a task, open or closed', () => {
		const [firstTask] = tasks
		expect(firstTask!.clocks).toEqual([
			{
				start: new Date(2026, 7, 16, 9, 0, 0),
				end: new Date(2026, 7, 16, 10, 15, 0),
				lineIndex: 5,
			},
			{ start: new Date(2026, 7, 16, 14, 0, 0), end: null, lineIndex: 6 },
		])
	})

	it('ignores clock lines that are not directly below a task', () => {
		const [, dogTask, unassignedTask] = tasks
		expect(dogTask!.clocks).toHaveLength(1)
		expect(unassignedTask!.clocks).toHaveLength(0)
	})

	it('accepts tags anywhere in the line and strips them from the name', () => {
		const [task] = parseTasks(
			['- [ ] #chores Clean the   kitchen #routine'],
			NOTE_DAY
		)
		expect(task!.name).toBe('Clean the kitchen')
		expect(task!.tags).toEqual(['#chores', '#routine'])
	})

	it('keeps a clock line that does not read as a clock, and those after it', () => {
		const [task] = parseTasks(
			['- [ ] A', '      clock: 9h00 - 10:15', '      clock: 11:00 - 12:00'],
			NOTE_DAY
		)
		expect(task!.malformedClocks).toMatchObject([
			{ lineIndex: 1, text: '9h00 - 10:15' },
		])
		expect(task!.clocks.map((clock) => clock.lineIndex)).toEqual([2])
	})

	it('reads the words in any case, only indented and without a bullet', () => {
		const read = (line: string) =>
			parseTasks(['- [ ] A', line], NOTE_DAY)[0]!.clocks.length
		expect(read('\tClock: 09:00 - 10:00')).toBe(1)
		expect(read('clock: 09:00 - 10:00')).toBe(0)
		expect(read('    - clock: 09:00 - 10:00')).toBe(0)
	})
})

describe('parseTasks: the user’s lines', () => {
	it('reads past them, to the first line not indented', () => {
		const lines = [
			'- [ ] Run',
			'    - remember the new shoes',
			'      clock: 08:00 - 08:55',
			'',
			'      see the [race](https://example.com)',
			'      goal: 1h',
			'',
			'Text of the day',
			'      clock: 10:00 - 11:00',
		]
		const [run] = parseTasks(lines, NOTE_DAY)
		expect(run!.clocks.map((clock) => clock.lineIndex)).toEqual([2])
		expect(run!.goals.map((goal) => goal.lineIndex)).toEqual([5])
		expect(run!.userLines).toEqual([1, 4])
		expect(taskBlockEnd(run!)).toBe(6)
	})

	it('takes a nested checkbox for a task of its own', () => {
		const [parent, child] = parseTasks(
			[
				'- [ ] Race',
				'    - [ ] Book the train',
				'          clock: 08:00 - 08:10',
				'    - a bullet beside it',
			],
			NOTE_DAY
		)
		expect(parent!.clocks).toEqual([])
		expect(child!.clocks).toHaveLength(1)
		expect(child!.userLines).toEqual([])
	})
})

describe('parseTasks: goal lines', () => {
	const lines = [
		'- [ ] Run #sport',
		'      goal: 1h',
		'      goal: distance 8/10 km',
		'      clock: 07:00 - 07:50',
		'      goal: 90',
		'      goal: speed /12 km/h',
		'- [ ] Email',
		'Some paragraph',
		'      goal: pages /20',
	]
	const [run, email] = parseTasks(lines, NOTE_DAY)

	it('attaches the goal lines below a task, before or after its clocks', () => {
		expect(run!.goals.map((goal) => goal.lineIndex)).toEqual([1, 2, 5])
		expect(run!.goals[1]).toMatchObject({
			kind: 'metric',
			metric: 'distance',
			achieved: 8,
			target: 10,
		})
		expect(run!.clocks).toHaveLength(1)
		expect(taskBlockEnd(run!)).toBe(6)
	})

	it('keeps a goal line that does not read as a goal, with the problem', () => {
		expect(run!.malformedGoals).toEqual([
			{ lineIndex: 4, text: '90', problem: BARE_NUMBER_PROBLEM },
		])
		expect(goalLineIndexes(run!)).toEqual([1, 2, 4, 5])
	})

	it('ignores goal lines that are not directly below a task', () => {
		expect(email!.goals).toEqual([])
		expect(taskBlockEnd(email!)).toBe(7)
	})
})

describe('getTaskLabel', () => {
	it('returns the same label whether the task is ticked or not', () => {
		expect(getTaskLabel('- [x] Read #learn')).toBe('Read')
		expect(getTaskLabel('- [ ] Read #learn')).toBe('Read')
	})
})

describe('parseTaskInput', () => {
	it('splits free text into label and tags like a task line', () => {
		expect(parseTaskInput('  Write   blog post #project #writing ')).toEqual({
			name: 'Write blog post',
			tags: ['#project', '#writing'],
		})
		expect(parseTaskInput('#only-tags')).toEqual({
			name: '',
			tags: ['#only-tags'],
		})
	})
})

describe('parseTasks: note lines', () => {
	const lines = [
		'- [ ] Run #sport',
		'      goal: 1h',
		'      note: Good session',
		'      note: see [[Race plan]]',
		'      clock: 07:00 - 07:50',
		'- [ ] Email',
		'Some paragraph',
		'      note: Not a task note',
	]
	const [run, email] = parseTasks(lines, NOTE_DAY)

	it('keeps the clocks below a note line in the task', () => {
		expect(run!.noteFields).toEqual([
			{ lineIndex: 2, text: 'Good session' },
			{ lineIndex: 3, text: 'see [[Race plan]]' },
		])
		expect(run!.clocks).toHaveLength(1)
		expect(taskBlockEnd(run!)).toBe(5)
	})

	it('ignores a note line that is not directly below a task', () => {
		expect(email!.noteFields).toEqual([])
	})
})

describe('parseTasks: plan lines', () => {
	it('reads the slots of a task, and keeps the lines it cannot read', () => {
		const [task] = parseTasks(
			[
				'- [ ] Report',
				'      plan: 14:00 - 15:00',
				'      plan: 2h',
				'      Plan: 09:00 - 10:30',
				'      clock: 09:20 - 11:15',
			],
			NOTE_DAY
		)
		expect(task!.slots.map((slot) => slot.lineIndex)).toEqual([1, 3])
		expect(task!.malformedPlans).toMatchObject([{ lineIndex: 2, text: '2h' }])
		expect(task!.clocks.map((clock) => clock.lineIndex)).toEqual([4])
		expect(task!.userLines).toEqual([])
		expect(taskBlockEnd(task!)).toBe(5)
	})
})
