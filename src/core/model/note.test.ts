import { describe, expect, it } from 'vitest'
import { getLastEnd, isRunning, TaskNote } from './note'
import { parseTasks } from './parser'

const NOTE_DAY = new Date(2026, 7, 16)

const at = (h: number, m = 0) => new Date(2026, 7, 16, h, m, 0)

const content = [
	'- [ ] Write plugin #project',
	'      goal: 2h',
	'      clock: 09:00 - 10:00',
	'- [ ] Walk the dog #routine',
	'      goal: distance /3 km',
	'- [ ] Unassigned',
	'      clock: 11:00 - now',
	'',
	'Notes',
].join('\n')

describe('TaskNote', () => {
	it('starts a clock below the existing clocks, reusing their indent', () => {
		const note = new TaskNote(content, NOTE_DAY)
		note.startClock(note.findTask('Write plugin')!, at(12))
		expect(note.toString().split('\n').slice(0, 4)).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'      clock: 12:00 - now',
		])
		expect(isRunning(note.findTask('Write plugin')!)).toBe(true)
	})

	it('starts a clock below the goal lines of a task without clocks', () => {
		const note = new TaskNote(content, NOTE_DAY)
		note.startClock(note.findTask('Walk the dog')!, at(12, 30))
		expect(note.toString().split('\n').slice(3, 7)).toEqual([
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'      clock: 12:30 - now',
			'- [ ] Unassigned',
		])
	})

	it('indents a first clock like the goal lines, else by default', () => {
		const note = new TaskNote(
			['- [ ] Run', '  goal: 1h', '- [ ] Read'].join('\n'),
			NOTE_DAY
		)
		note.startClock(note.findTask('Run')!, at(7))
		note.startClock(note.findTask('Read')!, at(8))
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Run',
			'  goal: 1h',
			'  clock: 07:00 - now',
			'- [ ] Read',
			'      clock: 08:00 - now',
		])
	})

	it('refuses to start a task that is already running', () => {
		const note = new TaskNote(content, NOTE_DAY)
		expect(() =>
			note.startClock(note.findTask('Unassigned')!, at(12))
		).toThrow()
	})

	it('closes the running clock in place', () => {
		const note = new TaskNote(content, NOTE_DAY)
		note.stopClock(note.findTask('Unassigned')!, at(11, 45))
		expect(note.toString().split('\n')[6]).toBe('      clock: 11:00 - 11:45')
		expect(isRunning(note.findTask('Unassigned')!)).toBe(false)
	})

	it('reports the end of the most recently closed clock', () => {
		const note = new TaskNote(content, NOTE_DAY)
		expect(getLastEnd(note.findTask('Write plugin')!)).toEqual(at(10))
		expect(getLastEnd(note.findTask('Walk the dog')!)).toBeNull()
		expect(getLastEnd(note.findTask('Unassigned')!)).toBeNull()
	})

	it('ticks and unticks a task without touching the rest of the line', () => {
		const note = new TaskNote(content, NOTE_DAY)
		note.setTicked(note.findTask('Write plugin')!, true)
		expect(note.toString().split('\n').slice(0, 2)).toEqual([
			'- [x] Write plugin #project',
			'      goal: 2h',
		])
		note.setTicked(note.findTask('Write plugin')!, false)
		expect(note.toString().split('\n')[0]).toBe('- [ ] Write plugin #project')
	})

	it('moves the last clock line to another task, upwards or downwards, in time order', () => {
		const down = new TaskNote(content, NOTE_DAY)
		down.moveLastClock(
			down.findTask('Write plugin')!,
			down.findTask('Unassigned')!
		)
		expect(down.toString().split('\n').slice(0, 7)).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'- [ ] Unassigned',
			'      clock: 09:00 - 10:00',
			'      clock: 11:00 - now',
		])

		const up = new TaskNote(content, NOTE_DAY)
		up.moveLastClock(up.findTask('Unassigned')!, up.findTask('Write plugin')!)
		expect(up.toString().split('\n').slice(0, 7)).toEqual([
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'      clock: 11:00 - now',
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'- [ ] Unassigned',
		])
	})

	it('removes a task together with its clocks and goals and keeps everything else', () => {
		const note = new TaskNote(content, NOTE_DAY)
		note.removeTask(note.findTask('Write plugin')!)
		note.removeTask(note.findTask('Unassigned')!)
		expect(note.toString()).toBe(
			[
				'- [ ] Walk the dog #routine',
				'      goal: distance /3 km',
				'',
				'Notes',
			].join('\n')
		)
	})

	it('moves a task with its goal lines', () => {
		const note = new TaskNote(content, NOTE_DAY)
		note.moveTask(
			note.findTask('Write plugin')!,
			note.findTask('Unassigned')!,
			'after'
		)
		expect(note.toString().split('\n').slice(0, 7)).toEqual([
			'- [ ] Walk the dog #routine',
			'      goal: distance /3 km',
			'- [ ] Unassigned',
			'      clock: 11:00 - now',
			'- [ ] Write plugin #project',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
		])
	})

	it('reports running tasks', () => {
		const note = new TaskNote(content, NOTE_DAY)
		expect(note.getRunningTasks().map((t) => t.name)).toEqual(['Unassigned'])
	})
})

