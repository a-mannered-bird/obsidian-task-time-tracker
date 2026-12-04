import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import {
	allGoalsState,
	describeAllGoals,
	describeCelebration,
	goalAlert,
	reachedGoalLines,
	reachedIcons,
} from './allGoals'
import { goalCrossings, goalStates, noteGoalCards } from './goalCrossings'

const date = new Date(2026, 7, 16)
const at = (hours: number, minutes = 0) =>
	new Date(2026, 7, 16, hours, minutes, 0)

/** The goal cards of a note, at noon unless its day has ended. */
function cards(
	lines: string[],
	{
		tagGoals = [],
		dayEnd = null,
		now = at(12),
	}: { tagGoals?: string[]; dayEnd?: Date | null; now?: Date } = {}
) {
	return noteGoalCards(
		{
			date,
			dayEnd,
			tasks: parseTasks(lines),
			tagGoals: readTagGoals(tagGoals),
		},
		now
	)
}

function alert(
	before: ReturnType<typeof cards>,
	after: ReturnType<typeof cards>,
	options: { dayEnded?: boolean; celebrate?: boolean } = {}
) {
	return goalAlert(goalCrossings(goalStates(before), after), after, {
		dayEnded: false,
		celebrate: true,
		...options,
	})
}

const ended = { dayEnd: at(22), now: at(22) }

describe('allGoalsState', () => {
	it('is open without goals, or with only goals without a target', () => {
		expect(allGoalsState([])).toBe('open')
		expect(allGoalsState(cards(['- [ ] Read', '      [goal::pages 30]']))).toBe(
			'open'
		)
	})

	it('leaves out goals without a target', () => {
		expect(
			allGoalsState(
				cards([
					'- [ ] Read',
					'      [goal::pages 30]',
					'      [goal::chapters 2/2]',
				])
			)
		).toBe('reached')
	})

	it('counts tag goals', () => {
		const lines = [
			'- [ ] Write #work',
			'      [goal::words 500/500]',
			'      [clock::2026-08-16T09:00:00--2026-08-16T10:00:00]',
		]
		expect(allGoalsState(cards(lines, { tagGoals: ['#work 2h'] }))).toBe('open')
		expect(allGoalsState(cards(lines, { tagGoals: ['#work 1h'] }))).toBe(
			'reached'
		)
	})

	it('waits for the end of the day to count the limits as held', () => {
		const lines = [
			'- [ ] Read',
			'      [goal::pages 30/30]',
			'- [ ] Snacks',
			'      [goal::cookies 1/<2]',
		]
		expect(allGoalsState(cards(lines))).toBe('limits-open')
		expect(allGoalsState(cards(lines, ended))).toBe('reached')
	})

	it('is open once a limit is broken', () => {
		expect(
			allGoalsState(
				cards([
					'- [ ] Read',
					'      [goal::pages 30/30]',
					'- [ ] Snacks',
					'      [goal::cookies 3/<2]',
				])
			)
		).toBe('open')
	})

	it('is open under limits alone until the day ends', () => {
		const lines = ['- [ ] Snacks', '      [goal::cookies 1/<2]']
		expect(allGoalsState(cards(lines))).toBe('open')
		expect(allGoalsState(cards(lines, ended))).toBe('reached')
	})
})

describe('goalAlert', () => {
	const run = (distance: number) => [
		'- [ ] Run',
		`      [goal::distance ${distance}/10 km]`,
	]
	const write = (end: string) => [
		'- [ ] Write',
		'      [goal::1h]',
		`      [clock::2026-08-16T09:00:00--2026-08-16T${end}:00]`,
	]
	const snacks = (cookies: number) => [
		'- [ ] Snacks',
		`      [goal::cookies ${cookies}/<2]`,
	]

	it('celebrates the last goal reached, in place of its own notice', () => {
		const before = cards([...run(10), ...write('09:50')])
		const after = cards([...run(10), ...write('10:00')])
		expect(alert(before, after)).toEqual({
			sound: null,
			notices: [],
			celebrates: true,
		})
	})

	it('keeps the chime and notice while another goal is open', () => {
		const before = cards([...run(8), ...write('09:50')])
		const after = cards([...run(8), ...write('10:00')])
		const { sound, notices, celebrates } = alert(before, after)
		expect(sound).toBe('reached')
		expect(notices).toHaveLength(1)
		expect(celebrates).toBe(false)
	})

	it('keeps the chime and notice when celebrating is off', () => {
		const { sound, notices, celebrates } = alert(
			cards(write('09:50')),
			cards(write('10:00')),
			{ celebrate: false }
		)
		expect(sound).toBe('reached')
		expect(notices).toHaveLength(1)
		expect(celebrates).toBe(false)
	})

	it('celebrates again for a goal added and reached later', () => {
		const added = (laps: number) => [
			...run(10),
			'- [ ] Swim',
			`      [goal::laps ${laps}/20]`,
		]
		expect(alert(cards(run(10)), cards(added(0))).celebrates).toBe(false)
		expect(alert(cards(added(0)), cards(added(20))).celebrates).toBe(true)
	})

	it('does not celebrate the last open goal being deleted', () => {
		const before = cards([...run(10), ...write('09:50')])
		expect(alert(before, cards(run(10))).celebrates).toBe(false)
	})

	it('warns rather than celebrates when a limit breaks in the same change', () => {
		const before = cards([...run(8), ...snacks(2)])
		const after = cards([...run(10), ...snacks(3)])
		const { sound, celebrates } = alert(before, after)
		expect(sound).toBe('over')
		expect(celebrates).toBe(false)
	})

	it('celebrates with limits still open, but not again when the day confirms them', () => {
		const lines = [...run(10), ...snacks(1)]
		expect(
			alert(cards([...run(8), ...snacks(1)]), cards(lines)).celebrates
		).toBe(true)
		expect(
			alert(cards(lines), cards(lines, ended), { dayEnded: true }).celebrates
		).toBe(false)
	})

	it('celebrates limits alone when the day is ended, not when midnight passes', () => {
		const before = cards(snacks(1))
		const after = cards(snacks(1), { now: new Date(2026, 7, 17, 0, 1) })
		expect(alert(before, after).celebrates).toBe(false)
		expect(
			alert(before, cards(snacks(1), ended), { dayEnded: true }).celebrates
		).toBe(true)
	})
})

