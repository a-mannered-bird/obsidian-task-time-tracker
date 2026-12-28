import { describe, expect, it } from 'vitest'
import { planCompletion } from './complete'
import { TaskNote } from 'core/model/note'
import { parseTasks } from 'core/model/parser'
import {
	addTaskLine,
	describeClockStart,
	describeCompletion,
	describeElapsed,
	dropMove,
	dropSlot,
	moveTaskLine,
	pausedByInterruption,
	barAction,
	holdAlt,
	keepFlip,
	pressBarButton,
	releaseFlip,
	rowStart,
	dayButtons,
	findDuplicateTask,
	removeTaskLine,
	taskRemovalToConfirm,
	rowActions,
	startActions,
	isLeftRunning,
	staleStopDefault,
	readBarChoice,
	trackerLayout,
	type BarMode,
} from './tracker'

const NOTE_DAY = new Date(2026, 10, 12)

const names = (tasks: { name: string }[]) => tasks.map((task) => task.name)

describe('trackerLayout', () => {
	it('splits running, open and done tasks, each in note order', () => {
		const layout = trackerLayout(
			parseTasks(
				[
					'- [x] Breakfast',
					'      clock: 07:30 - 07:50',
					'- [ ] Write blog post',
					'      clock: 09:00 - 10:00',
					'- [ ] Chores',
					'      clock: 10:42 - now',
					'- [ ] Email',
					'- [x] Read news',
				],
				NOTE_DAY
			)
		)
		expect(names(layout.running)).toEqual(['Chores'])
		expect(names(layout.open)).toEqual(['Write blog post', 'Email'])
		expect(names(layout.done)).toEqual(['Breakfast', 'Read news'])
	})

	it('lists a clock left running on a past day as ongoing', () => {
		const layout = trackerLayout(
			parseTasks(
				[
					'- [x] Chores',
					'      clock: 10:42 - now',
					'- [ ] Email',
					'      clock: 11:00 - now',
				],
				NOTE_DAY
			),
			true
		)
		expect(layout.running).toEqual([])
		expect(names(layout.ongoing)).toEqual(['Chores', 'Email'])
		expect(layout.open).toEqual([])
		expect(layout.done).toEqual([])
	})

	it("lists a clock running since before the note's day as ongoing", () => {
		const layout = trackerLayout(
			parseTasks(
				[
					'- [ ] Chores',
					'      clock: 2026-11-11 22:40 - now',
					'- [ ] Email',
					'      clock: 09:00 - now',
				],
				NOTE_DAY
			),
			false,
			new Date(2026, 10, 12)
		)
		expect(names(layout.ongoing)).toEqual(['Chores'])
		expect(names(layout.running)).toEqual(['Email'])
	})

	it('keeps a ticked task that still runs among the running ones', () => {
		const layout = trackerLayout(
			parseTasks(['- [x] Chores', '      clock: 10:42 - now'], NOTE_DAY)
		)
		expect(names(layout.running)).toEqual(['Chores'])
		expect(layout.done).toEqual([])
	})

	it('lists the interruption task only while it runs', () => {
		const idle = trackerLayout(
			parseTasks(
				[
					'- [ ] Email',
					'- [ ] Interruption',
					'      clock: 10:00 - 10:05',
					'- [x] Phone call',
					'      clock: 11:02 - 11:10',
				],
				NOTE_DAY
			)
		)
		expect(names(idle.open)).toEqual(['Email'])
		expect(names(idle.done)).toEqual(['Phone call'])

		const running = trackerLayout(
			parseTasks(
				['- [ ] Email', '- [ ] Interruption', '      clock: 11:02 - now'],
				NOTE_DAY
			)
		)
		expect(names(running.running)).toEqual(['Interruption'])
		expect(names(running.open)).toEqual(['Email'])
	})
})

describe('findDuplicateTask', () => {
	it('returns the second line bearing a name already listed', () => {
		const duplicate = findDuplicateTask(
			parseTasks(
				[
					'- [ ] Write blog post #writing',
					'- [ ] Chores',
					'- [x] Write blog post',
					'      clock: 09:00 - 10:00',
				],
				NOTE_DAY
			)
		)
		expect(duplicate).toMatchObject({ name: 'Write blog post', lineIndex: 2 })
	})

	it('tells names apart by case', () => {
		const duplicate = findDuplicateTask(
			parseTasks(['- [ ] Chores', '- [ ] chores'], NOTE_DAY)
		)
		expect(duplicate).toBeNull()
	})
})

