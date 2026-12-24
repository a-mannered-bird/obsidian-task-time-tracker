import { describe, expect, it } from 'vitest'
import type { MetricGoal } from 'core/model/types/goals'
import {
	applyChange,
	achievedField,
	formatTargetField,
	goalKey,
	goalKeyId,
	isGoalKey,
	targetField,
	typedFieldValue,
	goalStep,
	metricTargetAfter,
	offeredTarget,
	parseTypedChange,
	parseTypedNumber,
	parseTypedTarget,
	parseTypedTargetEdit,
	parseTypedTargetUnit,
	parseTypedTimeTarget,
	parseTypedTimeTargetEdit,
	removeGoal,
	setGoals,
	stepAchieved,
	stepTypedTarget,
	stepTypedTimeTarget,
	stepTypedValue,
	timeTargetAfter,
	updateGoal,
	type GoalKey,
} from './goalEdits'
import { parseGoal } from 'core/model/goals'

const NOTE_DAY = new Date(2026, 7, 16)

const content = [
	'- [ ] Run #sport',
	'      goal: 1h',
	'      goal: distance 8/10 km',
	'      clock: 07:00 - 07:50',
	'- [ ] Anki',
	'  goal: cards /200',
	'',
].join('\n')

const distance = { taskName: 'Run', metric: 'distance', unit: 'km' }

const metric = (text: string): MetricGoal => {
	const parsed = parseGoal(text)
	if (!('goal' in parsed) || parsed.goal.kind !== 'metric') {
		throw new Error(text)
	}
	return parsed.goal
}

describe('updateGoal', () => {
	it('rewrites the goal line in place, keeping its indent', () => {
		const next = updateGoal(content, NOTE_DAY, distance, (goal) =>
			goal.kind === 'metric' ? { ...goal, achieved: 9.5 } : goal
		)
		expect(next?.split('\n').slice(0, 4)).toEqual([
			'- [ ] Run #sport',
			'      goal: 1h',
			'      goal: distance 9.5/10 km',
			'      clock: 07:00 - 07:50',
		])
	})

	it('finds the time goal by its task', () => {
		const next = updateGoal(
			content,
			NOTE_DAY,
			{ taskName: 'Run', metric: null, unit: '' },
			() => ({ kind: 'time', minutes: 90, atMost: false, period: 'day' })
		)
		expect(next?.split('\n')[1]).toBe('      goal: 1h30m')
	})

	it('is null when the goal is gone', () => {
		expect(
			updateGoal(content, NOTE_DAY, { ...distance, unit: 'mi' }, (goal) => goal)
		).toBeNull()
	})
})

describe('removeGoal', () => {
	it('removes the goal line only', () => {
		expect(
			removeGoal(content, NOTE_DAY, distance)?.split('\n').slice(0, 3)
		).toEqual([
			'- [ ] Run #sport',
			'      goal: 1h',
			'      clock: 07:00 - 07:50',
		])
	})
})

describe('setGoals', () => {
	it('adds a goal below the other goal lines, indented like them', () => {
		const next = setGoals(
			content,
			NOTE_DAY,
			{ name: 'Anki', tags: [], goals: [] },
			[metric('reviews /50')]
		)
		expect(next.split('\n').slice(4)).toEqual([
			'- [ ] Anki',
			'  goal: cards /200',
			'  goal: reviews /50',
			'',
		])
	})

	it('replaces the target of a goal of that metric, keeping the result', () => {
		const next = setGoals(
			content,
			NOTE_DAY,
			{ name: 'Run', tags: [], goals: [] },
			[metric('distance /12 km')]
		)
		expect(next.split('\n')[2]).toBe('      goal: distance 8/12 km')
	})

	it('adds a missing task with its carried goals, then the new one', () => {
		const next = setGoals(
			content,
			NOTE_DAY,
			{ name: 'Read', tags: ['#learn'], goals: [metric('pages 30/40')] },
			[{ kind: 'time', minutes: 30, atMost: false, period: 'day' }]
		)
		expect(next.split('\n').slice(6)).toEqual([
			'- [ ] Read #learn',
			'      goal: pages /40',
			'      goal: 30m',
			'',
		])
	})
})