const mixed = [
	'- [ ] Read #leisure',
	'      [goal::pages 30/30]',
	'      [goal::chapters 2/2]',
	'- [ ] Snacks',
	'      [goal::cookies 1/<2]',
]

describe('describeAllGoals', () => {
	it('says nothing while a goal is open', () => {
		expect(
			describeAllGoals(cards(['- [ ] Read', '      [goal::pages 3/30]']), false)
		).toBe(null)
	})

	it('counts the goals reached, and reminds of the limits still open', () => {
		expect(describeAllGoals(cards(mixed), false)).toEqual({
			title: 'All 2 goals reached',
			hint: 'Just stay under your limit goals for the rest of the day',
		})
	})

	it('counts the limits too once the day is over', () => {
		expect(describeAllGoals(cards(mixed, ended), true)).toEqual({
			title: 'All 3 goals reached',
			hint: 'Your day is complete',
		})
	})

	it('adds nothing while a day without limits goes on', () => {
		const lines = ['- [ ] Read', '      [goal::pages 30/30]']
		expect(describeAllGoals(cards(lines), false)?.hint).toBe(null)
	})

	it('speaks of limits on a day with nothing else', () => {
		const lines = [
			'- [ ] Snacks',
			'      [goal::cookies 1/<2]',
			'      [goal::sodas 0/<1]',
		]
		expect(describeAllGoals(cards(lines, ended), true)?.title).toBe(
			'All 2 limits held'
		)
	})
})

describe('reachedGoalLines', () => {
	it('lists every goal reached, tag goals last, limits once held', () => {
		const lines = [
			...mixed,
			'- [ ] Write #work',
			'      [clock::2026-08-16T09:00:00--2026-08-16T10:00:00]',
		]
		const tagGoals = ['#work 1h']
		expect(reachedGoalLines(cards(lines, { tagGoals }))).toEqual([
			'Read · pages 30/30',
			'Read · chapters 2/2',
			'#work · 1h',
		])
		expect(reachedGoalLines(cards(lines, { tagGoals, ...ended }))).toContain(
			'Snacks · cookies 1/<2'
		)
	})
})

describe('reachedIcons', () => {
	it('shows an emoji shared by several goals once, in the first color', () => {
		const shown = cards([
			...mixed,
			'- [ ] Run',
			'      [goal::distance 10/10 km]',
		])
		const settings = {
			pages: { emoji: '📖', color: 'red' },
			chapters: { emoji: '📖', color: 'blue' },
			distance: { emoji: '🏃', color: 'green' },
		}
		expect(reachedIcons(shown, settings, [])).toEqual([
			{ emoji: '📖', color: 'red' },
			{ emoji: '🏃', color: 'green' },
		])
	})
})

describe('describeCelebration', () => {
	const notice = (shown: ReturnType<typeof cards>) =>
		plainNoticeText(describeCelebration(shown, false) ?? '')

	it('names the goal when there is only one', () => {
		expect(
			notice(cards(['- [ ] Run', '      [goal::distance 10/10 km]']))
		).toBe('🎉 Goal of the day reached: "Run" · distance 10/10 km.')
	})

	it('counts several, with what is left to hold', () => {
		expect(notice(cards(mixed))).toBe(
			'🎉 All 2 goals reached. Just stay under your limit goals for the rest of the day.'
		)
	})
})