describe('startActions', () => {
	const lastEnd = new Date('2026-11-12T10:00:00')

	it('offers a plain start while nothing ended or runs', () => {
		expect(startActions([], null)).toEqual({
			primary: 'start',
			secondary: null,
		})
	})

	it('starts now or from the last task end once a clock ended', () => {
		expect(startActions([], lastEnd)).toEqual({
			primary: 'start',
			secondary: 'fromLastEnd',
		})
	})

	it('switches, or starts alongside, while something runs', () => {
		const running = parseTasks(
			['- [ ] Chores', '  clock: 10:42 - now'],
			NOTE_DAY
		)
		expect(startActions(running, lastEnd)).toEqual({
			primary: 'switch',
			secondary: 'alongside',
		})
	})
})

describe('bar mode', () => {
	const idle = startActions([], null)
	const busy = startActions(
		parseTasks(['- [ ] Chores', '  clock: 10:42 - now'], NOTE_DAY),
		null
	)
	const ended = startActions([], new Date('2026-11-12T10:00:00'))
	const switching: BarMode = { start: 'primary', planning: false, flip: 'off' }
	const alongside: BarMode = {
		start: 'alongside',
		planning: false,
		flip: 'off',
	}
	const planning: BarMode = { start: 'alongside', planning: true, flip: 'off' }

	it('starts alongside once chosen, while something runs', () => {
		expect(barAction(alongside, busy)).toBe('alongside')
		expect(barAction(switching, busy)).toBe('switch')
	})

	it('starts alongside again once something runs after nothing did', () => {
		expect(barAction(alongside, idle)).toBe('start')
		// Start, the only way of starting while nothing runs, keeps the choice.
		const started = pressBarButton(alongside, 'primary', idle)
		expect(barAction(started, busy)).toBe('alongside')
	})

	it('switches once Switch is pressed while something runs', () => {
		const pressed = pressBarButton(alongside, 'primary', busy)
		expect(barAction(pressed, busy)).toBe('switch')
		expect(barAction(pressed, idle)).toBe('start')
	})

	it('comes back from planning to the way of starting chosen before', () => {
		expect(barAction(planning, busy)).toBe('plan')
		expect(barAction(planning, idle)).toBe('plan')
		const back = pressBarButton(planning, 'primary', idle)
		expect(barAction(back, busy)).toBe('alongside')
	})

	it('leads the rows like the bar, planning included', () => {
		expect(rowStart(alongside, busy)).toBe('alongside')
		expect(rowStart(alongside, idle)).toBe('start')
		expect(rowStart(planning, busy)).toBe('alongside')
		expect(rowStart({ ...switching, planning: true }, busy)).toBe('switch')
	})

	it('swaps switching and toggling while Alt is held', () => {
		const held = holdAlt(switching, true, busy)
		expect(barAction(held, busy)).toBe('alongside')
		expect(rowStart(held, busy)).toBe('alongside')
		expect(barAction(holdAlt(alongside, true, busy), busy)).toBe('switch')
		expect(barAction(holdAlt(held, false, busy), busy)).toBe('switch')
	})

	it('keeps the swap once the field is clicked, until it loses the focus', () => {
		const kept = keepFlip(holdAlt(switching, true, busy))
		expect(barAction(holdAlt(kept, false, busy), busy)).toBe('alongside')
		expect(barAction(releaseFlip(kept), busy)).toBe('switch')
	})

	it('keeps nothing when the field is clicked without Alt', () => {
		expect(barAction(releaseFlip(keepFlip(switching)), busy)).toBe('switch')
	})

	it('swaps nothing while planning or while nothing runs', () => {
		expect(barAction(holdAlt(planning, true, busy), busy)).toBe('plan')
		expect(barAction(holdAlt(switching, true, idle), busy)).toBe('switch')
	})

	it('plans with Plan, keeping the way of starting for after', () => {
		const planned = pressBarButton(alongside, 'plan', busy)
		expect(barAction(planned, busy)).toBe('plan')
		expect(barAction(pressBarButton(planned, 'primary', idle), busy)).toBe(
			'alongside'
		)
	})

	it('starts alongside once Alongside is pressed, ending planning', () => {
		const pressed = pressBarButton(planning, 'alongside', busy)
		expect(barAction(pressed, busy)).toBe('alongside')
	})

	it('reads the saved choice, each bad part back to its default', () => {
		expect(readBarChoice({ start: 'alongside', planning: true })).toEqual({
			start: 'alongside',
			planning: true,
		})
		expect(readBarChoice({ start: 'later', planning: true })).toEqual({
			start: 'primary',
			planning: true,
		})
		expect(readBarChoice(undefined)).toEqual({
			start: 'primary',
			planning: false,
		})
	})

	it('ends the swap when a button is pressed', () => {
		const kept = keepFlip(holdAlt(switching, true, busy))
		expect(barAction(pressBarButton(kept, 'primary', busy), busy)).toBe(
			'switch'
		)
	})

	it('starts from the last task end once chosen, while nothing runs', () => {
		const fromLastEnd = pressBarButton(switching, 'fromLastEnd', ended)
		expect(barAction(fromLastEnd, ended)).toBe('fromLastEnd')
		expect(rowStart(fromLastEnd, ended)).toBe('fromLastEnd')
		expect(
			barAction(pressBarButton(fromLastEnd, 'primary', ended), ended)
		).toBe('start')
	})

	it('switches while something runs, then starts from the last end again', () => {
		const fromLastEnd = pressBarButton(switching, 'fromLastEnd', ended)
		expect(barAction(fromLastEnd, busy)).toBe('switch')
		const switched = pressBarButton(fromLastEnd, 'primary', busy)
		expect(barAction(switched, ended)).toBe('fromLastEnd')
	})

	it('keeps alongside for later when Start is pressed after a clock ended', () => {
		const started = pressBarButton(alongside, 'primary', ended)
		expect(barAction(started, ended)).toBe('start')
		expect(barAction(started, busy)).toBe('alongside')
	})

	it('swaps starting now and from the last end while Alt is held', () => {
		const held = holdAlt(switching, true, ended)
		expect(barAction(held, ended)).toBe('fromLastEnd')
		const fromLastEnd = pressBarButton(switching, 'fromLastEnd', ended)
		expect(barAction(holdAlt(fromLastEnd, true, ended), ended)).toBe('start')
		expect(barAction(holdAlt(held, false, ended), ended)).toBe('start')
	})
})

