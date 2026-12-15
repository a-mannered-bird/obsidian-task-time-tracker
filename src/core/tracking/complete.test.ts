import { describe, expect, it } from 'vitest'
import {
	applyCompletion,
	endDayMissingResults,
	goalTaskChoices,
	isEmptyPlan,
	planCompletion,
	plannedTaskChoices,
	withRemovals,
} from './complete'
import { TaskNote } from 'core/model/note'

const NOTE_DAY = new Date(2026, 7, 16)

const content = [
	'# Tasks',
	'- [ ] Write plugin #project',
	'      goal: 2h',
	'      clock: 09:00 - 10:00',
	'- [x] Walk the dog #routine',
	'      clock: 08:00 - 08:30',
	'- [ ] Emails',
	'      clock: 22:00 - now',
	'- [ ] Never started',
	'- [ ] Anki',
	'      goal: cards 140/200',
	'- [ ] Unassigned',
	'- [ ] Stretch',
	'      goal: 15',
	'',
	'Some notes.',
].join('\n')

describe('planCompletion', () => {
	it('splits tasks into clocks to close, tasks to tick, to remove and with goals', () => {
		const plan = planCompletion(new TaskNote(content, NOTE_DAY))
		expect(plan.toClose.map((t) => t.name)).toEqual(['Emails'])
		expect(plan.toTick.map((t) => t.name)).toEqual(['Write plugin', 'Emails'])
		expect(plan.toRemove.map((t) => t.name)).toEqual([
			'Never started',
			'Unassigned',
		])
		// A malformed goal line still counts: the user meant a goal.
		expect(plan.withGoals.map((t) => t.name)).toEqual(['Anki', 'Stretch'])
	})

	it('is empty for an already completed note', () => {
		const note = new TaskNote(
			['- [x] Done', '      goal: 1h', '      clock: 09:00 - 10:00'].join('\n'),
			NOTE_DAY
		)
		expect(isEmptyPlan(planCompletion(note))).toBe(true)
	})

	it('never removes a task whose clock it cannot read', () => {
		const note = new TaskNote(
			'- [ ] Physio\n      clock: 9h00 - 10:15',
			NOTE_DAY
		)
		expect(isEmptyPlan(planCompletion(note))).toBe(true)
	})

	it('keeps unclocked tasks with a note without listing them, goals or not', () => {
		const note = new TaskNote(
			[
				'- [ ] Physio',
				'      note: Cancelled, knee pain',
				'- [ ] Anki',
				'      goal: cards /200',
				'      note: Skipped',
			].join('\n'),
			NOTE_DAY
		)
		expect(isEmptyPlan(planCompletion(note))).toBe(true)
	})

	it('is not empty while an unclocked task has goals', () => {
		const note = new TaskNote(
			['- [ ] Anki', '  goal: cards /200'].join('\n'),
			NOTE_DAY
		)
		expect(isEmptyPlan(planCompletion(note))).toBe(false)
	})
})

describe('endDayMissingResults', () => {
	it('leaves out the tasks the "Has goals" group lists', () => {
		const note = new TaskNote(
			[
				'- [ ] Run',
				'      goal: distance /10 km',
				'      clock: 07:00 - 07:50',
				'- [ ] Walking',
				'      goal: tricks /10',
			].join('\n'),
			NOTE_DAY
		)
		expect(endDayMissingResults(note, planCompletion(note))).toEqual([
			'Run · distance',
		])
	})
})

describe('goalTaskChoices', () => {
	it('offers each task with goals, showing them', () => {
		expect(
			goalTaskChoices(planCompletion(new TaskNote(content, NOTE_DAY)))
		).toEqual([
			{ value: 'Anki', label: 'Anki · cards 140/200' },
			{ value: 'Stretch', label: 'Stretch · 15' },
		])
	})
})

describe('applyCompletion', () => {
	const end = new Date(2026, 7, 16, 23, 30, 0)

	it('closes running clocks, ticks clocked tasks, removes the rest but tasks with goals', () => {
		const note = new TaskNote(content, NOTE_DAY)
		applyCompletion(note, planCompletion(note), end)
		expect(note.toString()).toBe(
			[
				'# Tasks',
				'- [x] Write plugin #project',
				'      goal: 2h',
				'      clock: 09:00 - 10:00',
				'- [x] Walk the dog #routine',
				'      clock: 08:00 - 08:30',
				'- [x] Emails',
				'      clock: 22:00 - 23:30',
				'- [ ] Anki',
				'      goal: cards 140/200',
				'- [ ] Stretch',
				'      goal: 15',
				'',
				'Some notes.',
			].join('\n')
		)
	})

	it('removes the tasks with goals the user picked, with their goal lines', () => {
		const note = new TaskNote(content, NOTE_DAY)
		const plan = withRemovals(planCompletion(note), ['Stretch'])
		expect(plan.withGoals.map((t) => t.name)).toEqual(['Anki'])
		applyCompletion(note, plan, end)
		expect(note.toString().split('\n').slice(8)).toEqual([
			'- [ ] Anki',
			'      goal: cards 140/200',
			'',
			'Some notes.',
		])
	})
})

describe('End day: tasks planned and never started', () => {
	const planned = [
		'- [ ] Report',
		'      goal: 3h',
		'      plan: 14:00 - 15:00',
		'      plan: 16:00 - 16:30',
		'- [ ] Email',
		'      plan: 09:00 - 09:30',
		'      clock: 09:05 - 09:20',
		'- [ ] Physio',
		'      plan: 2h',
		'- [ ] Walk',
		'      note: Raining',
		'      plan: 18:00 - 19:00',
		'- [ ] Report',
		'- [ ] Shopping',
		'      plan: 17:00 - 18:00',
	].join('\n')
	const end = new Date(2026, 7, 16, 22)

	it('lists them apart with their slots, goals or not', () => {
		const plan = planCompletion(new TaskNote(planned, NOTE_DAY))
		expect(plannedTaskChoices(plan)).toEqual([
			{ value: 'Report', label: 'Report · 14:00–15:00, 16:00–16:30' },
			{ value: 'Shopping', label: 'Shopping · 17:00–18:00' },
		])
		expect(plan.withGoals).toEqual([])
	})

	it('keeps them unless picked, and the lines it cannot read always', () => {
		const note = new TaskNote(planned, NOTE_DAY)
		applyCompletion(note, withRemovals(planCompletion(note), ['Shopping']), end)
		// Of the two lines named Report, only the one without anything goes.
		expect(note.toString().split('\n')).toEqual([
			'- [ ] Report',
			'      goal: 3h',
			'      plan: 14:00 - 15:00',
			'      plan: 16:00 - 16:30',
			'- [x] Email',
			'      plan: 09:00 - 09:30',
			'      clock: 09:05 - 09:20',
			'- [ ] Physio',
			'      plan: 2h',
			'- [ ] Walk',
			'      note: Raining',
			'      plan: 18:00 - 19:00',
		])
	})
})
