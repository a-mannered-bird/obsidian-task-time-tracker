import { describe, expect, it } from 'vitest'
import type { Goal } from 'core/model/types/goals'
import { defaultAggregationRuleOf, parseGoal } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import {
	checkCountTarget,
	tagGoalTotal,
	tagPeriodTarget,
	taskGoalTotal,
	taskPeriodTarget,
	type PeriodDay,
} from './periodGoals'

const now = new Date(2026, 7, 21, 12, 0)

const day = (date: number, lines: string[], tagGoals: string[] = []) => ({
	date: new Date(2026, 7, date),
	tasks: parseTasks(lines),
	tagGoals: readTagGoals(tagGoals),
})

const goal = (text: string): Goal => {
	const parsed = parseGoal(text)
	if (!('goal' in parsed)) throw new Error(text)
	return parsed.goal
}

const total = (days: PeriodDay[], text: string) =>
	taskGoalTotal(days, 'Run', goal(text), defaultAggregationRuleOf, now)

// The week of Monday 17 August 2026.
const week: PeriodDay[] = [
	day(17, [
		'- [x] Run #sport',
		'  [goal::distance 8/5 km]',
		'  [goal::distance /30 km @week]',
		'  [goal::pace 5.2/<5.5 min/km]',
		'  [goal::stretched yes/yes]',
		'  [clock::2026-08-17T07:00:00--2026-08-17T07:45:00]',
	]),
	// A rest day: the task without a result, a run left unanswered.
	day(18, ['- [ ] Run #sport', '  [goal::distance /30 km @week]']),
	day(
		19,
		[
			'- [x] Run #sport',
			'  [goal::distance 12/35 km @week]',
			'  [goal::pace 5.6/<5.5 min/km]',
			'  [goal::stretched no/yes]',
			'  [goal::stretched yes/yes]',
			'  [clock::2026-08-19T18:00:00--2026-08-19T19:00:00]',
			'- [x] Write #work',
			'  [clock::2026-08-19T09:00:00--2026-08-19T11:00:00]',
		],
		['#work 10h @week']
	),
	// No goal line at all, but a clock running until now.
	day(
		21,
		['- [ ] Run #sport', '  [clock::2026-08-21T11:30:00]'],
		['#work 12h @week', '#work 2h']
	),
]

describe('taskGoalTotal', () => {
	it("adds up each day's result, whichever line of the metric holds it", () => {
		// 8 on Monday's daily line, 12 on Wednesday's weekly one.
		expect(total(week, 'distance /30 km @week')).toEqual({
			achieved: 20,
			daysCounted: 2,
		})
	})

	it('averages a rate over the days with a result, a day without one not being 0', () => {
		expect(total(week, 'pace /<5.5 min/km @week')).toEqual({
			achieved: 5.4,
			daysCounted: 2,
		})
	})

	it("takes time from every day's clocks, with or without a goal line", () => {
		// 45m on Monday, 1h on Wednesday, 30m running on Friday.
		expect(total(week, '5h @week')).toEqual({ achieved: 135, daysCounted: 4 })
	})

	it('counts the days answered yes, a day of several lines once', () => {
		// Monday yes; Wednesday no and yes, so yes; Tuesday and Friday unanswered.
		expect(total(week, 'stretched /yes 3x @week')).toEqual({
			achieved: 2,
			daysCounted: 2,
		})
	})

	it('is null for a metric without any result, nothing counted', () => {
		expect(total(week, 'swim /2 km @week')).toEqual({
			achieved: null,
			daysCounted: 0,
		})
	})
})

describe('taskPeriodTarget', () => {
	it('takes the latest target written in the period, whatever the order given', () => {
		expect(
			taskPeriodTarget(
				[...week].reverse(),
				'Run',
				goal('distance /30 km @week')
			)
		).toEqual({ target: 35, atMost: false })
	})

	it("reads only lines of the goal's own period", () => {
		expect(taskPeriodTarget(week, 'Run', goal('distance /5 km'))).toEqual({
			target: 5,
			atMost: false,
		})
		expect(taskPeriodTarget(week, 'Run', goal('2h @month'))).toBeNull()
	})

	it('is null when the latest line has no target', () => {
		const days = [
			day(17, ['- [ ] Run', '  [goal::distance /30 km @week]']),
			day(18, ['- [ ] Run', '  [goal::distance 4 km @week]']),
		]
		expect(
			taskPeriodTarget(days, 'Run', goal('distance /30 km @week'))
		).toBeNull()
	})
})

describe('checkCountTarget', () => {
	it.each([
		['stretched /yes 3x @week', { target: 3, atMost: false }],
		['stretched /yes @week', { target: 1, atMost: false }],
		['snacks /no 2x @week', { target: 2, atMost: true }],
		['snacks /no @week', { target: 0, atMost: true }],
		['stretched yes @week', null],
	])('reads %s as days answered yes', (text, target) => {
		const parsed = goal(text)
		expect(parsed.kind === 'check' && checkCountTarget(parsed)).toEqual(target)
	})
})

describe('tag goals over a period', () => {
	it("adds up the tag's covered time of every day", () => {
		// 2h of writing on Wednesday.
		expect(tagGoalTotal(week, '#work', now)).toEqual({
			achieved: 120,
			daysCounted: 4,
		})
	})

	it("takes the latest target of the tag's period, apart from its daily one", () => {
		expect(tagPeriodTarget(week, '#work', 'week')).toEqual({
			target: 720,
			atMost: false,
		})
		expect(tagPeriodTarget(week, '#work', 'day')).toEqual({
			target: 120,
			atMost: false,
		})
		expect(tagPeriodTarget(week, '#sport', 'week')).toBeNull()
	})
})