describe('pausedByInterruption', () => {
	it('lists the tasks the running interruption stopped', () => {
		const tasks = parseTasks(
			[
				'- [ ] Email',
				'      clock: 09:00 - 09:30',
				'- [ ] Chores',
				'      clock: 10:42 - 11:02',
				'- [ ] German podcast',
				'      clock: 10:36 - 11:02',
				'- [ ] Interruption',
				'      clock: 11:02 - now',
			],
			NOTE_DAY
		)
		expect(names(pausedByInterruption(tasks))).toEqual([
			'Chores',
			'German podcast',
		])
	})

	it('is empty when no interruption runs', () => {
		const tasks = parseTasks(
			['- [ ] Chores', '      clock: 10:42 - 11:02'],
			NOTE_DAY
		)
		expect(pausedByInterruption(tasks)).toEqual([])
	})
})

describe('addTaskLine', () => {
	const content = [
		'- [ ] Email',
		'      goal: <30m',
		'      clock: 09:00 - 09:30',
		'',
		'Notes below.',
	].join('\n')

	it('adds an unticked task line after the last task, without a clock', () => {
		expect(addTaskLine(content, NOTE_DAY, 'Call the bank', ['#admin'])).toBe(
			[
				'- [ ] Email',
				'      goal: <30m',
				'      clock: 09:00 - 09:30',
				'- [ ] Call the bank #admin',
				'',
				'Notes below.',
			].join('\n')
		)
	})

	it('gives the line the targets of the goals carried over', () => {
		const [earlier] = parseTasks(
			['- [ ] Anki', '  goal: cards 140/200'],
			NOTE_DAY
		)
		expect(
			addTaskLine(content, NOTE_DAY, 'Anki', [], earlier!.goals)
				.split('\n')
				.slice(3, 5)
		).toEqual(['- [ ] Anki', '      goal: cards /200'])
	})

	it('leaves the note as it is when the task is already there', () => {
		const [earlier] = parseTasks(['- [ ] Email', '  goal: 1h'], NOTE_DAY)
		expect(addTaskLine(content, NOTE_DAY, 'Email', [], earlier!.goals)).toBe(
			content
		)
	})
})