describe('period goals', () => {
	const run = [
		'- [ ] Run #sport',
		'      goal: distance 8/5 km',
		'      goal: distance /30 km @week',
		'      goal: 2h @week',
		'      clock: 07:00 - 07:50',
		'',
	].join('\n')
	const week: GoalKey = { ...distance, period: 'week' }

	it('keys a day as before period goals, and a period apart', () => {
		const daily = metric('distance /5 km')
		const weekly = metric('distance /30 km @week')
		expect(goalKeyId(goalKey('Run', daily))).toBe('["Run","distance","km"]')
		expect(goalKeyId(goalKey('Run', weekly))).toBe(
			'["Run","distance","km","week"]'
		)
	})

	it('reads saved keys with or without a period, refusing an unknown one', () => {
		expect(isGoalKey(distance)).toBe(true)
		expect(isGoalKey(week)).toBe(true)
		expect(isGoalKey({ ...distance, period: 'day' })).toBe(false)
		expect(isGoalKey({ ...distance, period: 'fortnight' })).toBe(false)
	})

	it("edits a period goal's target on its line and the day's result on the shortest one", () => {
		let seen: number | null = null
		const next = updateGoal(run, NOTE_DAY, week, (goal) => {
			if (goal.kind !== 'metric') return goal
			seen = goal.achieved
			return { ...goal, achieved: 9, target: 35 }
		})
		// The weekly goal is shown the day's result, held by the daily line.
		expect(seen).toBe(8)
		expect(next?.split('\n').slice(1, 3)).toEqual([
			'      goal: distance 9/5 km',
			'      goal: distance /35 km @week',
		])
	})

	it("moves the day's result to the next period when its line is deleted", () => {
		expect(
			removeGoal(run, NOTE_DAY, distance)?.split('\n').slice(1, 3)
		).toEqual(['      goal: distance 8/30 km @week', '      goal: 2h @week'])
	})

	it('moves the result onto a daily goal added beside the weekly one holding it', () => {
		const weekly = ['- [ ] Run', '  goal: distance 8/30 km @week', ''].join(
			'\n'
		)
		const next = setGoals(
			weekly,
			NOTE_DAY,
			{ name: 'Run', tags: [], goals: [] },
			[metric('distance /5 km')]
		)
		expect(next.split('\n').slice(1, 3)).toEqual([
			'  goal: distance /30 km @week',
			'  goal: distance 8/5 km',
		])
	})

	it('adds a weekly time goal beside the daily one rather than replacing it', () => {
		const next = setGoals(
			content,
			NOTE_DAY,
			{ name: 'Run', tags: [], goals: [] },
			[{ kind: 'time', minutes: 300, atMost: false, period: 'week' }]
		)
		expect(next.split('\n').slice(1, 4)).toEqual([
			'      goal: 1h',
			'      goal: distance 8/10 km',
			'      goal: 5h @week',
		])
	})
})