describe('TaskNote.insertTask', () => {
	it('inserts an unticked line after the last task clock block', () => {
		const note = new TaskNote(content, NOTE_DAY)
		const task = note.insertTask('Deep work', ['#project', '#focus'])
		expect(note.toString().split('\n')[7]).toBe(
			'- [ ] Deep work #project #focus'
		)
		expect(task).toMatchObject({
			name: 'Deep work',
			tags: ['#project', '#focus'],
			ticked: false,
			clocks: [],
		})
	})

	it('carries goals over, their targets only', () => {
		const earlier = parseTasks(
			[
				'- [ ] Run',
				'  goal: 1h',
				'  goal: distance 8/10 km',
				'  goal: calories 650 kcal',
			],
			NOTE_DAY
		)[0]!
		const note = new TaskNote(content, NOTE_DAY)
		note.insertTask('Run', ['#sport'], earlier.goals)
		expect(note.toString().split('\n').slice(7)).toEqual([
			'- [ ] Run #sport',
			'      goal: 1h',
			'      goal: distance /10 km',
			'      goal: calories / kcal',
			'',
			'Notes',
		])
	})

	it('inserts before trailing blank lines when the note has no task', () => {
		const note = new TaskNote('# Monday\n\n', NOTE_DAY)
		note.insertTask('Solo', [])
		expect(note.toString()).toBe('# Monday\n- [ ] Solo\n\n')
	})

	it('appends to an empty note', () => {
		const note = new TaskNote('', NOTE_DAY)
		note.insertTask('Solo', [])
		expect(note.toString()).toBe('- [ ] Solo\n')
	})
})

describe("TaskNote keeps the edited task's block in order", () => {
	const day = [
		'- [ ] Write plugin',
		'      goal: 2h',
		'      clock: 09:00 - 10:00',
		'      clock: 11:00 - 12:00',
		'- [ ] Review',
		'      clock: 14:00 - 14:30',
		'      clock: 10:00 - 10:30',
		'      goal: <1h',
	].join('\n')

	it('moves a retimed clock to its place, below the goal lines', () => {
		const note = new TaskNote(day, NOTE_DAY)
		const clock = note.findTask('Write plugin')!.clocks[1]!
		note.setClockTimes(clock, { start: at(8), end: at(8, 30) })
		expect(note.toString()).toBe(
			[
				'- [ ] Write plugin',
				'      goal: 2h',
				'      clock: 08:00 - 08:30',
				'      clock: 09:00 - 10:00',
				'- [ ] Review',
				'      clock: 14:00 - 14:30',
				'      clock: 10:00 - 10:30',
				'      goal: <1h',
			].join('\n')
		)
	})

	it('places an added clock that started earlier among the others', () => {
		const note = new TaskNote(day, NOTE_DAY)
		note.addClock(note.findTask('Write plugin')!, at(10, 15), at(10, 45))
		expect(note.toString().split('\n').slice(0, 5)).toEqual([
			'- [ ] Write plugin',
			'      goal: 2h',
			'      clock: 09:00 - 10:00',
			'      clock: 10:15 - 10:45',
			'      clock: 11:00 - 12:00',
		])
	})

	it('orders the edited task only: goal lines up, clocks by start', () => {
		const note = new TaskNote(day, NOTE_DAY)
		const clock = note.findTask('Review')!.clocks[1]!
		note.setClockTimes(clock, { start: at(15), end: at(16) })
		expect(note.toString().split('\n').slice(4)).toEqual([
			'- [ ] Review',
			'      goal: <1h',
			'      clock: 14:00 - 14:30',
			'      clock: 15:00 - 16:00',
		])
		const other = new TaskNote(day, NOTE_DAY)
		const first = other.findTask('Write plugin')!.clocks[0]!
		other.setClockTimes(first, { start: at(9), end: at(9, 45) })
		expect(other.toString().split('\n').slice(4)).toEqual([
			'- [ ] Review',
			'      clock: 14:00 - 14:30',
			'      clock: 10:00 - 10:30',
			'      goal: <1h',
		])
	})

	it('moves a hand-written goal line up when the task is ticked', () => {
		const note = new TaskNote(day, NOTE_DAY)
		note.setTicked(note.findTask('Review')!, true)
		expect(note.toString().split('\n').slice(4)).toEqual([
			'- [x] Review',
			'      goal: <1h',
			'      clock: 10:00 - 10:30',
			'      clock: 14:00 - 14:30',
		])
	})

	it('keeps the goal lines when a clock is removed', () => {
		const note = new TaskNote(day, NOTE_DAY)
		note.removeClock(note.findTask('Write plugin')!.clocks[0]!)
		expect(note.toString().split('\n').slice(0, 3)).toEqual([
			'- [ ] Write plugin',
			'      goal: 2h',
			'      clock: 11:00 - 12:00',
		])
	})
})