describe('describeCompletion', () => {
	it('says what will be closed, ticked and deleted', () => {
		const plan = planCompletion(
			new TaskNote(
				[
					'- [ ] Chores',
					'      clock: 10:42 - now',
					'- [ ] Email',
					'      clock: 09:00 - 09:30',
					'- [ ] Run',
					'- [ ] Anki',
					'      goal: cards /200',
				].join('\n'),
				NOTE_DAY
			)
		)
		expect(describeCompletion(plan)).toEqual([
			'1 running clock will be closed.',
			'2 tasks will be ticked.',
			'These tasks were never clocked and will be deleted:',
		])
	})
})

describe('rowActions', () => {
	const tasks = parseTasks(
		[
			'- [ ] Write blog post',
			'      clock: 09:00 - 10:00',
			'- [ ] Chores',
			'      clock: 09:30 - now',
			'- [ ] Email',
			'      clock: 10:30 - now',
			'- [ ] Plan trip',
			'- [ ] Call bank',
			'- [x] Breakfast',
		],
		NOTE_DAY
	)
	const actionsOf = (name: string) =>
		rowActions(tasks.find((task) => task.name === name)!, tasks, 'switch')

	it('offers to stop at the last task end only when it is after the start', () => {
		// Write blog post ended at 10:00: after Chores started, before Email.
		expect(actionsOf('Chores')[0]).toBe('stop-from-last-end')
		expect(actionsOf('Email')).toEqual([
			'change-start',
			'migrate-clock',
			'add-note',
			'show-task',
			'show-in-manager',
			'delete-clock',
			'delete-task',
		])
	})

	it('offers no clock action on idle rows, clocked or not', () => {
		expect(actionsOf('Write blog post')).toEqual([
			'start-alongside',
			'start-from-last-end',
			'move-down',
			'move-to-bottom',
			'add-note',
			'show-task',
			'show-in-manager',
			'delete-task',
		])
		expect(actionsOf('Plan trip')).toEqual([
			'start-alongside',
			'start-from-last-end',
			'move-up',
			'move-down',
			'move-to-bottom',
			'move-to-top',
			'add-note',
			'show-task',
			'show-in-manager',
			'delete-task',
		])
	})

	it('moves only within the section, as far as it goes', () => {
		// The plan lists Write blog post, Plan trip, Call bank.
		expect(actionsOf('Write blog post')).not.toContain('move-up')
		expect(actionsOf('Call bank')).not.toContain('move-down')
		expect(actionsOf('Breakfast').filter((a) => a.startsWith('move'))).toEqual(
			[]
		)
	})

	it('does not offer to start from the last task end before any ended', () => {
		const fresh = parseTasks(['- [ ] Email'], NOTE_DAY)
		expect(rowActions(fresh[0]!, fresh, 'start')[0]).toBe('add-note')
	})

	it('offers nothing that starts, stops or migrates on a past day', () => {
		const pastActions = (name: string) =>
			rowActions(tasks.find((task) => task.name === name)!, tasks, null)
		expect(pastActions('Write blog post')).toEqual([
			'move-down',
			'move-to-bottom',
			'add-note',
			'show-task',
			'show-in-manager',
			'delete-task',
		])
		// A clock left running there is shown like a finished one.
		expect(pastActions('Email')).toEqual([
			'add-note',
			'show-task',
			'show-in-manager',
			'delete-task',
		])
	})

	it('offers to edit the note of a task that has one', () => {
		const noted = parseTasks(['- [ ] Run', '      note: Knee hurt'], NOTE_DAY)
		expect(rowActions(noted[0]!, noted, 'start')).toContain('edit-note')
		expect(rowActions(noted[0]!, noted, 'start')).not.toContain('add-note')
	})

	it('offers the way of starting that the row buttons do not', () => {
		const planTrip = tasks.find((task) => task.name === 'Plan trip')!
		expect(rowActions(planTrip, tasks, 'alongside')[0]).toBe('switch-to')
		expect(rowActions(planTrip, tasks, 'start')[0]).toBe('start-from-last-end')
		expect(rowActions(planTrip, tasks, 'fromLastEnd')[0]).toBe('start-now')
		expect(rowActions(planTrip, tasks, 'fromLastEnd')).not.toContain(
			'start-from-last-end'
		)
	})
})

