import { describe, expect, it } from 'vitest'
import { NO_OTHER_NOTES } from 'test/periods'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import {
	allGoalsState,
	countedInAllGoals,
	describeAllGoals,
	describeGroupReached,
	describeCelebration,
	goalAlert,
	reachedBadges,
} from './allGoals'
import type { GoalKey } from './goalEdits'
import { goalCrossings, goalStates, noteGoalCards } from './goalCrossings'
import { DEFAULT_TYPE_SOUNDS, type TypeSounds } from './goalSounds'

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
			tasks: parseTasks(lines, date),
			tagGoals: readTagGoals(tagGoals),
		},
		now,
		NO_OTHER_NOTES
	)
}

function alert(
	before: ReturnType<typeof cards>,
	after: ReturnType<typeof cards>,
	options: {
		dayEnded?: boolean
		celebrate?: boolean
		sounds?: TypeSounds
		leftOut?: GoalKey[]
	} = {}
) {
	return goalAlert(goalCrossings(goalStates(before), after), after, {
		dayEnded: false,
		celebrate: true,
		sounds: DEFAULT_TYPE_SOUNDS,
		goalSounds: [],
		...options,
	})
}

const ended = { dayEnd: at(22), now: at(22) }

describe('countedInAllGoals', () => {
	it('leaves out the goals left out from their menu, tag goals included', () => {
		const day = cards(
			[
				'- [ ] Run',
				'      goal: distance 3/10 km',
				'      goal: 1h',
				'- [ ] Read',
				'      goal: pages 30/30',
			],
			{ tagGoals: ['#work 6h'] }
		)
		const counted = countedInAllGoals(day, [
			{ taskName: 'Run', metric: 'distance', unit: 'km' },
			{ taskName: '#work', metric: null, unit: '' },
		])
		expect(counted.map((card) => card.title)).toEqual([
			'Run · time',
			'Read · pages',
		])
	})

	it('makes a day whose other goals are reached all reached', () => {
		const day = cards([
			'- [ ] Run',
			'      goal: distance 3/10 km',
			'- [ ] Read',
			'      goal: pages 30/30',
		])
		expect(allGoalsState(day)).toBe('open')
		const leftOut = [{ taskName: 'Run', metric: 'distance', unit: 'km' }]
		expect(allGoalsState(countedInAllGoals(day, leftOut))).toBe('reached')
	})
	it("leaves out a week's, a month's and a year's goals, tag goals included", () => {
		const day = cards(
			[
				'- [ ] Run',
				'      goal: distance 3/30 km @week',
				'      goal: 5h @month',
				'- [ ] Read',
				'      goal: pages 30/30',
				'      goal: books /20 @year',
			],
			{ tagGoals: ['#work 30h @week'] }
		)
		const counted = countedInAllGoals(day, [])
		expect(counted.map((card) => card.title)).toEqual(['Read · pages'])
		expect(allGoalsState(counted)).toBe('reached')
	})
})

describe('allGoalsState', () => {
	it('is open without goals, or with only goals without a target', () => {
		expect(allGoalsState([])).toBe('open')
		expect(allGoalsState(cards(['- [ ] Read', '      goal: pages 30']))).toBe(
			'open'
		)
	})

	it('leaves out goals without a target', () => {
		expect(
			allGoalsState(
				cards([
					'- [ ] Read',
					'      goal: pages 30',
					'      goal: chapters 2/2',
				])
			)
		).toBe('reached')
	})

	it('counts tag goals', () => {
		const lines = [
			'- [ ] Write #work',
			'      goal: words 500/500',
			'      clock: 09:00 - 10:00',
		]
		expect(allGoalsState(cards(lines, { tagGoals: ['#work 2h'] }))).toBe('open')
		expect(allGoalsState(cards(lines, { tagGoals: ['#work 1h'] }))).toBe(
			'reached'
		)
	})

	it('waits for the end of the day to count the limits as held', () => {
		const lines = [
			'- [ ] Read',
			'      goal: pages 30/30',
			'- [ ] Snacks',
			'      goal: cookies 1/<2',
		]
		expect(allGoalsState(cards(lines))).toBe('limits-open')
		expect(allGoalsState(cards(lines, ended))).toBe('reached')
	})

	it('is open once a limit is broken', () => {
		expect(
			allGoalsState(
				cards([
					'- [ ] Read',
					'      goal: pages 30/30',
					'- [ ] Snacks',
					'      goal: cookies 3/<2',
				])
			)
		).toBe('open')
	})

	it('is open under limits alone until the day ends', () => {
		const lines = ['- [ ] Snacks', '      goal: cookies 1/<2']
		expect(allGoalsState(cards(lines))).toBe('open')
		expect(allGoalsState(cards(lines, ended))).toBe('reached')
	})
})