describe('typed values', () => {
	it('reads numbers with either decimal separator, empty as none', () => {
		expect(parseTypedNumber('5,2')).toEqual({ value: 5.2 })
		expect(parseTypedNumber(' ')).toEqual({ value: null })
		expect(parseTypedNumber('5 km')).toHaveProperty('error')
	})

	it('reads a target, < for at most', () => {
		expect(parseTypedTarget('<80')).toEqual({ target: 80, atMost: true })
		expect(parseTypedTarget('')).toEqual({ target: null, atMost: false })
		expect(parseTypedTarget('<')).toHaveProperty('error')
	})

	it('reads a target of 0 as none, a limit of 0 as a limit', () => {
		expect(parseTypedTarget('0')).toEqual({ target: null, atMost: false })
		expect(parseTypedTarget('<0')).toEqual({ target: 0, atMost: true })
	})

	it('removes a target edited down to 0, and its at most with it', () => {
		const edit = (typed: string) => {
			const parsed = parseTypedTargetEdit(typed)
			if ('error' in parsed) throw new Error(parsed.error)
			return parsed
		}
		expect(metricTargetAfter(metric('distance 8/10 km'), edit('-10'))).toEqual({
			target: null,
			atMost: false,
		})
		expect(metricTargetAfter(metric('snacks /<2'), edit('<0'))).toEqual({
			target: 0,
			atMost: true,
		})
		expect(metricTargetAfter(metric('distance 8 km'), edit('+5'))).toEqual({
			target: 5,
			atMost: false,
		})
	})

	it('reads a time target as a duration or bare minutes', () => {
		expect(parseTypedTimeTarget('1h30m')).toEqual({
			minutes: 90,
			atMost: false,
		})
		expect(parseTypedTimeTarget('90')).toEqual({ minutes: 90, atMost: false })
		expect(parseTypedTimeTarget('<30')).toEqual({ minutes: 30, atMost: true })
		expect(parseTypedTimeTarget('soon')).toHaveProperty('error')
		expect(parseTypedTimeTarget('0m')).toHaveProperty('error')
	})

	it('reads minutes typed without their m after the hours', () => {
		expect(parseTypedTimeTarget('1h30')).toEqual({ minutes: 90, atMost: false })
		expect(parseTypedTimeTarget('1H 05')).toEqual({
			minutes: 65,
			atMost: false,
		})
		expect(parseTypedTimeTarget('<1h30')).toEqual({ minutes: 90, atMost: true })
		expect(parseTypedTimeTargetEdit('+1h30')).toMatchObject({
			change: { add: 90 },
		})
		expect(parseTypedTimeTarget('h30')).toHaveProperty('error')
	})

	it("reads a new metric's unit alone, or nothing, as no target", () => {
		expect(parseTypedTargetUnit('km')).toEqual({
			target: null,
			atMost: false,
			unit: 'km',
		})
		expect(parseTypedTargetUnit('')).toEqual({
			target: null,
			atMost: false,
			unit: '',
		})
	})

	it("reads a new metric's target with its unit", () => {
		expect(parseTypedTargetUnit('<80 kg')).toEqual({
			target: 80,
			atMost: true,
			unit: 'kg',
		})
		expect(parseTypedTargetUnit('12 km/h')).toMatchObject({ unit: 'km/h' })
		expect(parseTypedTargetUnit('< km')).toHaveProperty('error')
		expect(parseTypedTargetUnit('/10 km')).toHaveProperty('error')
		expect(parseTypedTargetUnit('0 km')).toEqual({
			target: null,
			atMost: false,
			unit: 'km',
		})
	})

	it('offers back the latest target, as typed, or nothing', () => {
		const distance = metric('distance 8 km')
		expect(offeredTarget(distance, { target: 10, atMost: false })).toBe('10')
		expect(offeredTarget(distance, { target: 12, atMost: true })).toBe('<12')
		expect(
			offeredTarget(metric('pace 5,2 min/km'), { target: 5.5, atMost: true })
		).toBe('<5,5')
		expect(offeredTarget(distance, null)).toBe('')
	})

	it('shows a target as typed back', () => {
		expect(formatTargetField(metric('weight 81,4/<80,5 kg'))).toBe('<80,5')
		expect(
			formatTargetField({
				kind: 'time',
				minutes: 30,
				atMost: true,
				period: 'day',
			})
		).toBe('<30m')
	})
})

describe('relative changes', () => {
	it('reads +n and -n as changes, anything else as a value', () => {
		expect(parseTypedChange('+2')).toEqual({ add: 2 })
		expect(parseTypedChange(' - 1,5 ')).toEqual({ add: -1.5 })
		expect(parseTypedChange('7')).toEqual({ set: 7 })
		expect(parseTypedChange('')).toEqual({ set: null })
		expect(parseTypedChange('+')).toHaveProperty('error')
		expect(parseTypedChange('+x')).toHaveProperty('error')
	})

	it('adds to the current value, never below the floor', () => {
		expect(applyChange(8, { add: 2 })).toBe(10)
		// 0.1 + 0.2 kept to the finest decimal of its terms.
		expect(applyChange(0.1, { add: 0.2 })).toBe(0.3)
		expect(applyChange(null, { add: 3 })).toBe(3)
		expect(applyChange(2, { add: -5 })).toBe(0)
		expect(applyChange(8, { set: null })).toBe(null)
	})

	it('changes a target, keeping or setting its at most', () => {
		expect(parseTypedTargetEdit('<+5')).toEqual({
			change: { add: 5 },
			atMost: true,
		})
		expect(parseTypedTargetEdit('-1')).toEqual({
			change: { add: -1 },
			atMost: false,
		})
		expect(parseTypedTargetEdit('+')).toEqual({
			error: 'Type a number after + or -, like +2',
		})
		// A new goal has nothing to add to.
		expect(parseTypedTarget('+5')).toHaveProperty('error')
	})

	it('changes a time target, keeping its at most unless < is typed', () => {
		const limit = { minutes: 30, atMost: true }
		const plus = parseTypedTimeTargetEdit('+1h')
		if ('error' in plus) throw new Error(plus.error)
		expect(timeTargetAfter(limit, plus)).toEqual({ minutes: 90, atMost: true })
		const minus = parseTypedTimeTargetEdit('-45')
		if ('error' in minus) throw new Error(minus.error)
		// Never under a minute.
		expect(timeTargetAfter(limit, minus)).toEqual({ minutes: 1, atMost: true })
		const set = parseTypedTimeTargetEdit('2h')
		if ('error' in set) throw new Error(set.error)
		expect(timeTargetAfter(limit, set)).toEqual({ minutes: 120, atMost: false })
		expect(parseTypedTimeTargetEdit('+<1h')).toHaveProperty('error')
	})
})