describe('moveTaskLine', () => {
	const content = [
		'- [ ] Write blog post',
		'      goal: 1h',
		'      clock: 09:00 - 10:00',
		'- [x] Breakfast',
		'- [ ] Chores',
		'      clock: 10:42 - now',
		'Some notes',
		'- [ ] Email',
		'      goal: <30m',
		'- [ ] Plan trip',
	].join('\n')

	it('moves a block above the previous task of its section', () => {
		// Breakfast (Done) and Chores (running) are not in the plan: Email
		// goes right above Write blog post.
		expect(moveTaskLine(content, NOTE_DAY, 'Email', 'up')?.split('\n')).toEqual(
			[
				'- [ ] Email',
				'      goal: <30m',
				'- [ ] Write blog post',
				'      goal: 1h',
				'      clock: 09:00 - 10:00',
				'- [x] Breakfast',
				'- [ ] Chores',
				'      clock: 10:42 - now',
				'Some notes',
				'- [ ] Plan trip',
			]
		)
	})

	it('moves a block with its goals and clocks to the bottom, leaving other lines', () => {
		expect(
			moveTaskLine(content, NOTE_DAY, 'Write blog post', 'bottom')?.split('\n')
		).toEqual([
			'- [x] Breakfast',
			'- [ ] Chores',
			'      clock: 10:42 - now',
			'Some notes',
			'- [ ] Email',
			'      goal: <30m',
			'- [ ] Plan trip',
			'- [ ] Write blog post',
			'      goal: 1h',
			'      clock: 09:00 - 10:00',
		])
	})

	it('leaves the note as it is at the edge of the section', () => {
		expect(moveTaskLine(content, NOTE_DAY, 'Plan trip', 'down')).toBe(content)
		expect(moveTaskLine(content, NOTE_DAY, 'Write blog post', 'top')).toBe(
			content
		)
	})

	it('moves a block next to the task it was dropped on', () => {
		expect(
			moveTaskLine(content, NOTE_DAY, 'Plan trip', {
				next: 'Email',
				side: 'before',
			})?.split('\n')
		).toEqual([
			'- [ ] Write blog post',
			'      goal: 1h',
			'      clock: 09:00 - 10:00',
			'- [x] Breakfast',
			'- [ ] Chores',
			'      clock: 10:42 - now',
			'Some notes',
			'- [ ] Plan trip',
			'- [ ] Email',
			'      goal: <30m',
		])
	})

	it('does not move a task next to one of another section', () => {
		// Breakfast is in Done, Write blog post in the plan.
		expect(
			moveTaskLine(content, NOTE_DAY, 'Write blog post', {
				next: 'Breakfast',
				side: 'after',
			})
		).toBe(content)
	})

	it('tells when the task is gone', () => {
		expect(moveTaskLine(content, NOTE_DAY, 'Read news', 'up')).toBeNull()
	})
})

describe('dropSlot', () => {
	it('counts the rows whose middle is above the pointer', () => {
		const middles = [10, 30, 50]
		expect(dropSlot(middles, 5)).toBe(0)
		expect(dropSlot(middles, 31)).toBe(2)
		expect(dropSlot(middles, 80)).toBe(3)
	})
})

describe('dropMove', () => {
	const names = ['Email', 'Plan trip', 'Write blog post']

	it('drops before the task under the slot', () => {
		expect(dropMove(names, 'Write blog post', 0)).toEqual({
			next: 'Email',
			side: 'before',
		})
		expect(dropMove(names, 'Email', 2)).toEqual({
			next: 'Write blog post',
			side: 'before',
		})
	})

	it('drops after the last task below the list', () => {
		expect(dropMove(names, 'Email', 3)).toEqual({
			next: 'Write blog post',
			side: 'after',
		})
	})

	it('does nothing when the task would land where it is', () => {
		expect(dropMove(names, 'Plan trip', 1)).toBeNull()
		expect(dropMove(names, 'Plan trip', 2)).toBeNull()
	})
})

describe('removeTaskLine', () => {
	it('removes the task line with its goals and clocks only', () => {
		const content = [
			'- [ ] Write blog post',
			'      goal: 1h',
			'      clock: 09:00 - 10:00',
			'      clock: 11:00 - 11:30',
			'Some notes',
		].join('\n')
		expect(removeTaskLine(content, NOTE_DAY, 'Write blog post')).toBe(
			'Some notes'
		)
		expect(removeTaskLine(content, NOTE_DAY, 'Email')).toBeNull()
	})
})