describe('TaskNote.setNote', () => {
	const day = [
		'- [ ] Run',
		'  goal: distance /10 km',
		'  clock: 08:00 - 08:55',
		'- [ ] Email',
	].join('\n')

	it('writes the note between the goal lines and the clocks, indented like them', () => {
		const note = new TaskNote(day, NOTE_DAY)
		note.setNote(note.findTask('Run')!, ['Good', 'see [[Race plan]]'])
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Run',
			'  goal: distance /10 km',
			'  note: Good',
			'  note: see [[Race plan]]',
			'  clock: 08:00 - 08:55',
			'- [ ] Email',
		])
	})

	it('gives a task without other lines a note at the default indent', () => {
		const note = new TaskNote(day, NOTE_DAY)
		note.setNote(note.findTask('Email')!, ['Inbox zero'])
		expect(note.toString().split('\n').slice(3)).toEqual([
			'- [ ] Email',
			'      note: Inbox zero',
		])
	})

	it('replaces every note line, and removes it with null', () => {
		const note = new TaskNote(
			[
				'- [ ] Run',
				'    clock: 08:00 - 08:55',
				'    note: First',
				'    note: Second',
			].join('\n'),
			NOTE_DAY
		)
		note.setNote(note.findTask('Run')!, ['Both'])
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Run',
			'    note: Both',
			'    clock: 08:00 - 08:55',
		])
		note.setNote(note.findTask('Run')!, null)
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Run',
			'    clock: 08:00 - 08:55',
		])
	})

	it('moves a hand-written note line above the clocks on the next edit', () => {
		const note = new TaskNote(
			['- [ ] Run', '  clock: 08:00 - 08:55', '  note: Knee hurt'].join('\n'),
			NOTE_DAY
		)
		note.setTicked(note.findTask('Run')!, true)
		expect(note.toString().split('\n')).toEqual([
			'- [x] Run',
			'  note: Knee hurt',
			'  clock: 08:00 - 08:55',
		])
	})

	it('removes the note with its task', () => {
		const note = new TaskNote(
			['- [ ] Run', '  note: Knee hurt', '- [ ] Email'].join('\n'),
			NOTE_DAY
		)
		note.removeTask(note.findTask('Run')!)
		expect(note.toString()).toBe('- [ ] Email')
	})
})

describe('TaskNote: the user’s lines under a task', () => {
	const day = [
		'- [ ] Run #sport',
		'    - remember the new shoes',
		'      clock: 08:00 - 08:55',
		'      clock: 9h00 - 10:15',
		'      some text',
		'- [ ] Email',
	].join('\n')
	const edited = (edit: (note: TaskNote) => void) => {
		const note = new TaskNote(day, NOTE_DAY)
		edit(note)
		return note.toString().split('\n')
	}

	it('leaves them, and clocks it cannot read, where they are', () => {
		const lines = edited((note) => {
			note.addClock(note.findTask('Run')!, at(7), at(7, 30))
			note.setNote(note.findTask('Run')!, ['Knee hurt'])
		})
		expect(lines).toEqual([
			'- [ ] Run #sport',
			'    - remember the new shoes',
			'      note: Knee hurt',
			'      clock: 9h00 - 10:15',
			'      clock: 07:00 - 07:30',
			'      clock: 08:00 - 08:55',
			'      some text',
			'- [ ] Email',
		])
	})

	it('writes the first line of a task above them', () => {
		const note = new TaskNote('- [ ] Run\n    - new shoes', NOTE_DAY)
		note.startClock(note.findTask('Run')!, at(9))
		expect(note.toString()).toBe(
			'- [ ] Run\n      clock: 09:00 - now\n    - new shoes'
		)
	})

	it('keeps them under a plain bullet when the task is removed', () => {
		expect(edited((note) => note.removeTask(note.findTask('Run')!))).toEqual([
			'- Run #sport',
			'    - remember the new shoes',
			'      some text',
			'- [ ] Email',
		])
	})

	it('moves them with the task', () => {
		const lines = edited((note) =>
			note.moveTask(note.findTask('Run')!, note.findTask('Email')!, 'after')
		)
		expect(lines).toEqual(['- [ ] Email', ...day.split('\n').slice(0, 5)])
	})
})