describe('card fields', () => {
	it('edits a result as a number, 0 until one is recorded', () => {
		expect(achievedField(metric('cards /200')).value).toBe('0')
		expect(achievedField(metric('weight 81,4/<80 kg')).value).toBe('81.4')
	})

	it('edits a metric target as a number, keeping it at most', () => {
		const field = targetField(metric('weight 81,4/<80,5 kg'))
		expect(field).toEqual({ type: 'number', value: '80.5', atMost: true })
		expect(typedFieldValue(field, '79')).toBe('<79')
		expect(typedFieldValue(field, '')).toBe('')
	})

	it('edits a time target as text', () => {
		const parsed = parseGoal('<1h30m')
		if (!('goal' in parsed)) throw new Error('<1h30m')
		const field = targetField(parsed.goal)
		expect(field).toEqual({ type: 'text', value: '<1h30m' })
		expect(typedFieldValue(field, ' 90 ')).toBe('90')
	})
})

describe('stepping', () => {
	it('steps by 1, or by the finest decimal shown', () => {
		expect(goalStep(metric('distance 8/10 km'))).toBe(1)
		expect(goalStep(metric('speed 10.5/12 km/h'))).toBe(0.1)
		expect(stepAchieved(metric('speed 10.5/12 km/h'), 1)).toBe(10.6)
	})

	it('starts from zero without a result and never goes below it', () => {
		expect(stepAchieved(metric('cards /200'), 1)).toBe(1)
		expect(stepAchieved(metric('cards 0/200'), -1)).toBe(0)
	})

	it('steps a typed result by its finest decimal, else from the recorded one', () => {
		const weight = metric('weight 81,4/<80 kg')
		const step = (typed: string, direction: 1 | -1) =>
			stepTypedValue(weight, 'achieved', typed, direction)
		expect(step('80.95', -1)).toBe('80.94')
		expect(step('80.9', 1)).toBe('81')
		expect(step('abc', 1)).toBe('81.5')
		expect(step('+1', 1)).toBe('82.5')
		expect(step('80,9', -1)).toBe('80,8')
	})

	it('steps a typed target the same way, stopping one step above zero', () => {
		const cards = metric('cards 120/200')
		expect(stepTypedValue(cards, 'target', '200', 1)).toBe('201')
		expect(stepTypedValue(cards, 'target', '1', -1)).toBe('1')
		expect(stepTypedValue(cards, 'target', '0.5', -1)).toBe('0.4')
		expect(stepTypedValue(cards, 'target', '0.1', -1)).toBe('0.1')
		expect(stepTypedValue(cards, 'target', '', -1)).toBe('')
		expect(stepTypedValue(cards, 'target', '', 1)).toBe('1')
	})

	it('steps a typed target keeping the < of an at most, down to <0', () => {
		const coffee = metric('coffee 2/<3 cups')
		expect(stepTypedTarget(coffee, '<3', -1)).toBe('<2')
		expect(stepTypedTarget(coffee, '<1', -1)).toBe('<0')
		expect(stepTypedTarget(coffee, '3', 1)).toBe('4')
		expect(stepTypedTarget(coffee, '1', -1)).toBe('1')
	})

	it('steps a typed time target by 5 minutes, onto a multiple of 5', () => {
		const limit = {
			kind: 'time',
			minutes: 30,
			atMost: true,
			period: 'day',
		} as const
		const step = (typed: string, direction: 1 | -1) =>
			stepTypedTimeTarget(limit, typed, direction)
		expect(step('<1h', 1)).toBe('<1h5m')
		expect(step('1h32m', 1)).toBe('1h35m')
		expect(step('1h32m', -1)).toBe('1h30m')
		// Without `<` typed, the goal's at most stays, as when written.
		expect(step('+10m', 1)).toBe('<45m')
		expect(step('abc', -1)).toBe('<25m')
		// A full time typed without `<` is no longer at most.
		expect(step('5m', -1)).toBe('5m')
		expect(step('<3', -1)).toBe('<3m')
		expect(step('<3', 1)).toBe('<5m')
	})
})