describe('taskRemovalToConfirm', () => {
	it.each([
		'clock: 09:00 - 10:00',
		'clock: nine to ten',
		'goal: 1h',
		'estimate: 45m',
		'note: ask Sam first',
	])('asks before losing a line such as "%s"', (line) => {
		const content = ['- [ ] Email', `      ${line}`, '- [ ] Run'].join('\n')
		expect(taskRemovalToConfirm(content, 'Email')).toMatchObject({
			before: ['- [ ] Email', `      ${line}`],
			after: [],
		})
	})

	it('shows the lines of the user that stay', () => {
		const content = [
			'- [ ] Run',
			'      clock: 08:00 - 08:30',
			'    - new shoes',
		].join('\n')
		expect(taskRemovalToConfirm(content, 'Run')?.after).toEqual([
			'- Run',
			'    - new shoes',
		])
	})

	it('does not ask for a task with none, or gone', () => {
		const content = [
			'- [ ] Run',
			'    - new shoes',
			'- [ ] Email',
			'      goal: 1h',
		].join('\n')
		expect(taskRemovalToConfirm(content, 'Run')).toBeNull()
		expect(taskRemovalToConfirm(content, 'Call')).toBeNull()
	})
})

describe('dayButtons', () => {
	const dayStart = new Date(2026, 10, 12, 8, 0)

	it('offers both once the day started and a task runs', () => {
		const tasks = parseTasks(
			['- [ ] Chores', '      clock: 10:42 - now'],
			NOTE_DAY
		)
		expect(dayButtons(tasks, dayStart)).toEqual({
			interruption: null,
			endDay: null,
		})
	})

	it('has nothing to interrupt while no task runs', () => {
		const tasks = parseTasks(
			['- [ ] Chores', '      clock: 10:00 - 10:42'],
			NOTE_DAY
		)
		expect(dayButtons(tasks, dayStart)).toEqual({
			interruption: 'Nothing to interrupt: start a task first',
			endDay: null,
		})
	})

	it('cannot end a day without a start, even with tasks', () => {
		expect(
			dayButtons(parseTasks(['- [ ] Chores'], NOTE_DAY), null).endDay
		).toBe('The day has not started: set its start first')
	})

	it('ends a started day without any task', () => {
		expect(dayButtons([], dayStart).endDay).toBe(null)
	})

	it('ends a past day without a start nor a task', () => {
		expect(dayButtons([], null, true).endDay).toBe(null)
	})
})

describe('describeElapsed', () => {
	const now = new Date(2026, 7, 16, 12, 0, 30)

	it('tells how long a running clock has run', () => {
		expect(describeElapsed(new Date(2026, 7, 16, 10, 55), now)).toBe('1h 05m')
	})

	it('counts down to a start set later', () => {
		expect(describeElapsed(new Date(2026, 7, 16, 13, 15), now)).toBe('-1h 15m')
	})
})

describe('describeClockStart', () => {
	const now = new Date(2026, 7, 16, 12, 0)

	it('says when a running clock started, or when it will', () => {
		expect(describeClockStart(new Date(2026, 7, 16, 11, 0), now)).toBe(
			'Started 11:00'
		)
		expect(describeClockStart(new Date(2026, 7, 16, 12, 30), now)).toBe(
			'Will start at 12:30'
		)
	})
})

describe('isLeftRunning', () => {
	const noteDay = new Date(2026, 10, 12)

	it('keeps a clock of the latest note running past midnight', () => {
		expect(isLeftRunning(new Date(2026, 10, 12, 23, 0), noteDay, false)).toBe(
			false
		)
	})

	it("is true for a clock started before its note's day", () => {
		expect(isLeftRunning(new Date(2026, 10, 11, 22, 40), noteDay, false)).toBe(
			true
		)
	})

	it('is true for any clock of a past note, even one started after it', () => {
		expect(isLeftRunning(new Date(2026, 10, 13, 0, 30), noteDay, true)).toBe(
			true
		)
	})
})

describe('staleStopDefault', () => {
	const start = new Date(2026, 10, 12, 22, 40)

	it('opens on the end of day when it is after the start', () => {
		const dayEnd = new Date(2026, 10, 12, 23, 15)
		expect(staleStopDefault(start, dayEnd)).toBe(dayEnd)
	})

	it('opens 30 minutes after the start without a usable end of day', () => {
		const expected = new Date(2026, 10, 12, 23, 10)
		expect(staleStopDefault(start, null)).toEqual(expected)
		expect(staleStopDefault(start, new Date(2026, 10, 12, 20, 0))).toEqual(
			expected
		)
	})
})