describe('TaskNote: seconds', () => {
	it('tells apart two clocks of a task started in the same minute', () => {
		const note = new TaskNote('- [ ] Run', NOTE_DAY)
		const second = (seconds: number) => new Date(2026, 7, 16, 9, 0, seconds)
		note.startClock(note.findTask('Run')!, second(5))
		note.stopClock(note.findTask('Run')!, second(40))
		note.startClock(note.findTask('Run')!, second(45))
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Run',
			'      clock: 09:00 - 09:00:40',
			'      clock: 09:00:45 - now',
		])
		note.stopClock(note.findTask('Run')!, new Date(2026, 7, 16, 9, 20, 12))
		expect(note.toString().split('\n')[2]).toBe('      clock: 09:00:45 - 09:20')
	})

	it('keeps the start of a clock it stops, which identifies it', () => {
		const note = new TaskNote(
			'- [ ] Run\n      clock: 09:00:45 - now',
			NOTE_DAY
		)
		note.stopClock(note.findTask('Run')!, at(9, 20))
		expect(note.toString()).toBe('- [ ] Run\n      clock: 09:00:45 - 09:20')
	})
})

describe('TaskNote: planned slots', () => {
	const day = [
		'- [ ] Report',
		'      clock: 09:20 - 11:15',
		'      plan: 14:00 - 15:00',
		'      plan: 2h',
		'      plan: 09:00 - 10:30',
		'    - the outline first',
		'      note: For Monday',
		'      goal: 3h',
		'- [ ] Email',
		'      plan: 11:30 - 12:00',
	].join('\n')
	const report = (note: TaskNote) => note.findTask('Report')!
	const edited = (edit: (note: TaskNote) => void) => {
		const note = new TaskNote(day, NOTE_DAY)
		edit(note)
		return note.toString().split('\n')
	}
	/** Goals, notes, slots, clocks; the line not read and the user's stay put. */
	const ordered = [
		'- [ ] Report',
		'      goal: 3h',
		'      note: For Monday',
		'      plan: 2h',
		'      plan: 09:00 - 10:30',
		'    - the outline first',
		'      plan: 14:00 - 15:00',
		'      clock: 09:20 - 11:15',
		'- [ ] Email',
		'      plan: 11:30 - 12:00',
	]

	it('puts them after the notes and before the clocks on any edit', () => {
		const edits: ((note: TaskNote) => void)[] = [
			(note) => {
				note.setTicked(report(note), true)
				note.setTicked(report(note), false)
			},
			(note) => note.setNote(report(note), ['For Monday']),
			(note) => {
				const [written] = report(note).goals
				note.setGoal(written!.lineIndex, written!)
			},
			(note) => {
				note.startClock(report(note), at(16))
				note.removeClock(report(note).clocks[1]!)
			},
			(note) => {
				const [clock] = report(note).clocks
				note.setClockTimes(clock!, clock!)
			},
			(note) => {
				note.addSlot(report(note), { start: at(17), end: at(18) })
				note.removeSlot(report(note).slots[2]!)
			},
			(note) => {
				const [slot] = report(note).slots
				note.setSlotTimes(slot!, slot!)
			},
		]
		for (const edit of edits) expect(edited(edit)).toEqual(ordered)
	})

	it('moves them with their task, and removes them with it', () => {
		const block = day.split('\n').slice(0, 8)
		expect(
			edited((note) =>
				note.moveTask(report(note), note.findTask('Email')!, 'after')
			)
		).toEqual(['- [ ] Email', '      plan: 11:30 - 12:00', ...block])
		expect(edited((note) => note.removeTask(report(note)))).toEqual([
			'- Report',
			'    - the outline first',
			'- [ ] Email',
			'      plan: 11:30 - 12:00',
		])
	})

	it('leaves them when a clock moves to another task', () => {
		const lines = edited((note) =>
			note.moveLastClock(report(note), note.findTask('Email')!)
		)
		expect(lines.slice(-3)).toEqual([
			'- [ ] Email',
			'      plan: 11:30 - 12:00',
			'      clock: 09:20 - 11:15',
		])
		expect(lines).toContain('      plan: 14:00 - 15:00')
	})

	it('are not carried over with a task from another note', () => {
		const note = new TaskNote('', NOTE_DAY)
		const earlier = new TaskNote(day, NOTE_DAY).findTask('Report')!
		note.insertTask(earlier.name, earlier.tags, earlier.goals)
		expect(note.toString().trim().split('\n')).toEqual([
			'- [ ] Report',
			'      goal: 3h',
		])
	})
})
