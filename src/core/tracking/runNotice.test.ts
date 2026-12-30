import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { clockChanges } from './handOff'
import { asksTime, runNotice, startsNewTask } from './runNotice'
import { askingTime } from './toggle'

const DAY = new Date(2026, 11, 30)
const tasksOf = (...lines: string[]) => parseTasks(lines, DAY)

describe('runNotice', () => {
	const fromRow = {
		inView: true,
		fromTab: true,
		typedTime: false,
		startedNewTask: false,
	}

	it('leaves what the tab did to its rows', () => {
		expect(runNotice(fromRow)).toBe('none')
	})

	it('lets the other notices of a command replace its own in view', () => {
		expect(runNotice({ ...fromRow, fromTab: false })).toBe('unlessAlerted')
	})

	it.each([true, false])(
		'always tells it out of view (from the tab: %s)',
		(fromTab) => {
			expect(
				runNotice({ ...fromRow, inView: false, fromTab, typedTime: true })
			).toBe('show')
		}
	)

	it.each([true, false])(
		'offers Change for a task new to the note (from the tab: %s)',
		(fromTab) => {
			expect(runNotice({ ...fromRow, fromTab, startedNewTask: true })).toBe(
				'show'
			)
		}
	)

	it('does not offer to change a time just typed', () => {
		expect(
			runNotice({ ...fromRow, startedNewTask: true, typedTime: true })
		).toBe('none')
	})
})

describe('asksTime', () => {
	it('knows the steps where the user types when it happened', () => {
		expect(asksTime([askingTime({ switch: true })])).toBe(true)
		expect(asksTime([{ taskName: 'Email', setDuration: true }])).toBe(true)
		expect(asksTime([{ targetState: 'on', fromLastTask: true }])).toBe(false)
	})
})

describe('startsNewTask', () => {
	const running = (name: string) => [`- [ ] ${name}`, '    clock: 09:00 - now']

	it('tells a task added from one already planned', () => {
		const before = tasksOf('- [ ] Email')
		const planned = tasksOf(...running('Email'))
		const added = tasksOf('- [ ] Email', ...running('Chores'))
		expect(startsNewTask(clockChanges(before, planned), before)).toBe(false)
		expect(startsNewTask(clockChanges(before, added), before)).toBe(true)
	})

	it('ignores a task added without starting, as after an interruption', () => {
		const before = tasksOf(...running('Interruption'), '- [ ] Email')
		const after = tasksOf(
			'- [ ] Phone call',
			'    clock: 09:00 - 09:20',
			'- [ ] Email',
			'    clock: 09:20 - now'
		)
		expect(startsNewTask(clockChanges(before, after), before)).toBe(false)
	})
})