describe('goalAlert', () => {
	const run = (distance: number) => [
		'- [ ] Run',
		`      goal: distance ${distance}/10 km`,
	]
	const write = (end: string) => [
		'- [ ] Write',
		'      goal: 1h',
		`      clock: 09:00 - ${end}`,
	]
	const snacks = (cookies: number) => [
		'- [ ] Snacks',
		`      goal: cookies ${cookies}/<2`,
	]

	it('celebrates the last goal reached, in place of its own notice', () => {
		const before = cards([...run(10), ...write('09:50')])
		const after = cards([...run(10), ...write('10:00')])
		expect(alert(before, after)).toEqual({
			sound: [],
			notices: [],
			celebrates: true,
		})
	})

	it("plays the goal's sound instead when the celebration has none", () => {
		const before = cards([...run(10), ...write('09:50')])
		const after = cards([...run(10), ...write('10:00')])
		const { sound, notices, celebrates } = alert(before, after, {
			sounds: { ...DEFAULT_TYPE_SOUNDS, celebration: 'none' },
		})
		expect(sound).toEqual(['chime'])
		expect(notices).toEqual([])
		expect(celebrates).toBe(true)
	})

	it('keeps the chime and notice while another goal is open', () => {
		const before = cards([...run(8), ...write('09:50')])
		const after = cards([...run(8), ...write('10:00')])
		const { sound, notices, celebrates } = alert(before, after)
		expect(sound).toEqual(['chime'])
		expect(notices).toHaveLength(1)
		expect(celebrates).toBe(false)
	})

	it('keeps the chime and notice when celebrating is off', () => {
		const { sound, notices, celebrates } = alert(
			cards(write('09:50')),
			cards(write('10:00')),
			{ celebrate: false }
		)
		expect(sound).toEqual(['chime'])
		expect(notices).toHaveLength(1)
		expect(celebrates).toBe(false)
	})

	it('celebrates again for a goal added and reached later', () => {
		const added = (laps: number) => [
			...run(10),
			'- [ ] Swim',
			`      goal: laps ${laps}/20`,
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
		expect(sound).toEqual(['falling-notes'])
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

	it('celebrates without the goals left out of all goals', () => {
		const leftOut = [{ taskName: 'Run', metric: 'distance', unit: 'km' }]
		const before = cards([...run(8), ...write('09:50')])
		const after = cards([...run(8), ...write('10:00')])
		expect(alert(before, after, { leftOut }).celebrates).toBe(true)
	})

	it('keeps the chime and notice of a goal left out of all goals', () => {
		const leftOut = [{ taskName: 'Write', metric: null, unit: '' }]
		const before = cards([...run(10), ...write('09:50')])
		const after = cards([...run(10), ...write('10:00')])
		const { sound, notices, celebrates } = alert(before, after, { leftOut })
		expect(sound).toEqual(['chime'])
		expect(notices).toHaveLength(1)
		expect(celebrates).toBe(false)
	})

	it("keeps the chime and notice of a week's goal reached on a perfect day", () => {
		const work = (end: string) =>
			cards([...run(10), '- [ ] Write #work', `      clock: 09:00 - ${end}`], {
				tagGoals: ['#work 1h @week'],
			})
		const { sound, notices, celebrates } = alert(work('09:50'), work('10:00'))
		expect(celebrates).toBe(false)
		expect(sound).toEqual(['chime'])
		expect(notices.map(({ card }) => card.tag)).toEqual(['#work'])
	})

	it("celebrates the day's last goal, a week's reached with it keeping its notice", () => {
		const both = (end: string) => cards([...write(end), '      goal: 1h @week'])
		const { notices, celebrates } = alert(both('09:50'), both('10:00'))
		expect(celebrates).toBe(true)
		expect(notices.map(({ card }) => card.goal.period)).toEqual(['week'])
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
	'      goal: pages 30/30',
	'      goal: chapters 2/2',
	'- [ ] Snacks',
	'      goal: cookies 1/<2',
]

describe('goalAlert when a target is removed', () => {
	const before = cards([
		'- [ ] Run',
		'      goal: distance 10/10 km',
		'- [ ] Read',
		'      goal: pages 5/30',
	])
	const after = cards([
		'- [ ] Run',
		'      goal: distance 10/10 km',
		'- [ ] Read',
		'      goal: pages 5',
	])
	const read = after.filter((card) => card.key.taskName === 'Read')
	const released = (options: { leftOut?: GoalKey[] } = {}) =>
		goalAlert([], after, {
			dayEnded: false,
			celebrate: true,
			sounds: DEFAULT_TYPE_SOUNDS,
			goalSounds: [],
			released: read,
			...options,
		})

	it('celebrates when the last goal not reached loses its target', () => {
		expect(alert(before, after).celebrates).toBe(false)
		expect(released().celebrates).toBe(true)
	})

	it('does not celebrate a goal left out of all goals losing its target', () => {
		const leftOut = read.map((card) => card.key)
		expect(released({ leftOut }).celebrates).toBe(false)
	})

	it('waits for the end of a day left with only limits', () => {
		const lines = [
			'- [ ] Snacks',
			'      goal: cookies 1/<2',
			'- [ ] Read',
			'      goal: pages 5',
		]
		const alertOn = (dayEnded: boolean) => {
			const now = cards(lines, dayEnded ? ended : {})
			return goalAlert([], now, {
				dayEnded,
				celebrate: true,
				sounds: DEFAULT_TYPE_SOUNDS,
				goalSounds: [],
				released: now.filter((card) => card.key.taskName === 'Read'),
			})
		}
		expect(alertOn(false).celebrates).toBe(false)
		expect(alertOn(true).celebrates).toBe(true)
	})
})

describe('goalAlert on yes/no goals', () => {
	const evening = (stretched: string, snacks: string) => [
		'- [ ] Evening',
		`      goal: stretched ${stretched}/yes`,
		`      goal: snacks ${snacks}/no`,
	]

	it('celebrates the last goal to do once done, an avoidance on track', () => {
		const before = cards(evening('', ''))
		const after = cards(evening('yes', ''))
		expect(allGoalsState(after)).toBe('limits-open')
		expect(alert(before, after).celebrates).toBe(true)
	})

	it('chimes when an avoidance is answered kept', () => {
		const before = cards(evening('', ''))
		const after = cards(evening('', 'no'))
		expect(alert(before, after)).toEqual({
			sound: ['chime'],
			notices: [],
			celebrates: false,
		})
	})

	it('plays the slip as going over a limit', () => {
		const before = cards(evening('', ''))
		const after = cards(evening('', 'yes'))
		expect(alert(before, after).sound).toEqual(['falling-notes'])
	})

	it('stays quiet on a goal to do answered not done', () => {
		const before = cards(evening('', ''))
		const after = cards(evening('no', ''))
		expect(alert(before, after).sound).toEqual([])
	})

	it('holds an avoidance left unanswered silently at the end of the day', () => {
		const before = cards(evening('yes', ''))
		const after = cards(evening('yes', ''), ended)
		expect(allGoalsState(after)).toBe('reached')
		expect(alert(before, after, { dayEnded: true }).sound).toEqual([])
	})
})

describe('describeAllGoals', () => {
	it('says nothing while a goal is open', () => {
		expect(
			describeAllGoals(cards(['- [ ] Read', '      goal: pages 3/30']))
		).toBe(null)
	})

	it('counts the goals reached, and reminds of the limits still open', () => {
		expect(describeAllGoals(cards(mixed))).toEqual({
			title: 'All 2 goals reached',
			hint: 'Just stay under your limit goals for the rest of the day',
		})
	})

	it('counts the limits too once the day is over', () => {
		expect(describeAllGoals(cards(mixed, ended))).toEqual({
			title: 'All 3 goals reached',
			hint: null,
		})
	})

	it('speaks of limits on a day with nothing else', () => {
		const lines = [
			'- [ ] Snacks',
			'      goal: cookies 1/<2',
			'      goal: sodas 0/<1',
		]
		expect(describeAllGoals(cards(lines, ended))?.title).toBe(
			'All 2 limits held'
		)
	})
})

describe('reachedBadges', () => {
	const settings = {
		pages: { icon: 'lucide-book-open', color: 'red' },
		chapters: { icon: 'lucide-book-open', color: 'blue' },
		cookies: { icon: 'lucide-cookie', color: 'brown' },
	}
	const work = [{ tag: '#work', icon: 'lucide-briefcase', color: 'green' }]
	const lines = [...mixed, '- [ ] Write #work', '      clock: 09:00 - 10:00']
	const tagGoals = ['#work 1h']

	it('gathers the goals sharing an icon, in the first color, tag goals last', () => {
		expect(
			reachedBadges(cards(lines, { tagGoals }), settings, work, () => true)
		).toEqual([
			{
				icon: 'lucide-book-open',
				color: 'red',
				goals: ['Read · pages 30/30', 'Read · chapters 2/2'],
			},
			{ icon: 'lucide-briefcase', color: 'green', goals: ['#work · 1h'] },
		])
	})

	it('adds the limits once held', () => {
		const badges = reachedBadges(
			cards(lines, { tagGoals, ...ended }),
			settings,
			work,
			() => true
		)
		expect(badges.find(({ icon }) => icon === 'lucide-cookie')?.goals).toEqual([
			'Snacks · cookies 1/<2',
		])
	})
})

describe('describeCelebration', () => {
	const notice = (shown: ReturnType<typeof cards>, streak = 1) =>
		plainNoticeText(
			describeCelebration(shown, { count: streak, previousBest: 0 }) ?? ''
		)

	it('names the goal when there is only one', () => {
		expect(notice(cards(['- [ ] Run', '      goal: distance 10/10 km']))).toBe(
			'🎉 Goal of the day reached: "Run" · distance 10/10 km.'
		)
	})

	it('tells the streak from its second day on', () => {
		const run = cards(['- [ ] Run', '      goal: distance 10/10 km'])
		expect(notice(run, 5)).toBe(
			'🎉 Goal of the day reached: "Run" · distance 10/10 km. 5 perfect days in a row.'
		)
	})

	it('tells the new best on the day it is beaten only', () => {
		const run = cards(['- [ ] Run', '      goal: distance 10/10 km'])
		const text = (count: number) =>
			plainNoticeText(
				describeCelebration(run, { count, previousBest: 12 }) ?? ''
			)
		expect(text(13)).toBe(
			'🎉 Goal of the day reached: "Run" · distance 10/10 km. 13 perfect days in a row. A new best, beating 12 days.'
		)
		expect(text(14)).toBe(
			'🎉 Goal of the day reached: "Run" · distance 10/10 km. 14 perfect days in a row.'
		)
	})

	it('counts several, with what is left to hold', () => {
		expect(notice(cards(mixed))).toBe(
			'🎉 All 2 goals reached. Just stay under your limit goals for the rest of the day.'
		)
	})
})

describe('describeGroupReached', () => {
	it('heads a period group with the goals reached in it', () => {
		const week = cards([
			'- [ ] Run',
			'      goal: distance 31/30 km @week',
			'      goal: swims /3 @week',
			'      goal: notes 4 @week',
		])
		expect(describeGroupReached('this week', week)).toBe(
			'This week · 1 of 2 reached'
		)
		expect(describeGroupReached('this week', [])).toBe('This week')
	})
})
